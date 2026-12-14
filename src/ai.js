// IA para que el comercio no configure nada: arma el catálogo desde texto/foto y entiende pedidos en lenguaje natural.
// Con ANTHROPIC_API_KEY u OPENAI_API_KEY usa un LLM; sin llave usa un parser de reglas (suficiente para la demo).
import { config } from './config.js';
import { normalize, round2 } from './utils.js';

const NUM_WORDS = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, media: 6, docena: 12 };
const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'con', 'sin', 'y', 'a', 'en', 'al', 'por', 'para', 'orden', 'ordenes', 'pieza', 'piezas']);

export const aiEnabled = () => config.ai.provider !== 'none';

// ---------- LLM ----------
async function callLLM({ system, user, imageBase64, imageMime = 'image/jpeg' }) {
  if (config.ai.provider === 'anthropic') {
    const content = [];
    if (imageBase64) content.push({ type: 'image', source: { type: 'base64', media_type: imageMime, data: imageBase64 } });
    content.push({ type: 'text', text: user });
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': config.ai.anthropicKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: config.ai.model || 'claude-haiku-5-5', max_tokens: 1500, system, messages: [{ role: 'user', content }] }),
    });
    if (!res.ok) throw new Error(`LLM ${res.status}: ${await res.text()}`);
    const data = await res.json();
    return data.content?.map((c) => c.text || '').join('') || '';
  }
  if (config.ai.provider === 'openai') {
    const content = [{ type: 'text', text: user }];
    if (imageBase64) content.push({ type: 'image_url', image_url: { url: `data:${imageMime};base64,${imageBase64}` } });
    const res = await fetch(`${config.ai.openaiBaseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.ai.openaiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: config.ai.model || 'gpt-4o-mini', messages: [{ role: 'system', content: system }, { role: 'user', content }], temperature: 0 }),
    });
    if (!res.ok) throw new Error(`LLM ${res.status}: ${await res.text()}`);
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  }
  throw new Error('IA no configurada');
}

function extractJson(text) {
  const m = String(text).match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (!m) throw new Error('La IA no devolvió JSON');
  return JSON.parse(m[0]);
}

// ---------- Catálogo ----------
export function parseCatalogRules(text) {
  const out = [];
  const segments = String(text || '').split(/\n|;|,(?!\d{2}\b)|\s+y\s+(?=[^\d])/i);
  for (const raw of segments) {
    const seg = raw.trim();
    const m = seg.match(/^(.*?[a-záéíóúñü].*?)(?:\s+(?:a|en|cuesta|cuestan|vale|valen)|\s*[:=-]|\s*\.{2,})?\s*\$?\s*(\d{1,6}(?:[.,]\d{1,2})?)\s*(?:pesos|mxn|c\/u|cada uno|cada una)?\.?$/i);
    if (!m) continue;
    const name = m[1].replace(/^(vendo|tengo|ofrezco|hay)\s+/i, '').trim();
    const price = round2(m[2].replace(',', '.'));
    if (name && price > 0) out.push({ name: name.charAt(0).toUpperCase() + name.slice(1), price });
  }
  return out;
}

export async function parseCatalog({ text, imageBase64, imageMime } = {}) {
  if (aiEnabled()) {
    try {
      const reply = await callLLM({
        system: 'Eres un asistente que convierte la descripción o foto del menú de un pequeño negocio mexicano en un catálogo. Responde SOLO JSON: {"products":[{"name":"...","price":0,"description":""}]}. Precios en MXN como número. No inventes productos ni precios.',
        user: text ? `Menú o lista de productos:\n${text}` : 'Extrae los productos y precios de esta foto del menú.',
        imageBase64, imageMime,
      });
      const data = extractJson(reply);
      const list = (Array.isArray(data) ? data : data.products || [])
        .map((p) => ({ name: String(p.name || '').trim(), price: round2(p.price), description: p.description || '' }))
        .filter((p) => p.name && p.price > 0);
      if (list.length) return list;
    } catch (e) {
      console.warn('[ai] parseCatalog con LLM falló, uso reglas:', e.message);
    }
  }
  if (!text) return [];
  return parseCatalogRules(text);
}

// ---------- Pedidos ----------
function keywordsFor(name) {
  return normalize(name).split(' ').filter((w) => w.length > 2 && !STOP.has(w));
}

export function parseOrderRules(text, products) {
  const tokens = normalize(text).replace(/[.,$]/g, ' ').split(/\s+/).filter(Boolean);
  const stem = (w) => w.replace(/(es|s)$/, '');
  const used = new Set();
  const items = [];
  // Productos con nombre más largo primero, para que "agua de horchata" gane sobre "agua".
  const sorted = [...products].sort((a, b) => b.name.length - a.name.length);
  for (const p of sorted) {
    const kws = keywordsFor(p.name).map(stem);
    if (!kws.length) continue;
    // Cualquier palabra distintiva del producto basta (p. ej. "pastor" en "Tacos de pastor").
    const idx = tokens.findIndex((tok, i) => !used.has(i) && kws.includes(stem(tok)));
    if (idx < 0) continue;
    tokens.forEach((tok, i) => { if (kws.includes(stem(tok))) used.add(i); });
    // Cantidad: el número más cercano antes de la palabra (máximo 3 palabras atrás).
    let qty = 1;
    for (let j = idx - 1; j >= Math.max(0, idx - 4); j--) {
      const tok = tokens[j];
      if (/^\d{1,2}$/.test(tok)) { qty = Number(tok); break; }
      if (NUM_WORDS[tok]) { qty = NUM_WORDS[tok]; break; }
      if (kws.length && products.some((o) => o !== p && keywordsFor(o.name).map(stem).includes(stem(tok)))) break;
    }
    items.push({ productId: p.id, qty: Math.max(1, Math.min(99, qty)) });
  }
  return { items: items.sort((a, b) => a.productId - b.productId), note: '' };
}

export async function parseOrder(text, products) {
  if (!products.length) return { items: [], note: '' };
  if (aiEnabled()) {
    try {
      const catalog = products.map((p) => `${p.id}: ${p.name} - $${p.price}`).join('\n');
      const reply = await callLLM({
        system: 'Eres el cajero de un pequeño negocio mexicano. Convierte el mensaje del cliente en un pedido usando SOLO los productos del catálogo. Responde SOLO JSON: {"items":[{"productId":0,"qty":0}],"note":"aclaración breve si algo no existe o es ambiguo"}. Si el cliente no está pidiendo nada, items = [].',
        user: `Catálogo:\n${catalog}\n\nMensaje del cliente: ${text}`,
      });
      const data = extractJson(reply);
      const valid = new Set(products.map((p) => p.id));
      const items = (data.items || [])
        .map((i) => ({ productId: Number(i.productId), qty: Math.max(1, Math.floor(Number(i.qty) || 1)) }))
        .filter((i) => valid.has(i.productId));
      return { items, note: data.note || '' };
    } catch (e) {
      console.warn('[ai] parseOrder con LLM falló, uso reglas:', e.message);
    }
  }
  return parseOrderRules(text, products);
}
