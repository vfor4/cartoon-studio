// Browser storage and files: voice files in IndexedDB, saving and opening.

import type { Project } from '../engine';

const DB = 'cartoon-studio', STORE = 'audio';
const memory = new Map<string, Blob>(); // used when the browser refuses storage

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

export async function putAudio(key: string, blob: Blob) {
  memory.set(key, blob);
  try {
    const d = await db();
    await new Promise((resolve, reject) => {
      const tx = d.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(blob, key);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch { /* kept in memory for this visit */ }
}

export async function getAudio(src: string): Promise<Blob | null> {
  if (!src.startsWith('idb:')) return fetch(src).then((r) => (r.ok ? r.blob() : null));
  const key = src.slice(4);
  if (memory.has(key)) return memory.get(key)!;
  try {
    const d = await db();
    return await new Promise((resolve) => {
      const req = d.transaction(STORE).objectStore(STORE).get(key);
      req.onsuccess = () => resolve((req.result as Blob) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch { return null; }
}

export const decodeSound = (data: ArrayBuffer) => new OfflineAudioContext(1, 1, 48000).decodeAudioData(data);

/** The sound behind an AudioRef, or null when it is missing or cannot be read. */
export async function loadSound(src: string): Promise<AudioBuffer | null> {
  try {
    const blob = await getAudio(src);
    return blob && await decodeSound(await blob.arrayBuffer());
  } catch { return null; }
}

/** A project file with its voices, music and your own materials inside. Text that is not JSON is kept as it is. */
export async function projectFile(text: string, packMaterials: (p: Project) => Promise<unknown[]>): Promise<Blob> {
  const files: Record<string, string> = {};
  let project: Project;
  try { project = JSON.parse(text); } catch { return new Blob([text], { type: 'application/json' }); }
  for (const [, key] of text.matchAll(/"idb:([^"]+)"/g)) {
    const blob = files[key] ? null : await getAudio(`idb:${key}`);
    if (blob) files[key] = await toDataUrl(blob);
  }
  const materials = await packMaterials(project);
  return new Blob([JSON.stringify({ ...project, files, materials }, null, 1)], { type: 'application/json' });
}

export async function saveFile(filename: string, blob: Blob) {
  const claude = (window as unknown as { claude?: { use?: (n: string) => Promise<any> } }).claude;
  const downloads = claude?.use ? await claude.use('downloads') : null;
  if (downloads) return void (await downloads.save({ filename, data: blob }));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export async function toDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(text)}`;
}

export function fromDataUrl(url: string): Blob {
  const [head, body] = url.split(',');
  const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: head.slice(5).split(';')[0] });
}

export const newId = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
