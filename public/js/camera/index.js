// The camera core: installs app.camera, app.parts and app.boxes.
//
// app.camera  video(), start(deviceId), stop(), captureRaw(), snapshot(), setSnapshot(url),
//             scanPhoto(), choose({anchor}), devices(), select(deviceId), device(), scan(),
//             fit(), refit(), live(), goLive(), cancelLive(), scanning(), frameSource
// app.parts   register(plan, regions, snapshot), regions(), list(), selected(), plan()
// app.boxes   render()
// Events: 'scan-start', 'scan-end' {ok}, 'boxes-drawn', 'chat-open' (after 프롬프트에 삽입).
import {$} from '../ui/dom.js';
import {createViewfinder} from './viewfinder.js';
import {createViewfinderToast} from './vf-toast.js';
import {createScan} from './scan.js';
import {createParts} from './parts.js';
import {createBoxes} from './boxes.js';
import {createRadialMenu} from './radial-menu.js';
import {createSelection} from './selection.js';

export function installCamera(app) {
  const el = {
    container: $('#viewfinder-container'), wrapper: $('#media-wrapper'), video: $('#webcam'), shot: $('#snapshot-preview'),
    overlay: $('#bbox-overlay'), layer: $('#pin-donut-layer'), toast: $('#viewfinder-toast'), loading: $('#scan-loading'),
    panel: $('#scan-choice-panel'), title: $('#scan-choice-title'), desc: $('#scan-choice-desc'), wrap: $('#scan-choice-camera-wrap'),
    select: $('#scan-choice-camera-select'), liveBtn: $('#btn-choice-live'), cancelBtn: $('#btn-choice-cancel'),
  };
  const ctx = {app, el};
  const toast = createViewfinderToast(el.toast);
  ctx.notice = (text, ms) => toast.show(text, ms);
  // A part's Korean name (from the plan feature), else its plan name.
  ctx.partLabel = component => {
    const c = app.parts.plan()?.components?.find(p => p.id === component?.cp2ComponentId);
    try { return (c && app.hooks.partName?.(c)) || component?.name || ''; } catch { return component?.name || ''; }
  };

  ctx.view = createViewfinder(ctx);
  ctx.boxes = createBoxes(ctx);
  ctx.selection = createSelection(ctx);
  ctx.menu = createRadialMenu(ctx);
  const scan = createScan(ctx);
  const view = ctx.view;

  app.parts = createParts(ctx);
  app.boxes = {render: () => ctx.boxes.render()};
  app.camera = {
    video: () => el.video,
    start: deviceId => view.start(deviceId),
    stop: () => view.stop(),
    captureRaw: () => view.captureRaw(),
    snapshot: () => view.snapshot(),
    setSnapshot: url => view.setSnapshot(url),
    scanPhoto: () => view.scanPhoto(),
    // The scan choice card: over the photo when there is one ('new'), else the empty camera ('initial').
    choose: (options = {}) => view.showChoice(view.snapshot() ? 'new' : 'initial', options),
    devices: () => view.stream.refresh(),
    select: deviceId => view.select(deviceId),
    device: () => view.stream.selected(),
    scan: () => scan.scan(),
    scanning: () => scan.scanning(),
    fit: () => view.fit(),
    refit: () => view.refit(),
    live: () => view.live(),
    goLive: () => view.goLive(),
    cancelLive: () => view.cancelLive(),
    // Set by a feature (the phone camera) to scan a photo instead of the video:
    // an async function resolving to a canvas, used by the next scan only.
    frameSource: null,
  };

  app.on('project-changed', () => {
    ctx.selection.clear();
    ctx.menu.close(true);
    view.applyProject(app.project());
  });
  view.bind();
  return app.camera;
}
