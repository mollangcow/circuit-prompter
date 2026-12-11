import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_COLORS,getDiagramColors,labelColor} from '../../public/js/domain/diagram-colors.mjs';
import {partColor,partBaseColor} from '../../public/js/domain/part-colors.mjs';
import {renderBoard,renderPaperGuide} from '../../public/js/domain/assembly-guide.mjs';

test('drawings use the fixed diagram colours',()=>{
  assert.equal(getDiagramColors(),DEFAULT_COLORS);
  const part={type:'led-green',color:'#C83CFF'};
  assert.equal(partColor(part,[part]),DEFAULT_COLORS.green);
  assert.equal(partBaseColor(part,[part]),'#10AE65');
  const plan={components:[],wires:[{id:'W1',from:'UNO:D2',to:'B1:A4',net:'signal'}]};
  for(const svg of [renderBoard(plan,1,{connections:true}),renderPaperGuide(plan)]){
    assert.match(svg,new RegExp(`stroke="${DEFAULT_COLORS.data}"`));
    assert.match(svg,new RegExp(`fill="${DEFAULT_COLORS.surface}"`));
  }
});

test('labels on a coloured background are dark or white by contrast',()=>{
  assert.equal(labelColor('#FFFFFF'),'#172033');
  assert.equal(labelColor('#000000'),'#FFFFFF');
});
