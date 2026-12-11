import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {normalizeDetections, boxKey, partKey, potHint, boxDisplayName} from '../../public/js/camera/detected-names.mjs';
import {prepareDetections, matchScan} from '../../public/js/camera/part-match.mjs';
import {partsOfPlan, boxesFromRegions, regionsOf, pinSummary, partKind} from '../../public/js/camera/plan-parts.mjs';
import {scanRect} from '../../public/js/camera/scan-geometry.mjs';

const part = (id, type, pins, cols, name = id) => ({id, type, name, pins, terminals: cols.map(c => ({hole: `B1:E${c}`}))});
// Box centred at (x, y) in 0-1000, 60 wide.
const at = (name, x, y, type) => ({name, ...(type ? {type} : {}), box: [y - 30, x - 30, y + 30, x + 30]});

const plan = {
  id: 'plan-1', kind: 'starter-kit',
  components: [
    part('LED1', 'led-red', {A: 'D9'}, [10, 12]),
    part('RGB1', 'rgb-led', {R: 'D3', COM: 'GND', G: 'D5', B: 'D6'}, [20, 23]),
    part('SW1', 'pushbutton', {A1: 'D2'}, [1, 3]),
    part('SW2', 'pushbutton', {A1: 'D4'}, [27, 29]),
    part('R1', 'resistor', {1: 'D9', 2: 'D9'}, [6, 9]),
  ],
};

test('detections get canonical names, lose the board and number duplicates in reading order', () => {
  const boxes = normalizeDetections([
    at('Arduino UNO', 500, 500),
    at('red led', 100, 100),
    at('LED', 200, 100),
    at('Tact_Switch', 700, 400, 'Button'),
    at('Tact_Switch', 300, 400, 'Button'),
    {name: 'Light_Sensor', type: 'Sensor', box: [100, 100, 400, 260]},
  ]);
  assert.deepEqual(boxes.map(b => b.name), ['Red_LED', 'White_LED', 'Tact_Switch2', 'Tact_Switch1', 'Potentiometer_Sensor']);
  assert.equal(boxes[4].originalName, 'Potentiometer_Sensor');
  assert.equal(boxKey(boxes[2]), boxKey(boxes[3]));
});

test('plan parts and boxes of the same kind share a key', () => {
  assert.equal(partKey('led-red', 'LED'), boxKey({name: 'Red_LED', type: 'LED'}));
  assert.equal(partKey('pushbutton', 'Button'), boxKey({name: 'Button', type: 'Button'}));
  assert.equal(partKey('rgb-led-module', 'LED'), boxKey({name: 'RGB_LED', type: 'LED'}));
  assert.equal(partKey('ldr', 'Sensor'), boxKey({name: 'Light_Sensor', type: 'Sensor'}));
  assert.equal(partKey('potentiometer', 'Sensor'), boxKey({name: 'Potentiometer_Sensor', type: 'Sensor'}));
  assert.equal(partKey('tmp36', partKind('tmp36')), boxKey({name: 'Temperature_Sensor', type: 'Sensor'}));
  assert.notEqual(partKey('led-red', 'LED'), boxKey({name: 'Yellow_LED', type: 'LED'}));
});

test('an RGB LED read as a white LED is the RGB LED unless the plan has a white LED', () => {
  const raw = [at('White_LED', 300, 300, 'LED'), at('LED', 500, 300, 'LED')];
  assert.deepEqual(prepareDetections(raw, plan).map(b => b.name), ['RGB_LED', 'RGB_LED']);
  const withWhite = {...plan, components: [...plan.components, part('LED9', 'led-white', {A: 'D7'}, [40])]};
  assert.deepEqual(prepareDetections(raw, withWhite).map(b => b.name), ['White_LED1', 'White_LED2']);
});

test('a scan ties unique boxes, orders same-kind boxes by breadboard column and keeps every plan part', () => {
  // The board lies right to left in the photo: column 1 is on the right.
  const detected = prepareDetections([
    at('Red_LED', 600, 500, 'LED'),        // column 11
    at('White_LED', 350, 500, 'LED'),      // RGB, column 21.5
    at('Tact_Switch', 120, 500, 'Button'), // column 28 -> SW2
    at('Tact_Switch', 900, 500, 'Button'), // column 2 -> SW1
    at('Light_Sensor', 50, 50, 'Sensor'),  // a jumper wire read as a sensor
    at('Resistor', 700, 600, 'Other'),
    at('Resistor', 750, 600, 'Other'),
  ], plan);
  const {components, boxes, dropped, report} = matchScan({plan, detected, now: 1000});
  const boxOf = id => boxes[components.find(c => c.cp2ComponentId === id).boxIdx];
  assert.deepEqual(components.map(c => c.cp2ComponentId), ['LED1', 'RGB1', 'SW1', 'SW2']);
  assert.equal(boxOf('LED1').name, 'Red_LED');
  assert.equal(boxOf('RGB1').name, 'RGB_LED');
  assert.equal(boxOf('SW1').box[1], 870);
  assert.equal(boxOf('SW2').box[1], 90);
  // One resistor in the plan: one resistor box is kept (tied to no part), the second and the sensor are dropped.
  assert.equal(boxes.length, 5);
  assert.deepEqual(dropped, ['Light_Sensor', 'Resistor']);
  assert.deepEqual(report, {plan: 4, found: ['LED1', 'RGB1', 'SW1', 'SW2'], planOnly: [], resistors: 1, resistorBoxes: 1});
});

test('a part without a box keeps its plan pins and an empty box index', () => {
  const detected = prepareDetections([at('Red_LED', 600, 500, 'LED')], plan);
  const {components, report} = matchScan({plan, detected, now: 1000});
  const sw = components.find(c => c.cp2ComponentId === 'SW1');
  assert.equal(sw.boxIdx, null);
  assert.equal(sw.pin, 'D2');
  assert.deepEqual(components.find(c => c.cp2ComponentId === 'RGB1').channels, {R: 'D3', COM: 'GND', G: 'D5', B: 'D6'});
  assert.deepEqual(report.planOnly, ['RGB1', 'SW1', 'SW2']);
});

test('the board direction is read from the anchors (top to bottom here) and left to right without anchors', () => {
  const vertical = prepareDetections([
    at('Red_LED', 500, 300, 'LED'),     // column 11
    at('RGB_LED', 500, 600, 'LED'),     // column 21.5
    at('Tact_Switch', 500, 900, 'Button'),
    at('Tact_Switch', 500, 50, 'Button'),
  ], plan);
  const v = matchScan({plan, detected: vertical, now: 1});
  assert.equal(v.boxes[v.components.find(c => c.cp2ComponentId === 'SW1').boxIdx].box[0], 20);
  assert.equal(v.boxes[v.components.find(c => c.cp2ComponentId === 'SW2').boxIdx].box[0], 870);
  const bare = prepareDetections([at('Tact_Switch', 800, 500, 'Button'), at('Tact_Switch', 200, 500, 'Button')], plan);
  const b = matchScan({plan, detected: bare, now: 1});
  assert.equal(b.boxes[b.components.find(c => c.cp2ComponentId === 'SW1').boxIdx].box[1], 170);
});

test('a part with an earlier box takes the nearest box of its kind', () => {
  const components = partsOfPlan(plan, [], 5);
  const previousBoxes = boxesFromRegions(plan, components, {SW1: {x: .75, y: .45, w: .06, h: .06}, SW2: {x: .15, y: .45, w: .06, h: .06}});
  const detected = prepareDetections([at('Tact_Switch', 200, 480, 'Button'), at('Tact_Switch', 760, 480, 'Button')], plan);
  const result = matchScan({plan, components, previousBoxes, detected, now: 9});
  const sw1 = result.components.find(c => c.cp2ComponentId === 'SW1'), sw2 = result.components.find(c => c.cp2ComponentId === 'SW2');
  assert.equal(result.boxes[sw1.boxIdx].box[1], 730);
  assert.equal(result.boxes[sw2.boxIdx].box[1], 170);
  assert.equal(sw1.id, components.find(c => c.cp2ComponentId === 'SW1').id);
});

test('registration keeps ids, leaves out resistors and round-trips regions', () => {
  const first = partsOfPlan(plan, [], 100);
  assert.deepEqual(first.map(c => [c.cp2ComponentId, c.id, c.type]), [['LED1', 100, 'LED'], ['RGB1', 101, 'LED'], ['SW1', 102, 'Button'], ['SW2', 103, 'Button']]);
  const again = partsOfPlan(plan, first.slice().reverse(), 999);
  assert.deepEqual(again.map(c => c.id), [100, 101, 102, 103]);
  const regions = {LED1: {x: .1, y: .2, w: .05, h: .04}, SW2: {x: .5, y: .5, w: .1, h: .1}};
  const boxes = boxesFromRegions(plan, again, regions);
  assert.equal(boxes.length, 2);
  assert.equal(boxes[0].originalName, 'led-red');
  const back = regionsOf(again, boxes);
  assert.deepEqual(Object.keys(back), ['LED1', 'SW2']);
  assert.ok(Math.abs(back.LED1.w - .05) < 1e-9 && Math.abs(back.SW2.y - .5) < 1e-9);
});

test('pin tags name each Arduino pin once, with leg names only for RGB colours', () => {
  const [, rgb, sw] = partsOfPlan(plan, [], 0);
  assert.equal(pinSummary(rgb), 'R:D3 / GND / G:D5 / B:D6');
  assert.equal(pinSummary({channels: {A1: 'D2', A2: 'D2'}}), 'D2');
  assert.equal(pinSummary(sw), 'D2');
  assert.equal(pinSummary({channels: {WIPER: 'A0'}}), 'A0');
});

test('a real generated plan: three LEDs by kind, a button, and three resistor boxes at most', () => {
  const real = generateGeneralPlan(JSON.parse(fs.readFileSync(new URL('./traffic.fixture.json', import.meta.url))));
  const detected = prepareDetections([
    at('Red_LED', 300, 500, 'LED'), at('Yellow_LED', 500, 500, 'LED'), at('Green_LED', 700, 500, 'LED'),
    at('Tact_Switch', 100, 500, 'Button'),
    ...[1, 2, 3, 4].map(i => at('Resistor', 200 + i * 100, 700, 'Other')),
  ], real);
  const {components, boxes, dropped, report} = matchScan({plan: real, detected, now: 1});
  assert.equal(components.length, 4);
  assert.deepEqual(report.planOnly, []);
  assert.equal(report.resistorBoxes, 3);
  assert.deepEqual(dropped, ['Resistor']);
  assert.equal(boxes[components.find(c => c.cp2ComponentId === 'LED1').boxIdx].name, 'Yellow_LED');
});

test('labels of untied boxes and potentiometer ratings', () => {
  assert.equal(boxDisplayName({name: 'Tact_Switch2', type: 'Button'}), 'Tact_Switch');
  assert.equal(potHint({name: 'Potentiometer_Sensor', nominalOhm: 10000}), '정격 10kΩ');
  assert.equal(potHint({name: 'Light_Sensor', nominalOhm: 10000}), '');
});

test('the scan photo is 4:3 with the circuit inside its middle 2:1 band', () => {
  const r = scanRect(1920, 1080, [300, 200, 600, 800]);
  const w = r.right - r.left, h = r.bottom - r.top;
  assert.ok(Math.abs(w / h - 4 / 3) < 0.01);
  assert.ok(r.left <= 0.2 * 1920 && r.right >= 0.8 * 1920 && r.top <= 0.3 * 1080 && r.bottom >= 0.6 * 1080);
  assert.equal(scanRect(1920, 1080, [500, 500, 400, 600]), null);
});
