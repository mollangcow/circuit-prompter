// Filled symbols on one 24-unit grid: the camera button, the empty device
// views (until readings come) and the receive/send state of a device card.
const ICON = d => `<svg class="cp22-symbol" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${d}</svg>`;

export const SYMBOL = {
  camera: ICON('<path d="M9.2 4h5.6l1.6 2.2H20a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.2a2 2 0 0 1 2-2h3.6z"/><circle cx="12" cy="13" r="4.2" fill="#1C2433"/><circle cx="12" cy="13" r="2.6"/>'),
  input: ICON('<path d="M3 19.5h18V21H3z"/><path d="M4 18v-3.8l4.6-5.1 4 3.4L17 6.2l3 3.6V18z"/>'),
  // Every output device (LED, buzzer, servo…) shares one symbol: a source sending out on both sides.
  output: ICON('<circle cx="12" cy="12" r="2.6"/><path d="M17.13 7.38A6.9 6.9 0 0 1 17.13 16.62L15.72 15.35A5 5 0 0 0 15.72 8.65ZM6.87 16.62A6.9 6.9 0 0 1 6.87 7.38L8.28 8.65A5 5 0 0 0 8.28 15.35ZM19.80 4.97A10.5 10.5 0 0 1 19.80 19.03L18.39 17.75A8.6 8.6 0 0 0 18.39 6.25ZM4.20 19.03A10.5 10.5 0 0 1 4.20 4.97L5.61 6.25A8.6 8.6 0 0 0 5.61 17.75Z"/>'),
  // The state row: receiving (into the tray) and sending (out of it).
  receive: ICON('<path d="M5 18.5h14v2H5z"/><path d="M10 3.5h4v6h3.5L12 15.5 6.5 9.5H10z"/>'),
  send: ICON('<path d="M5 18.5h14v2H5z"/><path d="M10 16v-6H6.5L12 4l5.5 6H14v6z"/>'),
};
