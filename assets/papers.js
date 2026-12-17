(() => {
  const page = document.querySelector('.papers-page');
  const filters = page.querySelector('.paper-filters');
  const topics = [...filters.querySelectorAll('button')];
  const query = page.querySelector('#paper-query');
  const years = page.querySelectorAll('.paper-year');
  const noResults = page.querySelector('.paper-empty');
  const count = page.querySelector('#paper-count');
  const status = page.querySelector('#paper-status');
  const viewer = page.querySelector('#paper-viewer');
  const url = new URL(location.href);
  let topic = topics.find(button => button.dataset.topic === url.searchParams.get('topic'))?.dataset.topic || '';

  // Let "xray", "x-ray" and "X ray" match the same papers.
  const fold = value => value.normalize('NFKD').toLowerCase().replace(/[^\p{Letter}\p{Number}]/gu, '');
  const records = [...page.querySelectorAll('.pub')].map(paper => {
    const ids = paper.dataset.topics.split(' ');
    const labels = topics.filter(btn => ids.includes(btn.dataset.topic)).map(btn => btn.textContent);
    const year = paper.closest('.paper-year').querySelector('h2').textContent;
    const text = [paper.id, year, paper.dataset.keywords, ...labels,
      ...[...paper.querySelectorAll('.venue, h3, .auth')].map(el => el.textContent)];
    return {paper, ids, text: fold(text.join(' '))};
  });

  function applyFilters(save) {
    const tokens = query.value.trim().split(/\s+/).map(fold);
    let matches = 0;
    for (const {paper, ids, text} of records) {
      const matchesTopic = !topic || ids.includes(topic);
      paper.hidden = !(matchesTopic && tokens.every(t => text.includes(t)));
      if (!paper.hidden) matches++;
    }
    for (const group of years) group.hidden = !group.querySelector('.pub:not([hidden])');
    for (const button of topics) button.setAttribute('aria-pressed', button.dataset.topic === topic);
    count.textContent = matches;
    status.textContent = matches + (matches === 1 ? ' publication' : ' publications');
    noResults.hidden = matches !== 0;

    if (save) {
      url.hash = '';
      if (topic) url.searchParams.set('topic', topic);
      else url.searchParams.delete('topic');
      if (query.value.trim()) url.searchParams.set('q', query.value.trim());
      else url.searchParams.delete('q');
      history.replaceState(history.state, '', url);
    }
  }

  page.querySelector('.paper-search').hidden = false;
  filters.hidden = false;
  query.value = url.searchParams.get('q') || '';
  applyFilters(false);
  query.addEventListener('input', () => applyFilters(true));
  for (const button of topics) button.addEventListener('click', () => {
    topic = button.dataset.topic;
    applyFilters(true);
  });
  noResults.querySelector('button').addEventListener('click', () => {
    query.value = '';
    topic = '';
    applyFilters(true);
    query.focus();
  });
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !event.ctrlKey && !event.altKey && !event.metaKey &&
        !viewer.open && !event.target.matches('input, textarea, [contenteditable]')) {
      event.preventDefault();
      query.focus();
    }
  });

  // Native links open individual figures when dialog support or JS is missing.
  if (!viewer.showModal) return;
  const caption = viewer.querySelector('#paper-caption');
  const image = new Image();
  const openImage = viewer.querySelector('a');
  const steps = viewer.querySelectorAll('[data-step]');
  let figures, index;
  function showFigure(i) {
    index = (i + figures.length) % figures.length;
    const figure = figures[index];
    caption.textContent = figure.closest('.pub').querySelector('h3').textContent;
    image.alt = figure.querySelector('img').alt;
    image.src = openImage.href = figure.href;
    viewer.querySelector('.paper-figure').replaceChildren(image);
    for (const step of steps) step.hidden = figures.length < 2;
  }
  for (const figure of page.querySelectorAll('a.preview')) {
    figure.setAttribute('aria-haspopup', 'dialog');
    figure.addEventListener('click', event => {
      if (event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      figures = [...page.querySelectorAll('.pub:not([hidden]) a.preview')];
      showFigure(figures.indexOf(figure));
      viewer.showModal();
    });
  }
  for (const step of steps) step.addEventListener('click', () => showFigure(index + Number(step.dataset.step)));
  viewer.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') showFigure(index - 1);
    if (event.key === 'ArrowRight') showFigure(index + 1);
  });
  viewer.addEventListener('click', event => {
    if (event.target !== viewer) return;
    const rect = viewer.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) viewer.close();
  });
})();
