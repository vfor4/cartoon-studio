// The heart of the engine: (project, library, time) -> what is on screen.
// A pure function. Preview and export both use it.
import { FEELINGS, actionInfo, actionsOf, movePose, restPose, type Pose } from './actions';
import { CAMERA, cameraView, type View } from './camera';
import { sceneAt, type TimedAction, type TimedScene, type Timeline } from './timing';
import { STAGE_W, type Action, type Library, type Project, type SceneObject } from './types';

export interface ObjectState {
  id: string; asset: string;
  x: number; y: number; size: number;
  /** Draw it as in a mirror. */
  flip: boolean;
  visible: boolean;
  /** The name of the picture that is shown. */
  picture: string;
  pose: Pose;
  /** The action it returns to when a short action ends. */
  rest: string;
}

export interface FrameState {
  sceneId: string;
  background: string;
  objects: ObjectState[];
  camera: View;
  subtitle: string | null;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (p: number) => p * p * (3 - 2 * p);
const OFF = 300;
const POP = 0.45; // seconds to appear or to vanish

export const comesIn = (a: Action) => a.go === 'inLeft' || a.go === 'inRight' || a.go === 'appear';
export const goesOut = (a: Action) => a.go === 'outLeft' || a.go === 'outRight' || a.go === 'vanish';
export const staysAfter = (a: Action) => !goesOut(a) && (a.stay ?? (a.effect === 'tip' || !!actionInfo(a.motion).stay));

/** `mine` are the actions of this object, in order of time. `buildTimeline` made sure that they do not overlap. */
export function evaluateObject(ts: TimedScene, obj: SceneObject, local: number, lib: Library, index: number,
  mine: TimedAction[] = ts.actions.filter((a) => a.target === obj.id)): ObjectState {
  const def = lib.assets[obj.asset];
  const can = def ? actionsOf(def) : new Map<string, string[]>();
  const left = def?.looks === 'left';
  const pose = restPose();
  let { x, y, flip } = obj;
  let rest = obj.start && can.has(obj.start) ? obj.start : 'stand';
  let shown = rest, since = Infinity; // seconds since the picture changed
  let clock = local;                  // seconds since this action began
  // Somebody who comes in later is not there at the start.
  let visible = !(mine[0] && comesIn(mine[0]));

  for (const a of mine) {
    if (local < a.start - 1e-6) break;
    const t = Math.max(0, local - a.start), running = t < a.seconds - 1e-6, tNow = Math.min(t, a.seconds);
    const p = a.seconds > 0 ? clamp(t / a.seconds) : 1;
    Object.assign(pose, restPose());
    const before = shown;
    shown = can.has(a.motion) ? a.motion : 'stand'; // a picture that was deleted
    clock = t;
    since = shown === before ? Infinity : t;

    const fromX = x;
    if (a.go === 'to' || a.go === 'inLeft' || a.go === 'inRight' || a.go === 'appear') {
      const toX = a.toX ?? x, toY = a.toY ?? y;
      if (a.go === 'inLeft') x = -OFF;
      if (a.go === 'inRight') x = STAGE_W + OFF;
      const walks = a.go !== 'appear', startX = x;
      if (walks && Math.abs(toX - startX) > 1) flip = (toX < startX) !== left;
      const k = !walks ? 1 : a.go === 'to' ? ease(p) : p;
      x = startX + (toX - startX) * k;
      y = a.go === 'to' ? y + (toY - y) * k : toY;
      visible = true;
      // after a walk nobody sits down again by itself
      if (walks && !FEELINGS.includes(rest)) rest = 'stand';
    } else if (a.go === 'outLeft' || a.go === 'outRight') {
      const toX = a.go === 'outLeft' ? -OFF : STAGE_W + OFF;
      flip = (toX < fromX) !== left;
      x = fromX + (toX - fromX) * p;
      if (!running) visible = false;
    }
    if (a.look) flip = (a.look === 'left') !== left;

    const info = actionInfo(shown);
    const move = a.effect ?? (can.has(a.motion) && info.move ? info.move : a.go && a.go !== 'appear' && a.go !== 'vanish' && def?.role === 'character' ? 'steps' : 'none');
    movePose(move, tNow, a.seconds, pose);
    if (move === 'tip' && def) {
      // it falls on its side: the side, not the feet, is on the floor now
      const pic = def.pictures[can.get(shown)![0]];
      pose.dy -= Math.sin((pose.rotate * Math.PI) / 180) * (def.height * pic.tall * (pic.size[0] - pic.feet)) / pic.size[1];
      if (flip) pose.rotate *= -1;
    }

    if (a.go === 'appear' && t < POP) {
      const q = clamp(t / POP) - 1, s = Math.max(0.01, 1 + 2.7 * q * q * q + 1.7 * q * q); // a little too big, then right
      pose.sx *= s; pose.sy *= s; since = Infinity;
    }
    if (a.go === 'vanish') {
      const s = Math.max(0.01, 1 - ease(clamp((t - (a.seconds - Math.min(POP, a.seconds))) / Math.min(POP, a.seconds))));
      pose.sx *= s; pose.sy *= s;
      if (!running) visible = false;
    }
    if (staysAfter(a)) rest = shown;
    else if (!running) {
      if (shown !== rest) since = t - a.seconds;
      shown = rest;
      Object.assign(pose, restPose());
    }
  }

  // Somebody who speaks opens and closes the mouth, if there is a picture for it. It does not follow the sound.
  const line = ts.lines.find((l) => l.who === obj.id && local >= l.start && local < l.start + l.duration);
  let pictures = can.get(shown) ?? ['stand'];
  const talk = can.get('talk');
  const talks = shown === 'talk' ? clock : shown === 'stand' && line ? local - line.start : -1;
  if (talk && talks >= 0) pictures = [1, 0, 1, 1, 0, 1, 0, 0][Math.floor(talks / 0.15) % 8] ? [talk[Math.floor(talks / 0.3) % talk.length]] : can.get('stand')!;
  else if (line) pose.rotate += 0.9 * Math.sin((local - line.start) * 5.2);
  const picture = pictures[Math.floor(clock / (actionInfo(shown).frame ?? 0.4)) % pictures.length];

  // A new picture lands softly, so that the change looks wanted.
  if (since < 0.16) { const k = (1 - since / 0.16) ** 2; pose.sy *= 1 - 0.07 * k; pose.sx *= 1 + 0.04 * k; }
  if (def?.role === 'character') pose.sy *= 1 + 0.004 * Math.sin((local + index * 1.1) * 2.6);

  return { id: obj.id, asset: obj.asset, x, y, size: obj.size, flip, visible, picture, pose, rest };
}

export function evaluate(project: Project, timeline: Timeline, lib: Library, time: number): FrameState {
  const ts = sceneAt(timeline, time);
  const local = time - ts.start;
  const line = ts.lines.find((l) => local >= l.start && local < l.start + l.duration);
  // The middle of a character is a little above its half: we want to see the face.
  const find = (id: string, t: number) => {
    const o = ts.scene.objects.find((x) => x.id === id);
    if (!o) return null;
    const { x, y } = evaluateObject(ts, o, t, lib, 0);
    return { x, y: y - (lib.assets[o.asset]?.height ?? 0) * o.size * 0.6 };
  };
  return {
    sceneId: ts.scene.id,
    background: ts.scene.background,
    objects: ts.scene.objects.map((o, i) => evaluateObject(ts, o, local, lib, i)),
    camera: cameraView(ts.actions.filter((a) => a.target === CAMERA), local, find),
    subtitle: project.subtitles && line ? line.text : null,
  };
}
