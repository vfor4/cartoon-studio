import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STAGE_H, STAGE_W, buildTimeline, evaluate, loadLibrary, validateProject, type Action, type Project } from '../src/engine';
import { removeObject } from '../src/studio/editing';
import { addShot, buildStory, parseStory, storyText } from '../src/studio/story';

const lib = await loadLibrary('public/library', async (p) => JSON.parse(readFileSync(p, 'utf8')));
const demo = (): Project => JSON.parse(readFileSync('public/projects/demo.json', 'utf8'));

/** One 10 second scene with Tí at x = 700 and these actions. */
function scene(...actions: Partial<Action>[]): Project {
  const p = demo();
  p.scenes = [{ ...p.scenes[0], objects: [p.scenes[0].objects.find((o) => o.id === 'ti')!],
    lines: [{ id: 'l', who: 'narrator', text: 'x', seconds: 10 }],
    actions: actions.map((a, i) => ({ id: `a${i}`, target: 'camera', motion: 'camZoom', at: 0, seconds: 1, ...a })) }];
  return p;
}
const cam = (p: Project, t: number) => evaluate(p, buildTimeline(p), lib, t).camera;
const ti = (p: Project, t: number) => evaluate(p, buildTimeline(p), lib, t).objects[0];

describe('camera', () => {
  it('shows the whole stage when there are no moves', () => {
    for (let t = 0; t < 20; t += 1.3) expect(cam(demo(), t)).toEqual({ x: STAGE_W / 2, y: STAGE_H / 2, zoom: 1 });
  });

  it('zooms to an object, stays there, and goes back', () => {
    const p = scene({ at: 1, focus: 'ti', zoom: 2 }, { motion: 'camFull', at: 5 });
    expect(cam(p, 0.9).zoom).toBe(1);
    expect(cam(p, 1.5).zoom).toBeGreaterThan(1);
    expect(cam(p, 4)).toMatchObject({ x: 700, zoom: 2 });
    expect(cam(p, 6.1)).toEqual({ x: STAGE_W / 2, y: STAGE_H / 2, zoom: 1 });
  });

  it('follows an object that walks', () => {
    const p = scene({ focus: 'ti', zoom: 2 }, { target: 'ti', motion: 'walk', go: 'to', at: 2, seconds: 2, toX: 1300, toY: 1000 });
    expect(cam(p, 1.9).x).toBe(700);
    expect(cam(p, 3).x).toBeCloseTo(ti(p, 3).x);
    expect(cam(p, 5).x).toBe(1300);
  });

  it('never shows anything outside the stage and never jumps', () => {
    const p = scene({ motion: 'camPanRight', seconds: 3 }, { at: 2, focus: 'ti', zoom: 3 }, { motion: 'camShake', at: 4 }, { motion: 'camFull', at: 5 },
      { motion: 'camPanLeft', at: 6.5, seconds: 2 }, { target: 'ti', motion: 'run', go: 'to', at: 2.5, toX: -300, toY: 1000 });
    expect(validateProject(p, lib)).toEqual([]);
    let last = cam(p, 0);
    for (let t = 0; t < 10; t += 1 / 60) {
      const v = cam(p, t), w = STAGE_W / v.zoom / 2, h = STAGE_H / v.zoom / 2;
      expect(v.x - w).toBeGreaterThan(-0.01); expect(v.x + w).toBeLessThan(STAGE_W + 0.01);
      expect(v.y - h).toBeGreaterThan(-0.01); expect(v.y + h).toBeLessThan(STAGE_H + 0.01);
      expect(Math.abs(v.x - last.x)).toBeLessThan(60);
      last = v;
    }
  });

  it('a pan as the first move goes from side to side', () => {
    const p = scene({ motion: 'camPanRight', at: 1, seconds: 4 });
    expect(cam(p, 0).x).toBeLessThan(STAGE_W / 2);
    expect(cam(p, 6).x).toBeGreaterThan(STAGE_W / 2);
    expect(cam(p, 0).zoom).toBe(cam(p, 6).zoom);
  });

  it('finds mistakes in camera moves', () => {
    const bad = validateProject(scene({ focus: 'dog' }, { zoom: 9 }, { motion: 'jump' }, { target: 'ti', motion: 'camZoom' }), lib).join('\n');
    for (const w of ['"dog"', 'zoom must be', '"jump"', '"camZoom"']) expect(bad).toContain(w);
  });

  it('survives removing the object it looks at', () => {
    const p = scene({ focus: 'ti' });
    removeObject(p.scenes[0], 'ti');
    expect(validateProject(p, lib)).toEqual([]);
    expect(cam(p, 3).x).toBe(STAGE_W / 2);
  });

  it('goes with its line in the story', () => {
    const { project: p } = buildStory(demo(), parseStory('# Kitchen\nTí: Một.\nMướp: Hai.\n# Yard\nTí: Ba.', lib).scenes, lib);
    const [a, b] = p.scenes;
    addShot(p, lib, a.id, a.lines[1].id, { object: 'camera' });
    expect(a.actions[0]).toMatchObject({ target: 'camera', motion: 'camZoom', focus: 'muop' });
    expect(buildStory(p, parseStory(storyText(p, lib), lib).scenes, lib).project).toEqual(p);
    const { project: q } = buildStory(p, parseStory('# Kitchen\nTí: Một.\n# Yard\nTí: Ba.\nMướp: Hai.', lib).scenes, lib);
    expect(q.scenes[1].id).toBe(b.id);
    expect(q.scenes[1].actions[0]).toMatchObject({ target: 'camera', focus: 'muop' });
    expect(validateProject(q, lib)).toEqual([]);
  });
});
