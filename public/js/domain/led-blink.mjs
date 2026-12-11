// LED blink measurement: the quick way to tell that an LED works. While 동작
// 진단 drives the LED on and off, the app measures how bright the LED's box
// is in the live view (the box follows the circuit, live-track-view.mjs)
// about ten times a second. Brightness that goes up and down with the drive
// (off → on → off, or on → off → on) is the LED working: no photo is sent
// and nothing is waited for. What this cannot tell (an LED that does not
// light, a box that is off the part) is left to the vision model
// (led-vision.mjs).

// How bright the middle third of an n×n RGBA picture is against the ring
// around it (so a change of the whole picture's exposure cancels): the mean,
// and the mean of its brightest tenth (a small LED in a large box).
// channel (0 red, 1 green, 2 blue; for RGB LEDs): how much that colour stands
// out instead (the channel less the mean of the other two), so a red light
// counts for red and not for green.
export function blinkLevel(px,n,channel=null){
  const lo=Math.floor(n/3),hi=n-lo,inner=[];let ring=0,count=0,o1=(channel+1)%3,o2=(channel+2)%3;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const i=(y*n+x)*4,v=channel===null?Math.max(px[i],px[i+1],px[i+2]):px[i+channel]-(px[i+o1]+px[i+o2])/2;
    if(x>=lo&&x<hi&&y>=lo&&y<hi)inner.push(v);else{ring+=v;count++;}}
  if(!inner.length||!count)return {a:0,b:0};
  inner.sort((p,q)=>q-p);const top=inner.slice(0,Math.max(1,Math.ceil(inner.length/10))),mean=l=>l.reduce((s,v)=>s+v,0)/l.length,r=ring/count;
  return {a:mean(inner)-r,b:mean(top)-r};
}
// RGB LEDs: an RGB LED passes when each colour passed (judgeBlink of its
// own channel) at about the same camera delay. The delay allowed (up to 1.2 s)
// can match one colour to another colour's turn on a miswired LED; the three
// lining up at one delay cannot happen then (one of them would need a negative one).
export const RGB_LAG_SPREAD=400;
export function rgbPassed(results){const r=results.filter(Boolean);if(r.length<3||!r.every(x=>x.pass))return false;const lags=r.map(x=>x.lag);return Math.max(...lags)-Math.min(...lags)<=RGB_LAG_SPREAD;}
const median=list=>{const s=[...list].sort((p,q)=>p-q),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};

// samples: [{at (ms), drive (1 full on, 0 off, null a dim step), a, b}] in
// time order. The camera's picture is late by an unknown time (a phone's by
// up to a second), so every delay up to maxLag is tried. Samples just after
// a change of the drive are left out. Passes when the drive went both ways
// and every on stretch is clearly brighter than every off stretch.
export function judgeBlink(samples,{maxLag=1200,lead=200,tail=100,min=3,minGap=6,ratio=5}={}){
  const none={pass:false,gap:0,noise:0,lag:0,key:''};if(!samples||samples.length<3*min)return none;
  const segs=[];for(const s of samples){const last=segs.at(-1);if(last&&last.drive===s.drive)last.end=s.at;else segs.push({drive:s.drive,start:s.at,end:s.at});}
  segs.forEach((g,i)=>{if(segs[i+1])g.end=segs[i+1].start;});
  let best=none;
  for(const key of ['a','b'])for(let lag=0;lag<=maxLag;lag+=100){
    const groups=segs.map(()=>[]);let k=0;
    for(const s of samples){const t=s.at-lag;while(k<segs.length-1&&t>=segs[k].end)k++;const g=segs[k];if(g.drive!==null&&t>=g.start+lead&&t<=g.end-tail)groups[k].push(s[key]);}
    const used=segs.map((g,i)=>({drive:g.drive,list:groups[i]})).filter(g=>g.list.length>=min);
    // off, on, off or on, off, on in a row (dim steps between them do not count)
    if(!used.some((g,i)=>i>=2&&g.drive===used[i-2].drive&&g.drive!==used[i-1].drive))continue;
    const stat=used.map(g=>{const med=median(g.list);return {drive:g.drive,med,mad:median(g.list.map(v=>Math.abs(v-med)))};});
    const on=stat.filter(g=>g.drive===1).map(g=>g.med),off=stat.filter(g=>g.drive===0).map(g=>g.med);
    const gap=Math.min(...on)-Math.max(...off),noise=1.48*median(stat.map(g=>g.mad));
    if(gap>best.gap)best={pass:gap>=Math.max(minGap,ratio*noise),gap,noise,lag,key};
  }
  return best;
}
