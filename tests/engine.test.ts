import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MOTIONS, buildTimeline, evaluate, loadLibrary, missingParts, missingSounds, soundClips, validateProject, type Project, type PuppetDef } from '../src/engine';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const lib = await loadLibrary('public/library', async (p) => read(p));
const demo = (): Project => read('public/projects/demo.json');
const frame = (p: Project, t: number) => evaluate(p, buildTimeline(p), lib, t);
const get = (p: Project, t: number, id: string) => frame(p, t).objects.find((o) => o.id === id)!;

describe('engine', () => {
  it('accepts the demo project', () => expect(validateProject(demo(), lib)).toEqual([]));

  it('gives the same picture for the same time', () => {
    for (let t = 0; t < 25; t += 0.73) expect(frame(demo(), t)).toEqual(frame(demo(), t));
  });

  it('lets the voice length set the timing', () => {
    const p = demo();
    const before = buildTimeline(p);
    p.scenes[0].lines[0].audio = { src: 'x', name: 'x.wav', seconds: 6 };
    const after = buildTimeline(p);
    expect(after.duration).toBeCloseTo(before.duration + 2);
    expect(after.scenes[0].actions.find((a) => a.id === 'a3')!.start)
      .toBeCloseTo(before.scenes[0].actions.find((a) => a.id === 'a3')!.start + 2);
  });

  it('walks in from off stage and stops at its place', () => {
    expect(get(demo(), 0, 'ti').visible).toBe(false);
    expect(get(demo(), 0.31, 'ti').x).toBeLessThan(0);
    expect(get(demo(), 4, 'ti').x).toBe(700);
  });

  it('keeps the new place after moving', () => {
    const p = demo();
    const t = buildTimeline(p);
    expect(get(p, t.scenes[0].duration - 0.05, 'muop').x).toBe(2250);
  });

  it('keeps a face until the next face', () => expect(get(demo(), 7, 'ti').face).toBe('happy'));

  it('shows the line as a subtitle only while it is spoken', () => {
    expect(frame(demo(), 1).subtitle).toContain('Sáng nay');
    expect(frame(demo(), 0.1).subtitle).toBeNull();
  });

  it('starts each voice clip with its line', () => {
    const p = demo();
    p.scenes[1].lines[0].audio = { src: 'v', name: 'v.wav', seconds: 2 };
    const t = buildTimeline(p);
    expect(soundClips(p, t)[0].at).toBeCloseTo(t.scenes[1].start + 0.3);
  });

  it('every motion returns normal numbers', () => {
    for (const m of MOTIONS)
      for (const p of [0, 0.25, 0.5, 0.99, 1]) {
        const pose = { dx: 0, dy: 0, sx: 1, sy: 1, rotate: 0, head: 0, armL: 0, armR: 0, legL: 0, legR: 0 };
        m.apply({ p, t: p * m.seconds, seconds: m.seconds, isPuppet: true }, pose);
        expect(Object.values(pose).every(Number.isFinite)).toBe(true);
      }
  });

  it('names the voices and music that would be silent', () => {
    const p = demo();
    p.scenes[0].lines[0].audio = { src: 'idb:a', name: 'a.wav', seconds: 2 };
    p.scenes[1].lines[0].audio = { src: 'idb:b', name: 'b.wav', seconds: 2 };
    p.music = { src: 'idb:m', name: 'm.mp3', seconds: 5, volume: 0.2 };
    const lost = missingSounds(p, new Set(['idb:a']));
    expect(lost).toHaveLength(2);
    expect(lost[0]).toContain('b.wav');
    expect(lost[1]).toContain('m.mp3');
    expect(missingSounds(p, new Set(['idb:a', 'idb:b', 'idb:m']))).toEqual([]);
  });

  it('finds pieces a character does not have', () => {
    const ti = structuredClone(lib.assets.ti) as PuppetDef;
    expect(missingParts(ti)).toEqual([]);
    delete ti.parts.arm_l;
    delete ti.parts.head_happy;
    expect(missingParts(ti)).toEqual(['arm_l', 'head_happy']);
  });

  it('explains what is wrong in a broken file', () => {
    const p = demo();
    p.scenes[0].actions[0].motion = 'fly';
    p.scenes[0].objects[0].asset = 'dog';
    const errors = validateProject(p, lib).join(' ');
    expect(errors).toContain('fly');
    expect(errors).toContain('dog');
  });
});
