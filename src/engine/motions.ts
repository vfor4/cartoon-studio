// The motion library. Each motion only changes a "pose" using p (0..1) and t (seconds).
// No clocks and no random numbers, so the same time always gives the same picture.
// To add a motion: add one entry here. It appears in the studio by itself.

export interface Pose {
  dx: number; dy: number;
  sx: number; sy: number;
  rotate: number;          // whole body, degrees
  head: number; armL: number; armR: number; legL: number; legR: number;
}

export const restPose = (): Pose => ({ dx: 0, dy: 0, sx: 1, sy: 1, rotate: 0, head: 0, armL: 0, armR: 0, legL: 0, legR: 0 });

export interface MotionInput { p: number; t: number; seconds: number; isPuppet: boolean }

export interface Motion {
  id: string;
  label: string;
  seconds: number;
  /** Changes where the object stands: enters from off stage, or goes to (toX, toY). */
  travel?: 'enter' | 'goto';
  apply: (m: MotionInput, pose: Pose) => void;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (p: number) => p * p * (3 - 2 * p);

function steps({ t }: MotionInput, pose: Pose, step: number, swing: number) {
  const w = Math.sin((t * Math.PI * 2) / step);
  pose.legL += swing * w;
  pose.legR += swing * w;
  pose.armL -= swing * w;
  pose.armR -= swing * w;
  pose.head += 2 * w;
  pose.dy -= 12 * Math.abs(Math.cos((t * Math.PI * 2) / step));
}

export const MOTIONS: Motion[] = [
  { id: 'walkIn', label: 'Walk in', seconds: 1.8, travel: 'enter', apply: (m, p) => steps(m, p, 0.6, 13) },
  { id: 'walkTo', label: 'Walk to', seconds: 1.8, travel: 'goto', apply: (m, p) => steps(m, p, 0.6, 13) },
  { id: 'runTo', label: 'Run to', seconds: 1.0, travel: 'goto', apply: (m, p) => {
    steps(m, p, 0.34, 20);
    p.dy -= 14 * Math.abs(Math.sin((m.t * Math.PI * 2) / 0.34));
  } },
  { id: 'jump', label: 'Jump', seconds: 1.2, apply: ({ p: q }, pose) => {
    if (q < 0.2) {
      const k = Math.sin((q / 0.2) * Math.PI / 2);
      pose.sy *= 1 - 0.09 * k; pose.sx *= 1 + 0.06 * k;
    } else if (q < 0.8) {
      const a = (q - 0.2) / 0.6, h = 4 * a * (1 - a);
      pose.dy -= 160 * h; pose.sy *= 1 + 0.04 * h;
      pose.armL += 100 * h; pose.armR -= 100 * h; pose.legL += 9 * h; pose.legR -= 9 * h;
    } else {
      const k = Math.sin(((q - 0.8) / 0.2) * Math.PI);
      pose.sy *= 1 - 0.08 * k; pose.sx *= 1 + 0.05 * k;
    }
  } },
  { id: 'wave', label: 'Wave', seconds: 2, apply: ({ t, seconds, isPuppet }, pose) => {
    const up = ease(clamp(t / 0.35)) * ease(clamp((seconds - t) / 0.35));
    if (isPuppet) { pose.armL += up * (100 + 14 * Math.sin(t * Math.PI * 4.4)); pose.head -= 3 * up; }
    else pose.rotate += up * 8 * Math.sin(t * Math.PI * 4);
  } },
  { id: 'shake', label: 'Shake', seconds: 1, apply: ({ p, t }, pose) => {
    const k = Math.sin(clamp(p) * Math.PI);
    pose.dx += 12 * k * Math.sin(t * Math.PI * 18);
    pose.armL += 14 * k; pose.armR -= 14 * k;
  } },
  { id: 'popIn', label: 'Pop in', seconds: 0.5, apply: ({ p }, pose) => {
    const q = clamp(p) - 1;
    const s = Math.max(0.01, 1 + 2.7 * q * q * q + 1.7 * q * q); // small overshoot
    pose.sx *= s; pose.sy *= s;
  } },
  { id: 'breathe', label: 'Breathe', seconds: 2.4, apply: ({ t }, pose) => {
    pose.sy *= 1 + 0.015 * Math.sin((t * Math.PI * 2) / 2.4);
  } },
  { id: 'face', label: 'New face', seconds: 0.5, apply: () => { /* only the face of the action changes */ } },
  { id: 'hide', label: 'Leave', seconds: 0.4, apply: ({ p }, pose) => {
    const s = Math.max(0.01, 1 - ease(clamp(p)));
    pose.sx *= s; pose.sy *= s;
  } },
];

export const motionById = (id: string) => MOTIONS.find((m) => m.id === id);
