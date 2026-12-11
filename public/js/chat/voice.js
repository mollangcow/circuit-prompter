// Voice input. The chat input's round button (#cp22-mic) is always there: with
// nothing typed it is a microphone; with text it turns (a short cross-fade of
// the two symbols) into the send symbol and sends through the hidden #btn-send,
// whose locks and checks still apply.
//
// The microphone starts listening: the input shows a voice level indicator on
// the left (bars that move with the loudness), the words heard so far, and a
// timer on the right; the button shows the send symbol, with an X (취소) beside
// it. Send stops listening and sends what was heard; X (or Esc) stops without
// sending. Each bar is one band of the voice range (about 100 Hz to 4 kHz, low
// to high), so the bars differ with the voice.
// Speech to text is the browser's own (Web Speech API, ko-KR, Chrome and Edge);
// the level comes from the microphone through an AnalyserNode.

const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z" fill="currentColor"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
const SEND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
const BARS = 7, LOW = 100, HIGH = 4000;

// `refreshSend()` re-checks the send button after the heard text is put into the input.
export function installVoiceInput({toast, refreshSend}) {
  const container = document.querySelector('.chat-input-container');
  const input = document.getElementById('chat-input');
  const send = document.getElementById('btn-send');
  if (!container || !input || !send || document.getElementById('cp22-mic')) return null;

  const mic = document.createElement('button');
  mic.type = 'button';
  mic.id = 'cp22-mic';
  mic.className = 'cp22-mic';
  mic.setAttribute('aria-label', '음성 입력');
  mic.innerHTML = `<span class="cp22-mic-icon is-mic">${MIC}</span><span class="cp22-mic-icon is-send">${SEND}</span>`;

  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'cp22-mic-cancel';
  cancel.setAttribute('aria-label', '취소');
  cancel.innerHTML = CLOSE;

  // What is heard so far, live: settled words in ink, the words still changing lighter;
  // the newest end stays in view.
  const meter = document.createElement('div');
  meter.className = 'cp22-voice';
  meter.setAttribute('aria-hidden', 'true');
  meter.innerHTML = `<span class="cp22-voice-bars">${'<i></i>'.repeat(BARS)}</span><span class="cp22-voice-text"><span><b></b><em></em></span></span><span class="cp22-voice-time">00:00</span>`;
  send.after(cancel, mic);
  container.append(meter);

  const bars = [...meter.querySelectorAll('i')];
  const time = meter.querySelector('.cp22-voice-time');
  const box = meter.querySelector('.cp22-voice-text');
  const said = box.querySelector('b'), saying = box.querySelector('em');
  let rec = null, stream = null, audio = null, raf = 0, timer = 0, started = 0, heard = '', interim = '', stopping = null;

  // With typed text the button is the send button (its disabled state copied over).
  const typed = () => !container.classList.contains('is-chat-input-empty');
  function sync() {
    if (rec) return;
    const t = typed();
    mic.classList.toggle('is-send', t);
    mic.setAttribute('aria-label', t ? '보내기' : '음성 입력');
    mic.disabled = t && send.disabled;
  }
  new MutationObserver(sync).observe(container, {attributes: true, attributeFilter: ['class']});
  new MutationObserver(sync).observe(send, {attributes: true, attributeFilter: ['disabled']});

  function preview() {
    said.textContent = heard.replace(/\s+/g, ' ');
    saying.textContent = interim;
    box.classList.remove('is-long');
    box.classList.toggle('is-long', box.scrollWidth > box.clientWidth + 1);
  }

  function clock() {
    const s = Math.floor((Date.now() - started) / 1000);
    time.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  // One bar per band, log-spaced between LOW and HIGH; each bar is its band's
  // loudness (frequency data), lightly smoothed.
  function levels(analyser, rate) {
    const data = new Uint8Array(analyser.frequencyBinCount);
    const hz = rate / analyser.fftSize;
    const edges = [...Array(BARS + 1)].map((_, i) => LOW * Math.pow(HIGH / LOW, i / BARS));
    const shown = new Array(BARS).fill(0.12);
    const tick = () => {
      analyser.getByteFrequencyData(data);
      for (let i = 0; i < BARS; i++) {
        const a = Math.max(1, Math.floor(edges[i] / hz)), b = Math.max(a + 1, Math.ceil(edges[i + 1] / hz));
        let peak = 0;
        for (let k = a; k < b && k < data.length; k++) peak = Math.max(peak, data[k]);
        const level = Math.max(0.12, Math.min(1, (peak - 90) / 130));
        shown[i] = shown[i] * 0.55 + level * 0.45;
        bars[i].style.setProperty('--h', shown[i].toFixed(3));
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
  }

  function cleanup() {
    cancelAnimationFrame(raf);
    clearInterval(timer);
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    audio?.close().catch(() => {});
    audio = null;
    rec = null;
    container.classList.remove('is-voice');
    mic.classList.remove('is-send');
    bars.forEach(bar => bar.style.removeProperty('--h'));
    sync();
  }

  // Stops listening; with `go`, sends what was heard through the input and #btn-send.
  async function finish(go) {
    if (!rec || stopping) return stopping;
    stopping = new Promise(resolve => {
      const r = rec, done = () => resolve();
      r.onend = done;
      try { r.stop(); } catch { done(); }
      setTimeout(done, 1500);
    });
    await stopping;
    stopping = null;
    const text = `${heard} ${interim}`.replace(/\s+/g, ' ').trim();
    cleanup();
    if (!go || !text) return;
    input.textContent = text;
    input.dispatchEvent(new Event('input', {bubbles: true}));
    refreshSend?.();
    if (!send.disabled) send.click();
  }

  async function start() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast?.('이 브라우저에서는 음성 입력을 쓸 수 없습니다.'); return; }
    try { stream = await navigator.mediaDevices.getUserMedia({audio: true}); } catch { toast?.('마이크 권한이 필요합니다.'); return; }
    heard = '';
    interim = '';
    preview();
    started = Date.now();
    rec = new SR();
    rec.lang = 'ko-KR';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = event => {
      interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) heard += `${result[0].transcript} `; else interim += result[0].transcript;
      }
      preview();
    };
    rec.onerror = event => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') { toast?.('마이크 권한이 필요합니다.'); cleanup(); }
    };
    // Chrome ends recognition after a pause: keep listening.
    rec.onend = () => { if (rec && !stopping) try { rec.start(); } catch { /* already started */ } };
    try { rec.start(); } catch { cleanup(); return; }
    try {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      const source = audio.createMediaStreamSource(stream), analyser = audio.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.6;
      source.connect(analyser);
      levels(analyser, audio.sampleRate);
    } catch { /* bars stay still */ }
    container.classList.add('is-voice');
    mic.classList.add('is-send');
    mic.disabled = false;
    mic.setAttribute('aria-label', '보내기');
    clock();
    timer = setInterval(clock, 250);
  }

  mic.addEventListener('click', () => {
    if (rec) void finish(true);
    else if (typed()) { if (!send.disabled) send.click(); } else void start();
  });
  cancel.addEventListener('click', () => { if (rec) void finish(false); });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && rec) { event.stopPropagation(); void finish(false); }
  }, true);
  sync();
  return {stop: () => finish(false), get listening() { return !!rec; }};
}
