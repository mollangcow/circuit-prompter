// Projects in the browser: records in localStorage, circuit photos in IndexedDB
// (a photo can be several MB; localStorage holds about 5 MB in all).

const PROJECTS_KEY = 'cp_projects_v1';
const CURRENT_KEY = 'cp_current_project_v1';
const DB_NAME = 'cp_project_images_v1';
const DB_STORE = 'snapshots';
export const MAX_CHAT_MESSAGES = 120;

let projects = [];
let currentId = null;
let dbPromise = null;
// Slims a project's copy before it is written (set by the app core).
let compactFn = null;
export const setCompact = fn => { compactFn = fn; };

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  dbPromise ||= new Promise(resolve => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(DB_STORE)) request.result.createObjectStore(DB_STORE, {keyPath: 'projectId'});
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { dbPromise = null; resolve(null); };
  });
  return dbPromise;
}

async function dbRequest(mode, run) {
  const db = await openDb();
  if (!db) return null;
  return new Promise(resolve => {
    const tx = db.transaction(DB_STORE, mode), req = run(tx.objectStore(DB_STORE));
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => resolve(null);
  });
}

const putPhoto = (projectId, snapshotDataUrl) =>
  dbRequest('readwrite', store => snapshotDataUrl ? store.put({projectId, snapshotDataUrl, updatedAt: Date.now()}) : store.delete(projectId));
const getPhoto = async projectId => (await dbRequest('readonly', store => store.get(projectId)))?.snapshotDataUrl || '';

export function newRecord(name) {
  const now = new Date().toISOString();
  return {
    id: `project-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    name: String(name || '').trim(), createdAt: now, updatedAt: now,
    snapshotDataUrl: '', detectedBoxes: [], components: [], chatMessages: [],
    arduinoBoard: 'arduino:avr:uno', arduinoPort: '', cp2: null,
  };
}

// Load the records and their photos. Returns the open project id (or null).
export async function load() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PROJECTS_KEY) || '[]');
    projects = Array.isArray(parsed) ? parsed.filter(p => p && typeof p === 'object' && p.id) : [];
  } catch { projects = []; }
  await Promise.all(projects.map(async p => { p.snapshotDataUrl = await getPhoto(p.id); }));
  const saved = localStorage.getItem(CURRENT_KEY);
  currentId = projects.some(p => p.id === saved) ? saved : null;
  return currentId;
}

// Records go to localStorage without their photos; photos go to IndexedDB.
export function save() {
  const now = new Date().toISOString();
  const current = projects.find(p => p.id === currentId);
  if (current) current.updatedAt = now;
  const copies = projects.map(p => {
    const copy = JSON.parse(JSON.stringify({...p, snapshotDataUrl: ''}));
    copy.chatMessages = (copy.chatMessages || []).slice(-MAX_CHAT_MESSAGES);
    return compactFn ? compactFn(copy) || copy : copy;
  });
  localStorage.setItem(PROJECTS_KEY, JSON.stringify(copies));
  if (currentId) localStorage.setItem(CURRENT_KEY, currentId); else localStorage.removeItem(CURRENT_KEY);
  if (current) putPhoto(current.id, current.snapshotDataUrl || '');
}

export const list = () => [...projects].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
export const current = () => projects.find(p => p.id === currentId) || null;
export const get = id => projects.find(p => p.id === id) || null;

export function setCurrent(id) {
  currentId = projects.some(p => p.id === id) ? id : null;
  save();
  return current();
}

export function add(record) {
  projects.push(record);
  currentId = record.id;
  save();
  return record;
}

export function remove(id) {
  projects = projects.filter(p => p.id !== id);
  if (currentId === id) currentId = null;
  putPhoto(id, '');
  save();
}
