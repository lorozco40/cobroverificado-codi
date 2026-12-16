// Vistas HTML renderizadas en servidor. Sin scripts en línea: el JS vive en /static y la CSP solo permite 'self'.
import { escapeHtml as h, money } from './utils.js';
import { config, isMock } from './config.js';
import { EXPIRATIONS } from './orders.js';

// Sistema visual: "el sello de verificación". Tinta verde profundo + papel frío; el verde solo aparece cuando hay dinero real.
const css = `
@font-face{font-family:"Bricolage";src:url(/static/fonts/bricolage.woff2) format("woff2");font-weight:200 800;font-display:swap}
:root{--ink:#0F2A22;--ink2:#1D4337;--paper:#EEF3F0;--card:#fff;--muted:#5A6E66;--line:#D6E1DB;
 --ok:#12B76A;--ok2:#0A8A4F;--okbg:#E3F7EC;--wait:#F5B83D;--waitbg:#FFF4DA;--ghost:#D64535;--ghostbg:#FDE8E5;--info:#2F5BD3;--infobg:#E6ECFC;
 --r-lg:22px;--r:14px;--r-sm:10px;--shadow:0 1px 0 rgba(15,42,34,.06),0 12px 32px -18px rgba(15,42,34,.35)}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;font-family:"Bricolage",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:16px;line-height:1.5;background:var(--paper);color:var(--ink);font-variant-numeric:tabular-nums}
a{color:var(--ok2);text-underline-offset:3px}a:hover{color:var(--ink)}
:focus-visible{outline:3px solid var(--wait);outline-offset:2px;border-radius:6px}
.wrap{max-width:980px;margin:0 auto;padding:22px}.narrow{max-width:560px;margin:0 auto}
/* Encabezado */
header.top{background:var(--ink);color:#fff;position:sticky;top:0;z-index:20}
header.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 22px}
.logo{display:inline-flex;align-items:center;gap:10px;color:#fff;text-decoration:none;font-weight:700;font-size:19px;letter-spacing:-.01em}
.logo:hover{color:#fff}.logo b{font-weight:700}.logo i{width:30px;height:30px;border-radius:9px;background:var(--ok);display:grid;place-items:center;font-style:normal;font-size:17px;color:var(--ink)}
.logo span{color:#8FE3B8}header.top nav a{color:#CFE2D9;font-size:15px;text-decoration:none;margin-left:16px}header.top nav a:hover{color:#fff}
.mockbar{background:var(--wait);color:var(--ink);font-size:14px;text-align:center;padding:7px 14px}
.mockbar b{font-weight:700}
footer.foot{color:var(--muted);font-size:13px;text-align:center;padding:30px 20px 40px}footer.foot a{color:var(--muted)}
/* Tipografía */
h1{font-size:clamp(28px,4.4vw,40px);line-height:1.08;letter-spacing:-.025em;margin:6px 0 10px;font-weight:700}
h2{font-size:21px;line-height:1.2;letter-spacing:-.01em;margin:0 0 10px;font-weight:700}h3{font-size:17px;margin:0 0 6px}
p{margin:0 0 12px}.muted{color:var(--muted)}.small{font-size:14px}.lead{font-size:18px;color:var(--ink2);max-width:60ch}
.money{font-weight:700;letter-spacing:-.03em;font-size:clamp(40px,8vw,64px);line-height:1}
/* Superficies */
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--r-lg);padding:22px;margin:16px 0;box-shadow:var(--shadow)}
.card.flat{box-shadow:none}.card.tight{padding:16px}
.panel-ink{background:var(--ink);color:#EAF4EF;border-color:var(--ink)}.panel-ink .muted{color:#A9C4B8}
.note{border-radius:var(--r);padding:12px 14px;font-size:15px;margin:10px 0;text-align:left;background:#F3F6F4}
.note.ok{background:var(--okbg);color:var(--ink)}.note.wait{background:var(--waitbg)}.note.ghost{background:var(--ghostbg);color:#6E1A12}.note.info{background:var(--infobg)}
/* Botones */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;background:var(--ink);color:#fff;border:0;border-radius:999px;padding:13px 22px;font:inherit;font-size:16px;font-weight:600;cursor:pointer;text-decoration:none;transition:transform .12s ease,background .15s ease}
.btn:hover{background:var(--ink2);color:#fff}.btn:active{transform:scale(.97)}.btn:disabled{opacity:.45;cursor:not-allowed;transform:none}
.btn.go{background:var(--ok);color:var(--ink)}.btn.go:hover{background:#0FA35E}
.btn.wa{background:#25D366;color:#0B3D22}.btn.wa:hover{background:#1FBE5B}
.btn.alt{background:#fff;color:var(--ink);border:1.5px solid var(--line)}.btn.alt:hover{border-color:var(--ink);background:#fff}
.btn.sm{padding:8px 14px;font-size:14px}.btn.lg{padding:17px 28px;font-size:18px}.btn.block{width:100%}
.btn.danger{background:#fff;color:var(--ghost);border:1.5px solid #F2C3BD}
/* Formularios */
input,select,textarea{width:100%;padding:13px 14px;border:1.5px solid var(--line);border-radius:var(--r);font:inherit;font-size:16px;margin:6px 0 16px;background:#fff;color:var(--ink);transition:border-color .15s}
input:focus,select:focus,textarea:focus{outline:none;border-color:var(--ink);box-shadow:0 0 0 4px rgba(18,183,106,.18)}
label{font-weight:600;font-size:15px;display:block}.hint{font-size:14px;color:var(--muted);margin:-10px 0 16px}
.row{display:flex;gap:14px;flex-wrap:wrap}.row>*{flex:1;min-width:180px}
.amount-field{position:relative}.amount-field span{position:absolute;left:18px;top:50%;transform:translateY(-58%);font-size:34px;font-weight:700;color:var(--muted)}
.amount-field input{font-size:40px;font-weight:700;letter-spacing:-.03em;padding:14px 18px 14px 46px}
.seg{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:6px 0 16px}.seg label{font-weight:500}
.seg input{position:absolute;opacity:0;pointer-events:none}.seg span{display:block;border:1.5px solid var(--line);border-radius:var(--r);padding:12px 14px;cursor:pointer;background:#fff;height:100%}
.seg span b{display:block}.seg span small{color:var(--muted);font-size:13px}
.seg input:checked+span{border-color:var(--ink);box-shadow:inset 0 0 0 1px var(--ink);background:#F7FBF9}.seg input:focus-visible+span{outline:3px solid var(--wait)}
/* Tienda y tablas */
.prod{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:14px 0;border-bottom:1px solid var(--line)}
.prod:last-child{border-bottom:0}.qty{display:flex;align-items:center;gap:10px}.qty span{min-width:18px;text-align:center;font-weight:700}
.qty button{width:40px;height:40px;border-radius:50%;border:1.5px solid var(--line);background:#fff;font-size:20px;cursor:pointer;color:var(--ink)}.qty button:hover{border-color:var(--ink)}
.total{display:flex;justify-content:space-between;font-size:22px;font-weight:700;margin-top:12px}
.badge{display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:999px;font-size:13px;font-weight:600;background:#EDF1EF;color:var(--ink2);vertical-align:middle}
.PAID,.ACTIVE,.DELIVERED,.OK,.MOSTRADOR{background:var(--okbg);color:var(--ok2)}.PENDING,.PARTIAL,.NEW,.EXTRA,.DUPLICADO{background:var(--waitbg);color:#8A5A00}
.FAILED,.EXPIRED,.ERROR,.SIN_PEDIDO{background:var(--ghostbg);color:#A3281C}.PROCESSING,.PREPARING,.READY{background:var(--infobg);color:var(--info)}
.qr{text-align:center}.qr img,.qrimg{width:260px;max-width:100%;padding:12px;background:#fff;border-radius:18px;border:1.5px solid var(--line)}
.stat{font-size:34px;font-weight:700;letter-spacing:-.03em;line-height:1.1}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px}
.grid>.card{margin:0}
table{width:100%;border-collapse:collapse;font-size:15px}td,th{padding:11px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:middle}th{font-size:13px;color:var(--muted);font-weight:600}
tr:last-child td{border-bottom:0}
.demo{background:var(--waitbg);border:1.5px dashed #E2A626;padding:12px 14px;border-radius:var(--r);font-size:15px}
.alert{background:var(--ghostbg);border:1.5px solid #F2C3BD;padding:12px 14px;border-radius:var(--r);font-size:15px;color:#6E1A12}
.err{color:var(--ghost);font-weight:600}.ok{color:var(--ok2);font-weight:700}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.88em}
code.box{display:block;background:#F3F6F4;padding:12px;border-radius:var(--r-sm);word-break:break-all;margin:6px 0 14px}
details summary{cursor:pointer;font-weight:600}form.inline{display:inline;margin:0}
.steps{counter-reset:s;list-style:none;padding:0;margin:0}.steps li{counter-increment:s;margin:12px 0;padding-left:44px;position:relative}
.steps li:before{content:counter(s);position:absolute;left:0;top:-3px;width:30px;height:30px;border-radius:50%;background:var(--ink);color:#fff;display:grid;place-items:center;font-weight:700;font-size:14px}
.section-title{margin:34px 0 4px}
/* Portada */
.hero{display:grid;grid-template-columns:1.1fr .9fr;gap:40px;align-items:center;padding:34px 0 10px}
.hero h1{font-size:clamp(36px,6vw,62px);letter-spacing:-.035em;line-height:1}
.hero .ctas{display:flex;flex-wrap:wrap;gap:10px;margin-top:22px}
.vs{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:10px}
.vs .card{margin:0}.vs .bad{border-color:#F2C3BD}.vs .good{border-color:#A6E3C4}
.facts{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:16px}.facts .card{margin:0}
.facts .stat{font-size:42px}
.video-wrap{scroll-margin-top:70px}.video-wrap video{display:block;width:100%;height:auto;aspect-ratio:16/9;border-radius:var(--r-lg);background:var(--ink);box-shadow:var(--shadow);margin-top:12px}
/* Teléfono animado: espera -> sello verificado (un solo momento orquestado) */
.phone{width:280px;max-width:100%;margin:0 auto;aspect-ratio:9/17.5;border-radius:40px;background:var(--ink);padding:12px;box-shadow:0 30px 60px -30px rgba(15,42,34,.7);position:relative}
.screen{position:relative;height:100%;border-radius:30px;overflow:hidden;background:#13362C;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px}
.screen .amt{font-size:44px;font-weight:700;letter-spacing:-.03em}.screen .lbl{font-size:14px;color:#A9C4B8}
.screen .st{margin-top:18px;font-weight:700;font-size:17px}
.loop .s-wait{animation:fadeout 6s infinite}.loop .s-ok{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--ok);color:var(--ink);opacity:0;animation:fadein 6s infinite}
@keyframes fadeout{0%,45%{opacity:1}52%,95%{opacity:0}100%{opacity:1}}
@keyframes fadein{0%,48%{opacity:0;transform:scale(1.04)}55%,92%{opacity:1;transform:scale(1)}100%{opacity:0}}
.radar{width:120px;height:120px;border-radius:50%;position:relative;display:grid;place-items:center;margin:0 auto}
.radar:before,.radar:after{content:"";position:absolute;inset:0;border-radius:50%;border:2px solid var(--wait);animation:ping 2s ease-out infinite}
.radar:after{animation-delay:1s}.radar b{width:64px;height:64px;border-radius:50%;background:var(--wait);color:var(--ink);display:grid;place-items:center;font-size:30px}
@keyframes ping{0%{transform:scale(.55);opacity:.9}100%{transform:scale(1.25);opacity:0}}
.seal{width:132px;height:132px;border-radius:50%;background:var(--ink);color:var(--ok);display:grid;place-items:center;margin:0 auto;box-shadow:0 0 0 10px rgba(15,42,34,.12)}
.seal svg{width:64px;height:64px}
/* Pantalla del vendedor */
.state{border-radius:28px;padding:34px 22px 30px;text-align:center;margin:8px 0 16px;color:#fff;transition:background .5s ease}
.state h1{color:inherit;margin:18px 0 6px;font-size:clamp(30px,6vw,44px)}.state p{margin:0 auto;max-width:34ch;font-size:17px;opacity:.92}
.state.wait{background:var(--ink)}.state.paid{background:var(--ok);color:var(--ink)}.state.partial{background:#7A5200}.state.dead{background:#7E1F16}
.state .money{margin-top:14px;font-size:clamp(38px,9vw,56px)}
.state.paid .seal{animation:stamp .6s cubic-bezier(.2,1.4,.4,1) both}
.state.paid .seal path{stroke-dasharray:60;animation:draw .5s .35s ease both}
@keyframes stamp{0%{transform:scale(2.2) rotate(-12deg);opacity:0}100%{transform:none;opacity:1}}
@keyframes draw{from{stroke-dashoffset:60}to{stroke-dashoffset:0}}
.share{display:grid;gap:10px;max-width:380px;margin:0 auto}
.pin{font-size:48px;font-weight:700;letter-spacing:.3em;margin:6px 0}
.pin-input{font-size:30px;text-align:center;letter-spacing:.4em;font-weight:700}
.timeline{list-style:none;padding:0;margin:14px 0 0;display:flex;justify-content:space-between;gap:6px;font-size:13px;color:#A9C4B8}
.timeline li{flex:1;text-align:center;position:relative;padding-top:18px}.timeline li:before{content:"";position:absolute;top:3px;left:50%;width:10px;height:10px;margin-left:-5px;border-radius:50%;background:#3C6457}
.timeline li.on{color:#fff}.timeline li.on:before{background:var(--ok)}
.state.paid .timeline{color:var(--ink2)}.state.paid .timeline li:before{background:var(--ink)}
/* Recorrido del jurado */
.tour{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.tour .card{margin:0;display:flex;flex-direction:column}.tour .card .btn{margin-top:auto;align-self:flex-start}
.feature{border-left:4px solid var(--ok)}
@media (max-width:760px){.hero,.vs,.facts,.tour{grid-template-columns:1fr}.hero{gap:24px;padding-top:16px}.phone{width:230px}.wrap{padding:16px}header.top .wrap{padding:10px 16px}.card{padding:18px}}
@media (prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important}.loop .s-ok{opacity:1;position:static}.loop .s-wait{display:none}}
@media print{header.top,.noprint,.demo,.mockbar,footer.foot{display:none!important}body{background:#fff}.card{border:0;box-shadow:none}}
`;

const SEAL = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const csrfField = (csrf) => (csrf ? `<input type="hidden" name="_csrf" value="${h(csrf)}">` : '');

const localTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);
  return d.toLocaleString('es-MX', { timeZone: 'America/Mexico_City', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

const STATUS_ES = { PENDING: 'Pendiente', PARTIAL: 'Pago parcial', PAID: 'Pagado', EXPIRED: 'Vencido', FAILED: 'Falló' };
const FULFILL_ES = { NEW: 'Nuevo', PREPARING: 'Preparando', READY: 'Listo', DELIVERED: 'Entregado' };

export function layout(title, body, { scripts = [], nav = '' } = {}) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><meta name="theme-color" content="#0F2A22"><title>${h(title)} · CobroVerificado</title>
<link rel="preload" href="/static/fonts/bricolage.woff2" as="font" type="font/woff2" crossorigin><style>${css}</style></head><body>
<header class="top"><div class="wrap"><a class="logo" href="/"><i>✓</i><b>Cobro<span>Verificado</span></b></a><nav>${nav || '<a href="/demo">Demo</a><a href="/entrar">Entrar</a>'}</nav></div></header>
${isMock() ? '<div class="mockbar noprint"><b>Modo demo:</b> los cobros son simulados porque este servidor no tiene API key de Pey.</div>' : ''}
<main class="wrap">${body}</main>
<footer class="foot noprint">Pagos procesados con CoDi® vía Pey · El dinero va directo a la cuenta del vendedor · <a href="/privacidad">Aviso de privacidad</a></footer>
${scripts.map((s) => `<script src="/static/${s}" defer></script>`).join('')}</body></html>`;
}

const codiGuide = `<details class="card"><summary>¿Primera vez pagando con CoDi?</summary>
<ol class="steps"><li>Abre la app de tu banco (BBVA, Banorte, Santander, Banamex, etc.).</li>
<li>Busca la opción <b>CoDi</b> o <b>Cobrar/Pagar con QR</b>. En algunas apps está dentro de "Transferir".</li>
<li>Escanea el código o abre la notificación de cobro y autoriza con tu NIP o huella.</li>
<li>Listo: el pago llega en segundos y aquí verás la confirmación.</li></ol>
<p class="muted small">No necesitas tarjeta ni dar tus datos bancarios: el pago sale de tu cuenta y tu banco lo autoriza.</p></details>`;

export function homePage(onb = {}) {
  return layout('Adiós al depósito fantasma', `
<section class="hero">
 <div>
  <h1>Entrega cuando llegó el dinero, no cuando llegó la captura.</h1>
  <p class="lead">Si vendes por WhatsApp, Facebook o Marketplace, un comprobante falso te puede costar el producto. Con CobroVerificado mandas un cobro CoDi y tu pantalla se pone verde solo cuando Pey confirma que el pago entró a tu cuenta.</p>
  <div class="ctas"><a class="btn go lg" href="/demo">Probar la demo</a><a class="btn alt lg" href="#video">Ver video de 1 minuto</a>
  ${onb.wa ? `<a class="btn wa" href="${h(onb.wa)}">Alta por WhatsApp</a>` : ''}</div>
  <p class="small muted" style="margin-top:14px">Sin terminal, sin comisión de tarjeta y sin porcentaje sobre tus ventas. El dinero va directo a tu CLABE. <a href="/alta">Dar de alta mi negocio</a></p>
 </div>
 <div class="phone" aria-label="Animación: la pantalla del vendedor pasa de esperando pago a pago verificado"><div class="screen loop">
  <div class="s-wait"><div class="radar"><b>⏳</b></div><div class="amt" style="margin-top:20px">$3,000</div><div class="lbl">Bicicleta rodada 26</div><div class="st">Esperando pago</div><div class="lbl">No entregues con una captura</div></div>
  <div class="s-ok"><div class="seal">${SEAL}</div><div class="amt" style="margin-top:20px">$3,000</div><div class="lbl" style="color:var(--ink2)">Pey confirmó el depósito</div><div class="st">Pago verificado</div><div class="lbl" style="color:var(--ink2)">Ya puedes entregar</div></div>
 </div></div>
</section>
<section class="video-wrap" id="video">
 <h2 class="section-title">Míralo funcionar en un minuto</h2>
 <p class="muted">Pantallas reales de la plataforma: el vendedor crea el cobro, el comprador paga con CoDi y Pey confirma el pago.</p>
 <video controls playsinline preload="metadata" poster="/static/video/demo-poster.jpg" width="1280" height="720">
  <source src="/static/video/demo.mp4" type="video/mp4">
  <source src="/static/video/demo.webm" type="video/webm">
  Tu navegador no puede reproducir este video. <a href="/demo">Prueba la demo en vivo</a>.
 </video>
</section>
<h2 class="section-title">Lo que cambia en la venta</h2>
<div class="vs">
 <div class="card bad"><h3>Hoy</h3><p class="muted">"Ya te transferí 😉" y una captura. Tú decides a ojo si entregas, o pierdes tiempo revisando la app del banco. La Policía Cibernética de la CDMX lo llama fraude del depósito fantasma.</p></div>
 <div class="card good"><h3>Con CobroVerificado</h3><p class="muted">El comprador paga un cobro CoDi desde su banco. Pey nos avisa con un webhook firmado y tu pantalla cambia a verde. Ninguna captura, por buena que sea, la pone en verde.</p></div>
</div>
<div class="facts">
 <div class="card"><div class="stat">54 %</div><p class="muted small">de quienes compran por redes en México prefiere pagar con transferencia.</p></div>
 <div class="card"><div class="stat">$0</div><p class="muted small">de comisión por venta con CoDi. Un link con tarjeta de $3,000 cuesta cerca de $126.</p></div>
 <div class="card"><div class="stat">4 dígitos</div><p class="muted small">El comprador recibe un código de entrega: también queda protegido.</p></div>
</div>
<h2 class="section-title">Cómo funciona</h2>
<div class="card"><ol class="steps">
 <li><b>Escribe el monto y qué vendes.</b> Se crea un cobro CoDi a tu nombre con la API de Pey.</li>
 <li><b>Mándalo por WhatsApp o Facebook</b> con un botón, o muestra el QR si está contigo.</li>
 <li><b>El comprador paga desde la app de su banco.</b> Si abrió el link en su celular, le llega el cobro directo.</li>
 <li><b>Tu pantalla se pone verde, vibra y suena.</b> Ahora sí: entrega y captura su código.</li>
</ol></div>`, { nav: '<a href="/demo">Demo</a><a href="/entrar">Entrar</a>' });
}

export function signupPage({ error, values = {} } = {}) {
  return layout('Alta de negocio', `
<div class="card"><h1>Alta de negocio</h1>
${error ? `<p class="err">${h(error)}</p>` : ''}
<form method="post" action="/alta">
 <label>Nombre del negocio</label><input name="name" required minlength="3" maxlength="80" value="${h(values.name)}" placeholder="Tacos Don Luis">
 <label>Titular de la cuenta</label><input name="ownerName" required maxlength="120" value="${h(values.ownerName)}" placeholder="Nombre como aparece en el banco">
 <div class="row">
  <div><label>CLABE (18 dígitos)</label><input name="clabe" required inputmode="numeric" maxlength="22" value="${h(values.clabe)}" placeholder="${config.pey.testClabe}"></div>
  <div><label>Tipo</label><select name="entity"><option value="PERSON">Persona física</option><option value="BUSINESS" ${values.entity === 'BUSINESS' ? 'selected' : ''}>Empresa</option></select></div>
 </div>
 <label>RFC (opcional, ayuda a verificar tu tienda)</label><input name="taxId" maxlength="13" value="${h(values.taxId)}">
 <label>Productos (opcional, como lo dirías)</label>
 <textarea name="catalog" rows="4" placeholder="Tacos de pastor a $25&#10;Gringa $60&#10;Agua de horchata 20">${h(values.catalog)}</textarea>
 <label class="small" style="font-weight:400"><input type="checkbox" name="accept" value="1" required style="width:auto;margin-right:6px">Acepto el <a href="/privacidad" target="_blank">aviso de privacidad</a> y declaro que la cuenta es mía o de mi negocio.</label>
 <p><button class="btn">Crear mi tienda</button></p>
 <p class="muted small">Para pruebas puedes usar la CLABE de prueba de Pey: ${config.pey.testClabe} (se activa al instante; los pagos no se devuelven).</p>
</form></div>`);
}

export function loginPage({ step = 'slug', slug = '', error, notice, demoCode } = {}) {
  const body = step === 'slug'
    ? `<form method="post" action="/entrar"><label>Nombre de tu tienda (como aparece en tu link)</label>
       <input name="slug" required value="${h(slug)}" placeholder="casa-don-luis"><button class="btn">Enviarme un código</button></form>
       <p class="muted small">Te mandamos un código de 6 dígitos a tu chat de Telegram. También puedes escribir <b>/panel</b> en el bot para recibir un link de acceso directo.</p>`
    : `<form method="post" action="/entrar/codigo"><input type="hidden" name="slug" value="${h(slug)}">
       <label>Código de 6 dígitos</label><input name="code" required inputmode="numeric" maxlength="6" autocomplete="one-time-code" autofocus>
       <button class="btn">Entrar</button> <a class="btn alt" href="/entrar">Cambiar tienda</a></form>
       ${demoCode ? `<p class="demo">Modo demo sin bot de Telegram: tu código es <b>${h(demoCode)}</b></p>` : ''}`;
  return layout('Entrar', `<div class="card"><h1>Entrar a mi panel</h1>
${error ? `<p class="err">${h(error)}</p>` : ''}${notice ? `<p class="ok">${h(notice)}</p>` : ''}${body}</div>`);
}

export function storePage(merchant, products, { blocked, chat = {} } = {}) {
  const list = products.map((p) => `
  <div class="prod" data-id="${p.id}" data-price="${p.price}">
    <div><b>${h(p.name)}</b><div class="muted">${money(p.price)}${p.description ? ` · ${h(p.description)}` : ''}</div></div>
    <div class="qty"><button type="button" data-d="-1" aria-label="Quitar">−</button><span>0</span><button type="button" data-d="1" aria-label="Agregar">+</button></div>
  </div>`).join('');
  return layout(merchant.name, `
<h1>${h(merchant.name)} ${merchant.verified ? '<span class="badge ACTIVE" title="Tienda verificada">✔ Verificada</span>' : ''}</h1>
<p class="muted">Paga con CoDi desde la app de tu banco.${chat.wa ? ` · <a href="${h(chat.wa)}">💬 Pedir por WhatsApp</a>` : ''}</p>
${blocked ? `<p class="demo">${h(blocked)}</p>` : ''}
<div class="card" id="store" data-slug="${h(merchant.slug)}">${list || '<p class="muted">Aún no hay productos.</p>'}
 <div class="total"><span>Total</span><span id="total">$0.00</span></div></div>
<div class="card">
 <label for="method">¿Cómo quieres pagar?</label>
 <select id="method"><option value="QR">Mostrar QR CoDi para escanear</option><option value="PN">Mandar cobro a mi celular (CoDi)</option></select>
 <div id="phoneBox" hidden><label for="phone">Celular (10 dígitos, el ligado a tu app bancaria)</label><input id="phone" inputmode="numeric" maxlength="10" autocomplete="tel-national"></div>
 <button class="btn" id="pay" ${blocked ? 'disabled' : ''}>Pagar</button> <span id="msg" class="err" role="alert"></span>
</div>
${codiGuide}
<p class="muted small" style="text-align:center"><a href="/t/${h(merchant.slug)}/reportar">¿Algo raro con esta tienda? Repórtala</a></p>`, { scripts: ['store.js'] });
}

export function payPage(order, merchant, { simulate = isMock(), tickets = [], event = null, isBuyer = false, claimedElsewhere = false, rep = null } = {}) {
  const isProtected = ['CHARGE', 'ORDER'].includes(order.kind) && !order.event_id;
  const items = JSON.parse(order.items_json || '[]');
  const lines = items.map((l) => `<tr><td>${l.qty} × ${h(l.name)}</td><td style="text-align:right">${money(l.subtotal)}</td></tr>`).join('');
  const isStatic = order.kind === 'STATIC';
  const remaining = Math.max(0, order.total - order.amount_paid);
  const verifiedBadge = rep ? (rep.verified ? '<span class="badge ACTIVE">✔ Verificado</span>' : '<span class="badge">Vendedor nuevo</span>') : (merchant.verified ? '<span class="badge ACTIVE">✔ Verificado</span>' : '');
  return layout(`Pago ${merchant.name}`, `
<div class="narrow" id="order" data-code="${h(order.code)}" data-status="${h(order.status)}" data-expires="${h(order.expires_at || '')}" data-static="${isStatic ? 1 : 0}" data-ticket="${event || isProtected ? 1 : 0}">
 <section class="state wait" style="padding:26px 22px">
  <p style="opacity:.8">Pagas a</p>
  <h1 style="margin:2px 0 4px">${h(merchant.name)}</h1>
  <div>${verifiedBadge}</div>
  ${isStatic ? '<p style="margin-top:14px">Escribe el monto en tu app al pagar.</p>' : `<div class="money">${money(order.total)}</div>`}
  <p style="margin-top:6px">${h(order.concept)}</p>
 </section>
 <div id="pending" ${['PAID', 'EXPIRED'].includes(order.status) ? 'hidden' : ''}>
  ${isProtected && claimedElsewhere ? '<p class="note ghost">⚠️ Este cobro ya se abrió como comprador en otro dispositivo. Si no fuiste tú, no pagues y avisa al vendedor.</p>' : ''}
  <div class="card qr">
  ${order.method === 'PN'
    ? `<h2>Revisa la app de tu banco</h2><p>Te enviamos un cobro CoDi al celular <b>••••${h(order.customer_phone_last4 || '')}</b>. Ábrelo y autorízalo.</p>`
    : `<h2>Escanéalo con la app de tu banco</h2><img alt="Código QR CoDi para pagar" src="${order.qr_image}">
       ${isStatic ? '' : `<div id="pushBox" class="note info">
        <b>¿Abriste este link en tu celular?</b> No puedes escanear tu propia pantalla: te mandamos el cobro directo a tu app bancaria.
        <div class="row" style="margin-top:10px;gap:8px"><input id="pushPhone" inputmode="numeric" maxlength="10" placeholder="Tu celular a 10 dígitos" aria-label="Tu celular a 10 dígitos" style="margin:0"><button class="btn sm" id="pushBtn" type="button" style="flex:0">Recibir cobro</button></div>
        <span id="pushMsg" class="small"></span>
        <div class="small" style="margin-top:8px">O <a href="/p/${h(order.code)}/qr.png" download="cobro-codi.png">descarga el QR</a> si tu app lo lee desde la galería.</div></div>`}`}
  <p id="partial" class="note wait" ${order.status === 'PARTIAL' ? '' : 'hidden'}>Recibimos ${money(order.amount_paid)}. Faltan <b id="remaining">${money(remaining)}</b>.</p>
  ${isStatic ? '' : `<div style="display:flex;align-items:center;justify-content:center;gap:10px;margin-top:14px"><span class="badge PENDING">Esperando confirmación de Pey</span><span id="timer" class="small muted"></span></div>
  <p style="margin-top:14px"><button class="btn alt" id="check" type="button">Ya pagué</button> ${simulate ? '<button class="btn alt" id="sim" type="button">Simular webhook de pago (demo)</button>' : ''}</p>
  <span id="checkMsg" class="muted small"></span>`}
  ${isStatic && simulate ? '<p><button class="btn alt" id="sim" type="button">Simular webhook de pago (demo)</button></p>' : ''}
  </div>
  <div class="note"><b>🔎 Antes de autorizar, verifica en tu app:</b><br>
   Beneficiario: <b>${h(merchant.owner_name)}</b>${order.num_ref ? `<br>Referencia: <b>${h(order.num_ref)}</b>` : ''}<br>Concepto: <b>${h(order.concept)}</b>${isStatic ? '' : `<br>Monto: <b>${money(order.total - order.amount_paid)}</b>`}<br>
   <span class="muted">Si el nombre no coincide, no pagues.</span></div>
  ${isProtected && rep ? `<div class="note ok">🛡️ <b>Tu protección como comprador</b><br>
   ${rep.sales} ventas verificadas · ${rep.delivered} entregas confirmadas · ${rep.open_disputes} reclamos abiertos.<br>
   ${order.balance_amount > 0 ? 'En el pago final recibirás' : 'Al pagar recibirás'} un <b>código de entrega</b>: dáselo al vendedor solo cuando tengas tu producto. Si no te entrega, puedes reclamar aquí durante 15 días y queda registrado.</div>` : ''}
  ${order.balance_amount > 0 ? `<p class="note wait">💰 <b>Esto es solo el anticipo.</b> El resto (<b>${money(order.balance_amount)}</b>) lo pagas al recibir tu producto, con otro cobro verificado.</p>` : ''}
  ${order.parent_code ? '<p class="note ok">📦 <b>Pago final contra entrega.</b> Revisa tu producto antes de autorizar.</p>' : ''}
  ${event ? '<p class="note info">🎟️ Tu boleto se emite <b>en cuanto Pey confirme el pago</b>. No cierres esta página.</p>' : ''}
  ${isStatic ? '' : codiHelp(order)}
 </div>
 <div id="paid" ${order.status === 'PAID' ? '' : 'hidden'}>
  <section class="state paid"><div class="seal">${SEAL}</div><h1>¡Pago recibido!</h1><p>Pey confirmó tu pago. Comprobante #${h(order.code)}</p><p class="small" id="paidAt" style="margin-top:6px">${h(localTime(order.paid_at))}</p></section>
  ${isProtected && order.status === 'PAID' ? buyerProtectionBox(order, merchant, isBuyer) : ''}
  ${tickets.length ? `<div class="card qr"><h2>🎟️ ${tickets.length === 1 ? 'Tu boleto' : 'Tus boletos'} para ${h(event.title)}</h2>
   <p class="muted small">Muestra el QR en la entrada. Cada boleto sirve una sola vez.</p>
   ${tickets.map((t) => `<div style="margin:16px 0"><img alt="QR del boleto ${t.seq}" src="${t.qr}" style="width:220px"><br>
     <b>${h(t.holder_name)}</b> · boleto ${t.seq} de ${tickets.length}<br><a href="/boleto/${h(t.token)}">Abrir boleto</a></div>`).join('')}</div>` : ''}
  ${order.kind === 'ORDER' ? `<p class="note">Estado del pedido: <span class="badge ${h(order.fulfillment)}" id="fulfillment">${h(FULFILL_ES[order.fulfillment])}</span></p>` : ''}
  <p class="muted small" style="text-align:center">Guarda o toma captura de esta pantalla.</p>
 </div>
 <div id="expired" class="card" style="text-align:center" ${order.status === 'EXPIRED' ? '' : 'hidden'}><h2>Este cobro venció</h2><p class="muted">No se recibió el pago a tiempo. Pide al vendedor un cobro nuevo.</p><a class="btn" href="/t/${h(merchant.slug)}">Ir a la tienda</a></div>
 ${lines ? `<div class="card tight"><table>${lines}<tr><td><b>Total</b></td><td style="text-align:right"><b>${money(order.total)}</b></td></tr></table></div>` : ''}
 ${order.status === 'PAID' || !isStatic ? '' : `<div id="guide">${codiGuide}</div>`}
</div>`, { scripts: ['pay.js'] });
}

const EVT_ES = { 'codi.qr.payment_received': 'Pago QR recibido', 'codi.pn.payment_received': 'Pago push recibido', 'payment_link.status_updated': 'Link actualizado' };
export function eventRows(events) {
  if (!events.length) return '<tr><td class="muted">Aún no llegan eventos. Genera un cobro y págalo.</td></tr>';
  return events.map((e) => {
    const r = e.result || {};
    const status = r.status || (r.duplicate ? 'DUPLICADO' : r.extra ? 'EXTRA' : r.kind === 'STATIC' ? 'MOSTRADOR' : r.ok === false ? 'SIN_PEDIDO' : 'OK');
    const label = { PAID: 'Pagado', PARTIAL: 'Parcial', FAILED: 'Fallido', DUPLICADO: 'Duplicado', EXTRA: 'Pago extra', MOSTRADOR: 'Mostrador', SIN_PEDIDO: 'Sin pedido', OK: 'OK' }[status] || status;
    return `<tr><td class="small">${h(localTime(e.received_at))}</td><td><code class="small">${h(e.type)}</code><br><span class="small muted">${h(EVT_ES[e.type] || '')}${e.simulated ? ' · simulado' : ' · firma verificada ✔'}</span></td>
     <td class="small">${e.order_code ? `#${h(e.order_code)}` : ''}</td><td><span class="badge ${h(status)}">${h(label)}</span></td></tr>`;
  }).join('');
}

function chatBox(merchant, canLink) {
  if (merchant.chat_id) {
    const canal = merchant.chat_id.startsWith('wa:') ? 'WhatsApp' : 'Telegram';
    return `<p class="muted small">✔ ${canal} vinculado: ahí recibes avisos de venta y tus códigos de acceso.</p>`;
  }
  if (!canLink.wa && !canLink.tg) return '<p class="alert">Configura WhatsApp (o Telegram) para recibir avisos de venta y poder volver a entrar a tu panel.</p>';
  return `<p class="alert">Vincula tu WhatsApp para recibir avisos de venta y poder volver a entrar a tu panel:<br>
   ${canLink.wa ? '<a class="btn sm" href="/panel/vincular/wa" target="_blank" rel="noopener">💬 Vincular WhatsApp</a> ' : ''}${canLink.tg ? '<a class="btn alt sm" href="/panel/vincular/tg" target="_blank" rel="noopener">Telegram</a>' : ''}</p>`;
}

export function panelPage(merchant, { products, orders, payments, summary, storeUrl, chat = {}, canLink = {}, links = [], flash, csrf, readOnly = false, events = [], shows = [] }) {
  const f = csrfField(csrf);
  const prodRows = products.map((p) => `<tr><td>${h(p.name)}</td>
   <td><form method="post" action="/panel/productos/${p.id}/precio" style="display:flex;gap:6px;align-items:center;margin:0">${f}
     <input name="price" type="number" step="0.01" min="1" value="${p.price}" style="margin:0;max-width:110px"><button class="btn alt sm">Guardar</button></form></td>
   <td><form method="post" action="/panel/productos/${p.id}/borrar" class="inline">${f}<button class="btn danger sm">Quitar</button></form></td></tr>`).join('');
  const next = { NEW: 'PREPARING', PREPARING: 'READY', READY: 'DELIVERED' };
  const orderRows = orders.map((o) => {
    const fulfillBtn = o.kind === 'ORDER' && o.status === 'PAID' && next[o.fulfillment]
      ? `<form method="post" action="/panel/pedidos/${h(o.code)}/estado" class="inline">${f}<input type="hidden" name="state" value="${next[o.fulfillment]}"><button class="btn alt sm">→ ${FULFILL_ES[next[o.fulfillment]]}</button></form>` : '';
    const items = JSON.parse(o.items_json || '[]');
    const detail = items.length ? items.map((l) => `${l.qty}× ${h(l.name)}`).join(', ') : h(o.concept);
    return `<tr><td>${h(localTime(o.created_at))}</td><td>${detail}</td><td>${money(o.total)}</td><td class="small">${h(o.channel)}</td>
     <td><span class="badge ${h(o.status)}">${STATUS_ES[o.status] || h(o.status)}</span>${o.kind === 'ORDER' && o.status === 'PAID' ? ` <span class="badge ${h(o.fulfillment)}">${FULFILL_ES[o.fulfillment]}</span>` : ''}</td><td>${fulfillBtn}</td></tr>`;
  }).join('');
  const extras = payments.filter((p) => p.extra);
  return layout(`Panel ${merchant.name}`, `
<h1>${h(merchant.name)} ${merchant.verified ? '<span class="badge ACTIVE">✔ Verificada</span>' : '<span class="badge">Tienda nueva</span>'}</h1>
<p>CoDi: <span class="badge ${h(merchant.codi_status)}">${h(merchant.codi_status)}</span> · CLABE ••••${h(merchant.clabe_last4)}
 ${merchant.codi_status !== 'ACTIVE' ? `<form method="post" action="/panel/estado" class="inline">${f}<button class="btn alt sm">Revisar activación</button></form>` : ''}
 · <form method="post" action="/panel/abierto" class="inline">${f}<input type="hidden" name="open" value="${merchant.is_open ? 0 : 1}">
   <button class="btn ${merchant.is_open ? 'alt' : ''} sm">${merchant.is_open ? '🟢 Abierto · cerrar' : '🔴 Cerrado · abrir'}</button></form></p>
${readOnly ? '<p class="demo">👀 Demo pública: puedes generar cobros y mover pedidos; la configuración de la tienda está protegida.</p>' : ''}
${merchant.suspended ? '<p class="alert">Tu tienda está suspendida por reportes de clientes. Escríbenos para revisarla.</p>' : ''}
${merchant.codi_status !== 'ACTIVE' ? '<p class="demo">Banxico está activando tu cuenta para CoDi (suele tardar unos 5 días hábiles). Mientras tanto arma tu catálogo: en cuanto se active podrás cobrar.</p>' : ''}
${flash ? `<p class="ok" role="status">${h(flash)}</p>` : ''}
${extras.length ? `<p class="alert">⚠️ Recibiste ${extras.length} pago(s) extra sobre pedidos ya pagados (posible doble pago). Revisa “Pagos recibidos” y devuelve el excedente al cliente.</p>` : ''}
${readOnly ? '' : chatBox(merchant, canLink)}
<div class="grid">
 <div class="card"><div class="muted">Cobrado hoy</div><div class="stat">${money(summary.todayTotal)}</div><div class="muted">${summary.todayCount} pagos</div></div>
 <div class="card"><div class="muted">Total cobrado</div><div class="stat">${money(summary.allTotal)}</div><div class="muted">${summary.allCount} pagos</div></div>
 <div class="card"><div class="muted">Por entregar</div><div class="stat">${summary.toDeliver}</div><div class="muted">${summary.pending} cobros pendientes</div></div>
</div>
<div class="card" id="events" data-last="${h(events[0]?.webhook_id || '')}"><h2>📡 Webhooks de Pey en vivo</h2>
 <p class="muted small">Cada pago que confirma Pey llega aquí firmado (Standard Webhooks) y marca el pedido como pagado sin intervención humana.</p>
 <table id="eventsTable">${eventRows(events)}</table></div>
<div class="card"><h2>🎟️ Eventos</h2>
 <p class="muted small">Vende boletos con CoDi: el boleto (con su QR) se emite solo cuando Pey confirma el pago, y en la puerta se valida una sola vez.</p>
 <table>${shows.map((e) => `<tr><td><b>${h(e.title)}</b><br><span class="small muted">${h(e.venue || '')}${e.starts_at ? ` · ${h(localTime(e.starts_at))}` : ''}</span><br>
   <a class="small" href="/e/${h(e.code)}" target="_blank">Página de venta</a> · <a class="small" href="/puerta/${h(e.door_token)}" target="_blank">Escáner de puerta</a></td>
   <td>${money(e.price)}</td><td class="small">Vendidos <b>${e.stats.sold}</b>/${e.stats.capacity}<br>Apartados ${e.stats.held}<br>Entraron <b>${e.stats.used}</b></td>
   <td>${readOnly ? '' : `<form method="post" action="/panel/eventos/${e.id}/borrar" class="inline">${f}<button class="btn danger sm">Cerrar</button></form>`}</td></tr>`).join('') || '<tr><td class="muted">Aún no tienes eventos</td></tr>'}</table>
 ${readOnly ? '' : `<form method="post" action="/panel/eventos" style="margin-top:10px">${f}
  <div class="row"><div><label>Evento</label><input name="title" maxlength="60" required placeholder="Posada Tech CDMX"></div>
   <div><label>Lugar</label><input name="venue" maxlength="80" placeholder="Roma Norte, CDMX"></div></div>
  <div class="row"><div><label>Fecha y hora</label><input name="startsAt" type="datetime-local"></div>
   <div><label>Precio</label><input name="price" type="number" step="0.01" min="1" required></div>
   <div><label>Cupo</label><input name="capacity" type="number" min="1" required value="100"></div></div>
  <button class="btn">Crear evento</button></form>`}
 <p class="muted small">El link del escáner es secreto: compártelo solo con quien esté en la puerta.</p></div>
<div class="card"><h2>Comparte tu tienda</h2>
 <label>Link de tu tienda</label><code class="box">${h(storeUrl)}</code>
 ${chat.wa ? `<label>Pedidos por WhatsApp (tu bot vendedor)</label><code class="box">${h(chat.wa)}</code>` : ''}
 ${chat.tg ? `<label>Pedidos por Telegram</label><code class="box">${h(chat.tg)}</code>` : ''}
 <p><a class="btn alt" href="/panel/qr-mostrador" target="_blank">🖨️ QR de mostrador para imprimir</a></p>
</div>
<div class="card"><h2>Links de pago</h2>
 <p class="muted small">Un link fijo para cobrar lo mismo a muchas personas: anticipos de reserva, boletos, clases, cuotas. Cada quien recibe su propio QR y el pago se confirma solo.</p>
 <table>${links.map((l) => `<tr><td><b>${h(l.title)}</b><br><code class="small">${h(config.baseUrl)}/l/${h(l.code)}</code></td><td>${money(l.amount)}</td>
   <td class="small">${l.paid_count} pagos<br>${money(l.collected)}</td>
   <td><form method="post" action="/panel/links/${l.id}/borrar" class="inline">${f}<button class="btn danger sm">Desactivar</button></form></td></tr>`).join('') || '<tr><td class="muted">Aún no tienes links</td></tr>'}</table>
 <form method="post" action="/panel/links" class="row" style="margin-top:10px">${f}
  <div><label>Concepto</label><input name="title" maxlength="40" required placeholder="Anticipo de reserva"></div>
  <div><label>Monto</label><input name="amount" type="number" step="0.01" min="1" required></div>
  <div style="flex:0;align-self:end"><button class="btn">Crear link</button></div>
 </form></div>
<div class="card" style="text-align:center"><a class="btn" href="/panel/vender" style="font-size:18px">💸 Cobrar y mandar por WhatsApp/Facebook</a>
 <p class="muted small">Genera el cobro, compártelo y entrega cuando tu pantalla se ponga verde.</p></div>
<div class="card"><h2>Cobro rápido</h2>
 <form method="post" action="/panel/cobro" class="row">${f}
  <div><label>Monto</label><input name="amount" type="number" step="0.01" min="1" required></div>
  <div><label>Concepto</label><input name="concept" maxlength="40" placeholder="Consumo mesa 3"></div>
  <div style="flex:0;align-self:end"><button class="btn">Generar QR</button></div>
 </form></div>
<div class="card"><h2>Pedidos</h2><div style="overflow-x:auto"><table><tr><th>Fecha</th><th>Detalle</th><th>Monto</th><th>Canal</th><th>Estado</th><th></th></tr>${orderRows || '<tr><td colspan="6" class="muted">Aún no hay pedidos</td></tr>'}</table></div></div>
<div class="card"><h2>Pagos recibidos</h2><table><tr><th>Fecha</th><th>Concepto</th><th>Monto</th></tr>
 ${payments.map((p) => `<tr><td>${h(localTime(p.date_paid))}</td><td>${h(p.concept)}${p.extra ? ' <span class="badge FAILED">Pago extra</span>' : ''}${p.kind === 'STATIC' ? ' <span class="badge">Mostrador</span>' : ''}</td><td>${money(p.amount)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Aún no hay pagos</td></tr>'}</table></div>
<div class="card"><h2>Catálogo</h2><table>${prodRows || '<tr><td class="muted">Sin productos</td></tr>'}</table>
 <form method="post" action="/panel/productos/revisar" style="margin-top:12px">${f}
  <label>Agregar productos (escríbelos como quieras)</label>
  <textarea name="catalog" rows="3" placeholder="Torta de milanesa $55&#10;Refresco 25"></textarea>
  <button class="btn">Revisar con IA</button></form></div>
<form method="post" action="/salir" class="noprint">${f}<button class="btn alt sm">Cerrar sesión</button></form>
`, { scripts: ['panel.js'], nav: '<a href="/panel">Mi panel</a>' });
}

export function catalogConfirmPage(products, { csrf, raw }) {
  const f = csrfField(csrf);
  const rows = products.map((p, i) => `<tr><td><input name="name_${i}" value="${h(p.name)}" maxlength="80" style="margin:0"></td>
   <td><input name="price_${i}" type="number" step="0.01" min="1" value="${p.price}" style="margin:0;max-width:120px"></td>
   <td><label class="small" style="font-weight:400"><input type="checkbox" name="keep_${i}" value="1" checked style="width:auto"> incluir</label></td></tr>`).join('');
  return layout('Revisar catálogo', `<div class="card"><h1>Revisa antes de publicar</h1>
${products.length ? `<p class="muted">La IA entendió esto. Corrige nombres o precios y quita lo que no vaya.</p>
<form method="post" action="/panel/productos">${f}<input type="hidden" name="count" value="${products.length}">
<table><tr><th>Producto</th><th>Precio</th><th></th></tr>${rows}</table>
<p><button class="btn">Publicar productos</button> <a class="btn alt" href="/panel">Cancelar</a></p></form>`
    : `<p class="err">No encontré productos con precio en:</p><code class="box">${h(raw)}</code><p class="muted">Prueba así: "Torta $55, refresco 25".</p><a class="btn alt" href="/panel">Volver</a>`}
</div>`, { nav: '<a href="/panel">Mi panel</a>' });
}

export function demoPage(m, { links = [], shows = [], chat = {}, mock, simulation }) {
  const link = links[0];
  const ev = shows[0];
  return layout('Demo para el jurado', `
<section class="hero">
 <div>
  <h1>Prueba el cobro de principio a fin en dos minutos.</h1>
  <p class="lead">Generas un cobro CoDi con la API de Pey, lo pagas${simulation || mock ? ' (o simulas el webhook)' : ' desde tu app bancaria'} y ves la pantalla del vendedor pasar de esperar a verificado. Ninguna captura de transferencia la pone en verde.</p>
  <form method="post" action="/demo/panel" class="ctas"><input type="hidden" name="to" value="vender"><button class="btn go lg">Cobrar como vendedor</button></form>
  <p class="small muted" style="margin-top:14px">${mock ? 'Este servidor está en modo demo: los cobros son simulados.' : 'Este servidor usa la API real de Pey: los QR son cobros CoDi reales; prueba con $1.'}
  ${simulation || mock ? ' Si no quieres pagar, usa "Simular webhook de pago": recorre el mismo código que el webhook firmado de Pey, solo en esta tienda demo.' : ''}</p>
 </div>
 <div class="card panel-ink">
  <h2>Qué vas a ver</h2>
  <ol class="steps">
   <li>Se crea el cobro con <code>POST /codi/qr</code> y la pantalla dice <b>Esperando pago</b>.</li>
   <li>Lo mandas por WhatsApp y lo pagas desde tu app bancaria${simulation || mock ? ', o simulas el webhook' : ''}.</li>
   <li>Llega <code>codi.qr.payment_received</code> con firma verificada y aparece el <b>sello verde</b>.</li>
   <li>El comprador ve su código de entrega y el vendedor lo captura al entregar.</li>
  </ol>
 </div>
</section>
${ev ? `<h2 class="section-title">El mismo principio en la entrada de un evento</h2>
<p class="muted">El boleto solo existe cuando Pey confirma el pago, y en la puerta sirve una sola vez.</p>
<div class="tour">
 <div class="card"><h3>Compra un boleto</h3><p class="muted small">${h(ev.title)} por ${money(ev.price)}. El QR del boleto aparece al llegar el pago.</p><a class="btn" href="/e/${h(ev.code)}" target="_blank">Comprar boleto</a></div>
 <div class="card"><h3>Pásalo por la puerta</h3><p class="muted small">Abre el escáner en otro celular o pega el código. La primera vez entra; la segunda se rechaza.</p><a class="btn" href="/puerta/${h(ev.door_token)}" target="_blank">Abrir escáner</a></div>
 <div class="card"><h3>Mira al organizador</h3><p class="muted small">Ventas, boletos emitidos, entradas y los webhooks de Pey llegando en vivo.</p><form method="post" action="/demo/panel"><button class="btn">Abrir panel</button></form></div>
</div>` : ''}
<h2 class="section-title">También incluido</h2>
<div class="vs">
 <div class="card"><h3>Tienda con pedidos</h3><p class="muted small">El checkout marca el pedido como pagado cuando llega el webhook.</p><a class="btn alt" href="/t/${h(m.slug)}" target="_blank">Abrir tienda</a></div>
 <div class="card"><h3>Link de anticipo</h3><p class="muted small">Un link que muchas personas pueden pagar; cada una recibe su propio cobro.</p>${link ? `<a class="btn alt" href="/l/${h(link.code)}" target="_blank">${h(link.title)} · ${money(link.amount)}</a>` : '<span class="muted">Sin links</span>'}</div>
</div>
<p class="muted small" style="margin-top:22px">Código y documentación técnica en el repositorio del proyecto (README y docs/PUESTA-EN-MARCHA.md).</p>`);
}

function codiHelp(order) {
  return `<details class="note">
   <summary><b>¿Primera vez con CoDi?</b> Toma 30 segundos</summary>
   <ol style="margin:10px 0 0 18px;padding:0">
    <li>Abre la app de tu banco (BBVA, Banorte, Santander, Banamex, etc.) y busca <b>CoDi</b> o <b>Pagar con QR</b>. En algunas apps está dentro de "Transferir".</li>
    <li>Escanea el código (o ábrelo desde tu galería si lo descargaste). Si te llegó un cobro a tu celular, aparece como notificación en tu app.</li>
    <li>Confirma el beneficiario y el monto, y autoriza con tu NIP o huella. No das tarjeta ni datos bancarios, y no pagas comisión.</li>
   </ol>
   <p style="margin:10px 0 0">¿Tu banco no tiene CoDi o no lo encuentras? Pídele a alguien de confianza que lo pague por ti:
    <button class="btn alt sm" id="shareLink" type="button" data-url="${h(`${config.baseUrl}/p/${order.code}`)}">Compartir este cobro</button> <span id="shareMsg" class="ok"></span></p>
  </details>`;
}

function buyerProtectionBox(o, merchant, isBuyer) {
  const evidence = `<table class="small" style="text-align:left;margin-top:10px">
    <tr><td>Beneficiario (titular registrado ante Banxico)</td><td><b>${h(merchant.owner_name)}</b></td></tr>
    <tr><td>Pagado</td><td>${h(localTime(o.paid_at))}</td></tr>
    ${o.transaction_ref ? `<tr><td>Transacción Pey</td><td><code>${h(o.transaction_ref)}</code></td></tr>` : ''}
    <tr><td>Entrega</td><td>${o.delivered_at ? `✅ ${h(localTime(o.delivered_at))} (${o.delivered_by === 'PIN' ? 'con tu código' : 'confirmada por ti'})` : 'Pendiente'}</td></tr>
    ${o.dispute_status ? `<tr><td>Reclamo</td><td><b>${o.dispute_status === 'OPEN' ? 'Abierto' : 'Resuelto'}</b> · ${h(o.dispute_reason)}</td></tr>` : ''}</table>`;
  if (!isBuyer) return `<details style="margin-top:10px"><summary class="small">Comprobante</summary>${evidence}</details>`;
  if (o.delivered_at) return `<div class="card"><p class="note ok">✅ <b>Entrega confirmada.</b></p>${evidence}</div>`;
  const disputeForm = o.dispute_status === 'OPEN' ? '<p class="err small">Tu reclamo está abierto; el vendedor ya fue notificado.</p>' : `
   <details><summary class="small">No me entregaron o hay un problema</summary>
    <textarea id="disputeReason" rows="3" maxlength="500" placeholder="¿Qué pasó?"></textarea>
    <button class="btn danger sm" id="disputeBtn">Abrir reclamo</button></details>`;
  if (o.balance_amount > 0) return `<div class="card" style="text-align:center">
   <h2>💰 Anticipo verificado</h2>
   <p class="small">Cuando recibas tu producto pagarás el resto (<b>${money(o.balance_amount)}</b>) con otro cobro; ahí obtienes tu código de entrega. Solo arriesgaste el anticipo.</p>
   ${disputeForm}<span id="protMsg" class="small"></span>${evidence}</div>`;
  return `<div class="card" style="text-align:center">
   <div class="small muted">Tu código de entrega</div>
   <div class="pin">${h(o.delivery_pin)}</div>
   <p class="small">Dáselo al vendedor <b>solo cuando tengas tu producto o servicio</b>. Es la prueba de que te entregaron.</p>
   <p><button class="btn sm" id="receivedBtn">Ya recibí mi producto</button></p>
   ${o.dispute_status === 'OPEN' ? '<p class="err small">Tu reclamo está abierto; el vendedor ya fue notificado.</p>' : `
   <details><summary class="small">No me entregaron o hay un problema</summary>
    <textarea id="disputeReason" rows="3" maxlength="500" placeholder="¿Qué pasó?"></textarea>
    <button class="btn danger sm" id="disputeBtn">Abrir reclamo</button></details>`}
   <span id="protMsg" class="small"></span>${evidence}
   <p class="muted small">Con este comprobante puedes reclamar ante Profeco. Los pagos CoDi no tienen contracargo, por eso registramos la evidencia.</p></div>`;
}

export function sellPage(merchant, { csrf, error, values = {}, recent = [] } = {}) {
  return layout('Cobrar', `
<div class="narrow">
 <h1>Nuevo cobro</h1>
 <p class="muted">Lo mandas por WhatsApp o Facebook y entregas cuando tu pantalla se ponga verde.</p>
 ${error ? `<p class="note ghost" role="alert">${h(error)}</p>` : ''}
 <form method="post" action="/panel/cobro" class="card">${csrfField(csrf)}
  <label for="amount">Monto</label>
  <div class="amount-field"><span>$</span><input id="amount" name="amount" type="number" step="0.01" min="1" required inputmode="decimal" placeholder="0" value="${h(values.amount)}" autofocus></div>
  <label for="concept">¿Qué vendes?</label><input id="concept" name="concept" maxlength="30" required placeholder="Bicicleta rodada 26" value="${h(values.concept)}">
  <label for="customer">Cliente <span class="muted" style="font-weight:400">(opcional)</span></label><input id="customer" name="customer" maxlength="20" placeholder="Juan" value="${h(values.customer)}">
  <label>¿Cómo te paga?</label>
  <div class="seg" role="radiogroup">
   <label><input type="radio" name="modo" value="completo" ${values.modo !== 'anticipo' ? 'checked' : ''}><span><b>Todo ahora</b><small>Un solo cobro</small></span></label>
   <label><input type="radio" name="modo" value="anticipo" ${values.modo === 'anticipo' ? 'checked' : ''}><span><b>Anticipo + resto</b><small>El resto al entregar</small></span></label>
  </div>
  <div id="anticipoBox" ${values.modo === 'anticipo' ? '' : 'hidden'}>
   <label for="anticipo">Anticipo</label><input id="anticipo" name="anticipo" type="number" step="0.01" min="1" inputmode="decimal" placeholder="Ej. 30 % del total" value="${h(values.anticipo)}">
   <p class="hint">El comprador solo arriesga el anticipo. El resto lo paga con el producto en la mano.</p>
  </div>
  <label for="vigencia">Vigencia del cobro</label>
  <select id="vigencia" name="vigencia">${Object.entries(EXPIRATIONS).map(([sec, label]) => `<option value="${sec}" ${String(values.vigencia || 3600) === sec ? 'selected' : ''}>${label}</option>`).join('')}</select>
  <p class="hint">En redes conviene 1 hora o más: el cliente no siempre paga al instante.</p>
  <button class="btn go lg block">Generar cobro CoDi</button>
 </form>
 ${recent.length ? `<div class="card tight"><h2>Últimos cobros</h2><table>${recent.map((o) => `<tr><td><a href="/panel/cobro/${h(o.code)}">${h(o.concept)}</a></td><td>${money(o.total)}</td><td><span class="badge ${h(o.status)}">${STATUS_ES[o.status] || h(o.status)}</span></td></tr>`).join('')}</table></div>` : ''}
</div>`,
  { nav: '<a href="/panel">Mi panel</a>', scripts: ['sell.js'] });
}

export function sellerChargePage(order, merchant, { simulate, csrf, flash } = {}) {
  const url = `${config.baseUrl}/p/${order.code}`;
  const msg = `Hola, te comparto el cobro de ${merchant.name}: ${order.concept} por ${money(order.total)}. Págalo con CoDi desde la app de tu banco aquí: ${url} — la confirmación me llega automática.`;
  const paid = order.status === 'PAID';
  return layout('Cobro en curso', `
<div id="seller" class="narrow" data-code="${h(order.code)}" data-status="${h(order.status)}" data-url="${h(url)}" data-msg="${h(msg)}">
 <section id="banner" class="state ${paid ? 'paid' : 'wait'}" aria-live="polite">
  <div id="stateIcon">${paid ? `<div class="seal">${SEAL}</div>` : '<div class="radar"><b>⏳</b></div>'}</div>
  <h1 id="bannerTitle">${paid ? 'PAGO VERIFICADO' : 'ESPERANDO PAGO'}</h1>
  <p id="bannerText">${paid ? 'Pey confirmó que el dinero entró a tu cuenta. Ya puedes entregar.' : 'No entregues con una captura. Esta pantalla se pone verde solo con el pago real.'}</p>
  <div class="money">${money(order.total)}</div>
  <p style="margin-top:6px">${h(order.concept)}</p>
  <ol class="timeline" aria-label="Avance del cobro">
   <li class="on">Cobro creado</li><li class="${paid ? 'on' : ''}" id="tlPaid">Pago confirmado por Pey</li><li class="${order.delivered_at ? 'on' : ''}">Entregado</li>
  </ol>
 </section>
 ${flash ? `<p class="note ok" role="status">${h(flash)}</p>` : ''}
 <div id="share" class="card" ${paid ? 'hidden' : ''}>
  <h2>Mándale el cobro a tu cliente</h2>
  <div class="share">
   <a class="btn wa lg" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">Enviar por WhatsApp</a>
   <button class="btn alt" id="shareBtn" type="button">Compartir en Facebook o Messenger</button>
   <button class="btn alt" id="copyBtn" type="button">Copiar mensaje con el link</button><span id="copied" class="ok small" hidden role="status">Copiado. Pégalo en el chat.</span>
  </div>
  <details style="margin-top:18px"><summary>Está contigo en persona: muéstrale el QR</summary>
   <div class="qr" style="margin-top:12px"><img alt="QR CoDi del cobro" src="${order.qr_image}"><p class="small muted">Que lo escanee con la app de su banco.</p></div></details>
  ${simulate ? '<p style="margin:16px 0 0;text-align:center"><button class="btn alt sm" id="sim" type="button">Simular webhook de pago (demo)</button></p>' : ''}
 </div>
 <p class="muted small" id="paidInfo" style="text-align:center" ${paid ? '' : 'hidden'}>Comprobante #${h(order.code)}${order.transaction_ref ? ` · transacción Pey ${h(order.transaction_ref)}` : ''} · confirmado por webhook firmado</p>
 ${paid && order.dispute_status === 'OPEN' ? `<div class="note ghost">⚠️ <b>Reclamo del comprador:</b> ${h(order.dispute_reason)}
   <form method="post" action="/panel/cobro/${h(order.code)}/resolver" style="margin-top:8px">${csrfField(csrf)}<button class="btn alt sm">Marcar como resuelto</button></form></div>` : ''}
 ${paid && !order.delivered_at && !(order.balance_amount > 0) ? `<div class="card" style="text-align:center">
   <h2>Al entregar, pide su código</h2><p class="muted small">El comprador tiene 4 dígitos que solo él ve. Capturarlo es tu prueba de entrega.</p>
   <form method="post" action="/panel/cobro/${h(order.code)}/entregar" style="max-width:300px;margin:0 auto">${csrfField(csrf)}
    <input class="pin-input" name="pin" inputmode="numeric" maxlength="4" required placeholder="0000" aria-label="Código de entrega"><button class="btn block">Confirmar entrega</button></form></div>` : ''}
 ${order.parent_code ? `<p class="note ok">Resto contra entrega del <a href="/panel/cobro/${h(order.parent_code)}">anticipo ya verificado</a>. Entrega cuando esta pantalla se ponga verde.</p>` : ''}
 ${order.balance_amount > 0 ? `<div class="note wait">
   <b>Anticipo de ${money(order.total)}.</b> Resto contra entrega: <b>${money(order.balance_amount)}</b>.<br>
   ${!paid ? '<span class="small">Cuando llegue el anticipo podrás generar el cobro del resto.</span>'
     : order.balance_code ? `<a class="btn sm" href="/panel/cobro/${h(order.balance_code)}" style="margin-top:8px">Ver cobro del resto</a>`
     : `<form method="post" action="/panel/cobro/${h(order.code)}/resto" style="margin-top:10px">${csrfField(csrf)}<button class="btn go">Cobrar el resto al entregar (${money(order.balance_amount)})</button></form>
        <span class="small">Genéralo frente al cliente: paga con el producto en la mano.</span>`}
 </div>` : ''}
 ${order.delivered_at ? `<p class="note ok">📦 <b>Entregado</b> ${h(localTime(order.delivered_at))} · ${order.delivered_by === 'PIN' ? 'código del comprador verificado' : 'confirmado por el comprador'}</p>` : ''}
 <p style="text-align:center;margin-top:20px"><a class="btn alt" href="/panel/vender">Nuevo cobro</a> <a class="btn alt" href="/panel">Ir al panel</a></p>
</div>`, { scripts: ['seller.js'], nav: '<a href="/panel/vender">Cobrar</a><a href="/panel">Mi panel</a>' });
}

export function eventPage(ev, merchant, { stats, blocked, error, values = {} } = {}) {
  const soldOut = stats.available < 1;
  return layout(ev.title, `
<div class="card" style="max-width:560px;margin:14px auto">
 <p class="muted" style="margin:0">${h(merchant.name)} ${merchant.verified ? '<span class="badge ACTIVE">✔ Verificado</span>' : ''}</p>
 <h1>🎟️ ${h(ev.title)}</h1>
 <p>${ev.venue ? `📍 ${h(ev.venue)}<br>` : ''}${ev.starts_at ? `🗓️ ${h(localTime(ev.starts_at))}` : ''}</p>
 <div class="stat">${money(ev.price)} <span class="muted small" style="font-weight:400">por boleto</span></div>
 <p class="muted small">${soldOut ? 'Agotado' : `Quedan ${stats.available} lugares`}</p>
 ${blocked ? `<p class="demo">${h(blocked)}</p>` : ''}${error ? `<p class="err">${h(error)}</p>` : ''}
 ${soldOut ? '' : `<form method="post" action="/e/${h(ev.code)}">
  <label>Nombre de quien asiste</label><input name="holderName" required minlength="3" maxlength="40" value="${h(values.holderName)}" autocomplete="name">
  <div class="row"><div><label>Boletos</label><select name="qty">${[1, 2, 3, 4, 5].filter((n) => n <= stats.available).map((n) => `<option ${String(values.qty) === String(n) ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
   <div><label>Pago</label><select name="method" id="method"><option value="QR">QR CoDi</option><option value="PN" ${values.method === 'PN' ? 'selected' : ''}>Cobro a mi celular</option></select></div></div>
  <div id="phoneBox" ${values.method === 'PN' ? '' : 'hidden'}><label>Celular (10 dígitos, ligado a tu app bancaria)</label><input name="phone" inputmode="numeric" maxlength="10" value="${h(values.phone)}"></div>
  <button class="btn" ${blocked ? 'disabled' : ''}>Comprar con CoDi</button>
 </form>`}
 <p class="muted small">Tu boleto con código QR se emite en cuanto se confirma el pago y solo sirve una vez en la entrada.</p>
</div>${codiGuide}`, { scripts: ['link.js'] });
}

export function ticketPage(t, ev, merchant, { qr, of }) {
  const used = t.status === 'USED';
  return layout(`Boleto ${ev.title}`, `
<div class="card qr" style="max-width:460px;margin:14px auto;border:2px solid ${used ? '#a12' : 'var(--brand)'}">
 <p class="muted" style="margin:0">${h(merchant.name)}</p>
 <h1>🎟️ ${h(ev.title)}</h1>
 <p>${ev.venue ? `📍 ${h(ev.venue)}<br>` : ''}${ev.starts_at ? `🗓️ ${h(localTime(ev.starts_at))}` : ''}</p>
 <img alt="QR del boleto" src="${qr}" style="width:300px;${used ? 'opacity:.35' : ''}">
 <p style="font-size:20px"><b>${h(t.holder_name)}</b><br><span class="muted">Boleto ${t.seq} de ${of}</span></p>
 <p>${used ? `<span class="badge FAILED">Ya se usó · ${h(localTime(t.checked_in_at))}</span>` : '<span class="badge PAID">✔ Pagado · válido para 1 entrada</span>'}</p>
 <p class="muted small">No compartas este QR: quien lo presente primero entra.</p>
</div>`);
}

export function doorPage(ev, { stats, door }) {
  return layout(`Puerta · ${ev.title}`, `
<div class="card" id="door" data-door="${h(door)}" style="text-align:center">
 <h1>🚪 ${h(ev.title)}</h1>
 <p class="muted">Escanea el QR del boleto. Solo pasan boletos pagados y cada uno una sola vez.</p>
 <video id="cam" playsinline muted style="width:100%;max-width:420px;border-radius:12px;background:#111" hidden></video>
 <p><button class="btn" id="start">📷 Activar cámara</button></p>
 <form id="manual" class="row" style="max-width:420px;margin:0 auto"><input id="code" placeholder="o pega/escribe el código del boleto" autocomplete="off"><button class="btn alt" style="flex:0">Validar</button></form>
 <div id="result" hidden style="margin-top:14px;padding:22px;border-radius:14px;color:#fff;font-size:22px;font-weight:800"></div>
 <p id="stats" class="muted" style="margin-top:14px">Entraron <b>${stats.used}</b> de ${stats.sold} boletos vendidos</p>
 <p class="muted small" id="camHelp" hidden>Tu navegador no puede leer QR con la cámara. Usa la cámara de tu celular para abrir el boleto y presiona "Validar", o escribe el código.</p>
</div>`, { scripts: ['door.js'] });
}

export function paymentLinkPage(link, merchant, { blocked, error, values = {} } = {}) {
  return layout(`${link.title} · ${merchant.name}`, `
<div class="card" style="max-width:520px;margin:14px auto">
 <p class="muted" style="margin:0">${h(merchant.name)} ${merchant.verified ? '<span class="badge ACTIVE">✔ Verificada</span>' : ''}</p>
 <h1>${h(link.title)}</h1>
 <div class="stat">${money(link.amount)}</div>
 ${blocked ? `<p class="demo">${h(blocked)}</p>` : ''}${error ? `<p class="err">${h(error)}</p>` : ''}
 <form method="post" action="/l/${h(link.code)}" style="margin-top:14px">
  <label>Tu nombre (para que ${h(merchant.name)} sepa quién pagó)</label><input name="payerName" maxlength="25" value="${h(values.payerName)}" autocomplete="name">
  <label>¿Cómo quieres pagar?</label>
  <select name="method" id="method"><option value="QR">Mostrar QR CoDi para escanear</option><option value="PN" ${values.method === 'PN' ? 'selected' : ''}>Mandar cobro a mi celular (CoDi)</option></select>
  <div id="phoneBox" ${values.method === 'PN' ? '' : 'hidden'}><label>Celular (10 dígitos, ligado a tu app bancaria)</label><input name="phone" inputmode="numeric" maxlength="10" value="${h(values.phone)}"></div>
  <button class="btn" ${blocked ? 'disabled' : ''}>Pagar ${money(link.amount)}</button>
 </form>
 <p class="muted small">El pago va directo a la cuenta de ${h(merchant.name)} por CoDi (Banxico). Recibirás confirmación al instante.</p>
</div>
${codiGuide}
<p class="muted small" style="text-align:center"><a href="/t/${h(merchant.slug)}/reportar">¿Algo raro con este cobro? Repórtalo</a></p>`, { scripts: ['link.js'] });
}

export function counterQrPage(merchant, order) {
  return layout(`QR ${merchant.name}`, `
<div class="card qr" style="max-width:520px;margin:0 auto;border:2px solid var(--ink)">
 <h1 style="font-size:32px">${h(merchant.name)}</h1>
 <p style="font-size:20px;margin:4px 0 14px"><b>Paga aquí con CoDi</b></p>
 <img alt="QR CoDi de mostrador" src="${order.qr_image}" style="width:360px">
 <ol class="steps" style="text-align:left;max-width:360px;margin:16px auto">
  <li>Abre la app de tu banco → CoDi / Pagar con QR</li><li>Escanea este código</li><li>Escribe el monto y autoriza</li></ol>
 <p class="muted small">Sin terminal ni comisión de tarjeta · El pago llega directo a ${h(merchant.name)}</p>
</div>
<p class="noprint" style="text-align:center"><button class="btn" id="print">Imprimir</button> <a class="btn alt" href="/panel">Volver al panel</a></p>`,
  { scripts: ['print.js'], nav: '<a href="/panel">Mi panel</a>' });
}

export function reportPage(merchant, { done, error } = {}) {
  return layout(`Reportar ${merchant.name}`, `<div class="card"><h1>Reportar tienda</h1>
${done ? '<p class="ok">Gracias, revisaremos esta tienda. Si te cobraron algo indebido, contacta también a tu banco.</p>' : `
<p class="muted">Cuéntanos qué pasó con <b>${h(merchant.name)}</b>: suplantación, cobro indebido, productos que no existen, etc.</p>
${error ? `<p class="err">${h(error)}</p>` : ''}
<form method="post" action="/t/${h(merchant.slug)}/reportar"><textarea name="reason" rows="4" maxlength="300" required></textarea><button class="btn danger">Enviar reporte</button></form>`}
</div>`);
}

export function privacyPage() {
  return layout('Aviso de privacidad', `<div class="card"><h1>Aviso de privacidad (borrador)</h1>
<p class="demo">Plantilla para el hackatón. Antes de operar debe revisarla un abogado conforme a la LFPDPPP.</p>
<p><b>Responsable:</b> CobroVerificado (Luis Alberto Orozco Arias), México.</p>
<p><b>Datos que tratamos:</b> de comercios, nombre del negocio, nombre del titular, CLABE, RFC opcional e identificador de Telegram; de compradores, el celular solo cuando eligen el cobro a su celular, el identificador de chat y el detalle del pedido.</p>
<p><b>Para qué:</b> registrar la cuenta del comercio en CoDi mediante nuestro proveedor Pey, generar cobros, confirmar pagos, avisar a comprador y comercio, prevenir fraude y cumplir obligaciones legales.</p>
<p><b>Con quién se comparten:</b> con Pey y Banxico (CoDi) para procesar el cobro y, si se habilita, con el proveedor de IA para interpretar menús y pedidos (sin datos bancarios). No vendemos datos.</p>
<p><b>Seguridad:</b> la CLABE y los teléfonos se guardan cifrados; el acceso al panel es con códigos de un solo uso.</p>
<p><b>Derechos ARCO:</b> puedes acceder, rectificar, cancelar u oponerte al uso de tus datos escribiendo al correo que publique el responsable.</p>
</div>`);
}

export function messagePage(title, text, { link = '/', linkText = 'Volver' } = {}) {
  return layout(title, `<div class="card"><h1>${h(title)}</h1><p>${h(text)}</p><a class="btn alt" href="${h(link)}">${h(linkText)}</a></div>`);
}
