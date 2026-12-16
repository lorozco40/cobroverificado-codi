// Cierre del video de entrega cuando no hubo pago real a tiempo: explica, sin fingir, qué pasa al llegar el webhook.
// Uso: node cierre.cjs <BASE> <carpeta de la parte 1> <salida>
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'https://cobroverificado.164-92-93-130.sslip.io';
const OUT = process.argv[4] || 'cierre';
const W = 1280, H = 720;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const INK = '#0F2A22', OK = '#12B76A', GHOST = '#D64535';
const FONT = '"Bricolage",system-ui,sans-serif';

async function caption(page, text, { step, color = INK, ms = 0 } = {}) {
  await page.evaluate(({ text, step, color, FONT }) => {
    document.getElementById('__cap')?.remove();
    const d = document.createElement('div');
    d.id = '__cap';
    d.style.cssText = `position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:99999;max-width:1080px;width:calc(100% - 80px);
      background:${color};color:#fff;font-family:${FONT};font-size:28px;line-height:1.25;font-weight:600;padding:18px 26px;border-radius:20px;
      box-shadow:0 20px 50px -20px rgba(0,0,0,.6);display:flex;gap:16px;align-items:center;opacity:0;transition:opacity .35s ease`;
    if (step) {
      const s = document.createElement('span');
      s.textContent = step;
      s.style.cssText = 'flex:none;background:rgba(255,255,255,.18);border-radius:999px;padding:6px 14px;font-size:20px;font-weight:700';
      d.append(s);
    }
    const t = document.createElement('span'); t.textContent = text; d.append(t);
    document.body.append(d);
    requestAnimationFrame(() => (d.style.opacity = '1'));
  }, { text, step, color, FONT });
  if (ms) await sleep(ms);
}

async function card(page, lines, { bg = INK, ms = 3500 } = {}) {
  await page.evaluate(({ lines, bg, FONT }) => {
    document.getElementById('__card')?.remove();
    const d = document.createElement('div');
    d.id = '__card';
    d.style.cssText = `position:fixed;inset:0;z-index:100000;background:${bg};color:#fff;font-family:${FONT};display:flex;flex-direction:column;
      align-items:center;justify-content:center;text-align:center;padding:60px;gap:18px;opacity:0;transition:opacity .4s ease`;
    lines.forEach(([txt, size, col], i) => {
      const p = document.createElement('div');
      p.textContent = txt;
      p.style.cssText = `font-size:${size}px;font-weight:${i === 0 ? 700 : 500};letter-spacing:${size > 40 ? '-.03em' : '0'};line-height:1.1;color:${col || '#fff'};max-width:1000px`;
      d.append(p);
    });
    document.body.append(d);
    requestAnimationFrame(() => (d.style.opacity = '1'));
  }, { lines, bg, FONT });
  await sleep(ms);
  await page.evaluate(() => { const d = document.getElementById('__card'); if (d) { d.style.opacity = '0'; setTimeout(() => d.remove(), 400); } });
  await sleep(400);
}

async function highlight(page, selector, text) {
  await page.evaluate(({ sel, text }) => {
    const el = [...document.querySelectorAll(sel)].find((e) => !text || e.textContent.includes(text));
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.style.outline = '4px solid #F5B83D'; el.style.outlineOffset = '4px';
  }, { sel: selector, text });
}

async function smoothScroll(page, y, ms = 1200) {
  await page.evaluate(({ y, ms }) => new Promise((r) => {
    const y0 = scrollY, t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / ms); scrollTo(0, y0 + (y - y0) * (1 - Math.pow(1 - k, 3))); k < 1 ? requestAnimationFrame(step) : r(); };
    requestAnimationFrame(step);
  }), { y, ms });
}


(async () => {
  const P1 = process.argv[3] || 'parte1';
  const { buyerUrl } = JSON.parse(fs.readFileSync(path.join(P1, 'cobro.json'), 'utf8'));
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: OUT, size: { width: W, height: H } }, bypassCSP: true, locale: 'es-MX', reducedMotion: 'no-preference' });
  const page = await ctx.newPage();
  const zoom = (z) => page.evaluate((z) => (document.body.style.zoom = z), z);

  await page.goto(buyerUrl);
  await zoom(1.1);
  await highlight(page, '.note', 'Abriste este link');
  await caption(page, 'Si el comprador abrió el link en su celular, pulsa "Recibir cobro": POST /codi/pn le manda el cobro a su app bancaria.', { step: 'Paso 4', ms: 5200 });
  await caption(page, 'Lo probamos con Pey real: la notificación llegó al celular en segundos.', { step: 'Paso 4', color: '#0A8A4F', ms: 4000 });
  await card(page, [['Ni el creador pudo pagar con CoDi', 50, '#F5B83D'], ['Su banco respondió: "cuenta con un bloqueo en alguno de sus productos". La baja adopción de CoDi es real.', 28, '#A9C4B8']], { ms: 5200 });
  await page.evaluate(() => { const d = [...document.querySelectorAll('details')].find((x) => /Primera vez/.test(x.textContent)); if (d) { d.open = true; d.scrollIntoView({ block: 'center', behavior: 'smooth' }); } });
  await caption(page, 'Por eso incluimos una guía de CoDi de 30 segundos y "pídele a alguien que lo pague".', { ms: 4800 });

  await card(page, [['Cuando el pago entra', 54, OK], ['Pey envía el webhook codi.qr.payment_received / codi.pn.payment_received con firma Standard Webhooks.', 28], ['CobroVerificado verifica firma, ventana de tiempo, monto y cuenta destino. Solo entonces la pantalla pasa a PAGO VERIFICADO.', 28, '#A9C4B8']], { ms: 7500 });
  await card(page, [['Y el comprador queda protegido', 50, OK], ['Recibe un código de entrega de 4 dígitos. El vendedor lo captura al entregar: queda la prueba.', 28], ['Reclamo durante 15 días y comprobante con el número de transacción de Pey.', 26, '#A9C4B8']], { ms: 6000 });
  await card(page, [['Pruébalo tú', 58, '#fff'], ['cobroverificado.164-92-93-130.sslip.io/demo', 32, OK], ['Cobra $1 y págalo desde tu app bancaria: verás el sello verde en segundos.', 26, '#A9C4B8']], { ms: 5500 });
  await card(page, [['CobroVerificado', 64, OK], ['Adiós al depósito fantasma.', 40], ['Cobros CoDi con la API de Pey · el dinero va directo a tu cuenta', 24, '#A9C4B8']], { ms: 4500 });
  await ctx.close();
  await browser.close();
  console.log('Cierre listo');
})().catch((e) => { console.error(e); process.exit(1); });
