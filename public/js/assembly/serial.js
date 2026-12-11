// The board link through the server: sketch upload, the report lines the
// board prints (a cursor into the server's log, optionally a short long poll)
// and one-line commands. The server adds "\n" to every command it writes.
import {request} from '../domain/api.mjs';
import {REPORT_MS} from '../domain/device-test.mjs';

// Upload can take long (compile plus upload, and every port candidate is tried).
const UPLOAD_TIMEOUT = 120000;
// How long one evidence request may wait for a new line (s). Reports come
// every 50 ms while a sketch runs, so the answer is normally at once; the wait
// only stands in for the old 50 ms polling pause while the board is silent.
export const EVIDENCE_WAIT = 0.25;

export const upload = (code, port, fqbn, {signal} = {}) =>
  request('/api/upload', {code, port, fqbn}, {signal, timeout: UPLOAD_TIMEOUT});

// Lines after `cursor`: {events:[{cursor,line,receivedAt}], cursor, ...}.
export const evidence = (port, cursor, {signal, wait = EVIDENCE_WAIT} = {}) =>
  request('/api/evidence', wait ? {port, cursor, wait} : {port, cursor}, {signal});

// The newest cursor, so reading starts with what comes from now on.
export const latestCursor = async (port, {signal} = {}) =>
  (await request('/api/evidence', {port, cursor: Number.MAX_SAFE_INTEGER}, {signal})).cursor || 0;

export const write = (port, message, {signal} = {}) =>
  request('/api/serial/write', {port, message}, {signal});

// One read of a running sketch's reports. A server that answers at once with
// nothing (no long poll) is read again only after a report interval, as the
// board reports every REPORT_MS.
export async function readOn(port, cursor, {signal} = {}) {
  const t0 = performance.now(), data = await evidence(port, cursor, {signal});
  if (!data.events?.length && performance.now() - t0 < 20) await new Promise(r => setTimeout(r, REPORT_MS));
  return data;
}
