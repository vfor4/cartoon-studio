// Loads the asset library from public/library.
import type { AssetDef, Library, PuppetDef, SpriteDef } from './types';

interface Index {
  puppets: string[];
  sprites: Omit<SpriteDef, 'type'>[];
  backgrounds: { id: string; name: string; image: string }[];
}

/** Every puppet needs these pieces, and one head_<face> for each face. */
export const PUPPET_PARTS = ['leg_l', 'leg_r', 'hips', 'arm_l', 'arm_r', 'torso', 'eyes_closed', 'forearm_l', 'forearm_r'];

/** Names of the pieces that character.json does not describe. */
export function missingParts(def: PuppetDef): string[] {
  return [...PUPPET_PARTS, ...def.faces.map((f) => `head_${f}`)].filter((name) => !def.parts[name]);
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
