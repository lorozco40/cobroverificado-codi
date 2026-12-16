// Parte 2 del video de entrega (pago real). Ver grabar-parte1.js.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'https://cobroverificado.164-92-93-130.sslip.io';
const OUT = process.argv[4] || 'parte2';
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


// Parte 2: sobre el mismo cobro de la parte 1, espera el pago REAL (webhook de Pey) y graba la verificación y la entrega.
// Uso: node grabar-parte2.cjs <BASE> <carpeta de la parte 1> <salida>
(async () => {
  const P1 = process.argv[3] || 'parte1';
  fs.mkdirSync(OUT, { recursive: true });
  const { code, sellerUrl, buyerUrl } = JSON.parse(fs.readFileSync(path.join(P1, 'cobro.json'), 'utf8'));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ storageState: path.join(P1, 'sesion.json'), viewport: { width: W, height: H }, recordVideo: { dir: OUT, size: { width: W, height: H } }, bypassCSP: true, locale: 'es-MX', reducedMotion: 'no-preference' });
  const page = await ctx.newPage();
  const zoom = (z) => page.evaluate((z) => (document.body.style.zoom = z), z);
  const t0 = Date.now();
  await page.goto(sellerUrl);
  await zoom(1.1);
  await caption(page, 'El comprador paga $1 desde la app de Santander con CoDi. Nadie toca esta pantalla…', { step: 'Paso 4' });
  console.log('Esperando el pago real del cobro', code, '…');
  await page.waitForSelector('#banner.paid', { timeout: 40 * 60 * 1000 });
  const tPaid = (Date.now() - t0) / 1000;
  fs.writeFileSync(path.join(OUT, 'tiempos.json'), JSON.stringify({ tPaid }));
  console.log('PAGADO a los', tPaid.toFixed(1), 's');
  await caption(page, 'Pey confirmó el pago con un webhook firmado: PAGO VERIFICADO.', { step: 'Paso 4', color: '#0A8A4F' });
  await page.waitForEvent('load', { timeout: 10000 }).catch(() => {});
  await sleep(600);
  await zoom(1.1);
  await highlight(page, '#paidInfo');
  await caption(page, 'Queda el comprobante con el número de transacción de Pey. Ahora sí: el vendedor puede entregar.', { step: 'Paso 4', color: '#0A8A4F', ms: 4500 });

  const sess = (await ctx.cookies()).filter((c) => c.name === 'cy_sess');
  await ctx.clearCookies({ name: 'cy_sess' });
  await page.goto(buyerUrl);
  await zoom(1.1);
  await caption(page, 'El comprador recibe un código de entrega. Lo da solo cuando tiene su producto.', { step: 'Paso 5' });
  await highlight(page, '.pin');
  const pin = (await page.textContent('.pin').catch(() => '')).trim();
  await sleep(4200);

  await ctx.addCookies(sess);
  await page.goto(sellerUrl);
  await zoom(1.1);
  await page.evaluate(() => document.querySelector('.pin-input')?.scrollIntoView({ block: 'center' }));
  await caption(page, 'Al entregar, el vendedor captura ese código: queda la prueba de entrega.', { step: 'Paso 5' });
  if (pin) await page.type('.pin-input', pin, { delay: 280 });
  await sleep(900);
  if (pin) await page.click('button:has-text("Confirmar entrega")');
  await sleep(1400);
  await zoom(1.1);
  await smoothScroll(page, 0, 600);
  await caption(page, 'Vendedor y comprador protegidos. Sin capturas, sin adivinar.', { color: '#0A8A4F', ms: 3800 });
  await card(page, [['CobroVerificado', 64, OK], ['Adiós al depósito fantasma.', 40], ['Cobros CoDi con la API de Pey · el dinero va directo a tu cuenta', 24, '#A9C4B8']], { ms: 4500 });
  await ctx.close();
  await browser.close();
  console.log('Listo. PIN', pin ? 'capturado' : '(no encontrado)');
})().catch((e) => { console.error(e); process.exit(1); });
