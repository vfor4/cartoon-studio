// What the studio buttons do to the project file.
import { STAGE_W, motionById, sceneAt, type Action, type Library, type Project, type Scene, type SceneObject, type TimedScene, type Timeline } from '../engine';
import { newId } from './files';

export type Selection =
  | { type: 'object'; id: string }
  | { type: 'action'; id: string }
  | { type: 'line'; id: string }
  | null;

export const sceneOf = (p: Project, id: string) => p.scenes.find((s) => s.id === id)!;

/** The line that is playing at `local`, or the last one before it. */
export function anchorFor(ts: TimedScene, local: number): { line?: string; at: number } {
  const line = [...ts.lines].reverse().find((l) => l.start <= local + 0.001);
  const at = Math.round((local - (line?.start ?? 0)) * 100) / 100;
  return { line: line?.id, at };
}

/** Where an object stands at `local`, after the walks before it. */
export function standing(ts: TimedScene, object: SceneObject, local: number): { x: number; y: number } {
  const last = ts.actions.filter((a) => a.target === object.id && a.start < local && motionById(a.motion)?.travel === 'goto').pop();
  return { x: last?.toX ?? object.x, y: last?.toY ?? object.y };
}

export function addAction(p: Project, timeline: Timeline, time: number, target: string, motionId: string): Action {
  const ts = sceneAt(timeline, time);
  const scene = sceneOf(p, ts.scene.id);
  const motion = motionById(motionId)!;
  const object = scene.objects.find((o) => o.id === target)!;
  const action: Action = { id: newId('a'), target, motion: motionId, seconds: motion.seconds, ...anchorFor(ts, time - ts.start) };
  if (motion.travel === 'goto') {
    const from = standing(ts, object, time - ts.start);
    setGoto(action, from.x, from.y);
  }
  scene.actions.push(action);
  return action;
}

export function setGoto(a: Action, x: number, y: number) {
  a.toX = Math.round(x > STAGE_W / 2 ? x - 400 : x + 400);
  a.toY = Math.round(y);
}

export const addObject = (p: Project, lib: Library, sceneId: string, asset: string, x: number, y: number) =>
  newObject(sceneOf(p, sceneId), lib, asset, x, y);

export function newObject(scene: Scene, lib: Library, asset: string, x: number, y: number): string {
  let id = asset, n = 2;
  while (scene.objects.some((o) => o.id === id)) id = `${asset}${n++}`;
  const def = lib.assets[asset];
  scene.objects.push({ id, asset, x: Math.round(x), y: Math.round(y), size: 1, flip: false,
    face: def.type === 'puppet' ? def.faces[0] : 'normal' });
  return id;
}
