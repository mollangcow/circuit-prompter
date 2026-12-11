import test from 'node:test';
import assert from 'node:assert/strict';
import {builtMarks,changedItems} from '../../public/js/domain/review-changes.mjs';

const part=(id,type,holes,value)=>({id,type,value,terminals:holes.map(hole=>({hole}))});
const plan=(components,wires)=>({components,wires});
const base=plan([part('led1','led',['B1:E10','B1:E11']),part('r1','resistor',['B1:D11','B1:D15'],220)],[{id:'w1',from:'UNO:D9',to:'B1:A10'},{id:'w2',from:'B1:A15',to:'B1:GND'}]);

test('nothing is marked without a built circuit or when nothing changed',()=>{
  assert.equal(changedItems(null,base).size,0);
  assert.equal(changedItems(builtMarks(base),base).size,0);
});
test('an added part and its wire are marked, the rest is not',()=>{
  const next=plan([...base.components,part('pot1','potentiometer',['B1:E20','B1:E21','B1:E22'])],[...base.wires,{id:'w3',from:'UNO:A0',to:'B1:A21'}]);
  assert.deepEqual([...changedItems(builtMarks(base),next)].sort(),['part:pot1','wire:w3']);
});
test('renumbered wires with the same ends are not marked; a moved part and a new pin are',()=>{
  const next=plan([part('led1','led',['B1:E30','B1:E31']),base.components[1]],[{id:'w9',from:'B1:A10',to:'UNO:D9'},{id:'w8',from:'B1:A15',to:'B1:GND'}]);
  assert.deepEqual([...changedItems(builtMarks(base),next)],['part:led1']);
  const pin=plan(base.components,[{id:'w1',from:'UNO:D6',to:'B1:A10'},base.wires[1]]);
  assert.deepEqual([...changedItems(builtMarks(base),pin)],['wire:w1']);
});
test('a second identical part in the same holes counts once',()=>{
  const next=plan([...base.components,part('r2','resistor',['B1:D11','B1:D15'],220)],base.wires);
  assert.deepEqual([...changedItems(builtMarks(base),next)],['part:r2']);
});
