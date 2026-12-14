// Muestra el campo de anticipo solo cuando el vendedor elige "anticipo + resto contra entrega".
const modo = document.getElementById('modo');
const box = document.getElementById('anticipoBox');
if (modo && box) {
  const sync = () => { box.hidden = modo.value !== 'anticipo'; box.querySelector('input').required = !box.hidden; };
  modo.addEventListener('change', sync);
  sync();
}
