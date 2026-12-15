// Muestra el campo de anticipo solo cuando el vendedor elige "anticipo + resto contra entrega".
const box = document.getElementById('anticipoBox');
const radios = document.querySelectorAll('input[name="modo"]');
if (box && radios.length) {
  const sync = () => {
    const anticipo = document.querySelector('input[name="modo"]:checked')?.value === 'anticipo';
    box.hidden = !anticipo;
    box.querySelector('input').required = anticipo;
  };
  radios.forEach((r) => r.addEventListener('change', sync));
  sync();
}
