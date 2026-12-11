// Parts with a front: a potentiometer is turned from its knob side, an RGB
// LED module stands upright and is looked at from its LED side. (A bare RGB
// LED's dome is on top, so it has no front.) The front faces the viewer
// (the bottom of the drawing) by default; jumper wire ends stay out of the
// area in front of such a part so they never block the knob or the light.
export const FRONT_PARTS=new Set(['potentiometer','rgb-led-module']);
const typeOf=c=>c.type||c.catalogId;
// Unit vector the part's front points to, or null. `at` turns a hole address into {x,y}.
export function frontOf(c,at){
  const type=typeOf(c);if(!FRONT_PARTS.has(type)||!c.terminals?.length)return null;
  const p=t=>at(t.hole),leg=label=>c.terminals.find(t=>t.label===label);
  if(type==='potentiometer'){const v=leg('VCC'),g=leg('GND');if(v&&g){const a=p(v),b=p(g),f={x:a.y-b.y,y:-(a.x-b.x)},l=Math.hypot(f.x,f.y);if(l)return {x:-f.x/l,y:-f.y/l};}}
  const ps=c.terminals.map(p),horizontal=Math.abs(ps[0].x-ps.at(-1).x)>=Math.abs(ps[0].y-ps.at(-1).y);
  return horizontal?{x:0,y:1}:{x:1,y:0};
}
// Whether a main-area hole lies in front of a front part: in the columns its
// legs span, on the front side of the
// leg row, in the same half of the board.
export function inFrontZone(components,address,at,middleY){
  if(!/^B\d+:[A-J]\d+$/.test(String(address)))return false;const q=at(address);
  for(const c of components){
    const f=frontOf(c,at);if(!f)continue;const ps=c.terminals.map(t=>at(t.hole));
    if(Math.abs(f.y)>.5&&ps.some(p=>(p.y<middleY)!==(q.y<middleY)))continue;
    const gaps=ps.slice(1).map((p,i)=>Math.hypot(p.x-ps[i].x,p.y-ps[i].y)).filter(d=>d>.1),pitch=gaps.length?Math.min(...gaps):2.5;
    if(Math.abs(f.y)>.5){const x1=Math.min(...ps.map(p=>p.x))-pitch*.6,x2=Math.max(...ps.map(p=>p.x))+pitch*.6,y=ps[0].y;if(q.x>=x1&&q.x<=x2&&(q.y-y)*f.y>.1)return true;}
    else{const y1=Math.min(...ps.map(p=>p.y))-pitch*.6,y2=Math.max(...ps.map(p=>p.y))+pitch*.6,x=ps[0].x;if(q.y>=y1&&q.y<=y2&&(q.x-x)*f.x>.1&&(q.x-x)*f.x<pitch*4.5)return true;}
  }
  return false;
}
