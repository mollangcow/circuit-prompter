import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewPartGroups,renderReviewParts} from '../../public/js/domain/review-parts.mjs';
const draft={parts:[{catalogId:'pushbutton',name:'버튼'},{catalogId:'led-red'},{catalogId:'led-green'},{catalogId:'led-blue'},{catalogId:'resistor',value:'220'},{catalogId:'resistor',value:'220'},{catalogId:'resistor',value:'10000'}],notes:['LED는 극성을 확인하고 저항과 연결합니다.','택트 스위치는 내부 풀업을 사용합니다.','저항값을 확인합니다.','전체 회로를 확인하세요.']};
test('groups LED colors vertically and preserves resistor values and counts',()=>{
 const groups=reviewPartGroups(draft);
 assert.deepEqual(groups.map(g=>g.title),['택트 스위치','LED','저항']);
 assert.equal(groups[1].items.length,3);
 assert.deepEqual(groups[2].items.map(i=>[i.part.value,i.count]),[['220',2],['10000',1]]);
});
test('component notes go to one group footer and general footer is omitted',()=>{
 const groups=reviewPartGroups(draft);
 assert.deepEqual(groups.map(g=>g.notes.length),[1,1,1]);
 const html=renderReviewParts(draft);
 assert.equal((html.match(/LED는 극성을/g)||[]).length,1);
 assert.ok(!html.includes('전체 회로를'));
 assert.ok(!html.includes('cp2-review-notes'));
});
test('escapes user-facing text and leaves groups without notes footer-free',()=>{
 const html=renderReviewParts({parts:[{catalogId:'resistor',value:'<bad>',purpose:'<script>'}]});
 assert.ok(html.includes('&lt;bad&gt;'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<footer'));
});
