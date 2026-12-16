// Parte 1 del video de entrega: grabada sobre el sitio EN VIVO con Pey real (sin simulación).
// Crea un cobro CoDi real de $1 con vigencia de 24 h y se detiene en "Esperando pago".
// Guarda la sesión del vendedor y el código del cobro en <out>/sesion.json para grabar la parte 2
// (pago real → webhook → PAGO VERIFICADO) sobre ese mismo cobro. sesion.json trae la cookie de sesión: no se sube al repo.
// Uso: NODE_PATH=<carpeta con playwright>/node_modules node grabar-parte1.js https://cobroverificado.164-92-93-130.sslip.io out1
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'https://cobroverificado.164-92-93-130.sslip.io';
const OUT = process.argv[3] || 'out1';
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
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: OUT, size: { width: W, height: H } }, bypassCSP: true, locale: 'es-MX', reducedMotion: 'no-preference' });
  const page = await ctx.newPage();
  const zoom = (z) => page.evaluate((z) => (document.body.style.zoom = z), z);

  // 0. El problema
  await page.goto(BASE + '/');
  await card(page, [['Vendes por WhatsApp o Marketplace.', 54], ['Te mandan una captura: "Ya te transferí". ¿Y si es falsa?', 30, '#A9C4B8']], { ms: 4200 });
  await card(page, [['El depósito fantasma', 58, GHOST], ['Una captura se falsifica en segundos. Entregas, y el dinero nunca llegó.', 30, '#A9C4B8']], { ms: 4200 });
  await caption(page, 'CobroVerificado: entregas solo cuando Pey confirma que el dinero llegó a tu cuenta.', { ms: 4200 });

  // 1. El vendedor crea un cobro real
  await page.goto(BASE + '/demo');
  await caption(page, 'Esta es la demo pública, conectada a la API de Pey en producción.', { ms: 3000 });
  await page.click('button:has-text("Cobrar como vendedor")');
  await page.waitForURL('**/panel/vender');
  await zoom(1.15);
  // Oculta la lista "Últimos cobros": trae cobros viejos del modo simulado que no deben verse en un video de pago real.
  await page.evaluate(() => { const h = [...document.querySelectorAll('h2,h3')].find((x) => /Últimos cobros/.test(x.textContent)); h?.closest('.card')?.remove(); });
  await caption(page, 'El vendedor escribe el monto y qué vende.', { step: 'Paso 1' });
  await sleep(800);
  await page.type('#amount', '1', { delay: 160 });
  await page.type('#concept', 'Prueba real CobroVerificado', { delay: 60 });
  await page.selectOption('#vigencia', '86400').catch(() => {});
  await sleep(900);
  await caption(page, 'Al generar, la plataforma llama a POST /codi/qr de Pey: es un cobro CoDi real.', { step: 'Paso 1' });
  await sleep(1500);
  await page.click('button:has-text("Generar cobro CoDi")');
  await page.waitForURL('**/panel/cobro/**', { timeout: 30000 });
  const sellerUrl = page.url();
  const code = sellerUrl.split('/').pop();
  await zoom(1.1);

  // 2. Compartir y esperar
  await caption(page, 'Lo manda por WhatsApp o Facebook con un botón. Su pantalla queda esperando.', { step: 'Paso 2', ms: 3800 });
  await highlight(page, 'a.btn.wa');
  await sleep(2400);
  await page.evaluate(() => { const d = [...document.querySelectorAll('details')].find((x) => /en persona/.test(x.textContent)); if (d) { d.open = true; d.scrollIntoView({ block: 'center', behavior: 'smooth' }); } });
  await caption(page, 'Si está en persona, le muestra el QR CoDi que generó Pey.', { step: 'Paso 2', ms: 4200 });
  await smoothScroll(page, 0, 800);

  // 3. Lo que ve el comprador
  const sess = (await ctx.cookies()).filter((c) => c.name === 'cy_sess');
  await ctx.clearCookies({ name: 'cy_sess' });
  await page.goto(BASE + '/p/' + code);
  await zoom(1.1);
  await caption(page, 'El comprador ve a quién le paga y lo paga desde la app de su banco con CoDi.', { step: 'Paso 3', ms: 4200 });
  await highlight(page, '.note', 'Antes de autorizar');
  await caption(page, 'Antes de autorizar, confirma el nombre del beneficiario. Si no coincide, no paga.', { step: 'Paso 3', ms: 3800 });

  // 4. Una captura falsa no sirve
  await ctx.addCookies(sess);
  await page.goto(sellerUrl);
  await zoom(1.1);
  await caption(page, '¿Y si te manda una captura falsa? No pasa nada: sin confirmación de Pey, la pantalla sigue en espera.', { color: GHOST, ms: 5000 });
  await caption(page, 'Ahora, el pago real…', { ms: 2500 });

  await ctx.storageState({ path: path.join(OUT, 'sesion.json') });
  fs.writeFileSync(path.join(OUT, 'cobro.json'), JSON.stringify({ code, sellerUrl, buyerUrl: BASE + '/p/' + code }, null, 2));
  await ctx.close();
  await browser.close();
  console.log('Cobro', code, '→ comprador:', BASE + '/p/' + code);
})().catch((e) => { console.error(e); process.exit(1); });
