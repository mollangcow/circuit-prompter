// 회로 구성 단계의 채팅 답변 규칙: no assembly instructions, and the fixed USB
// line only when a circuit diagram already exists.
import test from 'node:test';
import assert from 'node:assert/strict';
import {USB_OFF_NOTE,designReplyRule} from '../../public/js/domain/reply-style.mjs';

test('the design reply never tells how to assemble, and names the USB line only for an existing circuit',()=>{
  for(const has of [false,true])assert.match(designReplyRule(has),/조립 방법은 한 줄도 쓰지 말고 번호 단계도 쓰지 마세요/);
  assert.ok(designReplyRule(true).includes(`"${USB_OFF_NOTE}"`));
  assert.ok(!designReplyRule(false).includes(USB_OFF_NOTE));
  assert.doesNotMatch(USB_OFF_NOTE,/시|세요/,'합니다체, no -시-');
});
