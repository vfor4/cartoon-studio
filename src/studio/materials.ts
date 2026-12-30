// Your own materials: checked when they come in, stored in this browser, and added to the built-in library.
import { checkCharacter, type CharacterFile, type Library, type Project, type SpriteDef, type Vec } from '../engine';
import { fromDataUrl, toDataUrl } from './files';

interface Base { id: string; name: string }
export type Material = Base & (
  | { kind: 'background'; image: Blob; size: Vec }
  | { kind: 'sprite'; image: Blob; size: Vec; height: number; shadow: boolean; role: 'character' | 'prop' }
  | { kind: 'puppet'; def: CharacterFile; pictures: Record<string, Blob> }
  | { kind: 'music'; src: string; seconds: number });

export const materialKey = (m: Material) => `${m.kind}:${m.id}`;

// ---- names ----

export const slug = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item';

/** A readable id that nobody uses yet. The project file, and later the AI, use these ids. */
export function freeId(name: string, taken: (id: string) => boolean): string {
  const base = slug(name);
  let id = base, n = 2;
  while (id === 'narrator' || id in {} || taken(id)) id = `${base}-${n++}`;
  return id;
}

export const isTaken = (lib: Library, kind: Material['kind'], list: Material[]) => (id: string) =>
  kind === 'background' ? id in lib.backgrounds
    : kind === 'music' ? list.some((m) => m.kind === 'music' && m.id === id)
      : id in lib.assets;

// ---- library ----

const urls = new WeakMap<Blob, string>();
function urlOf(blob: Blob): string {
  let url = urls.get(blob);
  if (!url) urls.set(blob, (url = URL.createObjectURL(blob)));
  return url;
}

export function mergeLibrary(base: Library, list: Material[]): Library {
  const lib: Library = { assets: { ...base.assets }, backgrounds: { ...base.backgrounds } };
  for (const m of list) {
    const { id, name } = m;
    if (m.kind === 'background') lib.backgrounds[id] = { id, name, image: urlOf(m.image) };
    else if (m.kind === 'sprite') {
      const { size, height, shadow, role } = m;
      lib.assets[id] = { id, name, type: 'sprite', image: urlOf(m.image), size, height, shadow, role } satisfies SpriteDef;
    } else if (m.kind === 'puppet') {
      const pictures = Object.fromEntries(Object.entries(m.pictures).map(([part, blob]) => [part, urlOf(blob)]));
      lib.assets[id] = { ...m.def, id, name, type: 'puppet', pictures };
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

/** Reads a character folder: character.json and parts/*.png. */
export async function readCharacter(files: File[]): Promise<{ name: string; def: CharacterFile; pictures: Record<string, Blob> } | { problems: string[] }> {
  const path = (f: File) => f.webkitRelativePath || f.name;
  const found = files.filter((f) => f.name === 'character.json');
  if (!found.length) return { problems: ['There is no character.json in this folder.'] };
  if (found.length > 1) return { problems: ['There is more than one character.json. Pick the folder of one character.'] };
  let json: unknown;
  try { json = JSON.parse(await found[0].text()); } catch { return { problems: ['character.json is not correct JSON. Look for a missing comma or bracket.'] }; }

  const root = path(found[0]).slice(0, -'character.json'.length) + 'parts/';
  const pictures: Record<string, Blob> = {};
  const sizes = new Map<string, Vec>();
  const problems: string[] = [];
  for (const f of files) {
    if (!path(f).startsWith(root) || !f.name.endsWith('.png') || path(f) !== root + f.name) continue;
    const part = f.name.slice(0, -4);
    try { sizes.set(part, (await readPicture(f)).size); pictures[part] = f; }
    catch { problems.push(`parts/${f.name} is not a picture this browser can read.`); sizes.set(part, [NaN, NaN]); }
  }
  const checked = checkCharacter(json, sizes);
  problems.push(...checked.problems);
  if (problems.length || !checked.file) return { problems };
  const used = Object.fromEntries(Object.keys(checked.file.parts).map((part) => [part, pictures[part]]));
  return { name: checked.name, def: checked.file, pictures: used };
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
  if (m.kind === 'puppet') {
    const pictures: Record<string, string> = {};
    for (const [part, blob] of Object.entries(m.pictures)) pictures[part] = await toDataUrl(blob);
    return { kind: m.kind, id: m.id, name: m.name, def: m.def, pictures };
  }
  if (m.kind === 'music') return { kind: m.kind, id: m.id, name: m.name, src: m.src, seconds: m.seconds };
  const image = await toDataUrl(m.image);
  if (m.kind === 'background') return { kind: m.kind, id: m.id, name: m.name, size: m.size, image };
  return { kind: m.kind, id: m.id, name: m.name, size: m.size, height: m.height, shadow: m.shadow, role: m.role, image };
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
  if (p.kind === 'puppet') {
    const packed = Object.entries((p.pictures ?? {}) as Record<string, unknown>);
    const { file, problems } = checkCharacter({ ...(p.def as object), name }, new Map(packed.map(([part]) => [part, null])));
    if (!file) throw new Error(`character "${name}": ${problems[0]}`);
    return { kind: 'puppet', id, name, def: file, pictures: Object.fromEntries(packed.filter(([part]) => file.parts[part]).map(([part, url]) => [part, picture(url)])) };
  }
  const size = p.size as Vec;
  if (!Array.isArray(size) || size.length !== 2 || !size.every(positive)) throw new Error(`"${name}" has no size`);
  if (p.kind === 'background') return { kind: 'background', id, name, size, image: picture(p.image) };
  if (p.kind === 'sprite' && positive(p.height)) {
    return { kind: 'sprite', id, name, size: spriteSize(size), height: p.height, shadow: p.shadow === true,
      role: p.role === 'character' ? 'character' : 'prop', image: picture(p.image) };
  }
  throw new Error(`"${name}" is of an unknown kind`);
}

/** The backgrounds, pictures and characters of yours that this project uses. */
export function materialsOf(project: Project, list: Material[]): Material[] {
  return list.filter((m) => m.kind !== 'music' && usedIn(project, m.kind === 'background' ? 'background' : 'asset', m.id).length > 0);
}

/**
 * Takes the materials out of an opened project file. One you already have is not added twice.
 * If its id means something else here, it gets a new id and the project is changed to match.
 */
export async function importMaterials(project: Project, packed: unknown, list: Material[], base: Library): Promise<Material[]> {
  if (packed === undefined) return [];
  if (!Array.isArray(packed)) throw new Error('the materials are not a list');
  const content = async (m: Material) => JSON.stringify({ ...(await pack(m)), id: '' });
  const known = new Map<string, string>();
  for (const m of list) known.set(await content(m), m.id);
  const add: Material[] = [];
  const renamed = { background: new Map<string, string>(), asset: new Map<string, string>() };
  for (const p of packed) {
    const m = unpack(p as Packed);
    const key = await content(m);
    const kind = m.kind === 'background' ? 'background' : 'asset';
    let id = known.get(key);
    if (!id) {
      const taken = isTaken(mergeLibrary(base, [...list, ...add]), m.kind, list);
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

export const loadMaterials = (): Promise<Material[]> => run('readonly', (s) => s.getAll() as IDBRequest<Material[]>).catch(() => []);

/** Returns false when the browser did not store it. It then works only until the page is closed. */
export async function storeMaterial(m: Material): Promise<boolean> {
  try {
    await run('readwrite', (s) => s.put(m, materialKey(m)));
    void navigator.storage?.persist?.(); // ask the browser not to clear it by itself
    return true;
  } catch { return false; }
}
export const dropMaterial = (m: Material) => run('readwrite', (s) => s.delete(materialKey(m))).catch(() => undefined);
