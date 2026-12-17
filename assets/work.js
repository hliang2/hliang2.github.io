(() => {
  const viewer = document.querySelector('#viewer');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const players = [];
  let large;
  function refresh() { players.forEach(sync => sync()); }

  // Keep both views locked to a single video frame, including while seeking.
  function compareScene(demo, video) {
    const scene = demo.querySelector('.scene');
    const compare = demo.querySelector('.compare');
    const wipe = demo.querySelector('.wipe');
    const slider = wipe.querySelector('input');
    const canvas = demo.querySelector('canvas');
    const ctx = canvas.getContext('2d', {alpha: false});
    if (!ctx) return () => {};
    const poster = new Image();
    poster.src = video.poster;
    const render = () => {
      if (canvas.hidden) return;
      const source = video.readyState >= 2 ? video : poster;
      if (source === poster && !poster.naturalWidth) return;
      const split = Math.round(slider.valueAsNumber * canvas.width / 100);
      // The recording has a 24-pixel caption strip above the two 768x432 views.
      if (split) ctx.drawImage(source,0,24,split,432,0,0,split,432);
      const width = canvas.width - split;
      if (width) ctx.drawImage(source,768+split,24,width,432,split,0,width,432);
    };
    const toggle = active => {
      canvas.hidden = wipe.hidden = !active;
      scene.classList.toggle('comparing', active);
      compare.setAttribute('aria-label', active ? 'Show both videos side by side' : 'Compare with a draggable divider');
      compare.title = active ? 'Show side by side' : 'Drag to compare';
      compare.lastChild.textContent = active ? 'Side by side' : 'Compare';
      render();
    };
    slider.addEventListener('input', () => {
      wipe.style.setProperty('--split', slider.value + '%');
      slider.setAttribute('aria-valuetext', Math.round(slider.valueAsNumber) + '% original');
      render();
    });
    poster.addEventListener('load', render);
    compare.hidden = false;
    compare.addEventListener('click', () => {
      toggle(canvas.hidden);
      if (!large) demo.scrollIntoView({block: 'nearest'});
    });
    toggle(false);
    return render;
  }

  for (const demo of document.querySelectorAll('.demo')) {
    const project = demo.closest('article');
    const name = project.querySelector('h3').textContent;
    const video = demo.querySelector('video');
    const toggle = demo.querySelector('.play');
    const progress = demo.querySelector('.controls input');
    const readout = demo.querySelector('.readout');
    const expand = demo.querySelector('.expand');
    const rotation = project.id === 'carousel';
    const compare = project.id === 'splatshot' ? compareScene(demo, video) : null;
    let visible = false, enabled = !reduced.matches, frame;
    function display() {
      const ratio = video.duration ? video.currentTime / video.duration : 0;
      const deg = 2 * Math.min(179, Math.floor(ratio * 180));
      const value = rotation ? deg + '°' : video.currentTime.toFixed(1) + 's';
      readout.textContent = value;
      progress.value = Math.round(ratio * 1000);
      progress.style.setProperty('--played', (ratio * 100) + '%');
      progress.setAttribute('aria-valuetext', value);
      if (compare) compare();
    }
    function loop() {
      display();
      if (!video.paused) frame = requestAnimationFrame(loop);
    }
    function state() {
      const action = video.paused ? 'Play' : 'Pause';
      toggle.classList.toggle('playing', !video.paused);
      toggle.title = action;
      toggle.setAttribute('aria-label', action + ' ' + name);
      cancelAnimationFrame(frame);
      loop();
    }
    function sync() {
      if (enabled && !document.hidden && !viewer.open && (large ? large === demo : visible)) {
        video.play().catch(state);
      } else video.pause();
    }
    players.push(sync);
    video.controls = false;
    demo.querySelector('.controls').hidden = false;
    video.addEventListener('play', state);
    video.addEventListener('pause', state);
    video.addEventListener('seeked', display);
    video.addEventListener('loadeddata', display);
    toggle.addEventListener('click', () => {
      enabled = video.paused;
      sync();
    });
    function seek(fraction) {
      if (enabled) {
        enabled = false;
        video.pause();
      }
      if (!video.duration) return;
      video.currentTime = Math.max(0, Math.min(fraction * video.duration, video.duration - .015));
      display();
    }
    progress.addEventListener('input', () => seek(progress.valueAsNumber / 1000));
    reduced.addEventListener('change', () => {
      enabled = !reduced.matches;
      sync();
    });
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && video.preload === 'none') video.preload = 'metadata';
      sync();
    }).observe(demo);
    state();

    if (rotation) {
      let drag;
      video.title = 'Drag horizontally to change the view';
      video.addEventListener('pointerdown', e => {
        if (e.button !== 0 || !e.isPrimary) return;
        video.setPointerCapture(e.pointerId);
        drag = {x:e.clientX, at:video.currentTime / (video.duration || 6)};
      });
      video.addEventListener('pointermove', e => {
        if (drag && e.isPrimary && Math.abs(e.clientX - drag.x) > 3) {
          const turn = drag.at + (e.clientX - drag.x) / video.clientWidth;
          seek(turn - Math.floor(turn));
        }
      });
      video.addEventListener('lostpointercapture', () => { drag = null; });
      const reference = demo.querySelector('.reference');
      const picks = project.querySelectorAll('[data-example]');
      for (const pick of picks) pick.addEventListener('click', () => {
        if (pick.getAttribute('aria-pressed') === 'true') return;
        for (const other of picks) other.setAttribute('aria-pressed', other === pick);
        const path = 'assets/publications/carousel-' + pick.dataset.example;
        reference.alt = pick.querySelector('img').alt;
        reference.src = path + '.jpg';
        video.poster = path + '-poster.jpg';
        video.src = path + '.mp4';
        video.setAttribute('aria-label', '360° view of ' + reference.alt);
        state();
        sync();
      });
    }

    // The expanded view retains the video and its place in the timeline.
    function enlarge(on) {
      large = on ? demo : null;
      project.style.minHeight = on ? project.offsetHeight + 'px' : '';
      demo.classList.toggle('large',on);
      expand.setAttribute('aria-label', (on ? 'Close ' : 'Expand ') + name);
      expand.title = on ? 'Close' : 'Expand';
      for (let node = demo; node !== document.body; node = node.parentElement) {
        for (const sibling of node.parentElement.children) {
          if (sibling !== node) sibling.inert = on;
        }
      }
      expand.focus({preventScroll:true});
      refresh();
    }
    expand.addEventListener('click', () => enlarge(!large));
    demo.addEventListener('click', e => { if (large && e.target === demo) enlarge(false); });
    demo.addEventListener('keydown', e => { if (large && e.key === 'Escape') enlarge(false); });
  }

  document.addEventListener('visibilitychange',refresh);

  const open = document.querySelector('#open-viewer');
  const canvas = viewer.querySelector('canvas');
  const reset = viewer.querySelector('.view-help button');
  const help = viewer.querySelector('.view-help span');
  const status = viewer.querySelector('[role=status]');
  const alternate = viewer.querySelector('video');
  let instance, loading = false;
  open.hidden = !viewer.showModal;
  open.addEventListener('click', async () => {
    viewer.showModal();
    refresh();
    if (loading) return;
    status.hidden = false;
    reset.hidden = canvas.hidden = false;
    alternate.hidden = true;
    loading = true;
    try {
      const {createViewer} = await import('./viewer.js');
      instance = await createViewer(canvas);
      if (!viewer.open) {
        instance.destroy();
        instance = null;
      } else canvas.focus({preventScroll: true});
      help.textContent = 'Drag to rotate · Scroll or pinch to zoom';
    } catch {
      reset.hidden = canvas.hidden = true;
      alternate.hidden = false;
      help.textContent = 'The 3D viewer is unavailable. Play the generated video instead.';
      if (viewer.open && !reduced.matches) alternate.play().catch(() => {});
    } finally {
      status.hidden = true;
      loading = false;
    }
  });
  viewer.querySelector('.close').addEventListener('click', () => viewer.close());
  reset.addEventListener('click', () => instance?.reset());
  viewer.addEventListener('click', e => { if (e.target === viewer) viewer.close(); });
  viewer.addEventListener('close', () => {
    instance?.destroy();
    instance = null;
    alternate.pause();
    refresh();
  });
})();
