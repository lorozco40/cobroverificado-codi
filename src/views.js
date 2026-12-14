// Vistas HTML renderizadas en servidor. Sin scripts en línea: el JS vive en /static y la CSP solo permite 'self'.
import { escapeHtml as h, money } from './utils.js';
import { config, isMock } from './config.js';
import { EXPIRATIONS } from './orders.js';

const css = `
:root{--bg:#f6f7f9;--card:#fff;--ink:#14161a;--muted:#5d6470;--brand:#0f9d58;--brand2:#0b7a44;--line:#e3e6ea;--warn:#b26a00}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--ink)}
a{color:var(--brand2)}.wrap{max-width:860px;margin:0 auto;padding:20px}
header.top{background:var(--ink);color:#fff}header.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 20px}
header.top b{font-size:20px}header.top b span{color:#3ddc84}header.top a{color:#cfd3da;font-size:14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;margin:14px 0}
h1{font-size:26px;margin:6px 0 4px}h2{font-size:19px;margin:0 0 10px}.muted{color:var(--muted)}.small{font-size:13px}
.btn{display:inline-block;background:var(--brand);color:#fff;border:0;border-radius:10px;padding:11px 16px;font-size:15px;font-weight:600;cursor:pointer;text-decoration:none}
.btn:hover{background:var(--brand2)}.btn:disabled{opacity:.5;cursor:not-allowed}.btn.alt{background:#fff;color:var(--ink);border:1px solid var(--line)}.btn.sm{padding:7px 11px;font-size:13px}
.btn.danger{background:#fff;color:#a12;border:1px solid #f0c4c4}
input,select,textarea{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:10px;font-size:15px;margin:4px 0 12px;font-family:inherit}
label{font-weight:600;font-size:14px}.row{display:flex;gap:12px;flex-wrap:wrap}.row>*{flex:1;min-width:180px}
.prod{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 0;border-bottom:1px solid var(--line)}
.prod:last-child{border-bottom:0}.qty{display:flex;align-items:center;gap:8px}.qty button{width:36px;height:36px;border-radius:50%;border:1px solid var(--line);background:#fff;font-size:18px;cursor:pointer}
.total{display:flex;justify-content:space-between;font-size:20px;font-weight:700;margin-top:10px}
.badge{display:inline-block;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:700;background:#eef0f3;color:#444}
.PAID,.ACTIVE,.DELIVERED{background:#dff5e8;color:#0b7a44}.PENDING,.PARTIAL,.NEW{background:#fff3d6;color:var(--warn)}
.FAILED,.EXPIRED,.ERROR{background:#fde3e3;color:#a12}.PROCESSING,.PREPARING,.READY{background:#e3ecff;color:#2a4cb3}
.qr{text-align:center}.qr img{width:280px;max-width:100%;border:8px solid #fff;border-radius:12px;box-shadow:0 2px 14px rgba(0,0,0,.08)}
.stat{font-size:28px;font-weight:800}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{padding:8px 6px;border-bottom:1px solid var(--line);text-align:left;vertical-align:middle}
.demo{background:#fff8e1;border:1px dashed #e0b000;padding:10px 12px;border-radius:10px;font-size:14px}
.alert{background:#fde3e3;border:1px solid #f0c4c4;padding:10px 12px;border-radius:10px;font-size:14px;color:#7a1010}
.err{color:#a12;font-weight:600}.ok{color:var(--brand2);font-weight:700}
code.box{display:block;background:#f1f3f5;padding:10px;border-radius:8px;word-break:break-all}
details summary{cursor:pointer;font-weight:600}form.inline{display:inline;margin:0}
.steps{counter-reset:s;list-style:none;padding:0}.steps li{counter-increment:s;margin:8px 0;padding-left:34px;position:relative}
.steps li:before{content:counter(s);position:absolute;left:0;top:-2px;width:24px;height:24px;border-radius:50%;background:var(--brand);color:#fff;text-align:center;font-weight:700;line-height:24px;font-size:13px}
@media print{header.top,.noprint,.demo{display:none!important}body{background:#fff}.card{border:0}}
`;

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
<meta name="referrer" content="no-referrer"><title>${h(title)} · CobroVerificado</title><style>${css}</style></head><body>
<header class="top"><div class="wrap"><a href="/" style="text-decoration:none;color:#fff"><b>Cobro<span>Verificado</span></b></a><span>${nav || '<a href="/entrar">Entrar a mi panel</a>'}</span></div></header>
<main class="wrap">${isMock() ? '<div class="demo noprint">Modo demo: no hay API key de Pey configurada, los cobros son simulados.</div>' : ''}${body}
<p class="muted small noprint" style="text-align:center;margin-top:30px"><a href="/privacidad">Aviso de privacidad</a> · Pagos procesados con CoDi® vía Pey</p></main>
${scripts.map((s) => `<script src="/static/${s}" defer></script>`).join('')}</body></html>`;
}

const codiGuide = `<details class="card"><summary>¿Primera vez pagando con CoDi?</summary>
<ol class="steps"><li>Abre la app de tu banco (BBVA, Banorte, Santander, Banamex, etc.).</li>
<li>Busca la opción <b>CoDi</b> o <b>Cobrar/Pagar con QR</b>. En algunas apps está dentro de "Transferir".</li>
<li>Escanea el código o abre la notificación de cobro y autoriza con tu NIP o huella.</li>
<li>Listo: el pago llega en segundos y aquí verás la confirmación.</li></ol>
<p class="muted small">No necesitas tarjeta ni dar tus datos bancarios: el pago sale de tu cuenta y tu banco lo autoriza.</p></details>`;

export function homePage(onb = {}) {
  return layout('Inicio', `
<div class="card"><h1>Entrega solo cuando el pago es real</h1>
<p class="muted"><b>Adiós al depósito fantasma.</b> Si vendes por WhatsApp, Facebook o Marketplace, no entregues viendo una captura: genera un cobro CoDi, compártelo con un botón y entrega solo cuando tu pantalla se ponga verde. El dinero cae directo en tu cuenta. Sin terminal y sin comisión de tarjeta.</p>
<a class="btn" href="/alta">Dar de alta mi negocio</a>
${onb.wa ? ` <a class="btn alt" href="${h(onb.wa)}">💬 Hacerlo por WhatsApp</a>` : ''}${onb.tg ? ` <a class="btn alt" href="${h(onb.tg)}">Telegram</a>` : ''}
</div>
<div class="grid">
 <div class="card"><h2>1. Tu CLABE</h2><p class="muted">La registramos en CoDi (Banxico) a tu nombre. Nadie más toca tu dinero.</p></div>
 <div class="card"><h2>2. Tu catálogo</h2><p class="muted">Escríbelo o manda foto del menú; la IA lo arma y tú lo confirmas.</p></div>
 <div class="card"><h2>3. Cobra</h2><p class="muted">Comparte el cobro por WhatsApp o Facebook con un botón, cobra anticipos o usa el QR de mostrador. Tu pantalla se pone verde solo con el pago real.</p></div>
</div>`);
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
  return layout(`Pago ${merchant.name}`, `
<div class="card qr" id="order" data-code="${h(order.code)}" data-status="${h(order.status)}" data-expires="${h(order.expires_at || '')}" data-static="${isStatic ? 1 : 0}" data-ticket="${event || isProtected ? 1 : 0}">
 <h1>${h(merchant.name)}</h1>
 ${isStatic ? '<p class="muted">Escribe el monto en tu app al pagar</p>' : `<div class="total" style="justify-content:center"><span>${money(order.total)}</span></div>`}
 <p class="muted">${h(order.concept)}</p>
 <div id="pending" ${['PAID', 'EXPIRED'].includes(order.status) ? 'hidden' : ''}>
  ${order.method === 'PN'
    ? `<p>Te enviamos un cobro CoDi al celular <b>••••${h(order.customer_phone_last4 || '')}</b>. Ábrelo en la app de tu banco y autorízalo.</p>`
    : `<img alt="Código QR CoDi para pagar" src="${order.qr_image}"><p>Escanéalo con la app de tu banco (CoDi).</p>
       ${isStatic ? '' : `<div id="pushBox" class="small" style="background:#eef7f1;border-radius:10px;padding:10px;text-align:left;margin:10px 0">
        <b>📱 ¿Abriste este link en tu celular?</b> No puedes escanear tu propia pantalla: te mandamos el cobro directo a tu app bancaria.
        <div class="row" style="margin-top:6px;gap:6px"><input id="pushPhone" inputmode="numeric" maxlength="10" placeholder="Tu celular a 10 dígitos" style="margin:0"><button class="btn sm" id="pushBtn" style="flex:0">Recibir cobro</button></div>
        <span id="pushMsg"></span>
        <div style="margin-top:6px">O <a href="/p/${h(order.code)}/qr.png" download="cobro-codi.png">descarga el QR</a> si tu app bancaria lee códigos desde la galería.</div></div>`}`}
  ${isProtected && claimedElsewhere ? '<p class="alert small">⚠️ Este cobro ya se abrió como comprador en otro dispositivo. Si no fuiste tú, no pagues y avisa al vendedor.</p>' : ''}
  ${isProtected && rep ? `<div class="small" style="background:#f6f2ff;border-radius:10px;padding:10px;text-align:left;margin-bottom:8px">🛡️ <b>Tu protección como comprador</b><br>
   Vendedor: <b>${h(merchant.name)}</b> ${rep.verified ? '<span class="badge ACTIVE">✔ Verificado</span>' : '<span class="badge">Nuevo</span>'} · ${rep.sales} ventas verificadas · ${rep.delivered} entregas confirmadas · ${rep.open_disputes} reclamos abiertos<br>
   ${order.balance_amount > 0 ? 'En el pago final recibirás' : 'Al pagar recibirás'} un <b>código de entrega</b>: dáselo al vendedor solo cuando tengas tu producto. Si no te entrega, puedes reclamar aquí durante 15 días y queda registrado.</div>` : ''}
  <p class="small" style="background:#f1f3f5;border-radius:10px;padding:10px;text-align:left">🔎 <b>Antes de autorizar, verifica en tu app:</b><br>
   Beneficiario: <b>${h(merchant.owner_name)}</b>${order.num_ref ? `<br>Referencia: <b>${h(order.num_ref)}</b>` : ''}<br>Concepto: <b>${h(order.concept)}</b>${isStatic ? '' : `<br>Monto: <b>${money(order.total - order.amount_paid)}</b>`}<br>
   <span class="muted">Si el nombre no coincide, no pagues.</span></p>
  ${order.balance_amount > 0 ? `<p class="small" style="background:#fff7e6;border-radius:10px;padding:10px;text-align:left">💰 <b>Esto es solo el anticipo.</b> El resto (<b>${money(order.balance_amount)}</b>) lo pagas al recibir tu producto, con otro cobro verificado.</p>` : ''}
  ${order.parent_code ? '<p class="small" style="background:#eef7f1;border-radius:10px;padding:10px;text-align:left">📦 <b>Pago final contra entrega.</b> Revisa tu producto antes de autorizar.</p>' : ''}
  ${isStatic ? '' : codiHelp(order)}
  <p id="partial" class="err" ${order.status === 'PARTIAL' ? '' : 'hidden'}>Recibimos ${money(order.amount_paid)}. Faltan <b id="remaining">${money(remaining)}</b>.</p>
  ${event ? '<p class="small">🎟️ Tu boleto se emite <b>en cuanto Pey confirme el pago</b>. No cierres esta página.</p>' : ''}
  ${isStatic ? '' : `<p class="muted">Esperando confirmación… <span id="timer"></span></p>
  <button class="btn alt" id="check">Ya pagué</button> <span id="checkMsg" class="muted small"></span>`}
  ${simulate ? ' <button class="btn alt" id="sim">Simular webhook de pago (demo)</button>' : ''}
 </div>
 <div id="paid" ${order.status === 'PAID' ? '' : 'hidden'}>
  <p class="ok" style="font-size:24px">✅ ¡Pago recibido!</p>
  <p>Comprobante #${h(order.code)}<br><span class="muted small" id="paidAt">${h(localTime(order.paid_at))}</span></p>
  <p class="muted small">Guarda o toma captura de esta pantalla.</p>
  ${isProtected && order.status === 'PAID' ? buyerProtectionBox(order, merchant, isBuyer) : ''}
  ${tickets.length ? `<h2 style="margin-top:18px">🎟️ ${tickets.length === 1 ? 'Tu boleto' : 'Tus boletos'} para ${h(event.title)}</h2>
   <p class="muted small">Muestra el QR en la entrada. Cada boleto sirve una sola vez.</p>
   ${tickets.map((t) => `<div style="margin:12px 0"><img alt="QR del boleto ${t.seq}" src="${t.qr}" style="width:220px"><br>
     <b>${h(t.holder_name)}</b> · boleto ${t.seq} de ${tickets.length}<br><a href="/boleto/${h(t.token)}">Abrir boleto</a></div>`).join('')}` : ''}
  ${order.kind === 'ORDER' ? `<p>Estado del pedido: <span class="badge ${h(order.fulfillment)}" id="fulfillment">${h(FULFILL_ES[order.fulfillment])}</span></p>` : ''}
 </div>
 <div id="expired" ${order.status === 'EXPIRED' ? '' : 'hidden'}><p class="err">Este cobro venció.</p><a class="btn" href="/t/${h(merchant.slug)}">Hacer un pedido nuevo</a></div>
</div>
${lines ? `<div class="card"><table>${lines}<tr><td><b>Total</b></td><td style="text-align:right"><b>${money(order.total)}</b></td></tr></table></div>` : ''}
${order.status === 'PAID' || !isStatic ? '' : `<div id="guide">${codiGuide}</div>`}`, { scripts: ['pay.js'] });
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
<div class="card"><h1>Demo de CobroVerificado para el jurado</h1>
<p><b>Adiós al depósito fantasma.</b> Quien vende por WhatsApp, Facebook o Marketplace hoy entrega viendo una captura de transferencia que puede ser falsa. Con CobroVerificado: <b>se genera un cobro CoDi con la API de Pey → se comparte por WhatsApp o Facebook → el comprador paga desde su app bancaria → el webhook de pago recibido pone la pantalla del vendedor en verde</b>. Ninguna captura la pone en verde.</p>
<p class="muted small">${mock ? 'Este servidor está en modo demo: los QR son simulados.' : 'Este servidor usa la API real de Pey: los QR son cobros CoDi reales.'}
${simulation || mock ? ' Si no quieres pagar, usa el botón <b>"Simular webhook de pago"</b>: dispara el mismo flujo que el webhook de Pey (solo en esta tienda demo).' : ''}</p></div>
<div class="card" style="text-align:center;border:2px solid var(--brand)"><h2>⭐ Prueba principal: cobra como vendedor</h2>
 <p class="muted">Genera un cobro de $1, mándatelo por WhatsApp, págalo (o simula el webhook) y mira cómo la pantalla del vendedor pasa de <b>⏳ Esperando pago</b> a <b>✅ Pago verificado</b>.</p>
 <form method="post" action="/demo/panel"><input type="hidden" name="to" value="vender"><button class="btn" style="font-size:18px">💸 Cobrar como vendedor</button></form></div>
<h2 style="margin-top:24px">El mismo principio en la puerta de un evento</h2>
${ev ? `<div class="grid">
 <div class="card"><h2>1. Compra un boleto</h2><p class="muted">${h(ev.title)} · ${money(ev.price)}. El boleto aparece solo cuando llega el pago.</p><a class="btn" href="/e/${h(ev.code)}" target="_blank">Comprar boleto</a></div>
 <div class="card"><h2>2. Pásalo por la puerta</h2><p class="muted">Abre el escáner en otro celular (o pega el código): la primera vez ✅, la segunda ⚠️ ya usado.</p><a class="btn" href="/puerta/${h(ev.door_token)}" target="_blank">Abrir escáner de puerta</a></div>
 <div class="card"><h2>3. Mira al organizador</h2><p class="muted">Ventas, boletos emitidos, entradas y los webhooks de Pey en vivo.</p><form method="post" action="/demo/panel"><button class="btn">Abrir panel (solo lectura)</button></form></div>
</div>` : ''}
<h2 style="margin-top:24px">También incluido</h2>
<div class="grid">
 <div class="card"><h2>Tienda con pedidos</h2><p class="muted">El checkout marca el pedido como pagado al llegar el webhook.</p><a class="btn alt" href="/t/${h(m.slug)}" target="_blank">Abrir tienda</a></div>
 <div class="card"><h2>Anticipo con link</h2><p class="muted">Link de pago reutilizable: cada persona recibe su propio cobro.</p>${link ? `<a class="btn" href="/l/${h(link.code)}" target="_blank">${h(link.title)} · ${money(link.amount)}</a>` : '<span class="muted">Sin links</span>'}</div>
</div>
<div class="card"><h2>Cómo verificarlo</h2><ol class="steps">
 <li>Cobra como vendedor: se crea un cobro CoDi real con <code>POST /codi/qr</code> y la pantalla dice <b>Esperando pago</b>.</li>
 <li>Paga desde tu app bancaria (QR, o "Recibir cobro" si abriste el link en el celular) o simula el webhook.</li>
 <li>Llega <code>codi.qr.payment_received</code> con firma verificada: la pantalla pasa a <b>✅ Pago verificado</b> y el panel lo registra en "Webhooks de Pey en vivo".</li></ol>
 <p class="muted small">Código y documentación en el repositorio del proyecto (README, docs/PUESTA-EN-MARCHA.md).</p></div>`);
}

function codiHelp(order) {
  return `<details class="small" style="text-align:left;background:#f1f3f5;border-radius:10px;padding:10px;margin-bottom:8px">
   <summary><b>¿Primera vez con CoDi?</b> Toma 30 segundos</summary>
   <ol style="margin:6px 0 0 18px;padding:0">
    <li>Abre la app de tu banco (BBVA, Banorte, Santander, Banamex, etc.) y busca <b>CoDi</b> o <b>Pagar con QR</b>. En algunas apps está dentro de "Transferir".</li>
    <li>Escanea el código (o ábrelo desde tu galería si lo descargaste). Si te llegó un cobro a tu celular, aparece como notificación en tu app.</li>
    <li>Confirma el beneficiario y el monto, y autoriza con tu NIP o huella. No das tarjeta ni datos bancarios, y no pagas comisión.</li>
   </ol>
   <p style="margin:8px 0 0">¿Tu banco no tiene CoDi o no lo encuentras? Pídele a alguien de confianza que lo pague por ti:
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
  if (o.delivered_at) return `<div class="card" style="background:#eef7f1">✅ <b>Entrega confirmada.</b>${evidence}</div>`;
  const disputeForm = o.dispute_status === 'OPEN' ? '<p class="err small">Tu reclamo está abierto; el vendedor ya fue notificado.</p>' : `
   <details><summary class="small">No me entregaron o hay un problema</summary>
    <textarea id="disputeReason" rows="3" maxlength="500" placeholder="¿Qué pasó?"></textarea>
    <button class="btn danger sm" id="disputeBtn">Abrir reclamo</button></details>`;
  if (o.balance_amount > 0) return `<div class="card" style="background:#fff7e6;text-align:center">
   <b>💰 Anticipo verificado</b>
   <p class="small">Cuando recibas tu producto pagarás el resto (<b>${money(o.balance_amount)}</b>) con otro cobro; ahí obtienes tu código de entrega. Solo arriesgaste el anticipo.</p>
   ${disputeForm}<span id="protMsg" class="small"></span>${evidence}</div>`;
  return `<div class="card" style="background:#f6f2ff;text-align:center">
   <div class="small muted">Tu código de entrega</div>
   <div style="font-size:44px;font-weight:900;letter-spacing:10px">${h(o.delivery_pin)}</div>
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
<div class="card" style="max-width:520px;margin:14px auto">
 <h1>💸 Nuevo cobro</h1>
 <p class="muted">Genera el cobro, mándalo por WhatsApp o Facebook, y entrega solo cuando tu pantalla se ponga <b style="color:var(--brand2)">verde</b>.</p>
 ${error ? `<p class="err">${h(error)}</p>` : ''}
 <form method="post" action="/panel/cobro">${csrfField(csrf)}
  <label>Monto</label><input name="amount" type="number" step="0.01" min="1" required inputmode="decimal" value="${h(values.amount)}" style="font-size:28px;font-weight:800">
  <label>¿Qué vendes?</label><input name="concept" maxlength="30" required placeholder="Bicicleta rodada 26" value="${h(values.concept)}">
  <label>Cliente (opcional)</label><input name="customer" maxlength="20" placeholder="Juan" value="${h(values.customer)}">
  <label>¿Cómo te paga?</label>
  <select name="modo" id="modo">
   <option value="completo" ${values.modo !== 'anticipo' ? 'selected' : ''}>Todo ahora</option>
   <option value="anticipo" ${values.modo === 'anticipo' ? 'selected' : ''}>Anticipo ahora + resto contra entrega</option>
  </select>
  <div id="anticipoBox" ${values.modo === 'anticipo' ? '' : 'hidden'}>
   <label>Anticipo</label><input name="anticipo" type="number" step="0.01" min="1" inputmode="decimal" placeholder="Ej. 30% del total" value="${h(values.anticipo)}">
   <p class="small muted" style="margin-top:0">El comprador arriesga solo el anticipo; el resto lo paga con el producto en la mano y tú entregas cuando se ponga verde.</p>
  </div>
  <label>Vigencia del cobro</label>
  <select name="vigencia">${Object.entries(EXPIRATIONS).map(([sec, label]) => `<option value="${sec}" ${String(values.vigencia || 3600) === sec ? 'selected' : ''}>${label}</option>`).join('')}</select>
  <p class="small muted" style="margin-top:0">Para ventas por redes conviene 1 hora o más: el cliente no siempre paga al instante.</p>
  <button class="btn" style="width:100%;font-size:18px">Generar cobro CoDi</button>
 </form>
</div>
${recent.length ? `<div class="card" style="max-width:520px;margin:14px auto"><h2>Últimos cobros</h2><table>${recent.map((o) => `<tr><td><a href="/panel/cobro/${h(o.code)}">${h(o.concept)}</a></td><td>${money(o.total)}</td><td><span class="badge ${h(o.status)}">${STATUS_ES[o.status] || h(o.status)}</span></td></tr>`).join('')}</table></div>` : ''}`,
  { nav: '<a href="/panel">Mi panel</a>', scripts: ['sell.js'] });
}

export function sellerChargePage(order, merchant, { simulate, csrf, flash } = {}) {
  const url = `${config.baseUrl}/p/${order.code}`;
  const msg = `Hola, te comparto el cobro de ${merchant.name}: ${order.concept} por ${money(order.total)}. Págalo con CoDi desde la app de tu banco aquí: ${url} — la confirmación me llega automática.`;
  const paid = order.status === 'PAID';
  return layout('Cobro en curso', `
<div id="seller" data-code="${h(order.code)}" data-status="${h(order.status)}" data-url="${h(url)}" data-msg="${h(msg)}" style="max-width:520px;margin:0 auto">
 <div id="banner" class="card" style="text-align:center;color:#fff;background:${paid ? '#0f9d58' : '#b26a00'};border:0">
  <div id="bannerTitle" style="font-size:26px;font-weight:800">${paid ? '✅ PAGO VERIFICADO' : '⏳ ESPERANDO PAGO'}</div>
  <div id="bannerText" style="font-size:16px;margin-top:6px">${paid ? 'Pey confirmó el depósito. Ya puedes entregar.' : 'No entregues con una captura: espera a que esta pantalla se ponga verde.'}</div>
 </div>
 <div class="card qr">
  <div class="total" style="justify-content:center"><span>${money(order.total)}</span></div>
  <p class="muted">${h(order.concept)}</p>
  <div id="share" ${paid ? 'hidden' : ''}>
   <p><b>Mándale el cobro a tu cliente:</b></p>
   <p><a class="btn" style="background:#25D366;width:100%;max-width:340px" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">Enviar por WhatsApp</a></p>
   <p><button class="btn alt" id="shareBtn" style="width:100%;max-width:340px">Compartir (Facebook, Messenger…)</button></p>
   <p><button class="btn alt" id="copyBtn" style="width:100%;max-width:340px">Copiar link</button> <span id="copied" class="ok small" hidden>¡Copiado!</span></p>
   <p class="muted small">¿Está contigo en persona? Que escanee este QR con la app de su banco:</p>
   <img alt="QR CoDi del cobro" src="${order.qr_image}" style="width:240px">
   ${simulate ? '<p><button class="btn alt sm" id="sim">Simular webhook de pago (demo)</button></p>' : ''}
  </div>
  <p class="muted small" id="paidInfo" ${paid ? '' : 'hidden'}>Comprobante #${h(order.code)} · confirmado por webhook de Pey</p>
  ${flash ? `<p class="ok">${h(flash)}</p>` : ''}
  ${paid && order.dispute_status === 'OPEN' ? `<div class="alert" style="text-align:left">⚠️ <b>Reclamo del comprador:</b> ${h(order.dispute_reason)}
    <form method="post" action="/panel/cobro/${h(order.code)}/resolver" style="margin-top:6px">${csrfField(csrf)}<button class="btn alt sm">Marcar como resuelto</button></form></div>` : ''}
  ${paid && !order.delivered_at && !(order.balance_amount > 0) ? `<div style="background:#f6f2ff;border-radius:12px;padding:12px">
    <b>Al entregar, pide al comprador su código de 4 dígitos</b><br><span class="small muted">Es tu prueba de entrega.</span>
    <form method="post" action="/panel/cobro/${h(order.code)}/entregar" class="row" style="gap:6px;margin-top:8px;max-width:320px;margin-left:auto;margin-right:auto">${csrfField(csrf)}
     <input name="pin" inputmode="numeric" maxlength="4" required placeholder="0000" style="margin:0;font-size:22px;text-align:center;letter-spacing:6px"><button class="btn" style="flex:0">Entregado</button></form></div>` : ''}
  ${order.parent_code ? `<p class="small" style="background:#eef7f1;border-radius:10px;padding:8px">Resto contra entrega del <a href="/panel/cobro/${h(order.parent_code)}">anticipo ya verificado</a>. Entrega cuando esta pantalla se ponga verde.</p>` : ''}
  ${order.balance_amount > 0 ? `<div style="background:#fff7e6;border-radius:12px;padding:12px;margin:8px 0">
    <b>💰 Anticipo de ${money(order.total)}</b> · resto contra entrega: <b>${money(order.balance_amount)}</b><br>
    ${!paid ? '<span class="small muted">Cuando llegue el anticipo podrás generar el cobro del resto.</span>'
      : order.balance_code ? `<a class="btn sm" href="/panel/cobro/${h(order.balance_code)}">Ver cobro del resto</a>`
      : `<form method="post" action="/panel/cobro/${h(order.code)}/resto" style="margin-top:6px">${csrfField(csrf)}<button class="btn">Cobrar el resto al entregar (${money(order.balance_amount)})</button></form>
         <span class="small muted">Genéralo frente al cliente: paga con el producto en la mano.</span>`}
  </div>` : ''}
  ${order.delivered_at ? `<p class="ok">📦 Entregado ${h(localTime(order.delivered_at))} · ${order.delivered_by === 'PIN' ? 'código del comprador verificado' : 'confirmado por el comprador'}</p>` : ''}
 </div>
 <p style="text-align:center"><a class="btn alt" href="/panel/vender">+ Nuevo cobro</a> <a class="btn alt" href="/panel">Panel</a></p>
</div>`, { scripts: ['seller.js'], nav: '<a href="/panel">Mi panel</a>' });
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
