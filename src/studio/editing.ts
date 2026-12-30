// What the studio buttons do to the project file.
import { CAMERA, EFFECTS, STAGE_W, actionInfo, actionsOf, cameraMoveById, comesIn, evaluateObject, goesOut, sceneAt, type Action, type Library, type ObjectState, type Project, type Scene, type TimedAction, type TimedScene, type Timeline } from '../engine';
import { newId } from './files';

/** What you see before you made anything: one scene with nothing in it. */
export const emptyProject = (background: string): Project => ({ version: 2, title: 'My video', fps: 30, subtitles: true,
  scenes: [{ id: 's1', name: 'Scene 1', background, objects: [], lines: [], actions: [] }] });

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

export function setCameraMove(a: Action, scene: Scene, moveId: string) {
  const move = cameraMoveById(moveId)!;
  a.motion = moveId;
  a.seconds = move.seconds;
  if (move.zoom) a.zoom = move.zoom; else delete a.zoom;
  if (moveId !== 'camZoom') delete a.focus;
  else if (!a.focus) {
    // look at the one who speaks on this line, or else the first one in the scene
    const who = scene.lines.find((l) => l.id === a.line)?.who;
    const focus = scene.objects.find((o) => o.id === who) ?? scene.objects[0];
    if (focus) a.focus = focus.id;
  }
}

export function addCameraMove(p: Project, timeline: Timeline, time: number): Action {
  const ts = sceneAt(timeline, time);
  const scene = sceneOf(p, ts.scene.id);
  const action: Action = { id: newId('a'), target: CAMERA, motion: 'camZoom', seconds: 1, ...anchorFor(ts, time - ts.start) };
  setCameraMove(action, scene, 'camZoom');
  scene.actions.push(action);
  return action;
}

/** Takes an object out of a scene, with everything it does. */
export function removeObject(scene: Scene, id: string) {
  scene.objects = scene.objects.filter((o) => o.id !== id);
  scene.actions = scene.actions.filter((a) => a.target !== id);
  for (const a of scene.actions) if (a.focus === id) delete a.focus; // the camera looks at the middle
}

/** The words on a block: what we see, and where it goes. */
export function actionLabel(a: Action, nameOf: (id: string) => string): string {
  if (a.target === CAMERA) return a.motion === 'camZoom' && a.focus ? `Zoom to ${nameOf(a.focus)}` : cameraMoveById(a.motion)?.label ?? a.motion;
  const does = actionInfo(a.motion).label, effect = EFFECTS.find((e) => e.id === a.effect)?.label;
  const plain = a.motion === 'stand';
  if (comesIn(a)) return `${a.go === 'appear' ? 'Appear' : a.go === 'inLeft' ? '→ Come in' : 'Come in ←'}${plain ? '' : ` · ${does}`}`;
  if (goesOut(a)) return `${a.go === 'vanish' ? 'Disappear' : a.go === 'outLeft' ? '← Go out' : 'Go out →'}${plain ? '' : ` · ${does}`}`;
  const what = plain ? (a.go === 'to' ? 'Move' : effect ?? does) : does + (effect ? ` + ${effect.toLowerCase()}` : '');
  return a.go === 'to' ? `${what} to a place` : what;
}

// ---- the actions of one object stand in a queue ----

export const queueOf = (ts: TimedScene, target: string): TimedAction[] => ts.actions.filter((a) => a.target === target);

/** Writes the start times of a queue into the project. Whoever starts too early waits. */
export function setQueue(scene: Scene, ts: TimedScene, target: string, queue: { id: string; start: number }[]) {
  let free = 0;
  const mine = queue.map(({ id, start }) => {
    const a = scene.actions.find((x) => x.id === id)!;
    const from = Math.max(start, free);
    free = from + a.seconds;
    delete a.line;
    const { line, at } = anchorFor(ts, from);
    if (line) a.line = line;
    a.at = at;
    return a;
  });
  scene.actions = [...scene.actions.filter((a) => a.target !== target), ...mine];
}

/** Where a new action goes: right after the selected one, or else at the red line. Never into another action. */
export function slotFor(ts: TimedScene, target: string, selected: string | undefined, local: number): { index: number; start: number; after?: TimedAction } {
  const queue = queueOf(ts, target);
  const at = selected ? queue.findIndex((a) => a.id === selected) : -1;
  if (at >= 0) return { index: at + 1, start: queue[at].start + queue[at].seconds, after: queue[at] };
  const index = queue.filter((a) => a.start <= local + 0.001).length, before = queue[index - 1];
  const inside = before && local < before.start + before.seconds;
  return { index, start: inside ? before.start + before.seconds : Math.max(0, local), after: inside ? before : undefined };
}

/** How an object is at a place in its queue, before the next action begins. */
export function stateAt(ts: TimedScene, lib: Library, target: string, index: number, start: number): ObjectState {
  const object = ts.scene.objects.find((o) => o.id === target)!;
  const queue = queueOf(ts, target);
  // with nothing before it, an entrance further on does not hide it yet
  return evaluateObject(ts, object, start, lib, 0, queue.slice(0, index));
}

/** Puts an action into the queue. The ones behind it wait. */
export function addAction(p: Project, timeline: Timeline, lib: Library, sceneId: string, target: string,
  what: Pick<Action, 'motion'> & Partial<Action>, slot: { index: number; start: number }): Action {
  const ts = timeline.scenes.find((s) => s.scene.id === sceneId)!;
  const scene = sceneOf(p, sceneId);
  const now = stateAt(ts, lib, target, slot.index, slot.start);
  const action: Action = { id: newId('a'), target, at: 0, seconds: defaultSeconds(what), ...what };
  if (action.go === 'to' && action.toX === undefined) Object.assign(action, placeBeside(now));
  if (comesIn(action)) {
    const object = scene.objects.find((o) => o.id === target)!;
    const out = now.x < 0 || now.x > STAGE_W;
    action.toX = out ? object.x : Math.round(now.x);
    action.toY = Math.round(now.y);
  }
  scene.actions.push(action);
  const queue = queueOf(ts, target).map(({ id, start }) => ({ id, start }));
  queue.splice(slot.index, 0, { id: action.id, start: slot.start });
  setQueue(scene, ts, target, queue);
  return action;
}

export function defaultSeconds(a: Pick<Action, 'motion'> & Partial<Action>): number {
  if (a.go === 'appear' || a.go === 'vanish') return 0.6;
  if (a.effect === 'breathe') return 3;
  if (a.effect && a.effect !== 'none') return 1;
  if (a.go && a.motion !== 'run') return 1.8;
  return actionInfo(a.motion).seconds;
}

/** A place at some distance, on the side with more room. */
export const placeBeside = ({ x, y }: { x: number; y: number }) =>
  ({ toX: Math.round(Math.min(STAGE_W - 200, Math.max(200, x > STAGE_W / 2 ? x - 520 : x + 520))), toY: Math.round(y) });

/** The picture for coming in, walking and going out. */
export const walkPicture = (lib: Library, asset: string): string => (actionsOf(lib.assets[asset]).has('walk') ? 'walk' : 'stand');

/** The place that counts at this moment: the end of the last walk, or the place in the scene. */
export function placeAt(scene: Scene, ts: TimedScene, id: string, local: number) {
  const move = queueOf(ts, id).filter((a) => a.start <= local && (a.go === 'to' || comesIn(a))).pop();
  const action = move && scene.actions.find((a) => a.id === move.id);
  const object = scene.objects.find((o) => o.id === id)!;
  return {
    x: action?.toX ?? object.x, y: action?.toY ?? object.y,
    set: (x: number, y: number) => {
      if (action) { action.toX = Math.round(x); action.toY = Math.round(y); } else { object.x = Math.round(x); object.y = Math.round(y); }
    },
  };
}

export const addObject = (p: Project, sceneId: string, asset: string, x: number, y: number) =>
  newObject(sceneOf(p, sceneId), asset, x, y);

export function newObject(scene: Scene, asset: string, x: number, y: number): string {
  let id = asset, n = 2;
  while (id === CAMERA || scene.objects.some((o) => o.id === id)) id = `${asset}${n++}`;
  scene.objects.push({ id, asset, x: Math.round(x), y: Math.round(y), size: 1, flip: false });
  return id;
}
