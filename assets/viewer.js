// Compact 3D Gaussian splat viewer for the Carousel reconstruction of Madame Moitessier.
// Each 16-byte record packs position, base color, opacity, log-scales and rotation.
const vertex = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in uvec4 record;
uniform mat3 camera;
uniform vec2 viewport;
uniform float focal;
out vec4 color;
out vec2 delta;

vec4 bytes4(uint n) {return vec4(uvec4(n,n>>8,n>>16,n>>24)&255u) / 255.0;}
mat3 axes(uint bits) {
  // Recover the largest quaternion component from the other three.
  vec3 r = (vec3(bits & 127u, bits >> 7 & 127u, bits >> 14 & 255u)
    / vec3(127,127,255) - 0.5) * 1.41421356;
  float m = sqrt(max(0.0, 1.0 - dot(r,r)));
  uint i = bits >> 22;
  vec4 q = i==0u ? vec4(m,r) : i==1u ? vec4(r.x,m,r.yz)
    : i==2u ? vec4(r.xy,m,r.z) : vec4(r,m);
  float x=q.x, y=q.y, z=q.z, w=q.w;
  return mat3(
    1.-2.*(y*y+z*z), 2.*(x*y+w*z), 2.*(x*z-w*y),
    2.*(x*y-w*z), 1.-2.*(x*x+z*z), 2.*(y*z+w*x),
    2.*(x*z+w*y), 2.*(y*z-w*x), 1.-2.*(x*x+y*y));
}
void main(){
  ivec3 fixedPos = ivec3(record.x, record.x >> 16, record.y) << 16 >> 16;
  vec3 center = camera * (vec3(fixedPos) / 1024.0);
  center.y += 2.5;
  float depth = 82.5 - center.z;
  vec2 uv = center.xy / depth;
  color = bytes4((record.y >> 16) | (record.z << 16));
  vec3 scale = exp2(bytes4((record.z >> 16) | (record.w << 16)).xyz * 11.0 - 10.0);
  // Project the oriented 3D ellipsoid into an image-space Gaussian.
  mat3 R = camera * axes(record.w >> 8);
  vec3 dx = (vec3(1,0,uv.x)*R) * scale * (focal/depth);
  vec3 dy = (vec3(0,1,uv.y)*R) * scale * (focal/depth);
  float a = dot(dx,dx) + 0.30, b = dot(dx,dy), c = dot(dy,dy) + 0.30;
  float u = sqrt(a), v = b/u;
  mat2 L = mat2(u, v, 0, sqrt(max(0.0,c-v*v)));
  delta = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 6.0 - 3.0;
  gl_Position = vec4(2.0*(uv*focal + L*delta)/viewport, 0, 1);
}`;

const fragment = `#version 300 es
precision highp float;
in vec4 color;
in vec2 delta;
out vec4 outputColor;
void main(){
  float opacity=color.a*exp(-0.5*dot(delta,delta));
  if(opacity<0.00392) discard;
  outputColor=vec4(color.rgb,opacity);
}`;

export async function createViewer(canvas) {
  const gl=canvas.getContext('webgl2',{alpha:false, antialias:false, depth:false});
  if (!gl) throw Error('This 3D demo requires WebGL 2.');
  const res=await fetch(new URL('./moitessier.bin',import.meta.url));
  if (!res.ok) throw Error('Unable to load the 3D portrait.');
  const data=await res.arrayBuffer();
  if (data.byteLength!==63091*16) throw Error('Invalid 3D portrait data.');
  const program=gl.createProgram();
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
      const message=gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      gl.deleteProgram(program);
      throw Error(message);
    }
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
    const message=gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw Error(message);
  }
  gl.useProgram(program);
  const camera = gl.getUniformLocation(program,'camera');
  const viewport = gl.getUniformLocation(program,'viewport');
  const focal = gl.getUniformLocation(program,'focal');
  const buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,data.byteLength,gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribIPointer(0,4,gl.UNSIGNED_INT,16,0);
  gl.vertexAttribDivisor(0,1);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(234/255,234/255,231/255,1);
  const coords=new Int16Array(data), words=new Uint32Array(data);
  const sorted=new Uint32Array(words.length);
  const buckets=new Uint32Array(16384), depthBins=new Uint16Array(data.byteLength/16);
  let yaw, pitch, zoom, raf=0, disposed=false;
  // Stable counting sort in camera depth, far to near.
  function draw() {
    raf=0;
    const width=canvas.clientWidth, height=canvas.clientHeight;
    if(disposed||!width||!height) return;
    const ratio=Math.min(window.devicePixelRatio || 1, 2, 1440/Math.max(width,height));
    const w=Math.round(width*ratio),h=Math.round(height*ratio);
    if (canvas.width!==w||canvas.height!==h){
      canvas.width=w;
      canvas.height=h;
      gl.viewport(0,0,w,h);
    }
    const a=Math.sin(yaw), b=Math.cos(yaw), c=Math.sin(pitch), d=Math.cos(pitch);
    const x=a*d,y=c,z=b*d;
    gl.uniformMatrix3fv(camera,false,[b,-a*c,x, 0,d,y, -a,-b*c,z]);
    gl.uniform2f(viewport,w,h);
    gl.uniform1f(focal,1.92*zoom*Math.min(w*1.3,h));
    buckets.fill(0);
    for(let i=0,j=0;i<depthBins.length;i++,j+=8) {
      const k=(8192+(coords[j]*x+coords[j+1]*y+coords[j+2]*z)/5)|0;
      depthBins[i]=k;
      buckets[k]++;
    }
    let offset=0;
    for(let i=0;i<buckets.length;i++){
      const n=buckets[i];
      buckets[i]=offset;
      offset+=4*n;
    }
    for(let i=0,j=0;i<depthBins.length;i++,j+=4){
      const k=depthBins[i],t=buckets[k];
      sorted[t]=words[j];
      sorted[t+1]=words[j+1];
      sorted[t+2]=words[j+2];
      sorted[t+3]=words[j+3];
      buckets[k]+=4;
    }
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bufferSubData(gl.ARRAY_BUFFER,0,sorted);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,depthBins.length);
  }
  const request=()=>{if(!raf&&!disposed)raf=requestAnimationFrame(draw)};
  function reset(){ yaw=-0.14; pitch=0; zoom=1; request(); }
  function orbit(dx,dy){
    yaw+=dx;
    pitch=Math.min(0.45,Math.max(-0.45,pitch+dy));
    request();
  }
  function magnify(factor){
    zoom=Math.max(0.75,Math.min(2.25,zoom*factor));
    request();
  }
  const events=new AbortController();
  const on=(name,fn)=>canvas.addEventListener(name,fn,{signal:events.signal,passive:false});
  const pointers=new Map();
  const oldTouch=canvas.style.touchAction;
  canvas.style.touchAction='none';
  const distance=()=>{
    const [a,b]=pointers.values();
    return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  };
  on('pointerdown', e=>{
    if(e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,e);
  });
  on('lostpointercapture', e=>pointers.delete(e.pointerId));
  on('pointermove', e=>{
    const p=pointers.get(e.pointerId);
    if(!p)return;
    const prev=pointers.size===2?distance():0;
    pointers.set(e.pointerId,e);
    if(prev>1) magnify(distance()/prev);
    else if(pointers.size===1){
      const k=4/Math.min(canvas.clientWidth,canvas.clientHeight);
      orbit((p.clientX-e.clientX)*k,(e.clientY-p.clientY)*k*0.5);
    }
  });
  on('wheel',e=>{
    e.preventDefault();
    magnify(Math.exp(-e.deltaY*(e.deltaMode===1?0.035:0.0015)));
  });
  on('keydown',e=>{
    const actions={ArrowLeft:()=>orbit(-0.15,0),ArrowRight:()=>orbit(0.15,0),
       ArrowUp:()=>orbit(0,0.08),ArrowDown:()=>orbit(0,-0.08),
       '+':()=>magnify(1.1),'=':()=>magnify(1.1),'-':()=>magnify(1/1.1),Home:reset};
    if(Object.hasOwn(actions,e.key)){e.preventDefault();actions[e.key]();}
  });
  const observer=new ResizeObserver(request);
  observer.observe(canvas);
  reset();
  return {reset,destroy(){
    disposed=true;
    cancelAnimationFrame(raf);
    events.abort();
    pointers.clear();
    observer.disconnect();
    canvas.style.touchAction=oldTouch;
    gl.deleteBuffer(buffer);
    gl.useProgram(null);
    gl.deleteProgram(program);
  }};
}
