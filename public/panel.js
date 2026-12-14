// Panel: consulta los webhooks de Pey cada 3 s; cuando llega uno nuevo, recarga para mostrar el pedido pagado.
(() => {
  const box = document.getElementById('events');
  if (!box) return;
  let last = box.dataset.last || '';
  const typing = () => { const a = document.activeElement; return a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName); };
  async function poll() {
    try {
      const r = await fetch('/panel/eventos', { headers: { accept: 'application/json' } });
      if (r.ok) {
        const { events } = await r.json();
        const newest = events[0]?.webhook_id || '';
        if (newest && newest !== last && !typing()) { location.reload(); return; }
        last = newest || last;
      }
    } catch (_) { /* reintenta */ }
    setTimeout(poll, document.hidden ? 10000 : 3000);
  }
  setTimeout(poll, 3000);
})();
