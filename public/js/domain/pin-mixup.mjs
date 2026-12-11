// Finding a jumper in the wrong Arduino pin, which the diagnosis would otherwise
// not notice (it would go on as if nothing were wrong).
// - Inputs, one at a time (the one being diagnosed): when its own pin shows nothing
//   while another pin of the same sort does what it would (a switch pressed and let
//   go on a pulled-up digital pin; a smooth, wide change on an analog pin), it is
//   plugged in there. That pin may be a spare one (device-test.mjs sparePins) or the
//   pin of another input of the circuit (e.g. the knob in the 조도센서's A1, where
//   turning it would pass the 조도센서).
// - An analog pin with nothing on it copies the pin read just before it (the
//   Arduino's ADC keeps the last reading's charge), so in the diagnosis sketch's round
//   (inputs, then spare pins, then again) an empty pin follows its neighbour
//   (a knob in A1 shows up in A2 as well). Such a follower is neither
//   where a part is nor a part that works.
// - LEDs: an LED the camera never saw blink is looked for pin by pin: each spare
//   digital pin is driven high on its own for a moment ('P<n>.') while the LED's box is
//   measured; the pin under which it lights is where it is plugged in.
import {deviceTests,sparePins} from './device-test.mjs';
import {jumpy} from './io-watch.mjs';

const changes=list=>{let n=0;for(let i=1;i<list.length;i++)if(list[i]!==list[i-1])n++;return n;};
const ANALOG=new Set(['turn','light']);
const RECENT=60;   // the last 3 s of reports (device-test.mjs REPORT_MS 50)
const pinName=p=>/^A/.test(String(p))?String(p):'D'+p;
// An input that has done nothing on its own pin yet.
function silent(dt,v,scale){
  if(!v.length)return false;
  if(dt.kind==='switch')return changes(v)===0;
  return Math.max(...v)-Math.min(...v)<scale*.05;
}
// A pin doing what an input would: a pulled-up digital pin pulled low and back
// (pressed and let go) at least once; an analog pin moving over a quarter of its range
// smoothly (a pin left open wanders and flickers, which jumpy() tells apart).
function active(kind,v,scale){
  if(v.length<10)return false;
  if(kind==='digital')return changes(v)>=2&&v.includes(0)&&v.includes(1);
  return Math.max(...v)-Math.min(...v)>=scale*.25&&!jumpy(v,scale);
}
/** The analog pins in the order the diagnosis sketch reads them, as value keys: the
 *  inputs' own (their id), then the spare pins ('pin:A2'). */
export function analogRound(plan){
  const inputs=deviceTests(plan).filter(t=>t.kind&&t.role==='input'&&t.analog).map(t=>({key:t.id,pin:pinName(t.pin)}));
  return [...inputs,...sparePins(plan).analog.map(p=>({key:'pin:'+p,pin:p}))];
}
// How well readings x are told by readings y taken `lag` reports earlier (lag -1: a
// report later): what is left after the best straight-line fit x ≈ a·y + b, as a
// share of x's own range (null when y does not move). An empty pin's copy is a
// little weaker, offset and noisy on a real board (an empty A1 copying a knob in A5
// could be taken for the knob), so the fit takes the scale and offset away.
function residual(x,y,lag,scale){
  const n=Math.min(x.length,y.length),xs=[],ys=[];
  for(let k=0;k<n;k++){const j=k-lag;if(j<0||j>=n)continue;xs.push(x[x.length-n+k]);ys.push(y[y.length-n+j]);}
  if(xs.length<6||Math.max(...ys)-Math.min(...ys)<scale*.1)return null;
  const m=xs.length,mx=xs.reduce((s,v)=>s+v,0)/m,my=ys.reduce((s,v)=>s+v,0)/m;let sxy=0,syy=0;
  for(let i=0;i<m;i++){sxy+=(xs[i]-mx)*(ys[i]-my);syy+=(ys[i]-my)**2;}
  const a=syy?sxy/syy:0;let e=0;for(let i=0;i<m;i++)e+=(xs[i]-(mx+a*(ys[i]-my)))**2;
  const range=Math.max(...xs)-Math.min(...xs);return range<scale*.05?null:{r:Math.sqrt(e/m)/range,a};
}
// Whether x copies y read before it (`lag` reports earlier, 0 in the same report): x is
// told far better that way than by y one report later. A source next to its own copy
// is the other way round (the copy is the later one).
function copies(x,y,lag,scale){
  const now=residual(x,y,lag,scale),later=residual(x,y,lag-1,scale);if(!now||!later||now.a<=0)return null;
  return now.r<.12&&now.r<later.r*.6;
}
/** Value keys of analog pins that only copy their neighbour (nothing is on them). */
export function followers(plan,values={},scale=1023){
  const round=analogRound(plan).filter(r=>(values[r.key]||[]).some(Number.isFinite)),v=k=>(values[k]||[]).filter(Number.isFinite);
  const out=new Set(),how=new Map();
  round.forEach((r,i)=>{const prev=i?round[i-1]:round.at(-1);if(!prev||prev===r)return;const lag=i?0:1;if(copies(v(r.key),v(prev.key),lag,scale)){out.add(r.key);
    const a=residual(v(r.key),v(prev.key),lag,scale),b=residual(v(r.key),v(prev.key),lag-1,scale);how.set(r.key,a&&b?a.r/Math.max(b.r,1e-9):0);}});
  // Something drives the round: never every moving pin a copy. When they all look like one,
  // the one least like a copy is the source.
  const moving=round.filter(r=>{const x=v(r.key);return x.length&&Math.max(...x)-Math.min(...x)>=scale*.1;});
  if(moving.length&&moving.every(r=>out.has(r.key))){const src=moving.map(r=>r.key).sort((a,b)=>(how.get(b)||0)-(how.get(a)||0))[0];out.delete(src);}
  return out;
}
// Readings x and y taken `lag` reports apart, moving together: their correlation (null when either is still).
function together(x,y,lag){
  const n=Math.min(x.length,y.length),xs=[],ys=[];
  for(let k=0;k<n;k++){const j=k-lag;if(j<0||j>=n)continue;xs.push(x[x.length-n+k]);ys.push(y[y.length-n+j]);}
  if(xs.length<6)return null;const m=xs.length,mx=xs.reduce((s,v)=>s+v,0)/m,my=ys.reduce((s,v)=>s+v,0)/m;let sxy=0,sxx=0,syy=0;
  for(let i=0;i<m;i++){sxy+=(xs[i]-mx)*(ys[i]-my);sxx+=(xs[i]-mx)**2;syy+=(ys[i]-my)**2;}
  return sxx&&syy?sxy/Math.sqrt(sxx*syy):null;
}
// Of two candidates moving together, the one that copies the other (read after it) is not where the part is.
// Early in a diagnosis (a hand over the sensor once or twice) the copy test cannot tell yet,
// and the copy's noise can make its swing the wider (a 조도센서 in A1 taken for A2). Then
// two pins moving as one in the same report go by the reading order: the later one is the
// copy (an empty pin takes the charge of the pin read just before it). Not for the round's
// first pin, which copies the round before (its "earlier" pin is read after it).
function copyOf(x,y,round,scale){
  const ix=round.findIndex(r=>r.key===x.key),iy=round.findIndex(r=>r.key===y.key);if(ix<0||iy<0)return false;
  const c=copies(x.v,y.v,ix>iy?0:1,scale);if(c)return true;
  if(ix<=iy||iy===0)return false;const r=together(x.v,y.v,0);return r!==null&&r>.95;
}
/** The input being diagnosed when it seems plugged into another pin: [{id, expected:'A0', found:'A1'}].
 *  values: readings since it became the one diagnosed; done: inputs already passed. */
export function inputMixups({plan,values={},scale=1023,focusId=null,done=[]}){
  const tests=deviceTests(plan).filter(t=>t.role==='input'&&t.kind),dt=tests.find(t=>t.id===focusId);if(!dt)return [];
  const sort=dt.kind==='switch'?'digital':ANALOG.has(dt.kind)?'analog':null;if(!sort)return [];
  const v=k=>(values[k]||[]).filter(Number.isFinite),ghosts=sort==='analog'?followers(plan,values,scale):new Set();
  const isSort=p=>sort==='digital'?/^D/.test(p):/^A/.test(p);
  // Another input's own pin first (a part's wire swapped with another's), then the spare pins.
  // (Not an input already diagnosed: its own part works on its pin; playing with it is no sign.)
  const others=tests.filter(t=>t.id!==dt.id&&!done.includes(t.id)&&(sort==='digital'?t.kind==='switch':t.analog)).map(t=>({key:t.id,pin:pinName(t.pin)}));
  const spare=Object.keys(values).filter(k=>k.startsWith('pin:')).map(k=>({key:k,pin:k.slice(4),spare:true}));
  const pick=list=>list[0]?[{id:dt.id,expected:pinName(dt.pin),found:list[0].pin}]:[];
  if(sort==='digital'){if(!silent(dt,v(dt.id),scale))return [];return pick([...others,...spare].filter(c=>isSort(c.pin)&&active(sort,v(c.key),scale)));}
  // Judged on the last 3 s so it answers quickly, and by comparison: the part's own pin
  // may move a little meanwhile (the knob's A0 held the 조도센서, shaded by the turning hand),
  // so a pin swinging at least twice as far as the own pin, as far as the part should
  // (most of the range for a knob; a hand's shade for a 조도센서), is where it is.
  const recent=k=>v(k).slice(-RECENT),range=k=>{const x=recent(k);return x.length?Math.max(...x)-Math.min(...x):0;};
  const own=ghosts.has(dt.id)?0:range(dt.id);
  if(dt.kind==='turn'){const x=recent(dt.id);if(x.length&&Math.min(...x)<=scale*.08&&Math.max(...x)>=scale*.92&&!ghosts.has(dt.id))return [];}
  const need=dt.kind==='turn'?scale*.6:scale*.12;
  // (An empty pin flickering report to report is left out: a hand cannot do that.)
  const round=analogRound(plan),found=[...others,...spare].filter(c=>{const x=recent(c.key);return isSort(c.pin)&&!ghosts.has(c.key)&&x.length>=10&&range(c.key)>=Math.max(need,2*own)&&!(c.spare&&jumpy(x,scale));}).map(c=>({...c,v:v(c.key)}));
  // A candidate copying another candidate (an empty pin after the real one, perhaps a few
  // pins along the round) drops out; then the widest swing.
  return pick(found.filter(c=>!found.some(o=>o!==c&&copyOf(c,o,round,scale))).sort((a,b)=>range(b.key)-range(a.key)));
}
/** The pin under which an LED lit, from its box's brightness per driven pin: {pin, gain} or null.
 *  levels: {D3:[…], D4:[…], …} (blinkLevel b values), base: [… with nothing driven]. */
export function litPin(levels,base){
  const mean=l=>l.length?l.reduce((s,v)=>s+v,0)/l.length:NaN,b=mean(base);if(!Number.isFinite(b))return null;
  const rows=Object.entries(levels).map(([pin,l])=>({pin,gain:mean(l)-b})).filter(r=>Number.isFinite(r.gain)).sort((x,y)=>y.gain-x.gain);
  const [first,second]=rows;if(!first)return null;
  // Clearly lit, and clearly more than any other pin.
  return first.gain>=12&&first.gain>=2*Math.max(4,second?.gain||0)?first:null;
}
