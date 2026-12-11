// 재촬영이 필요한 위치 변경: a nudge is small, a long move or a swap is big.
import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewSignature,layoutShift} from '../../public/js/domain/review-changes.mjs';

const plan=cols=>({nets:[],hardware:{board:'uno-r3'},components:[
  {id:'LED1',type:'led',terminals:[{hole:`B1:E${cols.LED1}`},{hole:`B1:E${cols.LED1+1}`}]},
  {id:'R1',type:'resistor',terminals:[{hole:`B1:${cols.R1row||'C'}${cols.R1}`}]},
  {id:'SW1',type:'tact_switch',terminals:[{hole:`${cols.SW1board||'B1'}:${cols.SW1row||'E'}${cols.SW1}`}]}]});
const sig=cols=>reviewSignature(plan(cols)),base={LED1:10,R1:11,SW1:20};

test('a part nudged a little keeps the photo, parts moved a lot or swapped do not',()=>{
  assert.equal(layoutShift(sig(base),sig(base)),'none');
  assert.equal(layoutShift(sig(base),sig({...base,LED1:13})),'small','3 columns');
  assert.equal(layoutShift(sig(base),sig({...base,LED1:12})),'small','passing its own resistor is not a swap');
  assert.equal(layoutShift(sig(base),sig({...base,LED1:16})),'big','more than 5 columns');
  assert.equal(layoutShift(sig({...base,SW1:13}),sig({...base,LED1:14,SW1:11})),'big','two parts swapped their order');
  assert.equal(layoutShift(sig(base),sig({...base,SW1row:'G'})),'big','across the middle gap');
  assert.equal(layoutShift(sig(base),sig({...base,SW1board:'B2'})),'big','another breadboard');
});
