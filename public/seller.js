// Pantalla del vendedor: compartir el cobro y avisar (verde + vibración + sonido) cuando Pey confirma el pago.
(() => {
  const box = document.getElementById('seller');
  if (!box) return;
  const { code, url, msg } = box.dataset;
  const $ = (id) => document.getElementById(id);

  const share = $('shareBtn');
  if (share) share.addEventListener('click', async () => {
    if (navigator.share) { try { await navigator.share({ title: 'Cobro CoDi', text: msg, url }); } catch (_) { /* cancelado */ } return; }
    // Escritorio: abre el diálogo de Facebook para compartir el link.
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, '_blank', 'noopener');
  });
  const copy = $('copyBtn');
  if (copy) copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(msg); } catch (_) {
      const t = document.createElement('textarea'); t.value = msg; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove();
    }
    $('copied').hidden = false; setTimeout(() => { $('copied').hidden = true; }, 2000);
  });
  const sim = $('sim');
  if (sim) sim.addEventListener('click', () => fetch(`/dev/simulate-payment/${code}`, { method: 'POST' }));

  function beep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.18].forEach((t) => { const o = ctx.createOscillator(); const g = ctx.createGain(); o.frequency.value = 880; o.connect(g); g.connect(ctx.destination); g.gain.value = 0.15; o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.12); });
    } catch (_) { /* sin audio */ }
  }
  const SEAL = '<div class="seal"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></div>';
  function paint(cls, title, text, icon) {
    const b = $('banner');
    b.className = `state ${cls}`;
    $('bannerTitle').textContent = title;
    $('bannerText').textContent = text;
    if (icon !== undefined) $('stateIcon').innerHTML = icon;
  }
  function setState(status, d) {
    if (status === 'PAID') {
      paint('paid', 'PAGO VERIFICADO', 'Pey confirmó que el dinero entró a tu cuenta. Ya puedes entregar.', SEAL);
      $('tlPaid')?.classList.add('on');
      $('share').hidden = true; $('paidInfo').hidden = false;
      if (navigator.vibrate) navigator.vibrate([150, 80, 150]); beep();
      setTimeout(() => location.reload(), 2600); // deja ver el sello y luego muestra la captura del código de entrega
    } else if (status === 'PARTIAL') {
      paint('partial', 'PAGO INCOMPLETO', `Faltan ${Number(d.remaining).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })}. No entregues todavía.`);
    } else if (status === 'EXPIRED' || status === 'FAILED') {
      paint('dead', 'COBRO VENCIDO', 'No llegó el pago a tiempo. Genera un cobro nuevo antes de entregar.', '<div class="radar"><b>✕</b></div>');
      $('share').hidden = true;
    }
  }
  let current = box.dataset.status;
  async function poll() {
    try {
      const r = await fetch(`/api/orders/${code}`);
      if (r.ok) { const d = await r.json(); if (d.status !== current) { current = d.status; setState(d.status, d); } }
    } catch (_) { /* reintenta */ }
    if (!['PAID', 'EXPIRED', 'FAILED'].includes(current)) setTimeout(poll, 2000);
  }
  if (!['PAID', 'EXPIRED', 'FAILED'].includes(current)) setTimeout(poll, 2000);
})();
