// Every part the user names is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import {namedParts,missingNamedParts} from '../../public/js/domain/named-parts.mjs';
import {resolveDetailResult} from '../../public/js/domain/planning.mjs';

const u=text=>({role:'user',text});
test('the parts a user names, with their counts',()=>{
  assert.deepEqual(namedParts([u('버튼 1개, 조도센서1개, 가변저항1개, LED3개를 전부 써서 뭘 만들거야.')]),{led:3,pushbutton:1,potentiometer:1,ldr:1});
  assert.deepEqual(namedParts([u('빨간 LED 1개, 노란 LED 1개랑 버튼으로 뭐 만들어줘')]),{led:2,pushbutton:1});
  assert.deepEqual(namedParts([u('LED 두 개랑 부저')]),{led:2,piezo:1});
  assert.deepEqual(namedParts([u('RGB LED 하나랑 가변저항')]),{'rgb-led':1,potentiometer:1});
  // Left out later; a card answer naming the switch again keeps the count.
  assert.deepEqual(namedParts([u('버튼 2개, LED 3개로 만들어줘'),u('버튼은 빼줘')]),{led:3});
  assert.deepEqual(namedParts([u('버튼 2개, LED 3개로 만들어줘'),u('버튼 종류: 택트 스위치')]),{led:3,pushbutton:2});
  // The AI's own words do not count.
  assert.deepEqual(namedParts([{role:'assistant',text:'LED 3개를 씁니다'}]),{});
});
test('a circuit with fewer than named',()=>{
  const c={parts:[{catalogId:'led-red'},{catalogId:'led-green'},{catalogId:'pushbutton'},{catalogId:'resistor'}]};
  assert.deepEqual(missingNamedParts({led:3,pushbutton:1,ldr:1},c),[{kind:'led',want:3,have:2},{kind:'ldr',want:1,have:0}]);
  assert.deepEqual(missingNamedParts({led:2,pushbutton:1},c),[]);
});
test('a circuit leaving named parts out is sent back once',async()=>{
  const short={readyForApproval:true,choices:[],questions:[],circuit:{parts:[{id:'LED1',catalogId:'led-red'}],nets:[]}};
  const prompts=[],repairs=[];
  await resolveDetailResult(async fb=>{prompts.push(fb);return structuredClone(short);},{},{named:{led:3,ldr:1},onRepair:w=>repairs.push(w)}).catch(()=>{});
  assert.equal(prompts.length,2);assert.match(prompts[1],/ldr ×1/);assert.match(prompts[1],/led ×3 \(circuit has 1\)/);
  assert.deepEqual(repairs[0].missing.map(x=>x.kind),['led','ldr']);
});
