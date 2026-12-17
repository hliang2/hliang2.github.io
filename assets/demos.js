// Only play visible demos. Keep an explicit pause across scrolling and example changes.
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
for (const demo of document.querySelectorAll('[data-demo]')) {
  const video = demo.querySelector('video');
  const toggle = demo.querySelector('.playback');
  const label = demo.dataset.demo;
  let enabled = !motion.matches;
  let visible = false;
  function updateButton() {
    const action = video.paused ? 'Play' : 'Pause';
    toggle.setAttribute('aria-label', action + ' ' + label);
    toggle.title = action;
    toggle.classList.toggle('playing', !video.paused);
  }
  function syncVideo() {
    if (visible && enabled && !document.hidden) {
      video.play().catch(updateButton);
    } else video.pause();
  }
  video.controls = false;
  toggle.hidden = false;
  video.addEventListener('play', updateButton);
  video.addEventListener('pause', updateButton);
  toggle.addEventListener('click', () => {
    enabled = video.paused;
    syncVideo();
  });
  updateButton();
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncVideo();
  }).observe(video);
  document.addEventListener('visibilitychange', syncVideo);
  motion.addEventListener('change', () => {
    enabled = !motion.matches;
    syncVideo();
  });
  const examples = demo.querySelectorAll('[data-example]');
  for (const button of examples) {
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'true') return;
      for (const other of examples) other.setAttribute('aria-pressed', String(other === button));
      const base = 'assets/publications/carousel-' + button.dataset.example;
      const reference = demo.querySelector('.reference');
      reference.src = base + '.jpg';
      reference.alt = button.querySelector('img').alt;
      video.poster = base + '-poster.jpg';
      video.src = base + '.mp4';
      video.setAttribute('aria-label', '360° view of ' + reference.alt);
      updateButton();
      syncVideo();
    });
  }
}
