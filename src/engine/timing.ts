// Turns "lines and actions" into exact times. The voice sets the timing.
import { CAMERA } from './camera';
import type { Action, Line, Project, Scene } from './types';

export const LEAD = 0.3;
export const GAP = 0.35;
export const TAIL = 0.5;

export interface TimedLine extends Line { start: number; duration: number }
export interface TimedAction extends Action { start: number }
export interface TimedScene {
  scene: Scene;
  /** Start of this scene in the whole video. */
  start: number;
  duration: number;
  lines: TimedLine[];
  actions: TimedAction[];
}
export interface Timeline { scenes: TimedScene[]; duration: number }

export function lineSeconds(line: Line): number {
  if (line.audio) return line.audio.seconds;
  if (line.seconds) return line.seconds;
  const words = line.text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1.5, Math.round((words * 0.38 + 0.4) * 10) / 10);
}

export function buildTimeline(project: Project): Timeline {
  let sceneStart = 0;
  const scenes = project.scenes.map((scene) => {
    let t = LEAD;
    const lines = scene.lines.map((line) => {
      const timed = { ...line, start: t, duration: lineSeconds(line) };
      t += timed.duration + GAP;
      return timed;
    });
    const actions = scene.actions.map((a) => {
      const anchor = a.line ? lines.find((l) => l.id === a.line)?.start ?? 0 : 0;
      return { ...a, start: Math.max(0, anchor + a.at) };
    }).sort((a, b) => a.start - b.start);
    // Nobody can do two things at once: an action waits until the one before it is over.
    const free = new Map<string, number>();
    for (const a of actions) {
      if (a.target === CAMERA) continue;
      a.start = Math.max(a.start, free.get(a.target) ?? 0);
      free.set(a.target, a.start + a.seconds);
    }
    actions.sort((a, b) => a.start - b.start);
    const lastLine = lines.length ? t - GAP + TAIL : 3;
    const lastAction = actions.reduce((m, a) => Math.max(m, a.start + a.seconds), 0);
    const timed: TimedScene = { scene, start: sceneStart, duration: Math.max(lastLine, lastAction), lines, actions };
    sceneStart += timed.duration;
    return timed;
  });
  return { scenes, duration: sceneStart };
}

export function sceneAt(timeline: Timeline, time: number): TimedScene {
  return timeline.scenes.find((s) => time < s.start + s.duration) ?? timeline.scenes[timeline.scenes.length - 1];
}
