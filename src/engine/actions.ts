// What a character can do. The pictures decide: a character with the picture "sit" can sit.
// This file only adds how long an action lasts and how the picture moves meanwhile.
import type { AssetDef, Effect } from './types';

export interface ActionInfo {
  label: string;
  seconds: number;
  /** Stays like this until the next action. */
  stay?: boolean;
  /** How the whole picture moves. */
  move?: Move;
  /** Seconds for each picture of walk-1, walk-2... */
  frame?: number;
}
export type Move = 'jump' | 'steps' | 'fast' | 'sway' | Effect;

/** Known names. Any other name works too: see `actionInfo`. The order is the order of the buttons. */
export const ACTIONS: Record<string, ActionInfo> = {
  stand: { label: 'Stand', seconds: 1, stay: true },
  talk: { label: 'Talk', seconds: 2 },
  walk: { label: 'Walk', seconds: 1.8, move: 'steps', frame: 0.22 },
  run: { label: 'Run', seconds: 1.1, move: 'fast', frame: 0.13 },
  sit: { label: 'Sit', seconds: 1.5, stay: true },
  wave: { label: 'Wave', seconds: 1.8, move: 'sway' },
  point: { label: 'Point', seconds: 1.6 },
  jump: { label: 'Jump', seconds: 1, move: 'jump' },
  cheer: { label: 'Cheer', seconds: 1.6, move: 'hop' },
  happy: { label: 'Happy', seconds: 1.5, stay: true },
  laugh: { label: 'Laugh', seconds: 1.5, stay: true },
  sad: { label: 'Sad', seconds: 1.5, stay: true },
  angry: { label: 'Angry', seconds: 1.5, stay: true },
  surprised: { label: 'Surprised', seconds: 1.5, stay: true },
  crouch: { label: 'Crouch', seconds: 1.5, stay: true },
  bend: { label: 'Bend down', seconds: 1.5, stay: true },
  lie: { label: 'Lie down', seconds: 1.5, stay: true },
  side: { label: 'Turn sideways', seconds: 1.5, stay: true },
  back: { label: 'Show the back', seconds: 1.5, stay: true },
};
export const FEELINGS = ['happy', 'laugh', 'sad', 'angry', 'surprised'];

const words = (name: string) => { const s = name.replace(/-/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); };
export const actionInfo = (name: string): ActionInfo =>
  (Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : { label: words(name), seconds: 2, stay: true });

/** "walk-2" is picture 2 of the action "walk". */
export function splitName(picture: string): { action: string; frame: number } {
  const m = /^(.+)-(\d+)$/.exec(picture);
  return m ? { action: m[1], frame: Number(m[2]) } : { action: picture, frame: 0 };
}

const cache = new WeakMap<AssetDef['pictures'], Map<string, string[]>>();
/** What this character can do, and the pictures of each action in order. */
export function actionsOf(def: AssetDef): Map<string, string[]> {
  let found = cache.get(def.pictures);
  if (!found) {
    const all = new Map<string, string[]>();
    for (const name of Object.keys(def.pictures)) all.set(splitName(name).action, [...(all.get(splitName(name).action) ?? []), name]);
    for (const names of all.values()) names.sort((a, b) => splitName(a).frame - splitName(b).frame);
    const order = Object.keys(ACTIONS), rank = (a: string) => (order.includes(a) ? order.indexOf(a) : order.length);
    found = new Map([...all].sort(([a], [b]) => rank(a) - rank(b)));
    cache.set(def.pictures, found);
  }
  return found;
}

/** The first picture of an action. "stand" when there is none. */
export const firstPicture = (def: AssetDef, action = 'stand'): string => actionsOf(def).get(action)?.[0] ?? 'stand';

export const EFFECTS: { id: Effect; label: string }[] = [
  { id: 'hop', label: 'Hop' }, { id: 'shake', label: 'Shake' }, { id: 'breathe', label: 'Breathe' }, { id: 'tip', label: 'Tip over' }];

/** The whole picture moves, grows and turns around the feet. */
export interface Pose { dx: number; dy: number; sx: number; sy: number; rotate: number }
export const restPose = (): Pose => ({ dx: 0, dy: 0, sx: 1, sy: 1, rotate: 0 });

const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** 0 at both ends, 1 in between. */
const envelope = (t: number, seconds: number, edge = 0.2) => clamp(t / edge) * clamp((seconds - t) / edge);

/** `t` runs from 0 to `seconds`; at the end every move is back at rest, except "tip". */
export function movePose(move: Move, t: number, seconds: number, pose: Pose) {
  const p = seconds > 0 ? clamp(t / seconds) : 1, on = envelope(t, seconds);
  switch (move) {
    case 'jump': {
      const down = p < 0.12 ? Math.sin((p / 0.12) * Math.PI) : p > 0.88 ? Math.sin(((p - 0.88) / 0.12) * Math.PI) : 0;
      const air = clamp((p - 0.12) / 0.76);
      pose.dy -= 210 * 4 * air * (1 - air);
      pose.sy *= 1 - 0.08 * down; pose.sx *= 1 + 0.05 * down;
      break;
    }
    case 'hop': {
      const n = Math.max(1, Math.round(seconds / 0.45)), h = Math.abs(Math.sin(p * n * Math.PI));
      pose.dy -= 70 * h; pose.sy *= 1 + 0.03 * h;
      break;
    }
    case 'steps': pose.dy -= 13 * on * Math.abs(Math.sin((t / 0.22) * Math.PI)); pose.rotate += 1.4 * on * Math.sin((t / 0.22) * Math.PI); break;
    case 'fast': pose.dy -= 40 * on * Math.abs(Math.sin((t / 0.26) * Math.PI)); pose.rotate += 2 * on * Math.sin((t / 0.26) * Math.PI * 2); break;
    case 'sway': pose.rotate += 3 * on * Math.sin(t * Math.PI * 4); break;
    case 'shake': pose.dx += 13 * on * Math.sin(t * Math.PI * 18); break;
    case 'breathe': pose.sy *= 1 + 0.025 * on * Math.sin(t * Math.PI * 0.9); break;
    case 'tip': {
      const q = clamp(t / Math.min(0.7, seconds || 0.7));
      pose.rotate += 86 * (q < 0.7 ? (q / 0.7) ** 2 : 1 - 0.07 * Math.sin(((q - 0.7) / 0.3) * Math.PI)); // a small bounce
      break;
    }
  }
}
