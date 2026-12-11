import test from 'node:test';
import assert from 'node:assert/strict';
import {interruptedDetails} from '../../public/js/domain/detail-recovery.mjs';
const messages=[{role:'user',text:'LED 회로'},{role:'assistant',text:'필요한 항목은 아래 선택 카드로 확인하겠습니다.'}];
test('approved/generated circuit does not turn historical choice introduction into failure',()=>{
 assert.equal(interruptedDetails({plan:{id:'ready'}},messages),null);
 assert.equal(interruptedDetails({approvedCircuit:{}},messages),null);
});
test('a new interrupted request remains recoverable alongside an existing circuit',()=>{
 const request={text:'버튼 추가',answer:'선택 카드',error:'timeout'};
 assert.equal(interruptedDetails({plan:{id:'old'},detailRequest:request},messages),request);
});
test('legacy incomplete initial conversation remains recoverable',()=>{
 assert.equal(interruptedDetails({},messages).text,'LED 회로');
 assert.equal(interruptedDetails({},[{role:'assistant',text:'완료'}]),null);
});
