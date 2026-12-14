// Refresca el panel cada 20 s para ver ventas nuevas, salvo que el comercio esté escribiendo.
(() => {
  setInterval(() => {
    const a = document.activeElement;
    const typing = a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName);
    if (!typing && !document.hidden) location.reload();
  }, 20000);
})();
