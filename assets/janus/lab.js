import {loadCloud, download, orbit} from './cloud.js';

const byId = id => document.getElementById(id);
const groups = [...document.querySelectorAll('[data-preset]')];
const views = [...document.querySelectorAll('[data-view]')];
const presets = {
  people: [['avatar', 'Hao Liang'], ['portrait', 'Woman with curly hair'], ['jacket', 'Man in a jacket']],
  art: [['moitessier','Madame Moitessier'], ['vangogh','Van Gogh self-portrait'], ['ginevra','Ginevra de’ Benci']],
  type: ['3D','AI','CV']
};
const tour = byId('tour');
const turn = byId('turn');
const state = byId('state');
const surface = byId('projection');
const custom = byId('create');
let current, points, request = 0;

function setPlay(playing) {
  tour.classList.toggle('playing',playing);
  tour.title = playing ? 'Stop rotation' : 'Play rotation';
  tour.setAttribute('aria-label',tour.title);
}
const camera = orbit(surface, (angle, pitch, playing) => {
  const degrees = (angle%360+360)%360;
  const number = Math.round(degrees)%360;
  byId('degrees').textContent = number + '°';
  turn.value = degrees > 240 ? 0 : Math.min(degrees,120);
  turn.style.setProperty('--amount',turn.valueAsNumber/1.2+'%');
  views.forEach(button => button.setAttribute('aria-pressed',
    Math.abs(pitch)<.1 && Math.abs(button.dataset.view - number)<.01));
  setPlay(playing);
}, ()=>setPlay(false));
for (const view of views) view.onclick = () => camera.focus(Number(view.dataset.view));
turn.oninput = () => camera.focus(turn.valueAsNumber,true);
turn.onpointerup = () => {
  const closest = Math.round(turn.valueAsNumber/60)*60;
  if (Math.abs(turn.valueAsNumber-closest)<5) camera.focus(closest);
};
tour.onclick = () => tour.classList.contains('playing') ? camera.stop() : camera.tour();
byId('reset').onclick = () => camera.focus(0);
byId('dots').onclick = e => {
  const show = e.currentTarget.getAttribute('aria-checked') !== 'true';
  e.currentTarget.setAttribute('aria-checked',show);
  camera.dots(show);
};
byId('export').onclick = () => download(points, current);

function canvasFor(label) {
  const canvas = document.createElement('canvas');
  canvas.width=canvas.height=384;
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label',label);
  return canvas;
}
function word(canvas, text) {
  const n=canvas.width;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='#fff';
  ctx.fillRect(0,0,n,n);
  ctx.fillStyle='#17181a';
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.font='850 200px Inter, sans-serif';
  const size=Math.min(213, 200*n*.8 / (ctx.measureText(text).width || 1));
  ctx.font='850 '+size+'px Inter, sans-serif';
  const metrics=ctx.measureText(text);
  ctx.fillText(text,n/2,(n+metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2);
  canvas.setAttribute('aria-label',text || 'Empty');
}
function show(name, xyz, targets) {
  points = xyz;
  current = name;
  state.hidden = true;
  byId('export').disabled = false;
  groups.forEach(b=>b.setAttribute('aria-pressed',b.dataset.preset===name));
  custom.classList.toggle('selected',name==='custom');
  views.forEach((button,k)=>{
    let thumbnail;
    if (targets) {
      thumbnail = canvasFor(targets[k].getAttribute('aria-label'));
      thumbnail.getContext('2d',{willReadFrequently:true}).drawImage(targets[k],0,0);
    } else if (name==='type') {
      thumbnail=canvasFor(presets.type[k]);
      word(thumbnail,presets.type[k]);
    } else {
      const [id,label]=presets[name][k];
      thumbnail = new Image();
      thumbnail.alt = label;
      thumbnail.src = id==='avatar' ? 'assets/avatar.jpg' : 'assets/publications/carousel-'+id+'.jpg';
      if (id==='jacket') thumbnail.className='coat';
    }
    button.querySelector('span').replaceChildren(thumbnail);
  });
  camera.set(xyz);
}
async function load(name) {
  const token = ++request;
  state.textContent = 'Loading points…';
  state.hidden = false;
  try {
    const xyz=await loadCloud(name);
    if (token===request) show(name,xyz);
  } catch {
    if (token===request) state.textContent='Could not load the points. Select a scene to retry.';
  }
}
groups.forEach(b=>b.onclick=()=>load(b.dataset.preset));
load('people');

// The browser converts local files and text to 2D target densities. Neither
// these images nor their pixels are used by the interactive point renderer.
const builder=byId('builder');
const build=byId('build');
const report=byId('report');
let worker;
const inputs = ['3D','AI','CV'].map((initial,k)=>{
  const field = document.createElement('fieldset');
  const title = document.createElement('legend');
  title.textContent = k*60+'°';
  const canvas = canvasFor(initial);
  const text = document.createElement('input');
  text.type='text';
  text.maxLength=12;
  text.value=initial;
  text.placeholder='Text';
  text.setAttribute('aria-label','Text at '+title.textContent);
  const file=document.createElement('input');
  file.type='file';
  file.accept='image/*';
  file.hidden=true;
  const choose=document.createElement('button');
  choose.type='button';
  choose.textContent='Open image';
  choose.setAttribute('aria-label','Open image at '+title.textContent);
  field.append(title,canvas,text,file,choose);
  document.querySelector('.inputs').append(field);
  const item = {canvas,field,text,kind:'text'};
  let decoding=0;
  text.oninput = ()=>{
    ++decoding;
    item.kind='text';
    word(canvas,text.value.trim());
    report.textContent='';
  };
  word(canvas,initial);
  choose.onclick=()=>file.click();
  file.onchange=async ()=>{
    const source=file.files[0];
    if (!source) return;
    file.value='';
    const url=URL.createObjectURL(source);
    const token=++decoding;
    const img=new Image();
    try {
      img.src=url;
      item.kind='loading';
      await img.decode();
      if (token!==decoding) return;
      const side=Math.min(img.naturalWidth,img.naturalHeight);
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.fillStyle='white';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,0,0,canvas.width,canvas.height);
      canvas.setAttribute('aria-label','Local image at '+title.textContent);
      text.value='';
      item.kind='image';
      report.textContent='';
    } catch {
      if (token===decoding) {
        text.oninput();
        report.textContent='This file could not be read. Try a JPEG, PNG or WebP.';
      }
    } finally { URL.revokeObjectURL(url); }
  };
  return item;
});
function unlock() {
  worker?.terminate();
  worker=null;
  build.disabled=false;
  for (const {field} of inputs) field.disabled=false;
}
custom.onclick=()=>{
  camera.stop();
  report.textContent='';
  builder.showModal();
};
byId('close').onclick=()=>builder.close();
builder.onclose=unlock;
byId('make').onsubmit=e=>{
  e.preventDefault();
  if (worker) return;
  if (inputs.some(i=>i.kind==='loading')) {
    report.textContent='Please wait for the images to finish loading.';
    return;
  }
  if (inputs.some(i=>i.kind==='text' && !i.text.value.trim())) {
    report.textContent='Add text or an image to all three views.';
    return;
  }
  const targets=inputs.map(({canvas,kind})=>({
    pixels:canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,384,384).data,
    text:kind==='text'
  }));
  function fail() {
    unlock();
    report.textContent='Fitting failed. Try a different image or reload this page.';
  }
  try {
    worker=new Worker(new URL('./fit.js',import.meta.url));
    worker.onmessage=({data})=>{
      if (data.message) {report.textContent=data.message; return;}
      if (!builder.open) return;
      ++request;
      show('custom',data.xyz,inputs.map(i=>i.canvas));
      builder.close();
      surface.scrollIntoView({block:'nearest'});
    };
    worker.onerror=fail;
    report.textContent='Fitting the three views…';
    build.disabled=true;
    inputs.forEach(i=>i.field.disabled=true);
    worker.postMessage(targets,targets.map(t=>t.pixels.buffer));
  } catch { fail(); }
};
