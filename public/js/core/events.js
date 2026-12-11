// A small event hub: app.on(name, fn) returns a function that removes the listener.

export function createEvents() {
  const listeners = new Map();
  return {
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
      return () => listeners.get(name)?.delete(fn);
    },
    emit(name, detail) {
      for (const fn of [...(listeners.get(name) || [])]) {
        try { fn(detail); } catch (error) { console.error(`[${name}]`, error); }
      }
    },
  };
}
