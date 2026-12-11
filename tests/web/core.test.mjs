import test from 'node:test';
import assert from 'node:assert/strict';
import {hole} from '../../public/js/domain/circuit.mjs';
test('physical coordinates retain measured asymmetric pitch',()=>{
  assert.equal(hole('A1').x,4.625);assert.equal(hole('J30').x,76.875);assert.equal(hole('F1').y-hole('E1').y,7.25);
  for(const address of ['A0','K1','A31','UNO:D9'])assert.throws(()=>hole(address));
});
