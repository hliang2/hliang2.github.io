// Local multiscale fit for three orthographic projections. This worker only
// runs when someone submits the creation form. It returns XYZ, never textures.
const count = 60000;
const axes = [[1,0],[.5,Math.sqrt(.75)],[-.5,Math.sqrt(.75)]];
const vector = length => new Float32Array(length);

function initialize() {
  let seed=31877;
  function random() {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0;
    return seed / 4294967296 - .5;
  }
  const xyz=vector(3*count);
  for (let i=0; i<xyz.length;) {
    const x=random(), y=random(), z=random();
    if (x*x+y*y+z*z > .48**2) continue;
    xyz[i++]=x;
    xyz[i++]=y;
    xyz[i++]=z;
  }
  return xyz;
}

// Each level has a padded border to allow off-frame points to move back in.
function target({pixels,text}, n, size, pad) {
  const out=vector(size*size);
  let sum=0, sumSq=0, weight=0;
  const mask=vector(size*size);
  for (let y=0; y<n; y++) {
    for (let x=0; x<n; x++) {
      const dx=(x+.5)*2/n-1, dy=(y+.5)*1.89/n-.945;
      const i=(y+pad)*size+x+pad;
      const w=mask[i]=Math.pow(Math.max(0,1-(dx*dx+dy*dy)**3.5),1.45);
      const loX=Math.floor(384*x/n), hiX=Math.floor(384*(x+1)/n);
      const loY=Math.floor(384*y/n), hiY=Math.floor(384*(y+1)/n);
      let luma=0;
      for (let j=loY; j<hiY; ++j) for (let k=loX;k<hiX;++k) {
        const p=4*(384*j+k);
        luma += .299*pixels[p] + .587*pixels[p+1] + .114*pixels[p+2];
      }
      const v=out[i]=luma/(255*(hiY-loY)*(hiX-loX));
      sum+=w*v;
      sumSq+=w*v*v;
      weight+=w;
    }
  }
  const mean=sum/weight, stdev=Math.sqrt(Math.max(.001,sumSq/weight-mean*mean));
  for (let i=0; i<out.length; i++) {
    const d=text ? .315+.79*(1-out[i]) : .523-.246*(out[i]-mean)/stdev;
    out[i]=mask[i]*Math.min(1.18,Math.max(.012,d));
  }
  return out;
}

// [1 4 6 4 1] is a compact approximation to a Gaussian of sigma 1.
function blur(grid,tmp,w) {
  const end=grid.length-2*w;
  for (let i=2; i<grid.length-2; ++i)
    tmp[i]=(6*grid[i]+4*(grid[i-1]+grid[i+1])+grid[i-2]+grid[i+2])/16;
  for (let i=2*w; i<end; ++i)
    grid[i]=(6*tmp[i]+4*(tmp[i-w]+tmp[i+w])+tmp[i-2*w]+tmp[i+2*w])/16;
}

function fit(xyz, targets, n, steps) {
  const pad=10, w=n+pad*2;
  const maps=targets.map(t=>target(t,n,w,pad));
  // Orthographic yaw preserves height. Each row has the same mass in
  // every view. Soften discrepancies at the edges and in dense lettering
  // to reduce horizontal bands across the portrait.
  const precision=targets.map(({text},k)=>{
    const weights=vector(w*w);
    for (let j=0;j<w*w;j++) {
      const x=(j%w+.5-w/2)*2/n;
      const y=(Math.floor(j/w)+.5-w/2)*2/n;
      const center=Math.exp(-2.6*(x*x+y*y));
      weights[j]=.4+1.6*center;
      if (text && maps[k][j]>.77) weights[j]*=.28;
    }
    return weights;
  });
  const raster=vector(w*w), tmp=vector(w*w);
  const grad=vector(xyz.length), momentum=vector(xyz.length), energy=vector(xyz.length);
  const ix=new Int32Array(count), fx=vector(count), fy=vector(count);
  const scale=.785*(n/400)**2;
  for (let step=0; step<steps; step++) {
    grad.fill(0);
    for (let view=0;view<3;++view) {
      const [c,s]=axes[view];
      raster.fill(0);
      for (let i=0,j=0; i<count; ++i,j+=3) {
        const x=(c*xyz[j]+s*xyz[j+2])*n+w*.5-.5;
        const y=xyz[j+1]*n+w*.5-.5;
        const u=Math.floor(x), v=Math.floor(y);
        const p=ix[i]=u+v*w, a=fx[i]=x-u, b=fy[i]=y-v;
        raster[p]+=(1-a)*(1-b);
        raster[p+1]+=a*(1-b);
        raster[p+w]+=(1-a)*b;
        raster[p+w+1]+=a*b;
      }
      blur(raster,tmp,w);
      const ref=maps[view], weight=precision[view];
      for (let i=0;i<raster.length;i++) raster[i]=weight[i]*(scale*raster[i]-ref[i]);
      // Back-project the smoothed residual gradients to the same points.
      blur(raster,tmp,w);
      for (let i=0,j=0; i<count; ++i,j+=3) {
        const p=ix[i], a=fx[i], b=fy[i];
        const d=raster[p+w+1]-raster[p+w]-raster[p+1]+raster[p];
        const gx=raster[p+1]-raster[p]+b*d;
        const gy=raster[p+w]-raster[p]+a*d;
        grad[j]+=c*gx;
        grad[j+1]+=gy;
        grad[j+2]+=s*gx;
      }
    }
    const rate=.18/n*(1-.95*step/steps);
    for (let j=0; j<xyz.length; j+=3) {
      for (let k=j; k<j+3; k++) {
        const g=grad[k];
        momentum[k]=.78*momentum[k]+.22*g;
        energy[k]=.96*energy[k]+.04*g*g;
        xyz[k]-=rate*momentum[k]/Math.sqrt(energy[k]+1e-8);
      }
      const radius=Math.sqrt(xyz[j]**2+xyz[j+2]**2);
      if (radius>.508) {
        xyz[j]*=.508/radius;
        xyz[j+2]*=.508/radius;
      }
      xyz[j+1]=Math.max(-.497,Math.min(.497,xyz[j+1]));
    }
  }
}
self.onmessage=({data})=>{
  const xyz=initialize();
  const levels=[[64,44],[112,39],[192,36],[288,34]];
  for (let j=0; j<levels.length; j++) {
    postMessage({message:'Fitting the three views, pass '+(j+1)+' of '+levels.length+'…'});
    fit(xyz,data,...levels[j]);
  }
  postMessage({xyz},[xyz.buffer]);
};
