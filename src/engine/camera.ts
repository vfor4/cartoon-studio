// The camera of a scene. A camera move is an action with the target "camera".
// Like the motions: no clocks and no random numbers.
import type { TimedAction } from './timing';
import { STAGE_H, STAGE_W } from './types';

export const CAMERA = 'camera';

/** The middle of what we see, and how close we are. zoom 1 = the whole stage. */
export interface View { x: number; y: number; zoom: number }

export interface CameraMove { id: string; label: string; seconds: number; zoom?: number }
export const CAMERA_MOVES: CameraMove[] = [
  { id: 'camZoom', label: 'Zoom in', seconds: 1.2, zoom: 1.6 },
  { id: 'camFull', label: 'Full view', seconds: 1 },
  { id: 'camPanLeft', label: 'Slow pan left', seconds: 5, zoom: 1.3 },
  { id: 'camPanRight', label: 'Slow pan right', seconds: 5, zoom: 1.3 },
  { id: 'camShake', label: 'Shake', seconds: 0.6 },
];
export const cameraMoveById = (id: string) => CAMERA_MOVES.find((m) => m.id === id);

export const FULL_VIEW: View = { x: STAGE_W / 2, y: STAGE_H / 2, zoom: 1 };
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const ease = (p: number) => p * p * (3 - 2 * p);

/** Never shows anything outside the stage. */
function inside({ x, y, zoom }: View): View {
  const z = Math.max(1, zoom), w = STAGE_W / z / 2, h = STAGE_H / z / 2;
  return { x: clamp(x, w, STAGE_W - w), y: clamp(y, h, STAGE_H - h), zoom: z };
}

const zoomOf = (a: TimedAction) => a.zoom ?? cameraMoveById(a.motion)?.zoom ?? 1;
const edge = (a: TimedAction, side: 'left' | 'right'): View => inside({ x: side === 'left' ? 0 : STAGE_W, y: STAGE_H * 0.55, zoom: zoomOf(a) });

/**
 * `moves` are the camera actions of one scene in order of time. `find` gives the middle of an
 * object at a time, so that a zoomed camera follows something that walks.
 */
export function cameraView(moves: TimedAction[], time: number, find: (object: string, time: number) => { x: number; y: number } | null): View {
  const at = (index: number, t: number): View => {
    // A scene whose first move is a pan opens on the other side, already closer.
    if (index < 0) {
      const first = moves[0];
      if (first?.motion === 'camPanRight') return edge(first, 'left');
      if (first?.motion === 'camPanLeft') return edge(first, 'right');
      return FULL_VIEW;
    }
    const a = moves[index];
    if (t < a.start) return at(index - 1, t);
    const p = a.seconds > 0 ? clamp((t - a.start) / a.seconds, 0, 1) : 1;
    if (a.motion === 'camShake') {
      const v = at(index - 1, t);
      const k = p < 1 ? Math.sin(p * Math.PI) : 0, s = t - a.start;
      return inside({ x: v.x + 16 * k * Math.sin(s * 71), y: v.y + 12 * k * Math.sin(s * 57 + 1), zoom: v.zoom * (1 + 0.04 * k) });
    }
    let goal = FULL_VIEW;
    if (a.motion === 'camPanLeft') goal = edge(a, 'left');
    else if (a.motion === 'camPanRight') goal = edge(a, 'right');
    else if (a.motion === 'camZoom') goal = inside({ ...((a.focus && find(a.focus, t)) || FULL_VIEW), zoom: zoomOf(a) });
    if (p >= 1) return goal;
    const from = at(index - 1, a.start), e = ease(p);
    const mix = (u: number, v: number) => u + (v - u) * e;
    return inside({ x: mix(from.x, goal.x), y: mix(from.y, goal.y), zoom: 1 / mix(1 / from.zoom, 1 / goal.zoom) });
  };
  return at(moves.length - 1, time);
}
