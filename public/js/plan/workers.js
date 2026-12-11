// The layout engine runs in workers so the chat and the board stay responsive:
// the first layout of a circuit, a drop while editing, and the quick check of
// the spot a dragged part is held over.

const workerUrl = name => new URL(`../domain/${name}`, import.meta.url);

// The first layout of a circuit (several layout variants are tried in turn).
// Cancelling terminates the worker at once.
export function prepareDraftLayout(circuit, {revision = 1, signal, onAttempt = () => {}} = {}) {
  return new Promise((resolve, reject) => {
    let worker, settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      worker?.terminate();
      signal?.removeEventListener('abort', abort);
      fn(value);
    };
    const abort = () => finish(reject, new DOMException('배치 계산을 중단했습니다.', 'AbortError'));
    if (signal?.aborted) { abort(); return; }
    signal?.addEventListener('abort', abort, {once: true});
    const failed = () => finish(reject, Object.assign(new Error('회로도 배치를 계산하지 못했습니다.'), {code: 'LAYOUT_WORKER_FAILED'}));
    try {
      worker = new Worker(workerUrl('draft-layout-worker.mjs'), {type: 'module'});
      worker.onmessage = ({data}) => {
        if (settled) return;
        if (data.type === 'progress') onAttempt(data.attempt);
        else if (data.type === 'result') finish(resolve, data.plan);
        else finish(reject, Object.assign(new Error(data.message), {code: data.code}));
      };
      worker.onerror = failed;
      worker.onmessageerror = failed;
      worker.postMessage({circuit, revision});
    } catch { failed(); }
  });
}

// A drop while editing: a spot that cannot be wired can take tens of seconds,
// so the move gets a time limit.
export function solveLayout(message, {timeout = 5000} = {}) {
  return new Promise((resolve, reject) => {
    let worker, settled = false, timer;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker?.terminate();
      fn(value);
    };
    try {
      worker = new Worker(workerUrl('layout-move-worker.mjs'), {type: 'module'});
      worker.onmessage = ({data}) => {
        if (data.type === 'result') finish(resolve, data);
        else if (data.type === 'error') finish(reject, new Error(data.message));
      };
      worker.onerror = worker.onmessageerror = () => finish(reject, new Error('배치를 계산하지 못했습니다.'));
      timer = setTimeout(() => finish(reject, new Error('이 자리는 점퍼선 연결을 찾기 어렵습니다. 다른 자리에 놓아 주세요.')), timeout);
      worker.postMessage(message);
    } catch { finish(reject, new Error('배치를 계산하지 못했습니다.')); }
  });
}

// The spot check while dragging: one worker kept while the page is open, and
// only the newest spot waits its turn (a spot passed over meanwhile is answered
// {skipped:true}). A check that takes more than 6 s is not judged: the worker
// restarts and the answer is ok (the drop works it out).
let checkWorker = null, checkSeq = 0, checkBusy = null, checkNext = null;

export function layoutCheck(message) {
  return new Promise(resolve => {
    checkNext?.resolve({skipped: true});
    checkNext = {message, resolve};
    pumpCheck();
  });
}

function pumpCheck() {
  if (checkBusy || !checkNext) return;
  const {message, resolve} = checkNext;
  checkNext = null;
  try {
    if (!checkWorker) {
      checkWorker = new Worker(workerUrl('layout-check-worker.mjs'), {type: 'module'});
      checkWorker.onmessage = ({data}) => { if (checkBusy?.id === data.id) checkBusy.done(data); };
      checkWorker.onerror = () => checkBusy?.done({ok: true});
    }
  } catch { resolve({ok: true}); return; }
  const id = ++checkSeq;
  let timer = 0;
  checkBusy = {id, done: data => { clearTimeout(timer); checkBusy = null; resolve(data); pumpCheck(); }};
  timer = setTimeout(() => {
    if (checkBusy?.id !== id) return;
    checkWorker?.terminate();
    checkWorker = null;
    checkBusy.done({ok: true});
  }, 6000);
  checkWorker.postMessage({id, ...message});
}
