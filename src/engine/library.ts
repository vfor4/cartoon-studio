// Loads the asset library from public/library.
import type { AssetDef, Library, PartDef, PuppetDef, SpriteDef, Vec } from './types';

interface Index {
  puppets: string[];
  sprites: Omit<SpriteDef, 'type'>[];
  backgrounds: { id: string; name: string; image: string }[];
}

/** Every puppet needs these pieces, and one head_<face> for each face. */
export const PUPPET_PARTS = ['leg_l', 'leg_r', 'hips', 'arm_l', 'arm_r', 'torso', 'eyes_closed', 'forearm_l', 'forearm_r'];

/** Names of the pieces that character.json does not describe. */
export function missingParts(def: Pick<PuppetDef, 'faces' | 'parts'>): string[] {
  return [...PUPPET_PARTS, ...def.faces.map((f) => `head_${f}`)].filter((name) => !def.parts[name]);
}

export const partPicture = (def: PuppetDef, part: string) => def.pictures?.[part] ?? `${def.base}/parts/${part}.png`;

/** What character.json says, without its id and name. */
export type CharacterFile = Pick<PuppetDef, 'height' | 'size' | 'feet' | 'faces' | 'parts'>;

/**
 * Checks a character before it is used. `pictures` has the real size of each parts/<name>.png,
 * or null when the size is not known. `file` is filled only when everything is right.
 */
export function checkCharacter(input: unknown, pictures: Map<string, Vec | null>): { name: string; file: CharacterFile | null; problems: string[] } {
  const problems: string[] = [];
  const c = (input && typeof input === 'object' ? input : {}) as Partial<PuppetDef>;
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const pair = (v: unknown): v is Vec => Array.isArray(v) && v.length === 2 && v.every(num);
  const word = (v: unknown) => typeof v === 'string' && /^[a-z][a-z0-9_]*$/i.test(v);
  const name = typeof c.name === 'string' ? c.name.trim() : '';
  if (!name) problems.push('character.json needs a "name".');
  if (!num(c.height) || c.height <= 0) problems.push('"height" must be a number above 0 (the height on the stage, for example 640).');
  if (!pair(c.size) || c.size[0] <= 0 || c.size[1] <= 0) problems.push('"size" must be two numbers: [width, height].');
  if (!pair(c.feet)) problems.push('"feet" must be two numbers: [x, y].');
  const faces = Array.isArray(c.faces) && c.faces.length > 0 && c.faces.every(word) ? c.faces : null;
  if (!faces) problems.push('"faces" must be a list of simple names, for example ["normal", "happy"].');
  const parts: Record<string, PartDef> = {};
  for (const [part, d] of Object.entries(c.parts && typeof c.parts === 'object' ? c.parts : {})) {
    if (!word(part)) { problems.push(`"${part}" is not a simple part name (use letters, numbers and _).`); continue; }
    parts[part] = d; // so that a wrong part is not also reported as missing
    if (!d || ![d.x, d.y, d.w, d.h].every(num) || !pair(d.pivot)) {
      problems.push(`Part "${part}" needs numbers for x, y, w, h, and a pivot [x, y].`);
      continue;
    }
    parts[part] = { x: d.x, y: d.y, w: d.w, h: d.h, pivot: d.pivot };
    const real = pictures.get(part);
    if (real === undefined) problems.push(`The picture parts/${part}.png is missing.`);
    else if (real && (Math.abs(real[0] - d.w) > 1 || Math.abs(real[1] - d.h) > 1))
      problems.push(`parts/${part}.png is ${real[0]}×${real[1]}, but character.json says ${d.w}×${d.h}.`);
  }
  for (const part of missingParts({ faces: faces ?? [], parts })) problems.push(`character.json does not describe the part "${part}".`);
  if (problems.length) return { name, file: null, problems };
  return { name, problems, file: { height: c.height!, size: c.size!, feet: c.feet!, faces: faces!, parts } };
}

export type ReadJson = (path: string) => Promise<unknown>;

export async function loadLibrary(root: string, readJson: ReadJson): Promise<Library> {
  const index = (await readJson(`${root}/library.json`)) as Index;
  const assets: Record<string, AssetDef> = {};
  for (const path of index.puppets) {
    const def = (await readJson(`${root}/${path}`)) as PuppetDef;
    assets[def.id] = { ...def, base: `${root}/${path.slice(0, path.lastIndexOf('/'))}` };
  }
  for (const s of index.sprites) assets[s.id] = { ...s, type: 'sprite', image: `${root}/${s.image}` };
  const backgrounds = Object.fromEntries(index.backgrounds.map((b) => [b.id, { ...b, image: `${root}/${b.image}` }]));
  return { assets, backgrounds };
}
