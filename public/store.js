// Carrito de la tienda pública.
(() => {
  const store = document.getElementById('store');
  if (!store) return;
  const slug = store.dataset.slug;
  const cart = {};
  const fmt = (n) => n.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
  const render = () => {
    let t = 0;
    document.querySelectorAll('.prod').forEach((el) => {
      const q = cart[el.dataset.id] || 0;
      el.querySelector('.qty span').textContent = q;
      t += q * Number(el.dataset.price);
    });
    document.getElementById('total').textContent = fmt(t);
  };
  document.querySelectorAll('.qty button').forEach((b) => b.addEventListener('click', () => {
    const id = b.closest('.prod').dataset.id;
    cart[id] = Math.min(99, Math.max(0, (cart[id] || 0) + Number(b.dataset.d)));
    render();
  }));
  const method = document.getElementById('method');
  method.addEventListener('change', () => { document.getElementById('phoneBox').hidden = method.value !== 'PN'; });
  const pay = document.getElementById('pay');
  pay.addEventListener('click', async () => {
    const msg = document.getElementById('msg');
    msg.textContent = '';
    const items = Object.entries(cart).filter(([, q]) => q > 0).map(([productId, qty]) => ({ productId: Number(productId), qty }));
    if (!items.length) { msg.textContent = 'Agrega al menos un producto'; return; }
    const phone = document.getElementById('phone').value.replace(/\D/g, '');
    if (method.value === 'PN' && phone.length !== 10) { msg.textContent = 'Escribe tu celular a 10 dígitos'; return; }
    pay.disabled = true; pay.textContent = 'Generando cobro…';
    try {
      const r = await fetch('/api/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug, items, method: method.value, phone }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'No se pudo generar el cobro');
      location.href = '/p/' + d.code;
    } catch (e) {
      msg.textContent = e.message; pay.disabled = false; pay.textContent = 'Pagar';
    }
  });
})();
