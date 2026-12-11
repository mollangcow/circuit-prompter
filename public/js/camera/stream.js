// The computer camera's stream: getUserMedia at high resolution, the list of
// cameras (refreshed when one is plugged in or out) and the chosen camera.
// A newer request makes an older one that is still waiting stop its stream.

const HIGH_RES = {width: {ideal: 2560}, height: {ideal: 1440}};

export function createStream({video, toast, onActiveRemoved, onReady, onRefused}) {
  let stream = null, ready = false, requestId = 0, selected = '', devices = [], signature = '', refreshTimers = [];
  const listeners = new Set();

  const activeDeviceId = () => String(stream?.getVideoTracks?.()[0]?.getSettings?.().deviceId || '').trim();
  const live = () => !!stream && stream.getVideoTracks().some(t => t.readyState === 'live');

  function stop({invalidate = true} = {}) {
    if (invalidate) requestId += 1;
    stream?.getTracks().forEach(t => t.stop());
    stream = null;
    ready = false;
    video.onloadedmetadata = null;
    video.pause?.();
    video.srcObject = null;
  }

  // Opens the camera (the chosen one, or the back camera when none is given). False when refused.
  async function open(deviceId = null, isWanted = () => true) {
    const id = ++requestId;
    try {
      stop({invalidate: false});
      const constraints = {video: {...HIGH_RES, ...(deviceId ? {deviceId: {exact: deviceId}} : {facingMode: {ideal: 'environment'}})}};
      const next = await navigator.mediaDevices.getUserMedia(constraints);
      if (id !== requestId || !isWanted()) { next.getTracks().forEach(t => t.stop()); return false; }
      stream = next;
      video.srcObject = next;
      video.onloadedmetadata = () => {
        if (id !== requestId || !isWanted() || video.srcObject !== next) { next.getTracks().forEach(t => t.stop()); return; }
        ready = true;
        onReady?.();
      };
      if (!devices.length) void refresh();
      return true;
    } catch (error) {
      if (id !== requestId || !isWanted()) return false;
      stop({invalidate: false});
      onRefused?.();
      console.error('Webcam Error:', error);
      toast('웹캠을 찾을 수 없거나 권한이 없습니다.');
      return false;
    }
  }

  // Reads the camera list again; keeps the chosen camera when it is still there.
  async function refresh({notify = false} = {}) {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) { devices = []; selected = ''; return []; }
      const previous = selected, active = activeDeviceId();
      const list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      const next = list.map((d, i) => `${i}:${d.deviceId || ''}:${d.label || ''}`).join('|');
      const changed = !!signature && next !== signature;
      signature = next;
      devices = list.map((d, i) => ({deviceId: d.deviceId || '', label: d.label || `Camera ${i + 1}`}));
      const selectedRemoved = !!previous && !devices.some(d => d.deviceId === previous);
      const activeRemoved = !!active && !devices.some(d => d.deviceId === active);
      selected = previous && devices.some(d => d.deviceId === previous) ? previous : (devices[0]?.deviceId || '');
      if (activeRemoved) { stop(); onActiveRemoved?.(); }
      if (notify && changed) toast(selectedRemoved || activeRemoved ? '연결 해제된 카메라를 목록에서 제거했습니다.' : '카메라 목록을 갱신했습니다.', selectedRemoved || activeRemoved ? 1800 : 1400);
      listeners.forEach(fn => fn(devices, selected));
      return devices;
    } catch (error) {
      console.error('Enumerate Devices Error:', error);
      devices = [];
      listeners.forEach(fn => fn(devices, selected));
      return [];
    }
  }

  // Some browsers report a stale list for a moment after a camera is unplugged: read it twice.
  function watchDevices() {
    const handler = () => {
      refreshTimers.forEach(clearTimeout);
      refreshTimers = [setTimeout(() => refresh({notify: true}), 300), setTimeout(() => refresh({notify: true}), 1300)];
    };
    navigator.mediaDevices?.addEventListener?.('devicechange', handler);
  }

  return {
    open, stop, refresh, watchDevices, live, activeDeviceId,
    ready: () => ready && !!stream,
    devices: () => devices,
    selected: () => selected,
    select(deviceId) { selected = String(deviceId || '').trim(); listeners.forEach(fn => fn(devices, selected)); },
    onDevices(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
