// Checks a project file before the engine uses it. Important for hand edits, and later for AI output.
import { EFFECTS, actionsOf } from './actions';
import { CAMERA, cameraMoveById } from './camera';
import type { Library, Project } from './types';

const GO = ['to', 'inLeft', 'inRight', 'appear', 'outLeft', 'outRight', 'vanish'];

export function validateProject(input: unknown, lib: Library): string[] {
  const errors: string[] = [];
  const p = input as Project;
  if (!p || p.version !== 2) return ['Not a project file (version must be 2).'];
  if (!Array.isArray(p.scenes) || !p.scenes.length) return ['A project needs at least one scene.'];
  if (!(p.fps > 0 && p.fps <= 60)) errors.push('fps must be between 1 and 60.');
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  p.scenes.forEach((s, i) => {
    const where = `Scene ${i + 1}`;
    if (!s || !Array.isArray(s.objects) || !Array.isArray(s.lines) || !Array.isArray(s.actions)) {
      errors.push(`${where}: needs "objects", "lines" and "actions" lists.`);
      return;
    }
    if (!lib.backgrounds[s.background]) errors.push(`${where}: unknown background "${s.background}".`);
    const ids = new Set<string>();
    for (const o of s.objects) {
      if (ids.has(o.id)) errors.push(`${where}: two objects are called "${o.id}".`);
      ids.add(o.id);
      if (o.id === CAMERA) errors.push(`${where}: an object cannot be called "camera".`);
      if (!lib.assets[o.asset]) errors.push(`${where}: unknown character or prop "${o.asset}".`);
      if (!num(o.x) || !num(o.y) || !num(o.size)) errors.push(`${where}: "${o.id}" needs numbers for x, y and size.`);
    }
    const lines = new Set(s.lines.map((l) => l.id));
    for (const l of s.lines) if (typeof l.text !== 'string') errors.push(`${where}: a line has no text.`);
    for (const a of s.actions) {
      const camera = a.target === CAMERA;
      if (!camera && !ids.has(a.target)) errors.push(`${where}: action for missing object "${a.target}".`);
      if (camera && a.focus !== undefined && !ids.has(a.focus)) errors.push(`${where}: the camera looks at missing object "${a.focus}".`);
      if (camera && a.zoom !== undefined && !(num(a.zoom) && a.zoom >= 1 && a.zoom <= 4)) errors.push(`${where}: camera zoom must be between 1 and 4.`);
      if (camera ? !cameraMoveById(a.motion) : typeof a.motion !== 'string' || !a.motion || !!cameraMoveById(a.motion)) errors.push(`${where}: unknown motion "${a.motion}".`);
      if (a.go !== undefined && !GO.includes(a.go)) errors.push(`${where}: "${a.go}" is not a way to go.`);
      if (a.go === 'to' && !(num(a.toX) && num(a.toY))) errors.push(`${where}: action "${a.motion}" needs numbers for toX and toY.`);
      if (a.effect !== undefined && a.effect !== 'none' && !EFFECTS.some((e) => e.id === a.effect)) errors.push(`${where}: unknown effect "${a.effect}".`);
      if (a.line && !lines.has(a.line)) errors.push(`${where}: action points to missing line "${a.line}".`);
      if (!num(a.at) || !num(a.seconds)) errors.push(`${where}: action "${a.motion}" needs numbers for at and seconds.`);
    }
  });
  return errors;
}

/** Actions that have no picture (any more). The character stands meanwhile. The project still opens. */
export function missingPictures(p: Project, lib: Library): { scene: string; action: string; who: string; motion: string }[] {
  return p.scenes.flatMap((s) => s.actions.flatMap((a) => {
    const def = lib.assets[s.objects.find((o) => o.id === a.target)?.asset ?? ''];
    return def && !actionsOf(def).has(a.motion) ? [{ scene: s.name, action: a.id, who: def.name, motion: a.motion }] : [];
  }));
}
