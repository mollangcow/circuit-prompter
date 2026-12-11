import test from 'node:test';
import assert from 'node:assert/strict';
import {uploadFailure} from '../../public/js/domain/assembly-state.mjs';

// 동작 진단: a failed upload shows a reason and the next step, never
// arduino-cli's raw text; the raw text only goes to the log.
test('upload failures are told apart by their cause',()=>{
  const of=text=>uploadFailure(new Error(text));
  assert.deepEqual(of('No device found on cu.usbmodemF0F5BD509BE02\nError during Upload: Failed uploading: uploading error: exit status 1'),{reason:'no-response',note:'보드 응답 없음, USB 재연결 필요',help:'steps'});
  assert.equal(of('avrdude: ser_open(): can\'t open device "/dev/cu.usbmodem1101": Resource busy').reason,'no-response');
  assert.equal(of('avrdude: stk500_recv(): programmer is not responding').reason,'timeout');
  assert.equal(of('선택한 시리얼 포트가 현재 연결되어 있지 않습니다: /dev/cu.x. 보드를 다시 연결한 뒤 포트를 새로고침해 주세요.').note,'포트 미인식, 새로고침 필요');
  assert.equal(of('시리얼 포트가 다른 작업 중입니다. 잠시 후 다시 업로드해 주세요.').note,'포트 사용 중, 잠시 후 재시도 필요');
  assert.equal(of("Error during build: Platform 'arduino:renesas_uno' not found: platform not installed").note,'보드 패키지 미설치, 설치 필요');
  assert.deepEqual(of("/tmp/sketch/sketch.ino:5:3: error: expected ';' before '}' token"),{reason:'compile',note:'진단 코드 컴파일 오류',help:'ai'});
  assert.equal(of('something else').help,'ai');
  const abort=new Error('aborted');abort.name='AbortError';
  assert.equal(uploadFailure(abort).note,'업로드 시간 초과, USB 재연결 필요');
});
// The server's failure code, when it sends one, picks the reason the same
// failure's text would.
test('a server failure code is preferred over the text',()=>{
  const of=(code,text='업로드하지 못했습니다.')=>uploadFailure(Object.assign(new Error(text),{code}));
  assert.equal(of('port_busy').reason,'no-response');
  assert.equal(of('port_busy','시리얼 포트가 다른 작업 중입니다. 잠시 후 다시 업로드해 주세요.').reason,'port-locked');
  assert.equal(of('port_missing','선택한 포트에 보드가 연결되어 있지 않습니다.').reason,'port-missing');
  assert.equal(of('no_response').reason,'timeout');
  assert.equal(of('timeout').reason,'timeout');
  assert.equal(of('core_missing').reason,'core-missing');
  assert.equal(of('compile_error').reason,'compile');
  assert.equal(of('cli_missing').reason,'unknown','a code with no reason of its own falls back to the text');
});
