// Orthographic renderer. A cloud contains XYZ only. Every point contributes
// the same amount of ink, irrespective of position, camera or input image.
export const COUNT = 60000;
const radians = Math.PI / 180;
export async function loadCloud(name) {
  const response = await fetch(new URL(name + '.xyz', import.meta.url));
  if (!response.ok) throw Error('Unable to load this point cloud.');
  const data = new DataView(await response.arrayBuffer());
  if (data.byteLength !== COUNT * 6) throw Error('Incomplete point cloud.');
  const xyz = new Float32Array(COUNT * 3);
  for (let i = 0; i < xyz.length; ++i) xyz[i] = data.getInt16(i*2, true) / 60000;
  return xyz;
}

export function download(xyz, name) {
  const header = [
    'ply', 'format binary_little_endian 1.0',
    'comment Orthographic yaw 0 60 120 degrees. Y is up.',
    'element vertex ' + xyz.length/3, 'property float x',
    'property float y', 'property float z', 'end_header', ''
  ].join('\n');
  const data = new DataView(new ArrayBuffer(xyz.byteLength));
  for (let i=0; i<xyz.length; i++) data.setFloat32(4*i, i%3===1 ? -xyz[i] : xyz[i], true);
  const blob = new Blob([header, data], {type:'application/octet-stream'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'janus-' + name + '.ply';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

function palette() {
  const stops = [[248,248,245],[222,232,255],[161,189,255],[77,120,255],[36,73,238],[17,35,134],[6,15,49]];
  const rgb = new Uint8ClampedArray(1024*4);
  for (let i=0; i<1024; ++i) {
    const t = Math.min(5.999, i/164);
    const j = Math.floor(t);
    for (let k=0; k<3; ++k) rgb[4*i+k] = stops[j][k]*(1-t+j) + stops[j+1][k]*(t-j);
    rgb[4*i+3] = 255;
  }
  return new Uint32Array(rgb.buffer);
}

function renderer(canvas) {
  // Bilinear point deposition, then separable Gaussian smoothing. The fixed
  // raster size keeps the density and dot radius consistent on phone screens.
  const n = 512, scale = 458;
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext('2d', {alpha:false});
  const surface = ctx.createImageData(n,n);
  const pixels = new Uint32Array(surface.data.buffer);
  const mass = new Float32Array(n*n), tmp = new Float32Array(n*n);
  const ink = palette();
  const weights = Array.from({length:5}, (_,i)=>Math.exp(-i*i/(2*1.31**2)));
  const norm = (scale*scale/400**2) * 790 / (weights.reduce((a,b)=>a+2*b,0)-1)**2;
  function filter(input, i, stride) {
    return input[i] + weights[1]*(input[i-stride]+input[i+stride])
      + weights[2]*(input[i-2*stride]+input[i+2*stride])
      + weights[3]*(input[i-3*stride]+input[i+3*stride])
      + weights[4]*(input[i-4*stride]+input[i+4*stride]);
  }
  return function render(xyz, angle, tilt, raw) {
    const c = Math.cos(angle*radians), s = Math.sin(angle*radians);
    const v = Math.sin(tilt*radians), u = Math.cos(tilt*radians);
    mass.fill(0);
    for (let i=0; i<xyz.length; i+=3) {
      const x = xyz[i], y = xyz[i+1], z = xyz[i+2];
      const px = n*.5-.5 + scale*(c*x + s*z);
      const py = n*.5-.5 + scale*(u*y + v*(c*z - s*x));
      const ix = Math.floor(px), iy = Math.floor(py);
      if (ix<5 || ix>=n-6 || iy<5 || iy>=n-6) continue;
      const p=iy*n+ix, dx=px-ix, dy=py-iy;
      mass[p] += (1-dx)*(1-dy);
      mass[p+1] += dx*(1-dy);
      mass[p+n] += (1-dx)*dy;
      mass[p+n+1] += dx*dy;
    }
    pixels.fill(ink[0]);
    if (raw) {
      for (let i=0; i<mass.length; i++) pixels[i] = ink[Math.min(1023, mass[i]*1800|0)];
    } else {
      for (let i=4; i<n*n-4; ++i) tmp[i] = filter(mass, i, 1);
      for (let i=4*n; i<n*n-4*n; ++i) {
        const exposure = .94 * norm * filter(tmp, i, n) + 62 * mass[i];
        pixels[i] = ink[Math.min(1023, exposure|0)];
      }
    }
    ctx.putImageData(surface, 0, 0);
  };
}

export function orbit(canvas, onChange, onStop) {
  const draw = renderer(canvas);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let xyz, yaw = 0, pitch = 0, raw = false, start, frame, interval, playing=false;
  function display(a = yaw, b = pitch) {
    yaw = a;
    pitch = b;
    if (xyz) draw(xyz, yaw, pitch, raw);
    onChange(yaw, pitch, playing);
  }
  function stop() {
    clearTimeout(interval);
    cancelAnimationFrame(frame);
    if (playing) {
      playing = false;
      onStop();
    }
  }
  function go(to, next, duration=820) {
    cancelAnimationFrame(frame);
    const from = yaw, tilt = pitch;
    const at = performance.now();
    function update(now) {
      const t = reduced.matches ? 1 : Math.min(1, Math.max(0,now-at)/duration);
      const p = t*t*(3-2*t);
      display(from+(to-from)*p,tilt*(1-p));
      if (t<1) frame = requestAnimationFrame(update);
      else if (next) next();
    }
    frame = requestAnimationFrame(update);
  }
  function focus(to, instant=false) {
    stop();
    if (instant) display(to,0);
    else go(to);
  }
  function tour() {
    stop();
    playing = true;
    display();
    const stops = [0,60,120,60,0];
    const idx = Math.max(0, Math.min(2,Math.round(yaw/60)));
    let index = idx;
    const advance = () => {
      if (!playing) return;
      if (++index===stops.length) { stop(); return; }
      go(stops[index], () => {interval = setTimeout(advance,1550);}, 1250);
    };
    go(stops[index], () => {interval=setTimeout(advance,300);}, 220);
  }
  canvas.addEventListener('pointerdown', e=>{
    if (!xyz || !e.isPrimary || e.button!==0) return;
    stop();
    canvas.setPointerCapture(e.pointerId);
    start = [e.clientX,e.clientY,yaw,pitch];
  });
  canvas.addEventListener('pointermove', e=>{
    if (!start || !e.isPrimary) return;
    const k=150 / canvas.clientWidth;
    const a = start[2] + k*(e.clientX-start[0]);
    const b = Math.max(-65,Math.min(65,start[3]+k*(e.clientY-start[1])*.7));
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(()=>display(a,b));
  });
  canvas.addEventListener('lostpointercapture', ()=>{
    if (!start) return;
    start = null;
    requestAnimationFrame(()=>{
      const closest = Math.round(yaw/60)*60;
      if (Math.abs(yaw-closest) < 10 && Math.abs(pitch) < 14) go(closest,null,240);
    });
  });
  canvas.addEventListener('dblclick',()=>focus(0));
  canvas.addEventListener('keydown', e=>{
    const delta = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]}[e.key];
    if (delta) {
      e.preventDefault();
      stop();
      const step = e.shiftKey ? 10 : 1;
      display(yaw+delta[0]*step,Math.min(65,Math.max(-65,pitch+delta[1]*step)));
    } else if (e.key==='Home') {e.preventDefault(); focus(0);}
  });
  document.addEventListener('visibilitychange',()=>{ if(document.hidden)stop(); });
  return {
    set(points,angle=0) { stop(); xyz = points; display(angle,0); },
    dots(value) { raw=value; display(); }, focus, tour, stop
  };
}
