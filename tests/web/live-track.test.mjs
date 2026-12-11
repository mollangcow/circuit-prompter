import test from 'node:test';
import assert from 'node:assert/strict';
import {TRACK_W,IDENTITY,applyM,scaleOf,pickPatches,fitSimilarity,robustFit,globalShift,createTracker,moveBox} from '../../public/js/camera/live-track.mjs';

const W=TRACK_W,H=80;
// A scene larger than the frame: smooth random blobs (parts on a table).
function scene(seed=7){
  let s=seed;const rnd=()=>(s=(s*1664525+1013904223)>>>0)/4294967296;
  const blobs=Array.from({length:140},()=>({x:rnd()*W*2-W/2,y:rnd()*H*2-H/2,r:3+rnd()*7,v:(rnd()-.5)*220}));
  return (x,y)=>{let v=128;for(const b of blobs){const d=((x-b.x)**2+(y-b.y)**2)/(b.r*b.r);if(d<4)v+=b.v*Math.exp(-d);}return Math.max(0,Math.min(255,v));};
}
// The frame a camera moved by m sees: frame pixel p shows the scene at m⁻¹·p.
function frame(at,m=IDENTITY,{gain=1,cover=null}={}){
  const out=new Uint8Array(W*H),d=m.a*m.a+m.b*m.b;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const dx=x-m.tx,dy=y-m.ty,sx=(m.a*dx+m.b*dy)/d,sy=(-m.b*dx+m.a*dy)/d;
    let v=at(sx,sy)*gain;if(cover&&x>=cover[0]&&x<cover[2]&&y>=cover[1]&&y<cover[3])v=40;
    out[y*W+x]=Math.max(0,Math.min(255,Math.round(v)));
  }
  return out;
}
const sim=(scale,deg,tx,ty)=>{const r=deg*Math.PI/180,a=scale*Math.cos(r),b=scale*Math.sin(r);
  // turn and zoom about the frame's middle, then shift
  return {a,b,tx:W/2-(a*W/2-b*H/2)+tx,ty:H/2-(b*W/2+a*H/2)+ty};};
const near=(m,want,tol=1)=>{for(const [x,y] of [[20,15],[140,15],[80,40],[20,65],[140,65]]){const p=applyM(m,x,y),q=applyM(want,x,y);assert.ok(Math.hypot(p[0]-q[0],p[1]-q[1])<=tol,`point ${x},${y}: ${p} vs ${q}`);}};

test('fitSimilarity recovers a shift, turn and zoom',()=>{
  const want=sim(1.2,8,5,-3),pairs=[[10,10],[150,12],[80,70],[30,60],[120,40]].map(([x,y])=>[x,y,...applyM(want,x,y)]);
  near(fitSimilarity(pairs),want,1e-6);
  assert.ok(Math.abs(scaleOf(fitSimilarity(pairs))-1.2)<1e-9);
});

test('robustFit leaves out points that disagree',()=>{
  const want=sim(1,0,4,2),pairs=[];for(let x=10;x<160;x+=20)for(let y=10;y<80;y+=25)pairs.push([x,y,...applyM(want,x,y)]);
  pairs[3][2]+=30;pairs[9][3]-=25;
  const fit=robustFit(pairs);near(fit.m,want,.01);assert.equal(fit.inliers,pairs.length-2);
});

test('patches are picked from textured places only',()=>{
  const at=scene(),ref=frame(at);
  assert.ok(pickPatches(ref,W,H).length>=12);
  assert.equal(pickPatches(new Uint8Array(W*H).fill(120),W,H).length,0);
});

test('the tracker follows a camera that drifts, turns and zooms step by step',()=>{
  const at=scene(),tracker=createTracker(frame(at),W,H);
  assert.equal(tracker.blind,false);
  let last;
  for(let i=1;i<=12;i++){const want=sim(1+i*.02,i*1.2,i*2.5,-i*1.2);last=tracker.step(frame(at,want));assert.ok(last.ok,'step '+i);near(last.m,want,1.2);}
  assert.ok(Math.abs(scaleOf(last.m)-1.24)<.03);
});

test('a brighter frame and a hand over part of the circuit still track',()=>{
  const at=scene(3),tracker=createTracker(frame(at),W,H),want=sim(1,0,3,2);
  const r=tracker.step(frame(at,want,{gain:1.25,cover:[0,0,50,80]}));
  assert.ok(r.ok);near(r.m,want,2);
});

test('a far jump is found again, and another scene is reported lost',()=>{
  const at=scene(11),tracker=createTracker(frame(at),W,H),want=sim(1,0,36,-14);
  const g=globalShift(frame(at),frame(at,want),W,H);assert.ok(Math.abs(g.dx-36)<=4&&Math.abs(g.dy+14)<=4,JSON.stringify(g));
  const r=tracker.step(frame(at,want));assert.ok(r.ok);near(r.m,want,1.2);
  const other=tracker.step(frame(scene(99)));assert.equal(other.ok,false);
  near(other.m,want,1.2);   // the last place is kept
  assert.ok(tracker.step(frame(at,want)).ok);
});

test('a flat reference keeps the boxes where the photo had them',()=>{
  const tracker=createTracker(new Uint8Array(W*H).fill(90),W,H);
  assert.equal(tracker.blind,true);assert.deepEqual(tracker.step(frame(scene())),{ok:true,m:{...IDENTITY}});
});

test('moveBox carries a box of the cropped photo into the live frame',()=>{
  const crop={x:.25,y:.1,w:.5,h:.8},box=[.2,.5,.1,.2];
  const same=moveBox(box,crop,IDENTITY,W,H);
  [.35,.5,.05,.16].forEach((v,i)=>assert.ok(Math.abs(same[i]-v)<1e-9));
  const moved=moveBox(box,crop,{a:2,b:0,tx:-16,ty:8},W,H);   // twice as large, shifted
  [.6,1.1,.1,.32].forEach((v,i)=>assert.ok(Math.abs(moved[i]-v)<1e-9,`${i}: ${moved[i]} vs ${v}`));
});


test('easeM follows a small difference slowly and a large one fast, frame by frame',async()=>{
  const {easeM}=await import('../../public/js/camera/live-track.mjs');
  const at=m=>applyM(m,W/2,W/4)[0];
  assert.equal(easeM(IDENTITY,{a:1,b:0,tx:.05,ty:.02},W),IDENTITY);
  // One screen frame (16 ms): a tremble of half a pixel hardly moves the boxes, a real move is followed at once.
  const tremble=easeM(IDENTITY,{a:1,b:0,tx:.5,ty:0},W,16),moved=easeM(IDENTITY,{a:1,b:0,tx:30,ty:0},W,16);
  assert.ok(tremble.tx>0&&tremble.tx<.04,'tremble '+tremble.tx);assert.ok(moved.tx>8,'moved '+moved.tx);
  // A steady move is followed without steps: over 100 ms of frames the boxes are most of the way.
  let f=IDENTITY;for(let i=0;i<6;i++)f=easeM(f,{a:1,b:0,tx:12,ty:0},W,16.7);assert.ok(f.tx>7,'followed '+f.tx);
  const small=easeM(IDENTITY,{a:1,b:0,tx:2,ty:0},W),large=easeM(IDENTITY,{a:1,b:0,tx:30,ty:0},W);
  assert.ok(at(small)-at(IDENTITY)>0&&at(small)-at(IDENTITY)<1,'small '+small.tx);
  assert.ok(large.tx>=30*.75,'large '+large.tx);
  let m=IDENTITY;for(let i=0;i<40;i++)m=easeM(m,{a:1,b:0,tx:2,ty:0},W);
  assert.ok(Math.abs(m.tx-2)<=.6,'settles near the target: '+m.tx);
});

test('the finer fit recovers a squeeze and a slant, and agree tells the same picture from another',async()=>{
  const {fitAffine,agree}=await import('../../public/js/camera/live-track.mjs');
  const want={a:1.1,b:.05,c:-.12,d:.92,tx:4,ty:-3},pairs=[[10,10],[150,12],[80,70],[30,60],[120,40]].map(([x,y])=>[x,y,...applyM(want,x,y)]);
  const got=fitAffine(pairs);for(const k of Object.keys(want))assert.ok(Math.abs(got[k]-want[k])<1e-9,k);
  assert.equal(fitAffine([[0,0,0,0],[1,1,1,1],[2,2,2,2]]),null);
  const at=scene(5),ref=frame(at),m=sim(1.05,3,6,-4),cur=frame(at,m);
  assert.ok(agree(ref,cur,W,H,m)>.9);assert.ok(agree(ref,cur,W,H,sim(1.05,3,14,-4))<agree(ref,cur,W,H,m)-.15);assert.ok(agree(ref,frame(scene(99)),W,H,IDENTITY)<.3);
  const r=createTracker(ref,W,H).step(cur);assert.ok(r.ok&&r.agree>.9);near(r.show,m,1.2);
});

test('a circuit lost and seen again from nearer is found',()=>{
  const at=scene(11),tracker=createTracker(frame(at),W,H),want=sim(1.33,0,10,-6);
  tracker.step(frame(scene(99)));
  let r;for(let i=0;i<24&&!(r=tracker.step(frame(at,want))).ok;i++);
  assert.ok(r.ok);const first=r.agree;
  for(let i=0;i<5;i++)r=tracker.step(frame(at,want));   // settles over the next frames
  assert.ok(r.ok&&r.agree>=first-.02,`${first} → ${r.agree}`);near(r.m,want,1.5);
});

// A camera tilted since the photo (about the picture's x and y axes, in
// degrees): the far side of the board is drawn smaller than the near side.
function tilted(ax,ay,tx=0,ty=0,f=140){
  const cx=W/2,cy=H/2,rx=ax*Math.PI/180,ry=ay*Math.PI/180;
  return (x,y)=>{const X=x-cx,Y=y-cy,Y1=Y*Math.cos(rx),Z1=Y*Math.sin(rx),X2=X*Math.cos(ry)+Z1*Math.sin(ry),Z2=-X*Math.sin(ry)+Z1*Math.cos(ry),k=f/(f+Z2);return [cx+X2*k+tx,cy+Y1*k+ty];};
}
function tiltedFrame(at,to){
  const out=new Uint8Array(W*H);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){let sx=x,sy=y;for(let i=0;i<6;i++){const [u,v]=to(sx,sy);sx+=x-u;sy+=y-v;}out[y*W+x]=Math.round(at(sx,sy));}
  return out;
}
test('a camera tilted since the photo: the boxes stay on their parts',()=>{
  const at=scene(5),tracker=createTracker(frame(at),W,H);let r;
  for(let i=1;i<=10;i++)r=tracker.step(tiltedFrame(at,tilted(i,i,.3*i,-.2*i)));
  const to=tilted(10,10,3,-2);for(let i=0;i<3;i++)r=tracker.step(tiltedFrame(at,to));
  assert.ok(r.ok&&r.agree>.97,'agree '+r.agree);
  // (Without the tilt's two terms the same run ends up to 5.6 px off, a part's width in the live view.)
  for(const [x,y] of [[30,20],[80,40],[130,60],[40,60],[120,20]]){const p=applyM(r.show,x,y),q=to(x,y);assert.ok(Math.hypot(p[0]-q[0],p[1]-q[1])<.5,`${x},${y}: ${p} vs ${q}`);}
  // A box keeps the size the picture has around it: larger on the near side than on the far side.
  const near=moveBox([.85,.4,.1,.2],{x:0,y:0,w:1,h:1},r.show,W,H),far=moveBox([.05,.4,.1,.2],{x:0,y:0,w:1,h:1},r.show,W,H);
  assert.ok(Math.abs(near[2]-far[2])>.004,`${near[2]} vs ${far[2]}`);
});
