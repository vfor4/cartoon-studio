// Your own materials: checked when they come in, and stored in this browser. All of them are the same kind of thing: nothing is built in.
import { checkPictures, prop, type Library, type Picture as Drawing, type Project, type Vec } from '../engine';
import { fromDataUrl, toDataUrl } from './files';
import { upgradePacked } from './legacy';
import { freeId } from './names';

interface Base { id: string; name: string }
/** One picture of a character. `fills` = how much of the uploaded picture the body filled, to compare sizes. */
export type PictureFile = Omit<Drawing, 'image'> & { image: Blob; fills?: number };
export type Material = Base & (
  | { kind: 'background'; image: Blob; size: Vec }
  | { kind: 'sprite'; image: Blob; size: Vec; height: number }
  | { kind: 'character'; height: number; pictures: Record<string, PictureFile> }
  | { kind: 'music'; src: string; seconds: number });

export type Character = Extract<Material, { kind: 'character' }>;

export const materialKey = (m: Material) => `${m.kind}:${m.id}`;

// ---- library ----

export const isTaken = (lib: Library, kind: Material['kind'], list: Material[]) => (id: string) =>
  kind === 'background' ? id in lib.backgrounds
    : kind === 'music' ? list.some((m) => m.kind === 'music' && m.id === id)
      : id in lib.assets;

const urls = new WeakMap<Blob, string>();
export function urlOf(blob: Blob): string {
  let url = urls.get(blob);
  // the mark tells the engine that it can be drawn bigger and stay sharp
  if (!url) urls.set(blob, (url = URL.createObjectURL(blob) + (blob.type === 'image/svg+xml' ? '#svg' : '')));
  return url;
}

export function libraryOf(list: Material[]): Library {
  const lib: Library = { assets: {}, backgrounds: {} };
  for (const m of list) {
    const { id, name } = m;
    if (m.kind === 'background') lib.backgrounds[id] = { id, name, image: urlOf(m.image) };
    else if (m.kind === 'sprite') lib.assets[id] = prop(id, name, urlOf(m.image), m.size, m.height);
    else if (m.kind === 'character') {
      lib.assets[id] = { id, name, role: 'character', height: m.height,
        pictures: Object.fromEntries(Object.entries(m.pictures).map(([picture, { image, size, feet, tall }]) => [picture, { image: urlOf(image), size, feet, tall }])) };
    }
  }
  return lib;
}

/** Names of the scenes that use this background or asset. */
export function usedIn(project: Project, kind: 'background' | 'asset', id: string): string[] {
  return project.scenes.filter((s) => (kind === 'background' ? s.background === id : s.objects.some((o) => o.asset === id)))
    .map((s) => s.name);
}

// ---- reading uploaded files ----

export const IMAGE_TYPES = 'image/png,image/jpeg,image/webp,image/svg+xml';
const plainName = (file: string) => file.replace(/\.[^.]+$/, '').trim() || 'Picture';

export interface Picture { name: string; image: Blob; size: Vec; transparent: boolean }

export async function readPicture(file: File): Promise<Picture> {
  const wrong = new Error(`"${file.name}" is not a picture this browser can read (PNG, JPG, WebP or SVG).`);
  if (!IMAGE_TYPES.split(',').includes(file.type)) throw wrong;
  const img = new Image();
  await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(wrong); img.src = urlOf(file); });
  const size: Vec = [img.naturalWidth, img.naturalHeight];
  if (!size[0] || !size[1]) throw new Error(`"${file.name}" has no width and height.`);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, 64, 64);
  const { data } = ctx.getImageData(0, 0, 64, 64);
  let transparent = false;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) { transparent = true; break; }
  return { name: plainName(file.name), image: file, size, transparent };
}

/** Big photos are made smaller here: this is the drawing size, not the size on the stage. */
export function spriteSize([w, h]: Vec): Vec {
  const k = Math.min(1, 1000 / Math.max(w, h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

/** Voice files are matched to lines by the number at the start: 01_narrator.wav is line 1. */
export function matchVoices(names: string[], lines: number): { pairs: { file: number; line: number }[]; rest: string[] } {
  const pairs: { file: number; line: number }[] = [], rest: string[] = [];
  names.forEach((name, file) => {
    const line = Number(/^\d+/.exec(name)?.[0] ?? 0) - 1;
    if (line < 0 || line >= lines || pairs.some((p) => p.line === line)) rest.push(name);
    else pairs.push({ file, line });
  });
  return { pairs, rest };
}

// ---- inside a saved project file ----

type Packed = Record<string, unknown>;

export async function pack(m: Material): Promise<Packed> {
  if (m.kind === 'character') {
    const pictures: Packed = {};
    for (const [picture, { image, ...p }] of Object.entries(m.pictures)) pictures[picture] = { ...p, image: await toDataUrl(image) };
    return { kind: m.kind, id: m.id, name: m.name, height: m.height, pictures };
  }
  if (m.kind === 'music') return { kind: m.kind, id: m.id, name: m.name, src: m.src, seconds: m.seconds };
  const image = await toDataUrl(m.image);
  if (m.kind === 'background') return { kind: m.kind, id: m.id, name: m.name, size: m.size, image };
  return { kind: m.kind, id: m.id, name: m.name, size: m.size, height: m.height, image };
}

function picture(url: unknown): Blob {
  if (typeof url !== 'string' || !/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(url)) throw new Error('a picture is not correct');
  return fromDataUrl(url);
}
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** The file may come from somebody else, so nothing in it is trusted. */
function unpack(p: Packed): Material {
  const { id, name } = p;
  if (typeof id !== 'string' || typeof name !== 'string' || !id) throw new Error('a material has no name');
  if (p.kind === 'character') {
    const pictures = p.pictures as Record<string, Drawing & { fills?: number }>;
    const problems = checkPictures(pictures);
    if (problems.length || !positive(p.height)) throw new Error(`character "${name}": ${problems[0] ?? 'it has no height'}`);
    return { kind: 'character', id, name, height: p.height, pictures: Object.fromEntries(Object.entries(pictures).map(([key, { image, size, feet, tall, fills }]) =>
      [key, { image: picture(image), size, feet, tall, ...(positive(fills) ? { fills } : {}) }])) };
  }
  const size = p.size as Vec;
  if (!Array.isArray(size) || size.length !== 2 || !size.every(positive)) throw new Error(`"${name}" has no size`);
  if (p.kind === 'background') return { kind: 'background', id, name, size, image: picture(p.image) };
  if (p.kind === 'sprite' && positive(p.height)) {
    return { kind: 'sprite', id, name, size: spriteSize(size), height: p.height, image: picture(p.image) };
  }
  throw new Error(`"${name}" is of an unknown kind`);
}

/** The backgrounds, props and characters that this project uses. */
export function materialsOf(project: Project, list: Material[]): Material[] {
  return list.filter((m) => m.kind !== 'music' && usedIn(project, m.kind === 'background' ? 'background' : 'asset', m.id).length > 0);
}

/**
 * Takes the materials out of an opened project file. One you already have is not added twice.
 * If its id means something else here, it gets a new id and the project is changed to match.
 */
export async function importMaterials(project: Project, packed: unknown, list: Material[]): Promise<Material[]> {
  if (packed === undefined) return [];
  if (!Array.isArray(packed)) throw new Error('the materials are not a list');
  const content = async (m: Material) => JSON.stringify({ ...(await pack(m)), id: '' });
  const known = new Map<string, string>();
  for (const m of list) known.set(await content(m), m.id);
  const add: Material[] = [];
  const renamed = { background: new Map<string, string>(), asset: new Map<string, string>() };
  for (const p of packed) {
    const m = unpack(await upgradePacked(p as Packed));
    const key = await content(m);
    const kind = m.kind === 'background' ? 'background' : 'asset';
    let id = known.get(key);
    if (!id) {
      const taken = isTaken(libraryOf([...list, ...add]), m.kind, list);
      id = /^[a-z0-9-]+$/.test(m.id) && !(m.id in {}) && !taken(m.id) ? m.id : freeId(m.name, taken);
      add.push({ ...m, id });
      known.set(key, id);
    }
    renamed[kind].set(m.id, id);
  }
  for (const s of project.scenes ?? []) {
    s.background = renamed.background.get(s.background) ?? s.background;
    for (const o of s.objects ?? []) o.asset = renamed.asset.get(o.asset) ?? o.asset;
  }
  return add;
}

// ---- browser storage (its own database, so an older open tab cannot block it) ----

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('cartoon-studio-materials', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('materials');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('materials', mode);
      const request = work(tx.objectStore('materials'));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

const GIVEN = 'given';

/** `given`: the things from the start that this browser already got (also when they were deleted later). */
export async function loadMaterials(): Promise<{ list: Material[]; given: string[] }> {
  const all: any[] = await run('readonly', (s) => s.getAll()).catch(() => []);
  const stored = all.filter((m) => m.kind !== GIVEN), given: string[] = all.find((m) => m.kind === GIVEN)?.keys ?? [];
  const isOld = (m: any) => m.kind === 'puppet' || (m.kind === 'sprite' && m.role === 'character');
  const list: Material[] = stored.filter((m) => !isOld(m));
  // Characters from before are made into the new kind once. The old record stays, in case something is wrong.
  for (const old of stored.filter(isOld)) {
    if (list.some((m) => m.kind === 'character' && m.id === old.id)) continue;
    try {
      const m = unpack(await upgradePacked(old));
      list.push(m);
      await storeMaterial(m);
    } catch (e) { console.warn(`The old character "${old.name}" could not be changed`, e); }
  }
  return { list, given };
}
export const storeGiven = (keys: string[]) => run('readwrite', (s) => s.put({ kind: GIVEN, keys }, GIVEN)).catch(() => undefined);

/** Returns false when the browser did not store it. It then works only until the page is closed. */
export async function storeMaterial(m: Material): Promise<boolean> {
  try {
    await run('readwrite', (s) => s.put(m, materialKey(m)));
    void navigator.storage?.persist?.(); // ask the browser not to clear it by itself
    return true;
  } catch { return false; }
}
export async function dropMaterial(m: Material) {
  // with its old record, or else it would come back
  for (const key of [materialKey(m), ...(m.kind === 'character' ? [`puppet:${m.id}`, `sprite:${m.id}`] : [])])
    await run('readwrite', (s) => s.delete(key)).catch(() => undefined);
}
