import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { actionsOf, buildTimeline, evaluate, loadLibrary, missingPictures, validateProject, type Project } from '../src/engine';
import { cutOut, middleOf, type Pixels } from '../src/studio/cutout';
import { GROUPS, customName, nameFromFile, pictureLabel, promptFor, tallFor } from '../src/studio/guide';
import { addAction, placeAt, queueOf, setQueue, slotFor, stateAt } from '../src/studio/editing';
import { upgradeProject } from '../src/studio/upgrade';

const lib = await loadLibrary('public/library', async (p) => JSON.parse(readFileSync(p, 'utf8')));
const demo = (): Project => JSON.parse(readFileSync('public/projects/demo.json', 'utf8'));

describe('names of files', () => {
  it('finds the box from the name', () => {
    const names = { 'stand.png': 'stand', 'Walk 1.jpg': 'walk-1', 'walk_2.webp': 'walk-2', 'walk (3).png': 'walk-3', 'run2.png': 'run-2', 'Ngồi.png': 'sit', 'tức giận.png': 'angry',
      'Tí-sit.png': 'sit', 'idle-1.png': 'stand', 'eat bread.png': 'eat-bread', 'eat-bread-2.png': 'eat-bread-2', 'waving.jpeg': 'wave' };
    for (const [file, name] of Object.entries(names)) expect([file, nameFromFile(file, 'Tí')]).toEqual([file, name]);
  });

  it('asks when the name says nothing', () => {
    for (const file of ['Same_character_as_the_reference_202612301545.jpeg', 'Gemini_Generated_Image_x9k2.png', 'image.png', 'unnamed (1).png', 'download.jpg', '20261230_101010.jpg',
      'ChatGPT Image Dec 30, 2026.png', 'a5f3c2.png', 'Tí.png', '人物.png']) expect([file, nameFromFile(file, 'Tí')]).toEqual([file, null]);
  });

  it('makes a name from your own words', () => {
    expect([customName('Eat bread!'), customName('Ăn bánh mì'), customName('  ')]).toEqual(['eat-bread', 'an-banh-mi', null]);
    expect([pictureLabel('eat-bread-2'), pictureLabel('walk-1'), pictureLabel('stand')]).toEqual(['Eat bread 2', 'Walk 1', 'Stand']);
  });

  it('has a prompt for every box, and for your own actions', () => {
    const all = GROUPS.flatMap((g) => g.slots.map((s) => promptFor(s.name)));
    expect(new Set(all).size).toBe(all.length);
    for (const p of [...all, promptFor('walk-3'), promptFor('eat-bread')]) expect(p).toContain('#00FF00');
    expect(promptFor('walk-3')).toContain('walking to the right');
    expect(promptFor('eat-bread')).toContain('Action: eat bread.');
  });

  it('gives a sitting picture a lower size', () => {
    expect([tallFor('sit', 0.7), tallFor('sit', 1), tallFor('sit', null), tallFor('happy', 0.5), tallFor('eat-bread', 0.9)]).toEqual([0.7, 0.8, 0.8, 1, 0.9]);
  });
});

/** A small body (head, legs with a gap between them) on one colour. */
function drawing(back: [number, number, number], extra?: (box: (x: number, y: number, w: number, h: number, c: number[]) => void) => void): Pixels {
  const width = 200, height = 240, data = new Uint8ClampedArray(width * height * 4);
  const box = (x: number, y: number, w: number, h: number, c: number[]) => {
    for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) data.set([...c, 255], (v * width + u) * 4);
  };
  box(0, 0, width, height, back);
  box(70, 40, 60, 100, [30, 30, 34]);
  box(85, 60, 10, 10, [255, 255, 255]);   // an eye
  box(70, 140, 20, 60, [30, 30, 34]); box(110, 140, 20, 60, [30, 30, 34]);
  box(70, 195, 60, 5, [30, 30, 34]);      // closes the gap between the legs
  extra?.(box);
  return { width, height, data };
}
const alpha = (p: Pixels, x: number, y: number) => p.data[(y * p.width + x) * 4 + 3];

describe('removing the background', () => {
  it('cuts the character out of green, also between the legs', () => {
    const p = drawing([10, 240, 20], (box) => box(60, 200, 80, 10, [6, 150, 14])); // with a shadow on the floor
    const cut = cutOut(p);
    expect(cut).toMatchObject({ box: { x: 70, y: 40, w: 60, h: 160 }, feet: 29.5, notes: [] });
    expect([alpha(p, 5, 5), alpha(p, 100, 160), alpha(p, 100, 205), alpha(p, 90, 65), alpha(p, 100, 100)]).toEqual([0, 0, 0, 255, 255]);
    expect(middleOf(p, { x: 70, y: 40, w: 60, h: 160 })).toBeCloseTo(29.5, -0.5);
  });

  it('keeps white eyes on a white background', () => {
    const p = drawing([255, 255, 255]), cut = cutOut(p);
    expect([alpha(p, 5, 5), alpha(p, 90, 65)]).toEqual([0, 255]);
    expect(cut).toMatchObject({ notes: [expect.stringContaining('green works better')] });
  });

  it('leaves a picture alone that has no background', () => {
    const p = drawing([0, 0, 0]);
    for (let i = 0; i < p.data.length; i += 4) if (p.data[i] === 0) p.data[i + 3] = 0;
    expect(cutOut(p)).toMatchObject({ box: { x: 70, y: 40, w: 60, h: 160 }, notes: [] });
    expect(alpha(p, 90, 65)).toBe(255);
  });

  it('explains pictures it cannot use', () => {
    expect(cutOut(drawing([10, 240, 20], (box) => box(10, 40, 40, 150, [200, 30, 30])))).toEqual({ problem: expect.stringContaining('2 characters') });
    const photo = drawing([0, 0, 0]);
    for (let i = 0; i < photo.data.length; i += 4) photo.data.set([(i * 7) % 255, (i * 13) % 251, (i * 29) % 241], i);
    expect(cutOut(photo)).toEqual({ problem: expect.stringContaining('not one plain colour') });
    const empty: Pixels = { width: 50, height: 50, data: new Uint8ClampedArray(10000).map((_, i) => [0, 255, 0, 255][i % 4]) };
    expect(cutOut(empty)).toEqual({ problem: expect.stringContaining('no character') });
  });

  it('tells about text far away and about cut-off feet', () => {
    const cut = cutOut(drawing([10, 240, 20], (box) => { box(180, 20, 8, 8, [255, 255, 255]); box(70, 195, 60, 45, [30, 30, 34]); }));
    expect('notes' in cut && cut.notes.join(' ')).toMatch(/left out.*touches the edge/);
  });
});

describe('the queue of actions', () => {
  const start = () => {
    const p = demo();
    p.scenes = [{ ...p.scenes[0], actions: [], objects: [p.scenes[0].objects[0]] }];
    return p;
  };
  /** Presses a button like a user: with a selected action, or with the red line at `local`. */
  const press = (p: Project, what: Parameters<typeof addAction>[5], selected?: string, local = 0) => {
    const t = buildTimeline(p), ts = t.scenes[0];
    return addAction(p, t, lib, ts.scene.id, 'ti', what, slotFor(ts, 'ti', selected, local));
  };
  const list = (p: Project) => queueOf(buildTimeline(p).scenes[0], 'ti').map((a) => [a.motion, Math.round(a.start * 100) / 100, a.seconds]);

  it('adds the next action after the last one, and never replaces it', () => {
    const p = start();
    const sit = press(p, { motion: 'sit' }, undefined, 4);
    const wave = press(p, { motion: 'wave' }, sit.id);
    press(p, { motion: 'jump' }, wave.id);
    expect(list(p)).toEqual([['sit', 4, 1.5], ['wave', 5.5, 1.8], ['jump', 7.3, 1]]);
  });

  it('puts an action between two others, and the later one waits', () => {
    const p = start();
    const sit = press(p, { motion: 'sit' }, undefined, 1);
    press(p, { motion: 'jump' }, undefined, 3);
    press(p, { motion: 'wave' }, sit.id);
    expect(list(p)).toEqual([['sit', 1, 1.5], ['wave', 2.5, 1.8], ['jump', 4.3, 1]]);
    press(p, { motion: 'happy' }, undefined, 3); // the red line is inside "wave"
    expect(list(p).map(([m]) => m)).toEqual(['sit', 'wave', 'happy', 'jump']);
    expect(validateProject(p, lib)).toEqual([]);
  });

  it('changes the order when a block is dragged over another one', () => {
    const p = start();
    const a = press(p, { motion: 'sit' }, undefined, 1), b = press(p, { motion: 'jump' }, a.id);
    const ts = buildTimeline(p).scenes[0];
    setQueue(p.scenes[0], ts, 'ti', [{ id: b.id, start: 1.2 }, { id: a.id, start: 1 }]);
    expect(list(p)).toEqual([['jump', 1.2, 1], ['sit', 2.2, 1.5]]);
  });

  it('walks to the side with more room, and the place can be changed', () => {
    const p = start();
    const a = press(p, { motion: 'walk', go: 'to' }, undefined, 1);
    expect(a).toMatchObject({ toX: 1220, toY: 1000 });
    const b = press(p, { motion: 'walk', go: 'to' }, a.id);
    expect(b.toX).toBe(700);
    const ts = buildTimeline(p).scenes[0];
    placeAt(p.scenes[0], ts, 'ti', 9).set(300.4, 990);
    expect(p.scenes[0].actions.find((x) => x.id === b.id)).toMatchObject({ toX: 300, toY: 990 });
    placeAt(p.scenes[0], ts, 'ti', 0.5).set(650, 1000);
    expect(p.scenes[0].objects[0].x).toBe(650);
  });

  it('knows that somebody who went out must come in first', () => {
    const p = start();
    const out = press(p, { motion: 'walk', go: 'outRight' }, undefined, 1), ts = buildTimeline(p).scenes[0], slot = slotFor(ts, 'ti', out.id, 0);
    expect(stateAt(ts, lib, 'ti', slot.index, slot.start).visible).toBe(false);
    const back = press(p, { motion: 'walk', go: 'inLeft' }, out.id);
    expect(back).toMatchObject({ toX: 700, toY: 1000 });
    expect(evaluate(p, buildTimeline(p), lib, 7).objects[0]).toMatchObject({ visible: true, x: 700 });
  });

  it('follows the voice: a shorter voice never puts two actions on top of each other', () => {
    const p = demo();
    p.scenes[0].lines[0].audio = { src: 'x', name: 'x', seconds: 0.8 };
    const q = queueOf(buildTimeline(p).scenes[0], 'ti');
    q.slice(1).forEach((a, i) => expect(a.start).toBeGreaterThanOrEqual(q[i].start + q[i].seconds - 1e-9));
  });
});

describe('older projects', () => {
  const old = () => JSON.parse(readFileSync('tests/data/old-project.json', 'utf8'));
  it('opens with the same story, and every action has a picture', () => {
    const p = upgradeProject(old(), lib);
    expect(validateProject(p, lib)).toEqual([]);
    expect(missingPictures(p, lib)).toEqual([]);
    expect(p.scenes.map((s) => s.lines)).toEqual(old().scenes.map((s: any) => s.lines));
    const [a, b] = p.scenes;
    expect(a.actions.filter((x) => x.target === 'ti').map((x) => [x.motion, x.go])).toEqual([['walk', 'inLeft'], ['jump', undefined], ['happy', undefined]]);
    expect(b.objects[0].start).toBe('surprised');
    expect(b.actions.find((x) => x.id === 'b3')).toMatchObject({ motion: 'angry', effect: 'shake' });
    expect(JSON.stringify(p)).not.toContain('"face":');
  });

  it('changes every old motion, for a full character and for one picture', () => {
    const motions = ['walkIn', 'walkTo', 'walkAway', 'runTo', 'jump', 'wave', 'cheer', 'shake', 'popIn', 'breathe', 'nod', 'pointLeft', 'pointRight', 'sit', 'crouch', 'bend', 'turnSide', 'turnBack', 'fall', 'standUp', 'face', 'hide'];
    for (const target of ['ti', 'muop']) for (const motion of motions) {
      const p = old();
      p.scenes[0].actions = [{ id: 'a', target, motion, at: 0, seconds: 1, drawing: false, ...(target === 'ti' ? { face: 'sad' } : {}), ...(/To|Away/.test(motion) ? { toX: 5, toY: 900 } : {}) }];
      const q = upgradeProject(p, lib);
      expect([motion, validateProject(q, lib), missingPictures(q, lib)]).toEqual([motion, [], []]);
      if (target === 'ti') expect([motion, q.scenes[0].actions.length > 0]).toEqual([motion, true]);
    }
  });

  it('does not touch a new project', () => { const p = demo(); expect(upgradeProject(p, lib)).toBe(p); });
  it('every action of the example exists', () => expect(demo().scenes.flatMap((s) => s.actions).every((a) => [...actionsOf(lib.assets[a.target]).keys()].includes(a.motion))).toBe(true));
});
