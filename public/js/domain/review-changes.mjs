const sorted=items=>JSON.stringify(items.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
export function reviewSignature(plan){
 const nets=plan.nets||[];
 return {
  parts:sorted(plan.components.map(c=>[c.id,c.catalogId||c.type,c.value||'',c.variant||'',c.inputMode||'',c.pinOrder||[]])),
  connections:sorted(nets.map(n=>n.endpoints.map(e=>/^UNO:[DA]\d+$/.test(e)?'UNO:SIGNAL':e).sort())),
  pins:sorted(nets.map(n=>[n.endpoints.filter(e=>!e.startsWith('UNO:')).sort(),n.endpoints.filter(e=>e.startsWith('UNO:')).sort()])),
  layout:sorted(plan.components.map(c=>[c.id,c.terminals])),board:plan.hardware?.board
 };
}
export function reviewChange(before,after){if(!before)return 'none';if(before.parts!==after.parts||before.connections!==after.connections||before.board!==after.board)return 'circuit';if(before.pins!==after.pins)return 'pins';if(before.layout!==after.layout)return 'layout';return 'none';}
// Layout changes that need a new photo: a part nudged a little still
// matches the photo; a photo is retaken when parts moved a lot. Between two
// signatures that is: a part on another breadboard or on the other side of
// the middle gap, a part more than SHIFT_COLS columns away from where it was,
// or two parts (resistors aside, they sit beside their part) that swapped
// their order along the board.
export const SHIFT_COLS=5;
const spots=sig=>{const kind=Object.fromEntries(JSON.parse(sig.parts||'[]').map(p=>[p[0],p[1]])),out={};
  for(const [id,terminals] of JSON.parse(sig.layout||'[]')){const m=/^B(\d+):([A-J])(\d+)$/.exec(terminals?.[0]?.hole||'');if(m)out[id]={board:+m[1],upper:m[2]<'F',col:+m[3],resistor:/resistor/i.test(kind[id]||'')};}
  return out;};
export function layoutShift(before,after){
  if(!before||!after||before.layout===after.layout)return 'none';
  const a=spots(before),b=spots(after),ids=Object.keys(a).filter(id=>b[id]);
  if(ids.some(id=>a[id].board!==b[id].board||a[id].upper!==b[id].upper||Math.abs(a[id].col-b[id].col)>SHIFT_COLS))return 'big';
  const parts=ids.filter(id=>!a[id].resistor);
  for(const x of parts)for(const y of parts)if(a[x].board===a[y].board&&a[x].col<a[y].col&&b[x].col>b[y].col)return 'big';
  return 'small';
}
// Changed steps: what the user had built when the circuit
// was changed, so the guide can mark the steps that hold something new or
// moved. A part is the same when its kind, value and holes are; a jumper wire
// when its two ends are. Ids are not compared (a new plan renumbers wires).
const partKey=c=>JSON.stringify([c.catalogId||c.type,c.value||'',c.variant||'',(c.terminals||[]).map(t=>t.hole).sort()]);
const wireKey=w=>JSON.stringify([String(w.from),String(w.to)].sort());
export const builtMarks=plan=>({parts:(plan.components||[]).map(partKey),wires:(plan.wires||[]).map(wireKey)});
// Set of 'part:<id>' / 'wire:<id>' in plan that were not in the built circuit.
export function changedItems(built,plan){
  const out=new Set();if(!built||!plan)return out;
  const scan=(list,keys,keyOf,tag)=>{const left=new Map();for(const k of keys||[])left.set(k,(left.get(k)||0)+1);
    for(const x of list||[]){const k=keyOf(x),n=left.get(k)||0;if(n)left.set(k,n-1);else out.add(tag+x.id);}};
  scan(plan.components,built.parts,partKey,'part:');scan(plan.wires,built.wires,wireKey,'wire:');
  return out;
}
