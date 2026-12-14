// Vistas HTML renderizadas en servidor (sin build de frontend, ideal para hackatón).
import { escapeHtml as h, money } from './utils.js';
import { config, isMock } from './config.js';

const css = `
:root{--bg:#f6f7f9;--card:#fff;--ink:#14161a;--muted:#5d6470;--brand:#0f9d58;--brand2:#0b7a44;--line:#e3e6ea;--warn:#b26a00}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--ink)}
a{color:var(--brand2)}.wrap{max-width:860px;margin:0 auto;padding:20px}
header.top{background:var(--ink);color:#fff}header.top .wrap{display:flex;align-items:center;justify-content:space-between;padding:14px 20px}
header.top b{font-size:20px;letter-spacing:.3px}header.top b span{color:#3ddc84}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;margin:14px 0}
h1{font-size:26px;margin:6px 0 4px}h2{font-size:19px;margin:0 0 10px}.muted{color:var(--muted)}
.btn{display:inline-block;background:var(--brand);color:#fff;border:0;border-radius:10px;padding:11px 16px;font-size:15px;font-weight:600;cursor:pointer;text-decoration:none}
.btn:hover{background:var(--brand2)}.btn.alt{background:#fff;color:var(--ink);border:1px solid var(--line)}.btn.sm{padding:7px 11px;font-size:13px}
input,select,textarea{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:10px;font-size:15px;margin:4px 0 12px;font-family:inherit}
label{font-weight:600;font-size:14px}.row{display:flex;gap:12px;flex-wrap:wrap}.row>*{flex:1;min-width:200px}
.prod{display:flex;justify-content:space-between;align-items:center;padding:12px 0;border-bottom:1px solid var(--line)}
.prod:last-child{border-bottom:0}.qty{display:flex;align-items:center;gap:8px}.qty button{width:34px;height:34px;border-radius:50%;border:1px solid var(--line);background:#fff;font-size:18px;cursor:pointer}
.total{display:flex;justify-content:space-between;font-size:20px;font-weight:700;margin-top:10px}
.badge{display:inline-block;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:700}
.PAID{background:#dff5e8;color:#0b7a44}.PENDING{background:#fff3d6;color:var(--warn)}.FAILED,.EXPIRED{background:#fde3e3;color:#a12}
.ACTIVE{background:#dff5e8;color:#0b7a44}.PROCESSING{background:#e3ecff;color:#2a4cb3}.ERROR{background:#fde3e3;color:#a12}
.qr{text-align:center}.qr img{width:280px;max-width:100%;border:8px solid #fff;border-radius:12px;box-shadow:0 2px 14px rgba(0,0,0,.08)}
.stat{font-size:28px;font-weight:800}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{padding:8px 6px;border-bottom:1px solid var(--line);text-align:left}
.demo{background:#fff8e1;border:1px dashed #e0b000;padding:10px 12px;border-radius:10px;font-size:14px}
.err{color:#a12;font-weight:600}.ok{color:var(--brand2);font-weight:700}
code.box{display:block;background:#f1f3f5;padding:10px;border-radius:8px;word-break:break-all}
`;

const localTime = (sqlDate) => new Date(`${sqlDate.replace(' ', 'T')}Z`)
  .toLocaleString('es-MX', { timeZone: 'America/Mexico_City', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export function layout(title, body, { script = '' } = {}) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${h(title)} · CobraYa</title><style>${css}</style></head><body>
<header class="top"><div class="wrap"><b>Cobra<span>Ya</span></b><span class="muted" style="color:#aab">Cobros CoDi sin comisiones de tarjeta</span></div></header>
<main class="wrap">${isMock() ? '<div class="demo">Modo demo: no hay API key de Pey configurada, los cobros son simulados.</div>' : ''}${body}</main>
${script ? `<script>${script}</script>` : ''}</body></html>`;
}

export function homePage() {
  return layout('Inicio', `
<div class="card"><h1>Cobra con CoDi en minutos</h1>
<p class="muted">Para fondas, tienditas, emprendedores y servicios. Sin terminal, sin comisión de tarjeta: el dinero cae directo en tu cuenta.
Da de alta tu negocio, arma tu catálogo platicando con el bot y comparte tu link o QR.</p>
<a class="btn" href="/alta">Dar de alta mi negocio</a>
${config.telegram.botUsername ? ` <a class="btn alt" href="https://t.me/${h(config.telegram.botUsername)}?start=comercio">Hacerlo desde Telegram</a>` : ''}
</div>
<div class="grid">
 <div class="card"><h2>1. Tu CLABE</h2><p class="muted">La registramos en CoDi (Banxico) a tu nombre.</p></div>
 <div class="card"><h2>2. Tu catálogo</h2><p class="muted">Escríbelo o manda foto del menú; la IA lo arma.</p></div>
 <div class="card"><h2>3. Vende</h2><p class="muted">Link de tienda, QR de mostrador o bot que vende por ti.</p></div>
</div>`);
}

export function signupPage({ error, values = {} } = {}) {
  return layout('Alta de negocio', `
<div class="card"><h1>Alta de negocio</h1>
${error ? `<p class="err">${h(error)}</p>` : ''}
<form method="post" action="/alta">
 <label>Nombre del negocio</label><input name="name" required maxlength="80" value="${h(values.name)}" placeholder="Tacos Don Luis">
 <label>Titular de la cuenta</label><input name="ownerName" required maxlength="120" value="${h(values.ownerName)}" placeholder="Nombre como aparece en el banco">
 <div class="row">
  <div><label>CLABE (18 dígitos)</label><input name="clabe" required inputmode="numeric" maxlength="22" value="${h(values.clabe)}" placeholder="${config.pey.testClabe}"></div>
  <div><label>Tipo</label><select name="entity"><option value="PERSON">Persona física</option><option value="BUSINESS" ${values.entity === 'BUSINESS' ? 'selected' : ''}>Empresa</option></select></div>
 </div>
 <label>Productos (opcional, uno por línea o como lo dirías)</label>
 <textarea name="catalog" rows="4" placeholder="Tacos de pastor a $25&#10;Gringa $60&#10;Agua de horchata 20">${h(values.catalog)}</textarea>
 <button class="btn">Crear mi tienda</button>
 <p class="muted" style="font-size:13px">Para pruebas puedes usar la CLABE de prueba de Pey: ${config.pey.testClabe} (se activa al instante; los pagos no se devuelven).</p>
</form></div>`);
}

export function storePage(merchant, products) {
  const list = products.map((p) => `
  <div class="prod" data-id="${p.id}" data-price="${p.price}">
    <div><b>${h(p.name)}</b><div class="muted">${money(p.price)}${p.description ? ` · ${h(p.description)}` : ''}</div></div>
    <div class="qty"><button type="button" data-d="-1">−</button><span>0</span><button type="button" data-d="1">+</button></div>
  </div>`).join('');
  const notReady = merchant.codi_status !== 'ACTIVE';
  return layout(merchant.name, `
<h1>${h(merchant.name)}</h1><p class="muted">Paga con CoDi desde la app de tu banco.</p>
${notReady ? `<p class="demo">Este negocio está activando CoDi con Banxico (estado: ${h(merchant.codi_status)}). Pronto podrás pagar aquí.</p>` : ''}
<div class="card">${list || '<p class="muted">Aún no hay productos.</p>'}
 <div class="total"><span>Total</span><span id="total">$0.00</span></div></div>
<div class="card">
 <label>¿Cómo quieres pagar?</label>
 <select id="method"><option value="QR">Mostrar QR CoDi para escanear</option><option value="PN">Mandar cobro a mi celular (CoDi)</option></select>
 <div id="phoneBox" style="display:none"><label>Celular (10 dígitos, el ligado a tu app bancaria)</label><input id="phone" inputmode="numeric" maxlength="10"></div>
 <button class="btn" id="pay" ${notReady ? 'disabled' : ''}>Pagar</button> <span id="msg" class="err"></span>
</div>`, {
    script: `
const slug=${JSON.stringify(merchant.slug)};const cart={};
const fmt=n=>n.toLocaleString('es-MX',{style:'currency',currency:'MXN'});
function render(){let t=0;document.querySelectorAll('.prod').forEach(el=>{const q=cart[el.dataset.id]||0;el.querySelector('span').textContent=q;t+=q*Number(el.dataset.price)});document.getElementById('total').textContent=fmt(t)}
document.querySelectorAll('.qty button').forEach(b=>b.onclick=()=>{const id=b.closest('.prod').dataset.id;cart[id]=Math.max(0,(cart[id]||0)+Number(b.dataset.d));render()});
const method=document.getElementById('method');method.onchange=()=>document.getElementById('phoneBox').style.display=method.value==='PN'?'block':'none';
document.getElementById('pay').onclick=async()=>{const items=Object.entries(cart).filter(([,q])=>q>0).map(([productId,qty])=>({productId:Number(productId),qty}));
 const msg=document.getElementById('msg');msg.textContent='';if(!items.length){msg.textContent='Agrega al menos un producto';return}
 const r=await fetch('/api/orders',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({slug,items,method:method.value,phone:document.getElementById('phone').value})});
 const d=await r.json();if(!r.ok){msg.textContent=d.error||'Error';return}location.href='/p/'+d.code};`,
  });
}

export function payPage(order, merchant) {
  const items = JSON.parse(order.items_json || '[]');
  const lines = items.map((l) => `<tr><td>${l.qty} × ${h(l.name)}</td><td style="text-align:right">${money(l.subtotal)}</td></tr>`).join('');
  return layout(`Pago ${merchant.name}`, `
<div class="card qr">
 <h1>${h(merchant.name)}</h1>
 <div class="total" style="justify-content:center;gap:10px"><span>${money(order.total)}</span></div>
 <p class="muted">${h(order.concept)}</p>
 <div id="pending" ${order.status === 'PAID' ? 'style="display:none"' : ''}>
  ${order.method === 'PN'
    ? `<p>Te enviamos un cobro CoDi al celular <b>••••${h((order.customer_phone || '').slice(-4))}</b>. Ábrelo en la app de tu banco y autorízalo.</p>`
    : `<img alt="QR CoDi" src="${order.qr_image}"><p>Escanéalo con la app de tu banco (CoDi).</p>`}
  <p class="muted">Esperando confirmación del pago…</p>
  ${isMock() ? `<button class="btn alt" id="sim">Simular pago (demo)</button>` : ''}
 </div>
 <div id="paid" ${order.status === 'PAID' ? '' : 'style="display:none"'}><p class="ok" style="font-size:24px">✅ ¡Pago recibido!</p><p>Pedido #${h(order.code)}</p></div>
</div>
${lines ? `<div class="card"><table>${lines}</table></div>` : ''}`, {
    script: `
const code=${JSON.stringify(order.code)};
async function poll(){const r=await fetch('/api/orders/'+code);const d=await r.json();if(d.status==='PAID'){document.getElementById('pending').style.display='none';document.getElementById('paid').style.display='block';return}setTimeout(poll,2500)}
poll();const s=document.getElementById('sim');if(s)s.onclick=()=>fetch('/dev/simulate-payment/'+code,{method:'POST'});`,
  });
}

export function panelPage(merchant, { products, orders, summary, storeUrl, botUrl, flash }) {
  const prodRows = products.map((p) => `<tr><td>${h(p.name)}</td><td>${money(p.price)}</td>
   <td><form method="post" action="/panel/${h(merchant.panel_token)}/productos/${p.id}/borrar" style="margin:0"><button class="btn alt sm">Quitar</button></form></td></tr>`).join('');
  const orderRows = orders.map((o) => `<tr><td>${h(localTime(o.created_at))}</td><td>${h(o.concept)}</td><td>${money(o.total)}</td>
   <td>${h(o.channel)}/${h(o.method)}</td><td><span class="badge ${h(o.status)}">${h(o.status)}</span></td></tr>`).join('');
  return layout(`Panel ${merchant.name}`, `
<h1>${h(merchant.name)}</h1>
<p>CoDi: <span class="badge ${h(merchant.codi_status)}">${h(merchant.codi_status)}</span> · CLABE ••••${h(merchant.clabe.slice(-4))}
 ${merchant.codi_status !== 'ACTIVE' ? `<form method="post" action="/panel/${h(merchant.panel_token)}/estado" style="display:inline"><button class="btn alt sm">Revisar estado</button></form>` : ''}</p>
${flash ? `<p class="ok">${h(flash)}</p>` : ''}
<div class="grid">
 <div class="card"><div class="muted">Ventas de hoy</div><div class="stat">${money(summary.todayTotal)}</div><div class="muted">${summary.todayCount} pagos</div></div>
 <div class="card"><div class="muted">Total cobrado</div><div class="stat">${money(summary.allTotal)}</div><div class="muted">${summary.allCount} pagos</div></div>
 <div class="card"><div class="muted">Pendientes</div><div class="stat">${summary.pending}</div></div>
</div>
<div class="card"><h2>Comparte tu tienda</h2>
 <label>Link de tu tienda</label><code class="box">${h(storeUrl)}</code>
 ${botUrl ? `<label>Bot vendedor en Telegram</label><code class="box">${h(botUrl)}</code>` : ''}
 <p class="muted" style="font-size:13px">Guarda este panel en favoritos: su link es tu llave de acceso, no lo compartas.</p>
</div>
<div class="card"><h2>Cobro rápido (QR de mostrador)</h2>
 <form method="post" action="/panel/${h(merchant.panel_token)}/cobro" class="row">
  <div><label>Monto</label><input name="amount" type="number" step="0.01" min="1" required></div>
  <div><label>Concepto</label><input name="concept" maxlength="40" placeholder="Consumo mesa 3"></div>
  <div style="flex:0;align-self:end"><button class="btn">Generar QR</button></div>
 </form></div>
<div class="card"><h2>Catálogo</h2><table>${prodRows || '<tr><td class="muted">Sin productos</td></tr>'}</table>
 <form method="post" action="/panel/${h(merchant.panel_token)}/productos" style="margin-top:12px">
  <label>Agregar productos (escríbelos como quieras)</label>
  <textarea name="catalog" rows="3" placeholder="Torta de milanesa $55&#10;Refresco 25"></textarea>
  <button class="btn">Agregar con IA</button></form></div>
<div class="card"><h2>Últimos cobros</h2><table><tr><th>Fecha</th><th>Concepto</th><th>Monto</th><th>Canal</th><th>Estado</th></tr>${orderRows || '<tr><td colspan="5" class="muted">Aún no hay cobros</td></tr>'}</table></div>
`, { script: 'setTimeout(()=>location.reload(),20000)' });
}

export function messagePage(title, text) {
  return layout(title, `<div class="card"><h1>${h(title)}</h1><p>${h(text)}</p><a class="btn alt" href="/">Volver</a></div>`);
}
