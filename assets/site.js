(() => {
  const menu = document.querySelector('.menu');
  const narrow = matchMedia('(max-width:740px)');
  function closeMenu() {
    menu.hidden = !narrow.matches;
    menu.setAttribute('aria-expanded', 'false');
  }
  closeMenu();
  narrow.addEventListener('change', closeMenu);
  menu.addEventListener('click', () => {
    menu.setAttribute('aria-expanded', menu.getAttribute('aria-expanded') !== 'true');
  });
  document.addEventListener('click', e => {
    if (!menu.contains(e.target)) closeMenu();
  });
  document.addEventListener('focusin', e => {
    if (!e.target.closest('.bar')) closeMenu();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
      closeMenu();
      menu.focus();
    }
  });
})();
