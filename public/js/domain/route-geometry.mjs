// Segment tests work for arbitrary angles, without blocking a diagonal's entire bounding box.
export function segmentIntersectsRect(a,b,r){
 if(Math.max(a.x,b.x)<r.x1||Math.min(a.x,b.x)>r.x2||Math.max(a.y,b.y)<r.y1||Math.min(a.y,b.y)>r.y2)return false;
 let lo=0,hi=1;
 for(const [axis,min,max] of [['x',r.x1,r.x2],['y',r.y1,r.y2]]){
  const delta=b[axis]-a[axis];
  if(Math.abs(delta)<1e-10){if(a[axis]<min||a[axis]>max)return false;continue;}
  const t1=(min-a[axis])/delta,t2=(max-a[axis])/delta;
  lo=Math.max(lo,Math.min(t1,t2));hi=Math.min(hi,Math.max(t1,t2));if(lo>hi)return false;
 }
 return true;
}
const pointDistance=(p,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy,t=length?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/length)):0;return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);};
export function segmentDistance(a,b,c,d){
 const cross=(x,y)=>x.x*y.y-x.y*y.x,ab={x:b.x-a.x,y:b.y-a.y},cd={x:d.x-c.x,y:d.y-c.y},ac={x:c.x-a.x,y:c.y-a.y},den=cross(ab,cd);
 if(Math.abs(den)>1e-10){const t=cross(ac,cd)/den,u=cross(ac,ab)/den;if(t>=0&&t<=1&&u>=0&&u<=1)return 0;}
 return Math.min(pointDistance(a,c,d),pointDistance(b,c,d),pointDistance(c,a,b),pointDistance(d,a,b));
}

// Different colours may cross at a visible angle, but must not share a lane.
export function wiresConflict(a,b,c,d,sameKind=true,clearance=1.05){
 if(segmentDistance(a,b,c,d)>=clearance)return false;
 if(sameKind)return true;
 const ab=Math.hypot(b.x-a.x,b.y-a.y),cd=Math.hypot(d.x-c.x,d.y-c.y);
 if(ab<1e-8||cd<1e-8)return false;
 const cosine=Math.abs(((b.x-a.x)*(d.x-c.x)+(b.y-a.y)*(d.y-c.y))/(ab*cd));
 return cosine>Math.cos(Math.PI/6);
}
