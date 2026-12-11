import test from 'node:test';
import assert from 'node:assert/strict';
import {dropPointers} from '../../public/js/domain/reply-style.mjs';

// Sentences such as "아래에서 확인합니다", "대화창 바로 밑에 나타나는 화면을 확인해 주세요" with nothing below.
test('sentences pointing below go when nothing follows; the rest stays',()=>{
  assert.equal(dropPointers('조도센서로 LED를 켜는 회로로 정했습니다. 아래에서 확인합니다.'),'조도센서로 LED를 켜는 회로로 정했습니다.');
  assert.equal(dropPointers('버튼을 추가했습니다. 대화창 바로 밑에 나타나는 화면을 확인해 주세요.'),'버튼을 추가했습니다.');
  assert.equal(dropPointers('아래쪽 레일에 꽂습니다.'),'아래쪽 레일에 꽂습니다.','a place on the board is not a pointer');
  assert.equal(dropPointers('아래에서 확인합니다.'),'','only a pointer: the caller keeps it');
});
