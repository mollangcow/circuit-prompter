import test from 'node:test';
import assert from 'node:assert/strict';
import {kindName, ro, boardName, boardFqbn, pinReason, polarityOf, rgbVariant, plainText} from '../../public/js/plan/labels.js';

test('detected box kinds read in Korean', () => {
  assert.equal(kindName({name: 'red_led'}), '빨강 LED');
  assert.equal(kindName({originalName: 'RGB LED', name: 'x'}), 'RGB LED');
  assert.equal(kindName({name: 'push button'}), '택트 스위치');
  assert.equal(kindName({name: 'photoresistor'}), '조도센서');
  assert.equal(kindName({name: 'unknown'}), '');
  assert.equal(kindName(null), '');
});

test('로/으로 follows the pin name as read aloud', () => {
  assert.equal(ro('D3'), 'D3으로');
  assert.equal(ro('D6'), 'D6으로');
  assert.equal(ro('D10'), 'D10으로');
  assert.equal(ro('D2'), 'D2로');
  assert.equal(ro('A1'), 'A1로');
});

test('boards: names and upload fqbn', () => {
  assert.equal(boardName('uno-r3'), 'Arduino Uno R3');
  assert.equal(boardName('uno-r4-wifi'), 'Arduino Uno R4 WiFi');
  assert.equal(boardName('other'), 'other');
  assert.equal(boardFqbn({hardware: {board: 'uno-r4-wifi'}}), 'arduino:renesas_uno:unor4wifi');
  assert.equal(boardFqbn({hardware: {board: 'uno-r3'}}), 'arduino:avr:uno');
  assert.equal(boardFqbn(null), 'arduino:avr:uno');
});

test('pin menu reasons in plain words', () => {
  assert.equal(pinReason('PWM 필요'), '밝기와 속도 조절(PWM)이 되는 핀이 아닙니다');
  assert.equal(pinReason('다른 이유'), '다른 이유');
});

test('RGB polarity from the option label first', () => {
  assert.equal(polarityOf({label: '공통 애노드'}), 'anode');
  assert.equal(polarityOf({label: '공통 캐소드'}), 'cathode');
  assert.equal(polarityOf({label: '잘 모르겠음', description: '음극이 길면'}), 'cathode');
  assert.equal(polarityOf({label: '잘 모르겠음', description: '음극이 길면'}, true), undefined);
  assert.equal(rgbVariant({catalogId: 'rgb-led', label: '애노드'}), 'anode');
  assert.equal(rgbVariant({catalogId: 'led-red', label: '애노드'}), undefined);
});

test('middle dots become commas', () => {
  assert.equal(plainText('LED · 버튼・저항'), 'LED, 버튼, 저항');
  assert.equal(plainText(null), '');
});
