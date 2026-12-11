// The squircle outline the panels use (stage-motion.mjs): Bezier corners whose
// handles are 0.68 of the radius (a circle would be 0.552), matching
// corner-shape: superellipse(1.3) at the corner's midpoint, as an SVG path.
const SQ=.68;
export function squirclePath(x,y,w,h,r){
  const k=Math.max(0,Math.min(r,w/2,h/2)),c=k*(1-SQ),n=v=>Math.round(v*1000)/1000;
  return `M${n(x+k)} ${n(y)}H${n(x+w-k)}C${n(x+w-c)} ${n(y)} ${n(x+w)} ${n(y+c)} ${n(x+w)} ${n(y+k)}V${n(y+h-k)}C${n(x+w)} ${n(y+h-c)} ${n(x+w-c)} ${n(y+h)} ${n(x+w-k)} ${n(y+h)}H${n(x+k)}C${n(x+c)} ${n(y+h)} ${n(x)} ${n(y+h-c)} ${n(x)} ${n(y+h-k)}V${n(y+k)}C${n(x)} ${n(y+c)} ${n(x+c)} ${n(y)} ${n(x+k)} ${n(y)}Z`;
}
