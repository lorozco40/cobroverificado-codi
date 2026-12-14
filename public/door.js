// Escáner de la puerta: lee el QR del boleto con la cámara (BarcodeDetector) o con código manual.
(() => {
  const box = document.getElementById('door');
  if (!box) return;
  const door = box.dataset.door;
  const $ = (id) => document.getElementById(id);
  const STYLE = {
    VALID: ['#0f9d58', '✅ PASA'], USED: ['#b26a00', '⚠️ YA SE USÓ'], WRONG_EVENT: ['#a12', '❌ BOLETO DE OTRO EVENTO'], NOT_FOUND: ['#a12', '❌ BOLETO NO VÁLIDO'],
  };
  let lastCode = '';
  let lastAt = 0;
  let busy = false;

  async function validate(code) {
    if (!code || busy) return;
    if (code === lastCode && Date.now() - lastAt < 4000) return; // evita lecturas dobles del mismo QR
    busy = true; lastCode = code; lastAt = Date.now();
    try {
      const r = await fetch(`/api/puerta/${door}/checkin`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
      const d = await r.json();
      const [bg, title] = STYLE[d.result] || ['#a12', d.error || 'Error'];
      const who = d.holder ? `<div style="font-size:18px;font-weight:600;margin-top:6px">${escapeHtml(d.holder)} · boleto ${d.seq} de ${d.of}</div>` : '';
      const when = d.result === 'USED' && d.checkedInAt ? `<div style="font-size:15px;font-weight:500">Entró: ${new Date(d.checkedInAt).toLocaleTimeString('es-MX')}</div>` : '';
      const res = $('result');
      res.style.background = bg; res.innerHTML = title + who + when; res.hidden = false;
      if (navigator.vibrate) navigator.vibrate(d.result === 'VALID' ? 120 : [80, 60, 80]);
      if (d.stats) $('stats').innerHTML = `Entraron <b>${d.stats.used}</b> de ${d.stats.sold} boletos vendidos`;
    } catch (_) { /* reintenta en la siguiente lectura */ }
    busy = false;
  }
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  $('manual').addEventListener('submit', (e) => { e.preventDefault(); validate($('code').value.trim()); $('code').value = ''; lastCode = ''; });

  $('start').addEventListener('click', async () => {
    if (!('BarcodeDetector' in window)) { $('camHelp').hidden = false; return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      const video = $('cam');
      video.srcObject = stream; video.hidden = false; await video.play();
      $('start').hidden = true;
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const loop = async () => {
        try { const codes = await detector.detect(video); if (codes[0]) await validate(codes[0].rawValue); } catch (_) { /* cuadro sin QR */ }
        requestAnimationFrame(loop);
      };
      loop();
    } catch (_) { $('camHelp').hidden = false; }
  });
})();
