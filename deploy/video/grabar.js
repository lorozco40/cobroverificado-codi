// Graba el video de demostración de CobroVerificado sobre la app real (modo demo) con subtítulos.
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:3333';
const OUT = process.argv[3] || 'out';
const W = 1280, H = 720;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const INK = '#0F2A22', OK = '#12B76A', GHOST = '#D64535', WAIT = '#F5B83D';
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
  await page.evaluate(({ lines, bg, FONT, OK }) => {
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
  }, { lines, bg, FONT, OK });
  await sleep(ms);
  await page.evaluate(() => { const d = document.getElementById('__card'); if (d) { d.style.opacity = '0'; setTimeout(() => d.remove(), 400); } });
  await sleep(400);
}

async function highlight(page, selector) {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.style.outline = '4px solid #F5B83D'; el.style.outlineOffset = '4px';
  }, selector);
}

async function smoothScroll(page, y, ms = 1200) {
  await page.evaluate(({ y, ms }) => new Promise((r) => {
    const y0 = scrollY, t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / ms); scrollTo(0, y0 + (y - y0) * (1 - Math.pow(1 - k, 3))); k < 1 ? requestAnimationFrame(step) : r(); };
    requestAnimationFrame(step);
  }), { y, ms });
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: OUT, size: { width: W, height: H } }, bypassCSP: true, locale: 'es-MX', reducedMotion: 'no-preference' });
  const page = await ctx.newPage();
  const zoom = (z) => page.evaluate((z) => (document.body.style.zoom = z), z);

  // 0. Problema
  await page.goto(BASE + '/');
  await card(page, [['Vendes por WhatsApp o Marketplace.', 54], ['Te mandan una captura: "Ya te transferí". ¿Y si es falsa?', 30, '#A9C4B8']], { ms: 4200 });
  await caption(page, 'CobroVerificado: entregas solo cuando Pey confirma que el dinero llegó a tu cuenta.', { ms: 4200 });
  await smoothScroll(page, 1350, 2000);
  await caption(page, 'Usa cobros CoDi con la API de Pey: sin terminal y sin comisión por venta.', { ms: 3600 });

  // 1. Vendedor crea el cobro
  await page.goto(BASE + '/demo');
  await page.click('button:has-text("Cobrar como vendedor")');
  await page.waitForURL('**/panel/vender');
  await zoom(1.15);
  await caption(page, 'El vendedor escribe el monto y qué vende.', { step: 'Paso 1' });
  await sleep(800);
  await page.type('#amount', '3000', { delay: 160 });
  await page.type('#concept', 'Bicicleta rodada 26', { delay: 70 });
  await sleep(900);
  await caption(page, 'Se genera un cobro CoDi real con la API de Pey.', { step: 'Paso 1' });
  await sleep(1200);
  await page.click('button:has-text("Generar cobro CoDi")');
  await page.waitForURL('**/panel/cobro/**');
  const sellerUrl = page.url();
  const code = sellerUrl.split('/').pop();
  await zoom(1.1);

  // 2. Comparte y espera
  await caption(page, 'Lo manda por WhatsApp o Facebook con un botón. Su pantalla queda esperando.', { step: 'Paso 2', ms: 3800 });
  await highlight(page, 'a.btn.wa');
  await sleep(2600);
  await smoothScroll(page, 0, 800);

  // 3. Comprador
  const all = await ctx.cookies();
  const sess = all.filter((c) => c.name === 'cy_sess');
  await ctx.clearCookies({ name: 'cy_sess' });
  await page.goto(BASE + '/p/' + code);
  await zoom(1.1);
  await caption(page, 'El comprador ve a quién le paga y lo paga desde la app de su banco con CoDi.', { step: 'Paso 3', ms: 4200 });
  await highlight(page, '.note b');
  await caption(page, 'Antes de autorizar, confirma el nombre del beneficiario. Si no coincide, no paga.', { step: 'Paso 3', ms: 3800 });

  // 4. Captura falsa no sirve
  await ctx.addCookies(sess);
  await page.goto(sellerUrl);
  await zoom(1.1);
  await caption(page, '¿Y si te manda una captura falsa? No pasa nada: sin confirmación de Pey, la pantalla sigue en espera.', { color: GHOST, ms: 4600 });

  // 5. Llega el webhook
  await caption(page, 'Cuando el pago real entra, Pey avisa con un webhook firmado…', { step: 'Paso 4' });
  await sleep(1500);
  await page.evaluate((c) => fetch('/dev/simulate-payment/' + c, { method: 'POST' }), code);
  await page.waitForSelector('#banner.paid', { timeout: 10000 });
  await caption(page, '…y la pantalla se pone verde, vibra y suena: PAGO VERIFICADO.', { step: 'Paso 4', color: '#0A8A4F' });
  await page.waitForEvent('load', { timeout: 10000 });
  await sleep(500);
  await zoom(1.1);
  await caption(page, 'Ahora sí: el vendedor puede entregar.', { step: 'Paso 4', color: '#0A8A4F', ms: 2600 });

  // 6. Código de entrega del comprador
  await ctx.clearCookies({ name: 'cy_sess' });
  await page.goto(BASE + '/p/' + code);
  await zoom(1.1);
  await caption(page, 'El comprador recibe un código de entrega. Lo da solo cuando tiene su producto.', { step: 'Paso 5' });
  await highlight(page, '.pin');
  const pin = (await page.textContent('.pin').catch(() => '')).trim();
  await sleep(4200);

  // 7. Vendedor captura el código
  await ctx.addCookies(sess);
  await page.goto(sellerUrl);
  await zoom(1.1);
  await page.evaluate(() => document.querySelector('.pin-input')?.scrollIntoView({ block: 'center' }));
  await caption(page, 'Al entregar, el vendedor captura ese código: queda la prueba de entrega.', { step: 'Paso 5' });
  if (pin) await page.type('.pin-input', pin, { delay: 280 });
  await sleep(900);
  if (pin) await page.click('button:has-text("Confirmar entrega")');
  await sleep(1200);
  await zoom(1.1);
  await smoothScroll(page, 0, 600);
  await caption(page, 'Vendedor y comprador protegidos. Sin capturas, sin adivinar.', { color: '#0A8A4F', ms: 3800 });

  // 8. Cierre
  await card(page, [['CobroVerificado', 64, OK], ['Adiós al depósito fantasma.', 40], ['Cobros CoDi con la API de Pey · el dinero va directo a tu cuenta', 24, '#A9C4B8']], { ms: 4500 });

  await ctx.close();
  await browser.close();
  console.log('PIN', pin || '(no encontrado)');
})().catch((e) => { console.error(e); process.exit(1); });
