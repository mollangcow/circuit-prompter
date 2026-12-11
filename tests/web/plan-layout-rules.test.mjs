import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sameBuild, railsReversed, selectedBreadboard, shotStale, leftColumn, predictedTooSmall} from '../../public/js/plan/layout-rules.js';
import {generateGeneralPlan} from '../../public/js/domain/general-plan.mjs';
import {reviewSignature} from '../../public/js/domain/review-changes.mjs';
import {LEGACY_BOARD_PROFILE} from '../../public/js/domain/board-profile.mjs';

const circuit = () => ({...JSON.parse(readFileSync(new URL('./ldr.fixture.json', import.meta.url), 'utf8')), notes: [], breadboardProfile: LEGACY_BOARD_PROFILE});

test('the same circuit again is the same build; a new behaviour alone keeps it', () => {
  const a = generateGeneralPlan(circuit(), 1, {});
  const b = generateGeneralPlan({...circuit(), behavior: '밝으면 LED를 끕니다.'}, 2, {});
  assert.equal(sameBuild(a, b), true);
  assert.equal(sameBuild(a, null), false);
  const moved = generateGeneralPlan({...circuit(), nets: circuit().nets.map(n => n.id === 'd1' ? {...n, endpoints: ['UNO:D4', 'R2:1']} : n)}, 2, {});
  assert.equal(sameBuild(a, moved), false);
});

test('a fresh plan keeps GND on the − rails', () => {
  assert.equal(railsReversed(generateGeneralPlan(circuit(), 1, {})), false);
});

test('the breadboard of a project', () => {
  assert.equal(selectedBreadboard(null), LEGACY_BOARD_PROFILE);
  assert.equal(selectedBreadboard({breadboardProfile: 'measured-830-v1'}), 'measured-830-v1');
  assert.equal(selectedBreadboard({circuitDraft: {breadboardProfile: 'measured-830-v1'}}), 'measured-830-v1');
});

test('a photo of the same circuit is not stale', () => {
  const plan = generateGeneralPlan(circuit(), 1, {});
  assert.equal(shotStale(null, plan), false);
  assert.equal(shotStale(reviewSignature(plan), plan), false);
  const other = generateGeneralPlan({...circuit(), nets: circuit().nets.map(n => n.id === 'd1' ? {...n, endpoints: ['UNO:D4', 'R2:1']} : n)}, 2, {});
  assert.equal(shotStale(reviewSignature(plan), other), true);
});

test('the left column leaves the chat at most 34 % and 560 px', () => {
  assert.equal(leftColumn(1392, 820), 918);
  assert.equal(leftColumn(2400, 900), 1800);
  // Never more than 3/4 of the width.
  assert.equal(leftColumn(1000, 2000), 750);
});

test('a short window is predicted too small before a board exists', () => {
  assert.equal(predictedTooSmall(1440, 900), false);
  assert.equal(predictedTooSmall(1333, 580), true);
});
