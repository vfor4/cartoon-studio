import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACTIONS, EFFECTS, actionsOf, buildTimeline, checkPictures, evaluate, loadLibrary, missingPictures, missingSounds, movePose, restPose, soundClips, splitName, validateProject, type Action, type AssetDef, type Move, type Project } from '../src/engine';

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

  it('is gone after it went out', () => {
    const p = demo();
    const end = buildTimeline(p).scenes[0].duration - 0.05;
    expect(get(p, end - 1, 'muop').visible).toBe(true);
    expect(get(p, end, 'muop')).toMatchObject({ visible: false });
  });

  it('stays happy until the next action', () => expect(get(demo(), 9, 'ti').picture).toBe('happy'));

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

  it('every small move returns normal numbers and ends at rest', () => {
    const moves: Move[] = ['none', 'jump', 'steps', 'fast', 'sway', ...EFFECTS.map((e) => e.id), ...Object.values(ACTIONS).flatMap((a) => a.move ?? [])];
    for (const move of moves) for (const seconds of [0, 0.2, 1, 3.3]) {
      for (const q of [0, 0.25, 0.5, 0.99, 1]) {
        const pose = restPose();
        movePose(move, q * seconds, seconds, pose);
        expect(Object.values(pose).every(Number.isFinite)).toBe(true);
      }
      const end = restPose();
      movePose(move, seconds, seconds, end);
      if (move !== 'tip' && seconds) for (const [k, v] of Object.entries(restPose())) expect(end[k as keyof typeof end]).toBeCloseTo(v, 5);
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

  it('says what is wrong with a set of pictures', () => {
    const good = structuredClone(lib.assets.ti.pictures);
    expect(checkPictures(good)).toEqual([]);
    const { stand: _, ...rest } = good;
    expect(checkPictures(rest)[0]).toContain('"stand"');
    expect(checkPictures({ ...good, 'Bad Name': good.sit })[0]).toContain('Bad Name');
    expect(checkPictures({ ...good, sit: { ...good.sit, tall: 0 } })[0]).toContain('"sit"');
    for (const bad of [undefined, null, 5, {}, { stand: null }]) expect(checkPictures(bad as never).length).toBeGreaterThan(0);
  });

  it('every picture of the built-in characters is there, with the right size', () => {
    for (const a of Object.values(lib.assets)) for (const p of Object.values(a.pictures)) {
      const data = readFileSync(p.image);
      if (p.image.endsWith('.webp')) expect([data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1]).toEqual(p.size);
    }
  });

  it('explains what is wrong in a broken file', () => {
    const p = demo();
    p.scenes[0].actions[0].go = 'fly' as never;
    p.scenes[0].objects[0].asset = 'dog';
    const errors = validateProject(p, lib).join(' ');
    expect(errors).toContain('fly');
    expect(errors).toContain('dog');
  });
});

/** Tí alone at x = 700 for 10 seconds, with these actions. */
function scene(...actions: Partial<Action>[]): Project {
  const p = demo();
  p.scenes = [{ ...p.scenes[0], objects: [p.scenes[0].objects.find((o) => o.id === 'ti')!], lines: [{ id: 'l', who: 'narrator', text: 'x', seconds: 10 }],
    actions: actions.map((a, i) => ({ id: `a${i}`, target: 'ti', motion: 'stand', at: 0, seconds: 1, ...a })) }];
  return p;
}
const ti = (p: Project, t: number) => get(p, t, 'ti');
const shows = (p: Project, t: number) => splitName(ti(p, t).picture).action;

describe('actions', () => {
  it('every action shows its own picture, for its whole time', () => {
    for (const [name, pictures] of actionsOf(lib.assets.ti)) {
      const p = scene({ motion: name, at: 1, seconds: 2 });
      expect(validateProject(p, lib)).toEqual([]);
      for (let t = 1.01; t < 3; t += 0.05) expect(name === 'talk' ? ['talk', 'stand'] : pictures).toContain(ti(p, t).picture);
      expect(ti(p, 0.5).picture).toBe('stand');
    }
  });

  it('shows walk-1 and walk-2 in turn', () => {
    const p = scene({ motion: 'walk', go: 'to', toX: 1300, toY: 1000, seconds: 2 });
    const seen = Array.from({ length: 8 }, (_, i) => ti(p, 0.1 + i * 0.22).picture);
    expect(seen).toEqual(['walk-1', 'walk-2', 'walk-1', 'walk-2', 'walk-1', 'walk-2', 'walk-1', 'walk-2']);
    expect(ti(p, 2.5)).toMatchObject({ x: 1300, picture: 'stand' });
  });

  it('two actions at the same time stand in a queue', () => {
    const p = scene({ motion: 'sit', at: 1, seconds: 2 }, { motion: 'wave', at: 1.5, seconds: 2 }, { motion: 'jump', at: 2, seconds: 1 });
    expect(buildTimeline(p).scenes[0].actions.map((a) => a.start)).toEqual([1, 3, 5]);
    expect([1.5, 2.9, 3.1, 4.9, 5.1, 5.9].map((t) => shows(p, t))).toEqual(['sit', 'sit', 'wave', 'wave', 'jump', 'jump']);
  });

  it('a camera move does not wait for anybody', () => {
    const p = scene({ motion: 'sit', at: 1, seconds: 5 }, { target: 'camera', motion: 'camZoom', at: 2 });
    expect(buildTimeline(p).scenes[0].actions[1].start).toBe(2);
  });

  it('sits until something else happens, and sits again after a wave', () => {
    const p = scene({ motion: 'sit', at: 1 }, { motion: 'wave', at: 4, seconds: 1 }, { motion: 'walk', go: 'to', toX: 900, toY: 1000, at: 7, seconds: 1 });
    expect([3, 4.5, 6, 7.5, 9].map((t) => shows(p, t))).toEqual(['sit', 'wave', 'sit', 'walk', 'stand']);
    expect(shows(scene({ motion: 'sit', at: 1, stay: false }), 3)).toBe('stand');
    expect(shows(scene({ motion: 'wave', at: 1, stay: true }), 3)).toBe('wave');
  });

  it('starts the scene as you choose', () => {
    const p = scene({ motion: 'wave', at: 2 });
    p.scenes[0].objects[0].start = 'sad';
    expect([1, 2.5, 5].map((t) => shows(p, t))).toEqual(['sad', 'wave', 'sad']);
  });

  it('looks the way it goes, and where you say', () => {
    const go = (toX: number) => ti(scene({ motion: 'run', go: 'to', toX, toY: 1000 }), 0.5).flip;
    expect([go(1300), go(100)]).toEqual([false, true]);
    expect(ti(scene({ motion: 'point', look: 'left' }), 0.5).flip).toBe(true);
    // Mướp was drawn looking to the left
    const p = demo();
    p.scenes[0].objects = [p.scenes[0].objects.find((o) => o.id === 'muop')!];
    p.scenes[0].actions = [{ id: 'a', target: 'muop', motion: 'stand', go: 'to', toX: 100, toY: 1000, at: 0, seconds: 1 }, { id: 'b', target: 'muop', motion: 'stand', go: 'to', toX: 900, toY: 1000, at: 2, seconds: 1 }];
    expect([get(p, 0.5, 'muop').flip, get(p, 2.5, 'muop').flip]).toEqual([false, true]);
  });

  it('comes in and goes out on the side you choose', () => {
    const p = scene({ motion: 'walk', go: 'inRight', at: 1, seconds: 1 }, { motion: 'run', go: 'outLeft', at: 5, seconds: 1 }, { motion: 'stand', go: 'appear', at: 8, seconds: 0.6 });
    expect([0.9, 1.1, 4, 5.5, 6.5, 8.5].map((t) => ti(p, t).visible)).toEqual([false, true, true, true, false, true]);
    expect(ti(p, 1.05).x).toBeGreaterThan(1920);
    expect(ti(p, 1.05).flip).toBe(true);
    expect(ti(p, 3).x).toBe(700);
    expect(ti(p, 5.95).x).toBeLessThan(0);
  });

  it('opens and closes the mouth while speaking', () => {
    const p = scene();
    p.scenes[0].lines[0].who = 'ti';
    const seen = new Set(Array.from({ length: 40 }, (_, i) => ti(p, 0.35 + i * 0.05).picture));
    expect([...seen].sort()).toEqual(['stand', 'talk']);
  });

  it('a deleted picture does not break the project', () => {
    const p = scene({ motion: 'fly-away', at: 1 });
    expect(validateProject(p, lib)).toEqual([]);
    expect(ti(p, 1.5).picture).toBe('stand');
    expect(missingPictures(p, lib)).toEqual([{ scene: p.scenes[0].name, action: 'a0', who: 'Tí', motion: 'fly-away' }]);
    expect(missingPictures(demo(), lib)).toEqual([]);
  });

  it('lies on the floor after it tipped over, not half below it', () => {
    for (const flip of [false, true]) {
      const p = demo(), s = p.scenes[0], o = s.objects.find((x) => x.id === 'ti')!;
      o.flip = flip;
      s.actions = [{ id: 'a', target: 'ti', motion: 'stand', effect: 'tip', at: 0, seconds: 1 }];
      const now = get(p, 1.5, 'ti'), def = lib.assets.ti, pic = def.pictures.stand, k = def.height / pic.size[1], angle = (now.pose.rotate * Math.PI) / 180;
      expect(Math.sign(angle)).toBe(flip ? -1 : 1);
      // the lowest corner of the picture, counted from the floor
      const xs = flip ? [pic.feet - pic.size[0], pic.feet] : [-pic.feet, pic.size[0] - pic.feet];
      const low = Math.max(...xs.flatMap((x) => [0, -pic.size[1]].map((y) => (x * Math.sin(angle) + y * Math.cos(angle)) * k)));
      expect(Math.abs(low + now.pose.dy)).toBeLessThan(6);
    }
  });

  it('knows your own actions', () => {
    const eat: AssetDef = { ...lib.assets.ti, pictures: { ...lib.assets.ti.pictures, 'eat-bread-1': lib.assets.ti.pictures.sit, 'eat-bread-2': lib.assets.ti.pictures.wave } };
    expect(actionsOf(eat).get('eat-bread')).toEqual(['eat-bread-1', 'eat-bread-2']);
    const p = scene({ motion: 'eat-bread', seconds: 3 }), t = buildTimeline(p), l = { ...lib, assets: { ...lib.assets, ti: eat } };
    expect(new Set([0.1, 0.5, 0.9].map((x) => evaluate(p, t, l, x).objects[0].picture))).toEqual(new Set(['eat-bread-1', 'eat-bread-2']));
  });
});
