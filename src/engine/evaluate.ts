// The heart of the engine: (project, library, time) -> what is on screen.
// A pure function. Preview and export both use it.
import { motionById, restPose, type Pose } from './motions';
import { sceneAt, type TimedScene, type Timeline } from './timing';
import { STAGE_W, type Library, type Project, type SceneObject } from './types';

export interface ObjectState {
  id: string; asset: string;
  x: number; y: number; size: number; flip: boolean;
  face: string; visible: boolean; blink: boolean;
  pose: Pose;
  /** Slow up-and-down of the upper body, in character pixels. */
  breathe: number;
}

export interface FrameState {
  sceneId: string;
  background: string;
  objects: ObjectState[];
  subtitle: string | null;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (p: number) => p * p * (3 - 2 * p);
const OFF = 300;

export function evaluateObject(ts: TimedScene, obj: SceneObject, local: number, lib: Library, index: number): ObjectState {
  const isPuppet = lib.assets[obj.asset]?.type === 'puppet';
  const mine = ts.actions.filter((a) => a.target === obj.id);
  const pose = restPose();
  let { x, y, face } = obj;
  let flip = obj.flip;

  // Hidden until its first entrance.
  const first = mine.find((a) => a.motion === 'walkIn' || a.motion === 'popIn');
  let visible = !first || local >= first.start;

  for (const a of mine) {
    const motion = motionById(a.motion);
    if (!motion || local < a.start) continue;
    const t = local - a.start;
    const p = a.seconds > 0 ? clamp(t / a.seconds) : 1;
    const running = t < a.seconds;
    if (a.face) face = a.face;
    if (motion.travel === 'goto') {
      const toX = a.toX ?? x, toY = a.toY ?? y;
      // A picture drawn facing left turns round when it moves right.
      if (!isPuppet && Math.abs(toX - x) > 1) flip = toX > x ? !obj.flip : obj.flip;
      x += (toX - x) * ease(p);
      y += (toY - y) * ease(p);
    } else if (motion.travel === 'enter' && running) {
      const from = x < STAGE_W / 2 ? -OFF : STAGE_W + OFF;
      x = from + (x - from) * p;
    }
    if (a.motion === 'popIn') visible = true;
    if (a.motion === 'hide' && !running) visible = false;
    if (running) motion.apply({ p, t, seconds: a.seconds, isPuppet }, pose);
  }

  // Gentle head movement while this character is speaking (no lip sync).
  const speaking = ts.lines.find((l) => l.who === obj.id && local >= l.start && local < l.start + l.duration);
  if (speaking) pose.head += 3 * Math.sin((local - speaking.start) * 5.2);

  const phase = local + index * 1.1;
  return {
    id: obj.id, asset: obj.asset, x, y, size: obj.size, flip, face, visible, pose,
    breathe: Math.sin((phase * Math.PI * 2) / 2.4) * 3,
    blink: face !== 'laugh' && face !== 'sad' && (phase + 1.7) % 3.2 > 3.06,
  };
}

export function evaluate(project: Project, timeline: Timeline, lib: Library, time: number): FrameState {
  const ts = sceneAt(timeline, time);
  const local = time - ts.start;
  const line = ts.lines.find((l) => local >= l.start && local < l.start + l.duration);
  return {
    sceneId: ts.scene.id,
    background: ts.scene.background,
    objects: ts.scene.objects.map((o, i) => evaluateObject(ts, o, local, lib, i)),
    subtitle: project.subtitles && line ? line.text : null,
  };
}
