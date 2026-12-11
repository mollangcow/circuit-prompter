// Live IBB tracking: the part boxes found on the circuit
// photo follow the circuit in the live view. No AI call per frame: the photo
// (the reference) and each live frame are shrunk to a small gray picture, and
// the camera's movement since the photo (shift, turn, zoom) is measured from
// how small textured patches of the reference moved.
//
// Each frame is first drawn back into the reference's coordinates with the
// movement found one frame earlier, so only the small rest of the movement
// has to be searched, and a slow turn or zoom of any size is followed. Hands
// over the circuit and lit LEDs are patches that disagree with the rest and
// are left out of the fit.
//
// A transform m = {a,b,tx,ty} maps a reference pixel to the live frame:
//   x' = a·x − b·y + tx,  y' = b·x + a·y + ty.
// A camera held at a slant also squeezes the picture, which a shift,
// turn and zoom cannot follow, so the boxes are placed with a finer transform
// {a,b,c,d,tx,ty} (x' = a·x + c·y + tx, y' = b·x + d·y + ty) fitted to the
// same patches; the tracker itself keeps following with the plain one. A
// result is also checked against the whole picture (agree), so a fit that
// only matches the breadboard's repeating holes is not taken.
// A camera tilted since the photo makes the far side of the board smaller
// than the near side, which the finer transform cannot follow either (the
// boxes would sit a part's width off until a new photo). The transform gets
// the two terms of that view {g,h}: x' = (a·x + c·y + tx) / (g·x + h·y + 1),
// y' likewise; they are solved from the whole picture (refine).
export const TRACK_W=160;
export const IDENTITY=Object.freeze({a:1,b:0,tx:0,ty:0});
const PATCH=16,RADIUS=6,MAX_PATCHES=28,MIN_INLIERS=6,MAX_SCORE=.7,MIN_AGREE=.3,SURE_AGREE=.6,FINE_PAIRS=10,SEEK_SCALES=[1,.75,1.33,.6,1.6];

export const applyM=(m,x,y)=>{const u=m.a*x+(m.c??-m.b)*y+m.tx,v=m.b*x+(m.d??m.a)*y+m.ty;if(!m.g&&!m.h)return [u,v];const k=m.g*x+m.h*y+1;return [u/k,v/k];};
// How much larger the picture is drawn around one place (the same everywhere without g and h).
export const scaleAt=(m,x,y)=>{if(!m.g&&!m.h)return scaleOf(m);const [u,v]=applyM(m,x,y),[ux,vx]=applyM(m,x+1,y),[uy,vy]=applyM(m,x,y+1);return Math.sqrt(Math.abs((ux-u)*(vy-v)-(uy-u)*(vx-v)));};
export const scaleOf=m=>Math.sqrt(Math.abs(m.a*(m.d??m.a)-m.b*(m.c??-m.b)));

// RGBA pixels to one gray byte each.
export function gray(rgba,w,h){
  const out=new Uint8Array(w*h);
  for(let i=0,j=0;i<out.length;i++,j+=4)out[i]=(rgba[j]*77+rgba[j+1]*150+rgba[j+2]*29)>>8;
  return out;
}

// The patches to follow: the most textured one of every cell of a grid, so
// they are spread over the picture; flat ones (bare table) are left out.
export function pickPatches(ref,w,h){
  const cell=20,found=[];
  for(let cy=0;cy+PATCH<=h;cy+=cell)for(let cx=0;cx+PATCH<=w;cx+=cell){
    let best=null;
    for(let oy=0;oy<=cell-PATCH+8&&cy+oy+PATCH<=h;oy+=4)for(let ox=0;ox<=cell-PATCH+8&&cx+ox+PATCH<=w;ox+=4){
      const x=cx+ox,y=cy+oy;let sum=0,sq=0;
      for(let j=0;j<PATCH;j++)for(let i=0;i<PATCH;i++){const v=ref[(y+j)*w+x+i];sum+=v;sq+=v*v;}
      const n=PATCH*PATCH,variance=sq/n-(sum/n)**2;
      if(!best||variance>best.variance)best={x,y,variance};
    }
    if(best&&best.variance>=60)found.push(best);
  }
  return found.sort((p,q)=>q.variance-p.variance).slice(0,MAX_PATCHES);
}

// The live frame drawn in the reference's coordinates (−1 where the frame has no picture).
export function warp(cur,w,h,m){
  const out=new Int16Array(w*h),c=m.c??-m.b,d=m.d??m.a,g=m.g||0,hh=m.h||0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const k=g*x+hh*y+1;if(!(k>.2)){out[y*w+x]=-1;continue;}
    const sx=(m.a*x+c*y+m.tx)/k,sy=(m.b*x+d*y+m.ty)/k,x0=Math.floor(sx),y0=Math.floor(sy);
    if(x0<0||y0<0||x0>=w-1||y0>=h-1){out[y*w+x]=-1;continue;}
    const fx=sx-x0,fy=sy-y0,i=y0*w+x0;
    out[y*w+x]=Math.round((cur[i]*(1-fx)+cur[i+1]*fx)*(1-fy)+(cur[i+w]*(1-fx)+cur[i+w+1]*fx)*fy);
  }
  return out;
}

// Where one reference patch lies in the drawn-back frame: the shift with the
// smallest difference (brightness taken out, so a brighter or darker frame
// still matches), refined below one pixel.
export function matchPatch(ref,img,w,h,px,py,radius=RADIUS){
  const n=PATCH*PATCH;let mr=0;
  for(let j=0;j<PATCH;j++)for(let i=0;i<PATCH;i++)mr+=ref[(py+j)*w+px+i];
  mr/=n;let dev=0;
  for(let j=0;j<PATCH;j++)for(let i=0;i<PATCH;i++)dev+=Math.abs(ref[(py+j)*w+px+i]-mr);
  if(dev<n)return null;
  const size=2*radius+1,cost=new Float32Array(size*size).fill(Infinity);let best=Infinity,bx=0,by=0;
  for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
    const x=px+dx,y=py+dy;if(x<0||y<0||x+PATCH>w||y+PATCH>h)continue;
    let mc=0,bad=false;
    for(let j=0;j<PATCH&&!bad;j++)for(let i=0;i<PATCH;i++){const v=img[(y+j)*w+x+i];if(v<0){bad=true;break;}mc+=v;}
    if(bad)continue;mc/=n;let sad=0;
    for(let j=0;j<PATCH;j++){const r=(py+j)*w+px,c=(y+j)*w+x;for(let i=0;i<PATCH;i++)sad+=Math.abs(ref[r+i]-mr-img[c+i]+mc);}
    cost[(dy+radius)*size+dx+radius]=sad;
    if(sad<best){best=sad;bx=dx;by=dy;}
  }
  if(!isFinite(best))return null;
  const at=(dx,dy)=>Math.abs(dx)>radius||Math.abs(dy)>radius?Infinity:cost[(dy+radius)*size+dx+radius];
  const sub=(lo,mid,hi)=>{if(!isFinite(lo)||!isFinite(hi))return 0;const d=lo-2*mid+hi;return d>1e-6?Math.max(-.5,Math.min(.5,(lo-hi)/(2*d))):0;};
  return {dx:bx+sub(at(bx-1,by),best,at(bx+1,by)),dy:by+sub(at(bx,by-1),best,at(bx,by+1)),score:best/dev};
}

// The shift, turn and zoom that best carry the points [x,y] onto [u,v] (least squares).
export function fitSimilarity(pairs){
  const n=pairs.length;if(n<2)return null;
  let mx=0,my=0,mu=0,mv=0;for(const [x,y,u,v] of pairs){mx+=x;my+=y;mu+=u;mv+=v;}
  mx/=n;my/=n;mu/=n;mv/=n;let sa=0,sb=0,ss=0;
  for(const [x,y,u,v] of pairs){const xc=x-mx,yc=y-my,uc=u-mu,vc=v-mv;sa+=xc*uc+yc*vc;sb+=xc*vc-yc*uc;ss+=xc*xc+yc*yc;}
  if(ss<1e-6)return null;
  const a=sa/ss,b=sb/ss;
  return {a,b,tx:mu-(a*mx-b*my),ty:mv-(b*mx+a*my)};
}
// The finer fit (also a squeeze and a slant), least squares; null when the
// points lie on a line.
export function fitAffine(pairs){
  const n=pairs.length;if(n<3)return null;
  let mx=0,my=0,mu=0,mv=0;for(const [x,y,u,v] of pairs){mx+=x;my+=y;mu+=u;mv+=v;}
  mx/=n;my/=n;mu/=n;mv/=n;let xx=0,xy=0,yy=0,xu=0,yu=0,xv=0,yv=0;
  for(const [x,y,u,v] of pairs){const xc=x-mx,yc=y-my,uc=u-mu,vc=v-mv;xx+=xc*xc;xy+=xc*yc;yy+=yc*yc;xu+=xc*uc;yu+=yc*uc;xv+=xc*vc;yv+=yc*vc;}
  const det=xx*yy-xy*xy;if(!(det>.02*xx*yy))return null;
  const a=(xu*yy-yu*xy)/det,c=(yu*xx-xu*xy)/det,b=(xv*yy-yv*xy)/det,d=(yv*xx-xv*xy)/det;
  return {a,b,c,d,tx:mu-a*mx-c*my,ty:mv-b*mx-d*my};
}
// Taken only when it stays near the plain fit: no mirror, and no squeeze past what a slanted camera gives.
const saneFine=(f,s,w=0,h=0)=>{if(!f||!(f.a*f.d-f.b*f.c>0))return false;
  // The far side at most about twice as small as the near side.
  if(f.g||f.h)for(const [x,y] of [[0,0],[w,0],[0,h],[w,h]]){const k=f.g*x+f.h*y+1;if(!(k>.6&&k<1.6))return false;}
  const q=Math.hypot((f.a+f.d)/2,(f.b-f.c)/2),r=Math.hypot((f.a-f.d)/2,(f.b+f.c)/2);return q-r>.7*s&&q+r<1.4*s;};
// How well the live frame, drawn back with m, matches the reference as a
// whole picture: 1 the same, 0 unrelated (brightness taken out); −1 when too
// little of the frame is in the picture to tell.
export function agree(ref,cur,w,h,m){
  const img=warp(cur,w,h,m);let n=0,sa=0,sb=0;
  for(let i=0;i<img.length;i+=3){if(img[i]<0)continue;n++;sa+=ref[i];sb+=img[i];}
  if(n<img.length/3*.3)return -1;
  sa/=n;sb/=n;let ab=0,aa=0,bb=0;
  for(let i=0;i<img.length;i+=3){if(img[i]<0)continue;const p=ref[i]-sa,q=img[i]-sb;ab+=p*q;aa+=p*p;bb+=q*q;}
  return aa>0&&bb>0?ab/Math.sqrt(aa*bb):0;
}
// The fit brought closer with the whole picture: the patches alone
// can settle a few pixels off (smooth or repeating texture). The live frame
// is drawn back with m, and the small rest of the movement is solved from
// every pixel's brightness slope; pixels that differ much (a hand, a lit LED)
// count less. A few rounds; null when it cannot be solved.
export function refine(ref,cur,w,h,m0,rounds=4){
  let m={a:m0.a,b:m0.b,c:m0.c??-m0.b,d:m0.d??m0.a,tx:m0.tx,ty:m0.ty,g:m0.g||0,h:m0.h||0};const cx=w/2,cy=h/2,N=9,J=new Float64Array(N);
  for(let round=0;round<rounds;round++){
    const img=warp(cur,w,h,m);let n=0,mean=0;
    for(let i=0;i<img.length;i+=5)if(img[i]>=0){n++;mean+=ref[i]-img[i];}
    if(n<50)return null;mean/=n;n=0;
    const A=new Float64Array(N*N),B=new Float64Array(N);
    for(let y=1;y<h-1;y+=2)for(let x=1+((y>>1)&1);x<w-1;x+=2){
      const i=y*w+x;if(img[i]<0||img[i-1]<0||img[i+1]<0||img[i-w]<0||img[i+w]<0)continue;
      const gx=(img[i+1]-img[i-1])/2,gy=(img[i+w]-img[i-w])/2,X=(x-cx)/w,Y=(y-cy)/w,r=ref[i]-img[i],off=Math.abs(r-mean),wt=off<20?1:20/off,far=-(gx*X+gy*Y);
      J[0]=gx;J[1]=gx*X;J[2]=gx*Y;J[3]=gy;J[4]=gy*X;J[5]=gy*Y;J[6]=1;J[7]=far*X;J[8]=far*Y;n++;
      for(let p=0;p<N;p++){const jp=J[p]*wt;B[p]+=jp*r;for(let q=p;q<N;q++)A[p*N+q]+=jp*J[q];}
    }
    if(n<200)return null;
    for(let p=0;p<N;p++)for(let q=0;q<p;q++)A[p*N+q]=A[q*N+p];
    // Gaussian elimination
    for(let c=0;c<N;c++){let best=c;for(let r=c+1;r<N;r++)if(Math.abs(A[r*N+c])>Math.abs(A[best*N+c]))best=r;
      if(Math.abs(A[best*N+c])<1e-9)return null;
      if(best!==c){for(let k=0;k<N;k++){const s=A[c*N+k];A[c*N+k]=A[best*N+k];A[best*N+k]=s;}const s=B[c];B[c]=B[best];B[best]=s;}
      for(let r=c+1;r<N;r++){const f=A[r*N+c]/A[c*N+c];if(!f)continue;for(let k=c;k<N;k++)A[r*N+k]-=f*A[c*N+k];B[r]-=f*B[c];}}
    for(let c=N-1;c>=0;c--){let s=B[c];for(let k=c+1;k<N;k++)s-=A[c*N+k]*B[k];B[c]=s/A[c*N+c];}
    if(!(Math.hypot(B[0],B[3])<4&&(Math.abs(B[1])+Math.abs(B[2])+Math.abs(B[4])+Math.abs(B[5]))/w<.2&&Math.abs(B[7])+Math.abs(B[8])<24))return null;   // not a small rest: not to be trusted
    // The small rest as a 3×3 about the middle of the picture, moved to the picture's corner, then m·rest.
    const a00=1+B[1]/w,a01=B[2]/w,a10=B[4]/w,a11=1+B[5]/w,p=B[7]/(w*w),q=B[8]/(w*w),k=1-p*cx-q*cy;
    const R=[a00+cx*p,a01+cx*q,B[0]+cx*k-a00*cx-a01*cy, a10+cy*p,a11+cy*q,B[3]+cy*k-a10*cx-a11*cy, p,q,k];
    const M=[m.a,m.c,m.tx,m.b,m.d,m.ty,m.g,m.h,1],P=new Array(9);
    for(let r=0;r<3;r++)for(let c=0;c<3;c++)P[r*3+c]=M[r*3]*R[c]+M[r*3+1]*R[3+c]+M[r*3+2]*R[6+c];
    if(!(Math.abs(P[8])>1e-6))return null;
    m={a:P[0]/P[8],c:P[1]/P[8],tx:P[2]/P[8],b:P[3]/P[8],d:P[4]/P[8],ty:P[5]/P[8],g:P[6]/P[8],h:P[7]/P[8]};
    if(Math.hypot(B[0],B[3])<.03&&Math.abs(B[7])+Math.abs(B[8])<.05)break;
  }
  return m;
}
// The shift, turn and zoom nearest to a finer transform (the same place for the middle of the picture).
const plainOf=(f,w,h)=>{const [u,v]=applyM(f,w/2,h/2),[ux,vx]=applyM(f,w/2+1,h/2),[uy,vy]=applyM(f,w/2,h/2+1),a=(ux-u+vy-v)/2,b=(vx-v-(uy-u))/2;return {a,b,tx:u-(a*w/2-b*h/2),ty:v-(b*w/2+a*h/2)};};
// The same, leaving out the points that disagree with the rest.
export function robustFit(pairs,minInliers=MIN_INLIERS){
  let kept=pairs,m=null;
  for(let round=0;round<4;round++){
    m=fitSimilarity(kept);if(!m)return null;
    const errs=pairs.map(([x,y,u,v])=>{const [px,py]=applyM(m,x,y);return Math.hypot(px-u,py-v);});
    const sorted=kept.map(p=>errs[pairs.indexOf(p)]).sort((p,q)=>p-q),median=sorted[sorted.length>>1]||0,limit=Math.max(1.2,2.5*median);
    const next=pairs.filter((p,i)=>errs[i]<=limit);
    if(next.length<minInliers)return null;
    if(next.length===kept.length&&next.every((p,i)=>p===kept[i]))break;
    kept=next;
  }
  m=fitSimilarity(kept);
  return m?{m,inliers:kept.length,pairs:kept}:null;
}

// A rough shift between two pictures at a quarter of the size, for when the
// circuit was lost (the camera moved far at once).
export function globalShift(ref,cur,w,h){
  const k=4,sw=Math.floor(w/k),sh=Math.floor(h/k);
  const small=src=>{const out=new Float32Array(sw*sh);for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){let s=0;for(let j=0;j<k;j++)for(let i=0;i<k;i++)s+=src[(y*k+j)*w+x*k+i];out[y*sw+x]=s/(k*k);}return out;};
  const a=small(ref),b=small(cur);let best=Infinity,bx=0,by=0;
  for(let dy=-(sh>>1);dy<=sh>>1;dy++)for(let dx=-(sw>>1);dx<=sw>>1;dx++){
    const x0=Math.max(0,-dx),x1=Math.min(sw,sw-dx),y0=Math.max(0,-dy),y1=Math.min(sh,sh-dy),n=(x1-x0)*(y1-y0);
    if(n<sw*sh*.4)continue;
    let ma=0,mb=0;for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){ma+=a[y*sw+x];mb+=b[(y+dy)*sw+x+dx];}
    ma/=n;mb/=n;let sad=0;for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)sad+=Math.abs(a[y*sw+x]-ma-b[(y+dy)*sw+x+dx]+mb);
    sad/=n;if(sad<best){best=sad;bx=dx;by=dy;}
  }
  return {dx:bx*k,dy:by*k};
}

// One measurement from a starting guess: null when too few patches agree.
export function measure(ref,cur,w,h,patches,guess){
  const img=warp(cur,w,h,guess),pairs=[];
  for(const p of patches){
    const hit=matchPatch(ref,img,w,h,p.x,p.y);if(!hit||hit.score>MAX_SCORE)continue;
    const cx=p.x+PATCH/2,cy=p.y+PATCH/2,[u,v]=applyM(guess,cx+hit.dx,cy+hit.dy);
    pairs.push([cx,cy,u,v]);
  }
  const need=Math.max(MIN_INLIERS,Math.ceil(patches.length*.35));
  if(pairs.length<need)return null;
  const fit=robustFit(pairs,need);if(!fit)return null;
  const s=scaleOf(fit.m);if(!(s>.35&&s<3))return null;
  const fine=fit.pairs.length>=FINE_PAIRS?fitAffine(fit.pairs):null;
  return {m:fit.m,inliers:fit.inliers,show:saneFine(fine,s)?fine:fit.m};
}

// Follows one reference picture. step(frame) → {ok, m, show}: m is the last
// movement found (kept while the circuit is lost), show the finer transform
// the boxes are placed with.
export function createTracker(ref,w,h){
  const patches=pickPatches(ref,w,h);let m={...IDENTITY},show=m,lost=0,steps=0,seeks=0,held=null;
  // The circuit looked for anywhere in the picture, at one size.
  const seek=(cur,s)=>{const tx=w/2*(1-s),ty=h/2*(1-s),g=globalShift(ref,s===1?cur:warp(cur,w,h,{a:s,b:0,tx,ty}),w,h);return measure(ref,cur,w,h,patches,{a:s,b:0,tx:tx+s*g.dx,ty:ty+s*g.dy});};
  return {
    patches:patches.length,
    // Too little texture to follow (a bare table): the boxes stay where the photo had them.
    get blind(){return patches.length<MIN_INLIERS;},
    step(cur){
      if(patches.length<MIN_INLIERS)return {ok:true,m};
      steps++;
      let fit=measure(ref,cur,w,h,patches,m);
      // Measured once more from the new place: closer after a quick move.
      if(fit)fit=measure(ref,cur,w,h,patches,fit.m)||fit;
      let q=fit?agree(ref,cur,w,h,fit.m):-1;
      if(fit&&q<MIN_AGREE)fit=null;
      // Lost: every few frames, look for the circuit anywhere in the picture,
      // at the photo's size and then nearer and farther. Found but not well
      // matched: once a second, the same at the size it has now, and the
      // better of the two is kept.
      if(fit?q<SURE_AGREE&&steps%10===0:lost%4===0){
        const other=seek(cur,fit?scaleOf(fit.m):SEEK_SCALES[seeks++%SEEK_SCALES.length]),oq=other?agree(ref,cur,w,h,other.m):-1;
        if(other&&oq>=MIN_AGREE&&(!fit||oq>q+.1)){fit=other;q=oq;}
      }
      if(fit){m=fit.m;show=fit.show;lost=0;seeks=0;
        // Brought closer from the patches' fit, or from the last frame's result
        // when that still matches this frame better (it already has the tilt).
        let from=show;if(held){const hq=agree(ref,cur,w,h,held);if(hq>q){from=held;q=hq;show=held;}}
        const fine=refine(ref,cur,w,h,from),fq=fine&&saneFine(fine,scaleOf(m),w,h)?agree(ref,cur,w,h,fine):-1;
        if(fq>=q){show=fine;q=fq;}
        held=show.g||show.h||show.c!==undefined?show:null;m=plainOf(show,w,h);
        return {ok:true,m,show,inliers:fit.inliers,agree:q};}
      lost++;held=null;return {ok:false,m,show};
    },
  };
}

// A box [left,top,width,height] (fractions of the photo) → the same in the
// live frame. `crop` is the photo's place in the reference picture
// ({x,y,w,h} as fractions); the box keeps its upright shape.
export function moveBox(box,crop,m,w,h){
  const cx=(crop.x+(box[0]+box[2]/2)*crop.w)*w,cy=(crop.y+(box[1]+box[3]/2)*crop.h)*h,[u,v]=applyM(m,cx,cy),s=scaleAt(m,cx,cy),bw=box[2]*crop.w*s,bh=box[3]*crop.h*s;
  return [u/w-bw/2,v/h-bh/2,bw,bh];
}

// (Kept in this file, not the view, so the phone's page, which gets this file
// alone, moves its boxes the same way.)
const whole=m=>({a:m.a,b:m.b,c:m.c??-m.b,d:m.d??m.a,tx:m.tx,ty:m.ty,g:m.g||0,h:m.h||0});
// Shake smoothing: a hand-held camera never stands still, so the boxes do not
// jump to every measurement. They are moved on every screen frame, a part of
// the way to the measured place each time: a small difference (a tremble) is
// followed slowly, a large one (the camera really moved) within a few frames.
// Even a movement under half a pixel is followed gradually; leaving it out and
// catching up in one step would look like a low frame rate.
// dt: ms since the last call.
export function easeM(from,to,w,dt=100){
  const [x0,y0]=applyM(from,w/2,w/4),[x1,y1]=applyM(to,w/2,w/4);
  let turn=Math.atan2(to.b,to.a)-Math.atan2(from.b,from.a);if(turn>Math.PI)turn-=2*Math.PI;if(turn<-Math.PI)turn+=2*Math.PI;
  const d=Math.hypot(x1-x0,y1-y0)+(Math.abs(scaleOf(to)-scaleOf(from))+Math.abs(turn))*w/2;
  if(d<.1)return from;
  const tau=d<=1?260:d>=10?45:260-(d-1)/9*215,k=1-Math.exp(-dt/tau),f=whole(from),g=whole(to),out={};
  for(const key of ['a','b','c','d','tx','ty','g','h'])out[key]=f[key]+(g[key]-f[key])*k;
  return out;
}
