// Página de pago: espera la confirmación, muestra el tiempo restante y permite "Ya pagué".
(() => {
  const box = document.getElementById('order');
  if (!box) return;
  const code = box.dataset.code;
  const isStatic = box.dataset.static === '1';
  const expires = box.dataset.expires ? new Date(box.dataset.expires) : null;
  const $ = (id) => document.getElementById(id);
  const fmt = (n) => Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
  const FULFILL = { NEW: 'Nuevo', PREPARING: 'Preparando', READY: 'Listo', DELIVERED: 'Entregado' };
  let delay = 2500;

  const isTicket = box.dataset.ticket === '1';
  function show(d) {
    if (d.status === 'PAID' && isTicket && box.dataset.status !== 'PAID') { location.reload(); return; }
    if (d.status === 'PAID') {
      $('pending').hidden = true; $('expired').hidden = true; $('paid').hidden = false;
      if ($('guide')) $('guide').hidden = true;
      if (d.paidAt && !$('paidAt').textContent) $('paidAt').textContent = new Date(d.paidAt).toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
      const f = $('fulfillment');
      if (f && d.fulfillment) { f.textContent = FULFILL[d.fulfillment]; f.className = 'badge ' + d.fulfillment; }
    } else if (d.status === 'EXPIRED') {
      $('pending').hidden = true; $('expired').hidden = false;
    } else if (d.status === 'PARTIAL') {
      $('partial').hidden = false; $('remaining').textContent = fmt(d.remaining);
    }
  }

  async function poll() {
    try {
      const r = await fetch('/api/orders/' + code);
      if (r.ok) {
        const d = await r.json();
        show(d);
        // Pedido pagado: seguimos consultando más lento para mostrar el estado de entrega.
        if (d.status === 'EXPIRED' || (d.status === 'PAID' && (isTicket || d.kind !== 'ORDER' || d.fulfillment === 'DELIVERED'))) return;
        if (d.status === 'PAID') delay = 15000;
      }
    } catch (_) { /* reintenta */ }
    setTimeout(poll, delay);
  }
  if (!isStatic) poll();

  const timer = $('timer');
  if (timer && expires) {
    const tick = () => {
      const s = Math.max(0, Math.floor((expires - Date.now()) / 1000));
      timer.textContent = s > 0 ? `(vence en ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')})` : '(vencido)';
      if (s > 0) setTimeout(tick, 1000);
    };
    tick();
  }

  const check = $('check');
  if (check) check.addEventListener('click', async () => {
    check.disabled = true;
    $('checkMsg').textContent = 'Revisando con tu banco…';
    try {
      const r = await fetch('/api/orders/' + code + '/verificar', { method: 'POST' });
      const d = await r.json();
      show(d);
      $('checkMsg').textContent = d.status === 'PAID' ? '' : 'Aún no vemos el pago. Puede tardar unos segundos; vuelve a intentar.';
    } catch (_) { $('checkMsg').textContent = 'No se pudo revisar, intenta de nuevo.'; }
    setTimeout(() => { check.disabled = false; }, 5000);
  });

  const pushBtn = $('pushBtn');
  if (pushBtn) pushBtn.addEventListener('click', async () => {
    const phone = $('pushPhone').value.replace(/\D/g, '');
    const out = $('pushMsg');
    if (phone.length !== 10) { out.className = 'err'; out.textContent = 'Escribe 10 dígitos.'; return; }
    pushBtn.disabled = true;
    try {
      const r = await fetch(`/api/orders/${code}/push`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'No se pudo enviar');
      out.className = 'ok'; out.textContent = `Listo: abre la app de tu banco, te llegó el cobro al ••••${d.last4}.`;
    } catch (e) { out.className = 'err'; out.textContent = e.message; pushBtn.disabled = false; }
  });

  const post = async (path, body) => {
    const r = await fetch(`/api/orders/${code}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
    const d = await r.json(); if (!r.ok) throw new Error(d.error || 'No se pudo completar'); return d;
  };
  const rec = $('receivedBtn');
  if (rec) rec.addEventListener('click', async () => { try { await post('recibido'); location.reload(); } catch (e) { $('protMsg').className = 'err small'; $('protMsg').textContent = e.message; } });
  const dis = $('disputeBtn');
  if (dis) dis.addEventListener('click', async () => { try { await post('reclamo', { reason: $('disputeReason').value }); location.reload(); } catch (e) { $('protMsg').className = 'err small'; $('protMsg').textContent = e.message; } });

  const sim = $('sim');
  if (sim) sim.addEventListener('click', async () => {
    await fetch('/dev/simulate-payment/' + code, { method: 'POST' });
    if (isStatic) sim.textContent = '✅ Pago simulado de $50 registrado';
  });
})();

// Respaldo para quien no tiene CoDi: compartir el cobro con alguien de confianza que pague por él.
const shareLink = document.getElementById('shareLink');
if (shareLink) shareLink.addEventListener('click', async () => {
  const url = shareLink.dataset.url;
  const msgEl = document.getElementById('shareMsg');
  try {
    if (navigator.share) await navigator.share({ title: 'Cobro CoDi', text: '¿Me ayudas a pagar este cobro con CoDi desde tu app bancaria?', url });
    else { await navigator.clipboard.writeText(url); msgEl.textContent = 'Link copiado'; }
  } catch { /* el usuario canceló */ }
});
