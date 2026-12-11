// Pure rules about the circuit and the workspace layout (tested in
// tests/web/plan-layout-rules.test.mjs).
import {reviewSignature, reviewChange, builtMarks, layoutShift} from '../domain/review-changes.mjs';
import {wireKind} from '../domain/wire-style.mjs';
import {boardProfileId, LEGACY_BOARD_PROFILE} from '../domain/board-profile.mjs';

// The same circuit on the board: nothing to take out, move or rewire (same
// parts, connections, pins, holes and jumper wires).
export function sameBuild(before, after) {
  if (!before || !after || before.kind !== after.kind || reviewChange(reviewSignature(before), reviewSignature(after)) !== 'none') return false;
  const marks = plan => { const m = builtMarks(plan); return JSON.stringify([m.parts.slice().sort(), m.wires.slice().sort()]); };
  return marks(before) === marks(after);
}

// The rails read − + / − + from the top: GND belongs on rows 0/2, supplies on
// 1/3. Plans saved with them the other way round are laid out again once.
export function railsReversed(plan) {
  return plan.wires.some(w => {
    const row = [w.from, w.to].map(a => /:R(\d)H/.exec(a)?.[1]).find(Boolean);
    if (row === undefined) return false;
    const kind = wireKind(plan, w);
    return kind === 'ground' ? +row % 2 === 1 : kind === 'power' && +row % 2 === 0;
  });
}

// The breadboard profile of the project's circuit (only the 400-hole board is offered).
export function selectedBreadboard(s) {
  return s?.breadboardProfile || (s?.plan ? boardProfileId(s.plan) : s?.circuitDraft?.breadboardProfile || LEGACY_BOARD_PROFILE);
}

// A photo taken before the circuit's parts, pins or connections changed (or
// before its parts moved a lot) no longer shows the circuit to diagnose.
export function shotStale(shotPlan, plan) {
  if (!plan || !shotPlan) return false;
  const now = reviewSignature(plan), change = reviewChange(shotPlan, now);
  return change === 'circuit' || change === 'pins' || (change === 'layout' && layoutShift(shotPlan, now) === 'big');
}

// The left column on a wide window: the chat gets at most 34 % of the width
// and never more than 560 px; the left column takes the rest, but no less than
// the 16:9 panel of the pane's height and no more than 3/4 of the width.
// `width` is the two columns together (without the gap).
const CHAT_SHARE = 0.34, CHAT_MAX = 560;
export function leftColumn(width, height) {
  const chat = Math.min(CHAT_MAX, width * CHAT_SHARE), panel = Math.ceil(Math.max(height - 312, height / 2) * 16 / 9);
  return Math.floor(Math.min(width * 0.75, Math.max(panel, width - chat)));
}

// Before a board is drawn: whether this window would draw the assembly board
// too small. Pane top 64 px, 17 px below it, 16 px side margins and gap; the
// board card is max(view − 270 px, 55 %) tall, about 148 px of it not drawing,
// the drawing about 2.2 times as wide as tall, the guide as wide as the column.
export const SMALL_WINDOW_RATIO = 0.5;
export function predictedTooSmall(innerWidth, innerHeight) {
  const h = innerHeight - 81, col = leftColumn(innerWidth - 48, h), card = Math.max(h - 270, h * 0.55);
  return (card - 148) * 2.2 / col < SMALL_WINDOW_RATIO;
}
