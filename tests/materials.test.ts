import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadLibrary, validateProject, type Project } from '../src/engine';
import { projectFile } from '../src/studio/files';
import { importMaterials, matchVoices, materialsOf, mergeLibrary, pack, spriteSize, usedIn, type Material } from '../src/studio/materials';
import { freeId, slug } from '../src/studio/names';

const base = await loadLibrary('public/library', async (p) => JSON.parse(readFileSync(p, 'utf8')));
const demo = (): Project => JSON.parse(readFileSync('public/projects/demo.json', 'utf8'));

const png = (text: string) => new Blob([text], { type: 'image/png' });
const room = (text = 'room', id = 'room'): Material => ({ kind: 'background', id, name: 'Room', image: png(text), size: [1920, 1080] });
const dog = (): Material => ({ kind: 'sprite', id: 'dog', name: 'Dog', image: png('dog'), size: [300, 200], height: 250 });
const an = (): Material => ({ kind: 'character', id: 'an', name: 'An', height: 640, pictures: {
  stand: { image: png('stand'), size: [400, 900], feet: 200, tall: 1, fills: 0.8 }, 'eat-bread': { image: png('eat'), size: [500, 700], feet: 250, tall: 0.8 } } });

function mine(): Project {
  const p = demo();
  p.scenes[0].background = 'room';
  p.scenes[0].objects.push({ id: 'dog', asset: 'dog', x: 1, y: 1, size: 1, flip: false });
  p.scenes[1].objects.push({ id: 'an', asset: 'an', x: 1, y: 1, size: 1, flip: false });
  return p;
}
const saved = async (p: Project, list: Material[]) =>
  JSON.parse(await (await projectFile(JSON.stringify(p), (x) => Promise.all(materialsOf(x, list).map(pack)))).text());

describe('materials', () => {
  it('makes readable ids that are free', () => {
    expect(slug('Con Mèo Đen!')).toBe('con-meo-den');
    expect(freeId('Mướp', (id) => id in base.assets)).toBe('muop-2');
    expect(freeId('Narrator', () => false)).toBe('narrator-2');
    expect(freeId('constructor', () => false)).toBe('constructor-2');
    expect(freeId('!!!', () => false)).toBe('item');
  });

  it('adds yours to the built-in library', () => {
    const lib = mergeLibrary(base, [room(), dog(), an()]);
    expect(validateProject(mine(), base).length).toBe(3);
    expect(validateProject(mine(), lib)).toEqual([]);
    expect(base.assets.dog).toBeUndefined();
    expect(usedIn(mine(), 'background', 'room')).toEqual([demo().scenes[0].name]);
    expect(usedIn(demo(), 'asset', 'dog')).toEqual([]);
  });

  it('makes big pictures smaller and keeps their shape', () => {
    expect(spriteSize([4000, 2000])).toEqual([1000, 500]);
    expect(spriteSize([300, 200])).toEqual([300, 200]);
  });

  it('matches voices to lines by number', () => {
    expect(matchVoices(['02_ti.wav', '1.mp3', 'x.wav', '02b.wav', '9_a.wav'], 3))
      .toEqual({ pairs: [{ file: 0, line: 1 }, { file: 1, line: 0 }], rest: ['x.wav', '02b.wav', '9_a.wav'] });
  });

  it('saves only what the project uses, and opens it on an empty computer', async () => {
    const file = await saved(mine(), [room(), dog(), an(), room('other', 'unused')]);
    expect(file.materials.map((m: Material) => m.id)).toEqual(['room', 'dog', 'an']);
    const { materials, files: _, ...p } = file;
    const added = await importMaterials(p, materials, [], base);
    expect(p).toEqual(mine());
    expect(validateProject(p, mergeLibrary(base, added))).toEqual([]);
    const back = added.find((m) => m.id === 'an')!;
    if (back.kind !== 'character') throw new Error('wrong kind');
    expect(back).toEqual(an());
    expect(await back.pictures['eat-bread'].image.text()).toBe('eat');
  });

  it('does not add a material twice', async () => {
    const { materials, ...p } = await saved(mine(), [room(), dog(), an()]);
    expect(await importMaterials(p, materials, [room(), dog(), an()], base)).toEqual([]);
  });

  it('gives a new id when the same id is another picture here', async () => {
    const { materials, ...p } = await saved(mine(), [room(), dog(), an()]);
    const added = await importMaterials(p, materials, [room('something else'), dog(), an()], base);
    expect(added.map((m) => m.id)).toEqual(['room-2']);
    expect(p.scenes[0].background).toBe('room-2');
  });

  it('refuses materials that are not correct', async () => {
    const { materials } = await saved(mine(), [room(), dog(), an()]);
    const bad = [
      { ...materials[0], image: 'https://example.com/a.png' },
      { ...materials[0], image: 'data:text/html;base64,AAAA' },
      { ...materials[1], height: -1 },
      { ...materials[1], size: [0, 5] },
      { ...materials[2], pictures: {} },
      { ...materials[2], height: 0 },
      { ...materials[2], pictures: { stand: { ...materials[2].pictures.stand, image: 'https://example.com/a.png' } } },
      { ...materials[2], pictures: { ...materials[2].pictures, '../x': materials[2].pictures.stand } },
      { kind: 'other', id: 'x', name: 'x', size: [1, 1] },
    ];
    for (const m of bad) await expect(importMaterials(demo(), [m], [], base)).rejects.toThrow();
    await expect(importMaterials(demo(), 'x', [], base)).rejects.toThrow();
    expect(await importMaterials(demo(), undefined, [], base)).toEqual([]); // files from before this screen
  });

  it('opens a one-picture character from an older project file', async () => {
    const { materials: [, old], ...p } = await saved(mine(), [room(), dog(), an()]);
    const [m] = await importMaterials(p, [{ ...old, kind: 'sprite', role: 'character', shadow: true }], [], base);
    expect(m).toMatchObject({ kind: 'character', id: 'dog', height: 250, pictures: { stand: { size: [300, 200], feet: 150, tall: 1 } } });
  });
});
