import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkCharacter, loadLibrary, validateProject, type Project, type Vec } from '../src/engine';
import { projectFile } from '../src/studio/files';
import { freeId, importMaterials, matchVoices, materialsOf, mergeLibrary, pack, slug, spriteSize, usedIn, type Material } from '../src/studio/materials';

const base = await loadLibrary('public/library', async (p) => JSON.parse(readFileSync(p, 'utf8')));
const demo = (): Project => JSON.parse(readFileSync('public/projects/demo.json', 'utf8'));
const dir = 'public/library/characters/ti/';
const ti = () => JSON.parse(readFileSync(`${dir}character.json`, 'utf8'));
const files = readdirSync(`${dir}parts`).map((f) => [f.slice(0, -4), readFileSync(`${dir}parts/${f}`)] as const);
const sizes = () => new Map<string, Vec>(files.map(([part, png]) => [part, [png.readUInt32BE(16), png.readUInt32BE(20)]]));

const png = (text: string) => new Blob([text], { type: 'image/png' });
const room = (text = 'room', id = 'room'): Material => ({ kind: 'background', id, name: 'Room', image: png(text), size: [1920, 1080] });
const dog = (): Material => ({ kind: 'sprite', id: 'dog', name: 'Dog', image: png('dog'), size: [300, 200], height: 250, shadow: true, role: 'character' });
const puppet = (): Material => ({ kind: 'puppet', id: 'an', name: 'An', def: checkCharacter(ti(), sizes()).file!,
  pictures: Object.fromEntries(files.map(([part, data]) => [part, new Blob([new Uint8Array(data)], { type: 'image/png' })])) });

function mine(): Project {
  const p = demo();
  p.scenes[0].background = 'room';
  p.scenes[0].objects.push({ id: 'dog', asset: 'dog', x: 1, y: 1, size: 1, flip: false, face: 'normal' });
  p.scenes[1].objects.push({ id: 'an', asset: 'an', x: 1, y: 1, size: 1, flip: false, face: 'happy' });
  return p;
}
const saved = async (p: Project, list: Material[]) =>
  JSON.parse(await (await projectFile(JSON.stringify(p), (x) => Promise.all(materialsOf(x, list).map(pack)))).text());

describe('character check', () => {
  it('accepts the example character', () => {
    const r = checkCharacter(ti(), sizes());
    expect(r.problems).toEqual([]);
    expect(r.name).toBe('Tí');
    expect(Object.keys(r.file!.parts)).toHaveLength(files.length);
  });

  it('lists every problem at once', () => {
    const c = ti(), s = sizes();
    delete c.name;
    c.feet = [1];
    delete c.parts.arm_l;
    c.parts.torso.pivot = 'middle';
    s.delete('leg_r');
    s.set('hips', [10, 10]);
    const text = checkCharacter(c, s).problems.join('\n');
    for (const word of ['"name"', '"feet"', '"arm_l"', 'Part "torso"', 'leg_r.png is missing', 'hips.png is 10×10']) expect(text).toContain(word);
    expect(checkCharacter(c, s).problems).toHaveLength(6);
  });

  it('does not crash on nonsense', () => {
    for (const bad of [null, 5, [], { parts: 3 }, { parts: { torso: null }, faces: [1] }]) {
      expect(checkCharacter(bad, new Map()).file).toBeNull();
    }
  });
});

describe('materials', () => {
  it('makes readable ids that are free', () => {
    expect(slug('Con Mèo Đen!')).toBe('con-meo-den');
    expect(freeId('Mướp', (id) => id in base.assets)).toBe('muop-2');
    expect(freeId('Narrator', () => false)).toBe('narrator-2');
    expect(freeId('constructor', () => false)).toBe('constructor-2');
    expect(freeId('!!!', () => false)).toBe('item');
  });

  it('adds yours to the built-in library', () => {
    const lib = mergeLibrary(base, [room(), dog(), puppet()]);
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
    const file = await saved(mine(), [room(), dog(), puppet(), room('other', 'unused')]);
    expect(file.materials.map((m: Material) => m.id)).toEqual(['room', 'dog', 'an']);
    const { materials, files: _, ...p } = file;
    const added = await importMaterials(p, materials, [], base);
    expect(p).toEqual(mine());
    expect(validateProject(p, mergeLibrary(base, added))).toEqual([]);
    const an = added.find((m) => m.id === 'an')!;
    if (an.kind !== 'puppet') throw new Error('wrong kind');
    expect(Buffer.from(await an.pictures.torso.arrayBuffer()).equals(files.find(([f]) => f === 'torso')![1])).toBe(true);
  });

  it('does not add a material twice', async () => {
    const { materials, ...p } = await saved(mine(), [room(), dog(), puppet()]);
    expect(await importMaterials(p, materials, [room(), dog(), puppet()], base)).toEqual([]);
  });

  it('gives a new id when the same id is another picture here', async () => {
    const { materials, ...p } = await saved(mine(), [room(), dog(), puppet()]);
    const added = await importMaterials(p, materials, [room('something else'), dog(), puppet()], base);
    expect(added.map((m) => m.id)).toEqual(['room-2']);
    expect(p.scenes[0].background).toBe('room-2');
  });

  it('refuses materials that are not correct', async () => {
    const { materials } = await saved(mine(), [room(), dog(), puppet()]);
    const bad = [
      { ...materials[0], image: 'https://example.com/a.png' },
      { ...materials[0], image: 'data:text/html;base64,AAAA' },
      { ...materials[1], height: -1 },
      { ...materials[1], size: [0, 5] },
      { ...materials[2], pictures: {} },
      { kind: 'other', id: 'x', name: 'x', size: [1, 1] },
    ];
    for (const m of bad) await expect(importMaterials(demo(), [m], [], base)).rejects.toThrow();
    await expect(importMaterials(demo(), 'x', [], base)).rejects.toThrow();
    expect(await importMaterials(demo(), undefined, [], base)).toEqual([]); // files from before this screen
  });
});
