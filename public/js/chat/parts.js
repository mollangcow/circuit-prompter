// How the chat shows a registered plan part (app.parts.list()) in mention chips
// and the slash menu: its Arduino pins, input/output role and search tokens.

const pinName = pin => typeof pin === 'number' ? `D${pin}` : String(pin || '').trim();

// Each Arduino pin once; a leg's name only for an RGB part's colours (R, G, B),
// where it is what tells its pins apart.
function channelPins(channels) {
  const seen = new Map();
  for (const [leg, raw] of Object.entries(channels || {})) {
    const pin = pinName(raw);
    if (pin && !seen.has(pin)) seen.set(pin, leg);
  }
  return [...seen].map(([pin, leg]) => ({pin, label: seen.size > 1 && /^[RGB]$/i.test(leg) ? leg.toUpperCase() : ''}));
}

export function assignedPins(part) {
  if (part?.channels) return channelPins(part.channels).map(entry => entry.pin);
  const pin = pinName(part?.pin);
  return pin ? [pin] : [];
}

// "D9" or "R:D9 / G:D10 / B:D11".
export function pinSummary(part) {
  if (!part) return '';
  if (part.channels) return channelPins(part.channels).map(e => e.label ? `${e.label}:${e.pin}` : e.pin).join(' / ');
  return pinName(part.pin).toUpperCase();
}

export function ioRole(part) {
  const type = String(part?.type || '').trim();
  if (/^(Button|Sensor)$/i.test(type)) return 'input';
  if (/^(LED|Motor|Buzzer|Servo|Display)$/i.test(type)) return 'output';
  return 'other';
}

export const IO_LABELS = {input: '입력', output: '출력', other: '기타'};

export const findPart = (parts, id) =>
  id === undefined || id === null || id === '' ? null : parts.find(part => String(part.id) === String(id)) || null;

const token = value => String(value || '').trim().toLowerCase().replace(/\s+/g, '');

// 0: a pin equals the query, 1: a token equals it, 2: starts with it, 3: contains it, -1: no match.
function matchRank(part, query) {
  const q = token(query);
  if (!q) return 1;
  const pins = assignedPins(part).map(token).filter(Boolean);
  if (pins.includes(q)) return 0;
  const tokens = [part.name, part.originalName, part.type, part.desc, pinSummary(part), ...pins, ...pins.map(pin => `pin${pin}`)]
    .map(token).filter(Boolean);
  if (tokens.includes(q)) return 1;
  if (tokens.some(t => t.startsWith(q))) return 2;
  if (tokens.some(t => t.includes(q))) return 3;
  return -1;
}

// Parts matching the slash query, best match first, list order within a rank.
export function matchParts(parts, query) {
  return parts
    .map((part, index) => ({part, index, rank: matchRank(part, query)}))
    .filter(item => item.rank >= 0)
    .sort((a, b) => (a.rank - b.rank) || (a.index - b.index))
    .map(item => item.part);
}
