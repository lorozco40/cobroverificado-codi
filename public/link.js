(() => {
  const m = document.getElementById('method');
  if (m) m.addEventListener('change', () => { document.getElementById('phoneBox').hidden = m.value !== 'PN'; });
})();
