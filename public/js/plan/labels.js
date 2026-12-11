// Small pure helpers for the planning UI's Korean labels (tested in
// tests/web/plan-labels.test.mjs).

// A detected box's kind in Korean, the catalog's word for it.
const KIND_NAMES = [
  [/rgb/i, 'RGB LED'], [/red_?led|led_?red/i, '빨강 LED'], [/yellow_?led|led_?yellow/i, '노랑 LED'],
  [/green_?led|led_?green/i, '초록 LED'], [/blue_?led|led_?blue/i, '파랑 LED'], [/white_?led|led_?white/i, '흰색 LED'],
  [/led/i, 'LED'], [/tilt/i, '기울기 스위치'], [/tact|button|push|switch/i, '택트 스위치'],
  [/potentiometer|pot\b/i, '가변저항'], [/light|ldr|photo/i, '조도센서'], [/temp|tmp36/i, '온도센서'],
  [/buzzer|piezo/i, '피에조 부저'], [/servo/i, '서보모터'], [/motor/i, 'DC 모터'], [/lcd|display/i, 'LCD'],
  [/resistor/i, '저항'],
];

export function kindName(box) {
  const raw = String(box?.originalName || box?.name || '');
  return KIND_NAMES.find(([re]) => re.test(raw))?.[1] || '';
}

// 로/으로 after a pin name as it is read aloud: D3(삼)으로, D2(이)로, D1(일)로.
export const ro = word => word + (/[036]$/.test(word) ? '으로' : '로');

// The board's name on the plan cards.
const BOARD_NAMES = {'uno-r3': 'Arduino Uno R3', 'uno-r4-wifi': 'Arduino Uno R4 WiFi'};
export const boardName = id => BOARD_NAMES[id] || id;

// The fqbn the circuit's board needs for an upload.
const BOARD_FQBN = {'uno-r3': 'arduino:avr:uno', 'uno-r4-wifi': 'arduino:renesas_uno:unor4wifi'};
export const boardFqbn = plan => BOARD_FQBN[plan?.hardware?.board] || 'arduino:avr:uno';

// Why a pin in the pin menu cannot take the wire (pin-assignment's reasons).
const PIN_REASONS = {
  'PWM 필요': '밝기와 속도 조절(PWM)이 되는 핀이 아닙니다',
  '아날로그 입력 필요': '센서 값은 A0~A5 핀으로 읽어야 합니다',
  '아날로그 기능 유지': '지금처럼 A0~A5 핀을 써야 합니다',
  '디지털 핀 사용': 'D2~D13 핀을 써야 합니다',
  '인터럽트 핀 필요': 'D2나 D3 핀이 필요합니다',
  '이미 사용 중': '이미 다른 점퍼선이 꽂혀 있습니다',
};
export const pinReason = reason => PIN_REASONS[reason] || reason;

// Common-cathode and common-anode RGB LED options share one catalog part; the
// option's own words say which. The label first; the description only when
// asked (a "잘 모르겠음" option may mention 음극 in its description).
export const polarityIn = text => /애노드|양극|anode|\+|VCC/i.test(text) ? 'anode' : /캐소드|음극|cathode|−|GND/i.test(text) ? 'cathode' : undefined;
export const polarityOf = (option, labelOnly = false) => polarityIn(option.label || '') || (labelOnly ? undefined : polarityIn(option.description || ''));
export const rgbVariant = option => ['rgb-led', 'rgb-led-module'].includes(option.catalogId) ? polarityOf(option) : undefined;

// Middle dots never appear in Korean UI text.
export const plainText = text => String(text || '').replace(/\s*[·・]\s*/g, ', ');
