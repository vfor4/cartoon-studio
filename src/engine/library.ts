// Loads the asset library from public/library, and checks a set of pictures.
import type { AssetDef, Library, Picture, Vec } from './types';

interface CharacterFile { id: string; name: string; height: number; looks?: 'left'; pictures: Record<string, Omit<Picture, 'image'> & { file: string }> }
interface Index {
  /** Paths of character.json files. Each one has its pictures next to it. */
  characters: string[];
  props: { id: string; name: string; image: string; size: Vec; height: number }[];
  backgrounds: { id: string; name: string; image: string }[];
}

export const PICTURE_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** What is wrong with a set of pictures. It is empty when the set can be used. */
export function checkPictures(pictures: Record<string, Partial<Picture>> | undefined): string[] {
  const good = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0;
  if (!pictures || typeof pictures !== 'object') return ['it has no pictures'];
  const problems = Object.entries(pictures).flatMap(([name, p]) => [
    ...(PICTURE_NAME.test(name) ? [] : [`"${name}" is not a simple picture name`]),
    ...(p && Array.isArray(p.size) && p.size.length === 2 && p.size.every(good) && good(p.tall) && Number.isFinite(p.feet) ? [] : [`the picture "${name}" needs size, feet and tall`])]);
  return pictures.stand ? problems : [...problems, 'it has no "stand" picture'];
}

export type ReadJson = (path: string) => Promise<unknown>;

export async function loadLibrary(root: string, readJson: ReadJson): Promise<Library> {
  const index = (await readJson(`${root}/library.json`)) as Index;
  const assets: Record<string, AssetDef> = {};
  for (const path of index.characters) {
    const c = (await readJson(`${root}/${path}`)) as CharacterFile;
    const problems = checkPictures(c.pictures);
    if (problems.length) throw new Error(`${path}: ${problems[0]}`);
    const folder = `${root}/${path.slice(0, path.lastIndexOf('/'))}`;
    assets[c.id] = { id: c.id, name: c.name, role: 'character', height: c.height, ...(c.looks === 'left' ? { looks: 'left' } : {}),
      pictures: Object.fromEntries(Object.entries(c.pictures).map(([name, { file, ...p }]) => [name, { ...p, image: `${folder}/${file}` }])) };
  }
  for (const { id, name, image, size, height } of index.props) assets[id] = prop(id, name, `${root}/${image}`, size, height);
  const backgrounds = Object.fromEntries(index.backgrounds.map((b) => [b.id, { ...b, image: `${root}/${b.image}` }]));
  return { assets, backgrounds };
}

export const prop = (id: string, name: string, image: string, size: Vec, height: number): AssetDef =>
  ({ id, name, role: 'prop', height, pictures: { stand: { image, size, feet: size[0] / 2, tall: 1 } } });
