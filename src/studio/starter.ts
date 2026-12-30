// What a new browser starts with: some characters, props and backgrounds from public/library.
// They are copied into the browser once, as normal materials. After that they are like everything you upload.
import { loadLibrary, STAGE_H, STAGE_W, type Project, type ReadJson } from '../engine';
import { materialKey, type Material, type PictureFile } from './materials';

export type ReadPicture = (path: string) => Promise<Blob>;
type Wanted = (m: { kind: Material['kind']; id: string }) => boolean;

export async function starterMaterials(root: string, readJson: ReadJson, readPicture: ReadPicture, wanted: Wanted = () => true): Promise<Material[]> {
  const lib = await loadLibrary(root, readJson);
  const jobs: Promise<Material>[] = [];
  for (const { id, name, role, height, pictures } of Object.values(lib.assets)) {
    const kind = role === 'character' ? 'character' as const : 'sprite' as const;
    if (!wanted({ kind, id })) continue;
    const read = async (key: string): Promise<PictureFile> => ({ ...pictures[key], image: await readPicture(pictures[key].image) });
    jobs.push(kind === 'character'
      ? Promise.all(Object.keys(pictures).map(async (key) => [key, await read(key)] as const)).then((all) => ({ kind, id, name, height, pictures: Object.fromEntries(all) }))
      : read('stand').then(({ image, size }) => ({ kind, id, name, image, size, height })));
  }
  for (const { id, name, image } of Object.values(lib.backgrounds)) {
    if (wanted({ kind: 'background', id })) jobs.push(readPicture(image).then((blob) => ({ kind: 'background', id, name, image: blob, size: [STAGE_W, STAGE_H] })));
  }
  return Promise.all(jobs);
}

/** Tells which things the project uses that are not here (any more). The project may come from an old file. */
export function lostBy(project: Project, list: Material[]): Wanted {
  const assets = new Set<string>(), backgrounds = new Set<string>();
  for (const s of Array.isArray(project?.scenes) ? project.scenes : []) {
    backgrounds.add(s?.background);
    for (const o of Array.isArray(s?.objects) ? s.objects : []) assets.add(o?.asset);
  }
  const here = new Set(list.map(group));
  return (m) => (m.kind === 'background' ? backgrounds : assets).has(m.id) && !here.has(group(m));
}
/** Characters and props share their names on the stage. */
const group = (m: { kind: Material['kind']; id: string }) => `${m.kind === 'sprite' ? 'character' : m.kind}:${m.id}`;

/** Things from the start that this browser never had. What you deleted does not come back. */
export const neverGiven = (given: string[], list: Material[]): Wanted => {
  const here = new Set(list.map(group));
  return (m) => !given.includes(materialKey(m as Material)) && !here.has(group(m));
};
