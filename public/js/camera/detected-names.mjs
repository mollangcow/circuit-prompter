// Names of the parts the scan finds: the model's raw names are brought to one
// canonical English name per kind (Red_LED, Tact_Switch, Light_Sensor...), so a
// detected box and a plan part can be compared by kind. Pure, no DOM.

const NAME_MAX = 24;
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// The Arduino board itself is never a part box.
const BOARD_TOKENS = ['arduino', 'unor4', 'uno', 'nano', 'mega', 'leonardo', 'renesas', 'usb', 'microcontroller', 'developmentboard'];
const isBoardName = name => {
  const n = norm(name);
  return !!n && BOARD_TOKENS.some(token => n.includes(token));
};

const LED_COLORS = [
  {label: 'Red', re: /(red|crimson|적색|빨간|빨강)/i},
  {label: 'Green', re: /(green|lime|녹색|초록)/i},
  {label: 'Yellow', re: /(yellow|amber|황색|노란|노랑)/i},
  {label: 'Blue', re: /(blue|청색|파란|파랑)/i},
  {label: 'White', re: /(white|clear|transparent|colorless|frosted|milky|pale\s*white|warm\s*white|cool\s*white|백색|하얀|흰색|흰|투명)/i},
  {label: 'Orange', re: /(orange|주황)/i},
];

const SENSOR_NAMES = [
  {label: 'Light_Sensor', re: /(light|photo|photo\s*resistor|photoresistor|ldr|cds|조도|illuminance)/i},
  {label: 'Potentiometer_Sensor', re: /(potentiometer|variable\s*resistor|trim\s*pot|trimpot|rotary\s*pot|가변\s*저항|가변저항|볼륨\s*노브|가변\s*노브)/i},
  {label: 'Temperature_Sensor', re: /(temperature|thermistor|tmp36|온도)/i},
  {label: 'Humidity_Sensor', re: /(humidity|습도)/i},
  {label: 'Ultrasonic_Sensor', re: /(ultrasonic|hc-?sr04|초음파)/i},
  {label: 'IR_Sensor', re: /(infrared|ir|적외선)/i},
  {label: 'Motion_Sensor', re: /(pir|motion|인체감지|움직임)/i},
  {label: 'Sound_Sensor', re: /(sound|microphone|mic|소리|마이크)/i},
  {label: 'Gas_Sensor', re: /(gas|smoke|mq-?\d+)/i},
  {label: 'Flame_Sensor', re: /(flame|fire|불꽃|화염)/i},
  {label: 'Soil_Moisture_Sensor', re: /(soil|moisture|hygrometer|토양|수분)/i},
  {label: 'Touch_Sensor', re: /(touch|capacitive|터치)/i},
  {label: 'Tilt_Sensor', re: /(tilt|ball\s*switch|기울기)/i},
  {label: 'Hall_Sensor', re: /(hall|magnetic|자기|홀\s*센서)/i},
  {label: 'Line_Tracking_Sensor', re: /(line\s*tracking|line\s*follower|tracking|라인\s*트래킹|라인\s*센서)/i},
  {label: 'Joystick', re: /(joystick|thumb\s*stick|vrx|vry|조이스틱)/i},
];

const DEVICE_NAMES = [
  {type: 'Button', label: 'Tact_Switch', re: /(tact|tactile|push\s*button|button|switch|택트|버튼|스위치)/i},
  {type: 'Buzzer', label: 'Buzzer', re: /(buzzer|piezo|speaker|부저|피에조|스피커)/i},
  {type: 'Display', label: 'LCD_Display', re: /(lcd|1602|2004|liquid\s*crystal|character\s*display|screen|스크린|액정|문자\s*디스플레이)/i},
  {type: 'Display', label: 'OLED_Display', re: /(oled|ssd1306|sh1106)/i},
  {type: 'Display', label: 'Dot_Matrix_Display', re: /(dot\s*matrix|matrix|8x8|8\s*x\s*8|max7219|매트릭스)/i},
  {type: 'Display', label: 'Seven_Segment_Display', re: /(seven\s*segment|7[-\s]*segment|segment\s*display|세븐\s*세그먼트|7세그먼트)/i},
  {type: 'Servo', label: 'Servo_Motor', re: /(servo|sg90|mg90|서보)/i},
  {type: 'Motor', label: 'Motor', re: /(dc\s*motor|stepper|motor|모터|스테퍼)/i},
  {type: 'Other', label: 'Relay_Module', re: /(relay|릴레이)/i},
];

const KINDS = ['LED', 'Button', 'Motor', 'Servo', 'Buzzer', 'Display', 'Sensor', 'Other'];
const NAMED_KINDS = ['LED', 'Sensor', 'Button', 'Buzzer', 'Display', 'Servo', 'Motor'];
const validKind = (value, fallback = 'Other') => KINDS.includes(String(value || '').trim()) ? String(value).trim() : fallback;

const deviceRule = (hint, type = '') => DEVICE_NAMES.find(rule => (!type || rule.type === type) && rule.re.test(String(hint || ''))) || null;
const sensorName = hint => SENSOR_NAMES.find(rule => rule.re.test(String(hint || '')))?.label || 'Sensor';

// The broad kind (LED, Button, Sensor...) a name suggests.
export function inferKind(hint = '') {
  const text = String(hint || '');
  const n = norm(text);
  if (!n) return 'Other';
  if (/led/i.test(n)) return 'LED';
  if (SENSOR_NAMES.some(rule => rule.re.test(text))) return 'Sensor';
  const rule = deviceRule(text);
  if (rule && rule.type !== 'Other') return rule.type;
  if (/(button|switch|tact|btn|버튼|스위치)/i.test(text)) return 'Button';
  if (/(potentiometer|variable\s*resistor|trim\s*pot|trimpot|rotary\s*pot|가변\s*저항|가변저항|볼륨\s*노브|가변\s*노브|sensor|photo|ldr|cds|light|조도|temperature|온도|humidity|습도|ultrasonic|초음파|infrared|적외선|pir|motion|gas|smoke|sound|microphone|mic|센서)/i.test(text)) return 'Sensor';
  if (/(motor|servo|stepper|모터)/i.test(text)) return 'Motor';
  return 'Other';
}

function ledName(hint = '', colorHint = '') {
  const color = LED_COLORS.find(rule => rule.re.test([hint, colorHint].filter(Boolean).join(' ')));
  if (color) return `${color.label}_LED`;
  // A bare "LED" (the model saw no colour) is a clear lens: a white LED.
  const plain = String(hint || '').trim().replace(/\d+$/, '').replace(/[_\s-]+/g, '').toLowerCase() === 'led';
  return plain ? 'White_LED' : 'LED';
}

function deviceName(hint = '', type = '') {
  const kind = validKind(type, '');
  const rule = deviceRule(hint, kind);
  if (rule) return rule.label;
  return ({Button: 'Button', Buzzer: 'Buzzer', Display: 'Display', Servo: 'Servo_Motor', Motor: 'Motor'})[kind]
    || String(hint || '').trim() || kind || 'Other';
}

// The canonical name of a part of the given kind.
export function canonicalName(hint = '', kind = '', colorHint = '') {
  const raw = String(hint || '').trim();
  const type = kind || inferKind(raw);
  if (type === 'LED') return ledName(raw, colorHint);
  if (type === 'Sensor') return sensorName(raw);
  if (['Button', 'Buzzer', 'Display', 'Servo', 'Motor'].includes(type)) return deviceName(raw, type);
  return raw || type || 'Other';
}

const colorHintOf = box => [box?.color, box?.ledColor, box?.colour, box?.colorHint, box?.visibleColor, box?.emittedColor].filter(Boolean).join(' ');
export const boxKind = box => validKind(box?.type || box?.correctedType || '', '') || inferKind(box?.name || box?.originalName || '');

// Two names belong to the same kind of part when their keys are equal.
const keyOf = (hint, kind) => {
  const type = kind || inferKind(hint);
  return NAMED_KINDS.includes(type) ? canonicalName(hint, type) : (type || canonicalName(hint, type) || hint);
};
export function boxKey(box) {
  if (!box) return '';
  const kind = boxKind(box);
  const hint = String(box.name || box.originalName || kind || '').trim().replace(/\d+$/, '');
  return norm(keyOf(hint, kind));
}
// A plan part's key from its catalog type (led-red, pushbutton, tmp36...) and broad kind.
export const partKey = (planType, kind) => norm(keyOf(String(planType || '').trim(), kind));

// A round knob read as a light sensor: a box this large is a potentiometer.
function correctByGeometry(name, box) {
  if (sensorName(name) !== 'Light_Sensor') return name;
  const height = Math.max(0, box[2] - box[0]), width = Math.max(0, box[3] - box[1]);
  return (height >= 260 && width >= 130) || width * height >= 52000 ? 'Potentiometer_Sensor' : name;
}

function normalizeBox(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.box) || raw.box.length !== 4) return null;
  const box = raw.box.map(Number);
  if (box.some(v => !Number.isFinite(v))) return null;
  const rawName = String(raw.name || '').trim();
  if (isBoardName(rawName)) return null;
  const corrected = correctByGeometry(rawName, box);
  const name = canonicalName(corrected, inferKind(corrected), colorHintOf(raw));
  const {pin, pins, connections, ...rest} = raw;
  return {...rest, box, name: name || corrected || rawName || 'Other', originalName: corrected !== rawName ? corrected : (raw.originalName || rawName)};
}

const limitName = (name, max = NAME_MAX) => Array.from(String(name || '').trim()).slice(0, max).join('');

// Several boxes of one name get numbers in reading order (top to bottom, then left to right).
function numberDuplicates(boxes) {
  const groups = new Map();
  boxes.forEach((box, idx) => {
    const base = String(box.name || '').trim().replace(/\d+$/, '').trim() || String(box.name || '').trim() || 'Other';
    const key = norm(base || 'Other');
    if (!key) return;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({idx, box, base});
  });
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => (a.box.box[0] - b.box.box[0]) || (a.box.box[1] - b.box.box[1]) || (a.idx - b.idx))
      .forEach((entry, i) => {
        const suffix = String(i + 1);
        entry.box.name = limitName(`${limitName(entry.base, Math.max(1, NAME_MAX - suffix.length))}${suffix}`);
      });
  }
  return boxes;
}

// The model's answer as detected boxes: canonical names, no board, numbered duplicates.
export function normalizeDetections(raw) {
  if (!Array.isArray(raw)) return [];
  return numberDuplicates(raw.map(normalizeBox).filter(Boolean));
}

// The label of a box that is not tied to a plan part (canonical name, at most 24 characters).
export const boxDisplayName = box => limitName(canonicalName(box?.name || box?.originalName || 'Other', boxKind(box), colorHintOf(box))) || 'Other';

// "정격 10kΩ" when the model read a potentiometer's printed value.
const isPotName = name => !/(light|photo|photo\s*resistor|photoresistor|ldr|cds|조도|illuminance)/i.test(name)
  && /(potentiometer|variable\s*resistor|trim\s*pot|trimpot|rotary\s*pot|가변\s*저항|가변저항|볼륨\s*노브|가변\s*노브)/i.test(name);
function parseOhm(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.round(value);
  const match = String(value || '').trim().toLowerCase().replace(/,/g, '').replace(/\s+/g, '').match(/^(\d+(?:\.\d+)?)([kmg]?)(?:ohm|ω|옴)?$/i);
  if (!match) return NaN;
  const num = Number(match[1]) * ({k: 1e3, m: 1e6, g: 1e9}[match[2]] || 1);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : NaN;
}
function ohmLabel(ohm) {
  const short = (v, unit) => `${v.toFixed(1).replace(/\.0$/, '')}${unit}`;
  if (ohm >= 1e9) return short(ohm / 1e9, 'GΩ');
  if (ohm >= 1e6) return short(ohm / 1e6, 'MΩ');
  if (ohm >= 1e3) return short(ohm / 1e3, 'kΩ');
  return `${Math.round(ohm)}Ω`;
}
export function potHint(box) {
  if (!box || !isPotName(`${box.name || ''} ${box.originalName || ''}`.toLowerCase())) return '';
  const ohm = [box.nominalOhm, box.nominalResistanceOhm].map(parseOhm).find(Number.isFinite);
  return ohm ? `정격 ${ohmLabel(ohm)}` : '';
}

// A plain fixed resistor (not a light sensor, not a potentiometer).
export const isPlainResistorName = name => /resistor|저항/i.test(name) && !/photo|light|ldr|cds|variable|potentio|trim|조도|가변/i.test(name);
