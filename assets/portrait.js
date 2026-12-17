(() => {
  const stage = document.querySelector('.portrait');
  const canvas = stage.querySelector('canvas');
  const still = stage.querySelector('.still');
  const photo = stage.querySelector('.photo');
  const modes = [...stage.querySelectorAll('div.modes button')];
  const hint = stage.querySelector('.hint');
  const caption = stage.querySelector('figcaption');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  let ready = false;
  let render = () => {};

  function mode(usePhoto) {
    photo.hidden = !usePhoto;
    canvas.hidden = usePhoto || !ready;
    still.hidden = usePhoto || ready;
    modes.forEach((button, i) => button.setAttribute('aria-pressed', i === Number(usePhoto)));
    if (!usePhoto) render();
  }
  modes.forEach((button, i) => button.addEventListener('click', () => mode(i === 1)));
  hint.hidden = true;
  caption.hidden = false;
  function fallback() {
    ready = false;
    hint.hidden = true;
    mode(!photo.hidden);
  }
  canvas.addEventListener('webglcontextlost', fallback);

  // Janus is loaded only on request. Keep the original portrait and photo
  // available without allocating a second WebGL context.
  const demo = stage.querySelector('.janus-start');
  const janus = stage.querySelector('#janus-cloud');
  const prompt = stage.querySelector('.janus-prompt');
  const views = [...prompt.querySelectorAll('[data-yaw]')];
  let camera;
  async function openJanus() {
    if (demo.hasAttribute('aria-busy')) return;
    demo.setAttribute('aria-busy', 'true');
    try {
      if (!camera) {
        const {loadCloud, orbit} = await import('./janus/cloud.js');
        const points = await loadCloud('people');
        camera = orbit(janus, (yaw, tilt) => {
          views.forEach(button => button.setAttribute('aria-pressed',
            Math.abs(tilt)<1 && Math.abs((yaw%360+360)%360 - Number(button.dataset.yaw))<.5));
        }, () => {});
        camera.set(points);
      }
      stage.classList.add('show-janus');
      janus.hidden = prompt.hidden = false;
      janus.focus({preventScroll:true});
      camera.focus(0,true);
      if (motion.matches) camera.tour();
    } catch {
      location.href = demo.href;
    } finally {
      demo.removeAttribute('aria-busy');
    }
  }
  demo.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    openJanus();
  });
  views.forEach(button=>button.addEventListener('click',()=>camera.focus(Number(button.dataset.yaw))));
  function leaveJanus() {
    if (!camera || janus.hidden) return;
    camera.stop();
    prompt.hidden = janus.hidden = true;
    stage.classList.remove('show-janus');
    if (location.hash === '#janus') history.replaceState(null,'',location.pathname + location.search);
    demo.focus({preventScroll:true});
  }
  stage.querySelector('.janus-back').addEventListener('click', leaveJanus);
  stage.addEventListener('keydown',e=>{ if (e.key==='Escape') leaveJanus(); });
  if (location.hash === '#janus') openJanus();
  window.addEventListener('hashchange',()=>{ if (location.hash === '#janus') openJanus(); });

  async function setup() {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl) return;
    const [data] = await Promise.all([fetch('assets/portrait.bin').then(r => r.arrayBuffer()), photo.decode()]);
    const field = new Uint8Array(data);
    const n = 400;
    if (field.length !== n * n) return;
    const program = gl.createProgram();
    function attach(kind, code) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }

    attach(gl.VERTEX_SHADER, `#version 300 es
      layout(location = 0) in vec3 samplePoint;
      layout(location = 1) in vec4 noise;
      uniform sampler2D portrait;
      uniform vec2 view;
      uniform vec2 angle;
      out vec3 tint;
      void main() {
        vec2 uv = samplePoint.xy;
        float depth = samplePoint.z;
        float lum = dot(texture(portrait, uv).rgb, vec3(.27,.56,.17));
        float ink = 1.-smoothstep(.02,.98,lum);
        float edge = smoothstep(.50,.72,uv.x+.062*sin(uv.y*9.));
        float base = smoothstep(.68,1.,uv.y);
        float amount = min(1., edge + base + .3*(1.-smoothstep(.10,.25,uv.x)));
        float stray = pow(noise.w, 6.) * (amount*.89+.017);
        vec3 offset = (noise.xyz-.5) * (vec3(.0012)+vec3(.67,.37,.41)*stray);
        vec3 p = vec3((uv.x-.482)*depth/1.71, (.499-uv.y)*depth/1.71, 1.71-depth);
        p += offset + vec3(.23*stray*edge, .08*stray, 0.);
        vec2 c = cos(angle), s = sin(angle);
        p.xz = mat2(c.x,-s.x,s.x,c.x)*p.xz;
        p.yz = mat2(c.y,-s.y,s.y,c.y)*p.yz;
        vec2 frame = p.xy * (1.71/(1.71-p.z)) * 1.91;
        gl_Position = vec4(frame * vec2(view.y/view.x,1.),-p.z,1.);
        float fade = smoothstep(.80,1.,uv.y);
        float size = (.89+1.22*sqrt(ink)+.26*noise.y+.38*amount) * (1.-fade*.9);
        size += 1.42*stray;
        gl_PointSize = max(1.,size*view.y/400.);
        vec3 deep = vec3(.023,.057,.176);
        vec3 blue = vec3(.10,.26,.99);
        vec3 sky = vec3(.82,.89,1.);
        tint = mix(deep,blue,smoothstep(.12,.72,lum)+.08*(noise.x-.5));
        tint = mix(tint,sky,smoothstep(.44,.93,lum)*.98);
        tint = mix(tint,blue, min(1.,stray*6.+amount*.23));
        tint = mix(tint,vec3(.973,.973,.961),max(smoothstep(.85,1.,max(abs(frame.x)/1.32,abs(frame.y))),max(fade*.98,smoothstep(.18,.68,stray)*noise.z*.77)));
      }`);
    attach(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float;
      in vec3 tint;
      out vec4 pixel;
      void main() {
        vec2 d = gl_PointCoord - .5;
        if (dot(d,d)>.25) discard;
        pixel = vec4(tint,1.);
      }`);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);

    // 400 by 400 monocular depth samples. A zero marks the background.
    const points = new Float32Array(field.length * 7);
    let seed = 91;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    let count = 0;
    for (let i = 0; i < field.length; ++i) {
      if (!field[i]) continue;
      points[count++] = (i % n + .5) / n;
      points[count++] = (Math.floor(i / n) + .5) / n;
      points[count++] = 1.52 + field[i] / 640;
      for (let j = 0; j < 4; j++) points[count++] = random();
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, points.subarray(0, count), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, photo);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(248/255, 248/255, 245/255, 1);

    const view = gl.getUniformLocation(program, 'view');
    const angle = gl.getUniformLocation(program, 'angle');
    let yaw = 0, pitch = 0, targetX = 0, targetY = 0, frame;
    function draw() {
      frame = 0;
      if (canvas.hidden) return;
      const ease = motion.matches ? .21 : 1;
      yaw += (targetX-yaw)*ease;
      pitch += (targetY-pitch)*ease;
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(angle, yaw, pitch);
      gl.drawArrays(gl.POINTS, 0, count / 7);
      if (Math.abs(targetX-yaw)+Math.abs(targetY-pitch) > .0005) render();
    }
    render = () => { if (!frame) frame = requestAnimationFrame(draw); };
    new ResizeObserver(() => {
      if (canvas.hidden) return;
      const scale = Math.max(2, Math.min(3, devicePixelRatio));
      canvas.width = canvas.clientWidth * scale;
      canvas.height = canvas.clientHeight * scale;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(view, canvas.width, canvas.height);
      render();
    }).observe(canvas);
    const clamp = (x,limit) => Math.max(-limit,Math.min(limit,x));
    function move(x,y) {
      targetX = clamp(x,.47);
      targetY = clamp(y,.23);
      render();
    }
    let start, fixed = false;
    canvas.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      start = [e.clientX,e.clientY,targetX,targetY];
    });
    canvas.addEventListener('pointermove', e => {
      if (!e.isPrimary) return;
      if (start) {
        fixed = true;
        const factor = 1.45 / canvas.clientHeight;
        move(start[2]+(e.clientX-start[0])*factor, start[3]+(start[1]-e.clientY)*factor);
      } else if (motion.matches && !fixed && e.pointerType === 'mouse') {
        move((e.offsetX/canvas.clientWidth-.5)*.3, (.5-e.offsetY/canvas.clientHeight)*.19);
      }
    });
    canvas.addEventListener('pointerleave', () => { if (!start && !fixed) move(0,0); });
    canvas.addEventListener('lostpointercapture', () => { start = null; });
    function reset() { fixed = false; move(0,0); }
    canvas.addEventListener('dblclick', reset);
    modes[0].addEventListener('click', reset);
    canvas.addEventListener('keydown', e => {
      const step = {ArrowLeft:[-.09,0],ArrowRight:[.09,0],ArrowUp:[0,.05],ArrowDown:[0,-.05]}[e.key];
      if (step) {
        e.preventDefault();
        fixed = true;
        move(targetX+step[0],targetY+step[1]);
      } else if (e.key === 'Home') { e.preventDefault(); reset(); }
    });
    ready = true;
    hint.hidden = false;
    mode(!photo.hidden);
  }
  setup().catch(fallback);
})();
