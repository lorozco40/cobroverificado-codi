// Adaptador de WhatsApp Cloud API (Meta).
// Entrada: webhook firmado con X-Hub-Signature-256 (HMAC-SHA256 del cuerpo con el App Secret).
// Salida: mensajes de texto, botones de respuesta (máx. 3, título ≤ 20) e imágenes subidas como media.
import crypto from 'node:crypto';

export class WhatsAppError extends Error {
  constructor(message, code, status) { super(message); this.code = code; this.status = status; }
  // 131047: fuera de la ventana de 24 h; se necesita una plantilla aprobada.
  get outsideWindow() { return this.code === 131047 || this.code === 131026; }
}

const clip = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));

export function createWhatsApp({ token, phoneNumberId, appSecret, verifyToken, apiVersion = 'v21.0', fetchImpl = (...a) => fetch(...a) }) {
  const base = `https://graph.facebook.com/${apiVersion}`;

  async function api(path, body, { form } = {}) {
    const res = await fetchImpl(`${base}/${path}`, {
      method: 'POST',
      headers: form ? { Authorization: `Bearer ${token}` } : { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: form || JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new WhatsAppError(data.error?.message || `WhatsApp ${res.status}`, data.error?.code, res.status);
    return data;
  }

  async function uploadImage(buffer, filename = 'imagen.png', mime = 'image/png') {
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', mime);
    form.append('file', new Blob([buffer], { type: mime }), filename);
    return (await api(`${phoneNumberId}/media`, null, { form })).id;
  }

  const toNumber = (chatId) => String(chatId).replace(/^wa:/, '');

  /** msg: { text, buttons?: [{id,title}], image?: {buffer, filename}, template?: {name, lang, params, buttonParam} } */
  async function send(chatId, msg) {
    const to = toNumber(chatId);
    const common = { messaging_product: 'whatsapp', recipient_type: 'individual', to };
    if (msg.template) {
      const components = [];
      if (msg.template.params?.length) components.push({ type: 'body', parameters: msg.template.params.map((t) => ({ type: 'text', text: String(t) })) });
      if (msg.template.buttonParam) components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: String(msg.template.buttonParam) }] });
      return api(`${phoneNumberId}/messages`, { ...common, type: 'template', template: { name: msg.template.name, language: { code: msg.template.lang || 'es_MX' }, components } });
    }
    const mediaId = msg.image ? await uploadImage(msg.image.buffer, msg.image.filename) : null;
    if (msg.buttons?.length) {
      const interactive = {
        type: 'button',
        body: { text: clip(msg.text || ' ', 1024) },
        action: { buttons: msg.buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: clip(b.id, 256), title: clip(b.title, 20) } })) },
      };
      if (mediaId) interactive.header = { type: 'image', image: { id: mediaId } };
      return api(`${phoneNumberId}/messages`, { ...common, type: 'interactive', interactive });
    }
    if (mediaId) return api(`${phoneNumberId}/messages`, { ...common, type: 'image', image: { id: mediaId, caption: clip(msg.text || '', 1024) } });
    return api(`${phoneNumberId}/messages`, { ...common, type: 'text', text: { body: clip(msg.text, 4096), preview_url: true } });
  }

  // GET de verificación al registrar el webhook en Meta.
  function verifySubscription(query) {
    if (query['hub.mode'] === 'subscribe' && verifyToken && query['hub.verify_token'] === verifyToken) return String(query['hub.challenge'] ?? '');
    return null;
  }

  function verifySignature(rawBody, header) {
    if (!appSecret || !header?.startsWith('sha256=')) return false;
    const expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(String(header));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  /** Convierte el payload de Meta en eventos del motor de conversación. Ignora estados de entrega. */
  function parseWebhook(body) {
    const events = [];
    for (const entry of body?.entry || []) {
      for (const change of entry.changes || []) {
        const v = change.value || {};
        if (v.metadata?.phone_number_id && phoneNumberId && v.metadata.phone_number_id !== phoneNumberId) continue;
        for (const m of v.messages || []) {
          const evt = { id: `wa:${m.id}`, chatId: `wa:${m.from}`, channel: 'wa', phone: m.from };
          if (m.type === 'text') events.push({ ...evt, type: 'text', text: m.text?.body || '' });
          else if (m.type === 'interactive' && m.interactive?.button_reply) events.push({ ...evt, type: 'button', buttonId: m.interactive.button_reply.id });
          else if (m.type === 'interactive' && m.interactive?.list_reply) events.push({ ...evt, type: 'button', buttonId: m.interactive.list_reply.id });
          else if (m.type === 'button') events.push({ ...evt, type: 'text', text: m.button?.text || m.button?.payload || '' });
          else if (m.type === 'image') events.push({ ...evt, type: 'image', mediaId: m.image?.id, getImage: () => downloadMedia(m.image?.id) });
          else events.push({ ...evt, type: 'unsupported' });
        }
      }
    }
    return events;
  }

  async function downloadMedia(mediaId) {
    const meta = await (await fetchImpl(`${base}/${mediaId}`, { headers: { Authorization: `Bearer ${token}` } })).json();
    if (meta.file_size && meta.file_size > 8 * 1024 * 1024) throw new Error('La imagen es muy pesada');
    const res = await fetchImpl(meta.url, { headers: { Authorization: `Bearer ${token}` } });
    return { base64: Buffer.from(await res.arrayBuffer()).toString('base64'), mime: meta.mime_type || 'image/jpeg' };
  }

  return { name: 'wa', send, verifySubscription, verifySignature, parseWebhook, downloadMedia, uploadImage };
}
