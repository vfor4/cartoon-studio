// Checks a project file before the engine uses it. Important for hand edits, and later for AI output.
import { motionById } from './motions';
import type { Library, Project } from './types';

export function validateProject(input: unknown, lib: Library): string[] {
  const errors: string[] = [];
  const p = input as Project;
  if (!p || p.version !== 1) return ['Not a project file (version must be 1).'];
  if (!Array.isArray(p.scenes) || !p.scenes.length) return ['A project needs at least one scene.'];
  if (!(p.fps > 0 && p.fps <= 60)) errors.push('fps must be between 1 and 60.');
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  p.scenes.forEach((s, i) => {
    const where = `Scene ${i + 1}`;
    if (!Array.isArray(s.objects) || !Array.isArray(s.lines) || !Array.isArray(s.actions)) {
      errors.push(`${where}: needs "objects", "lines" and "actions" lists.`);
      return;
    }
    if (!lib.backgrounds[s.background]) errors.push(`${where}: unknown background "${s.background}".`);
    const ids = new Set<string>();
    for (const o of s.objects) {
      if (ids.has(o.id)) errors.push(`${where}: two objects are called "${o.id}".`);
      ids.add(o.id);
      const def = lib.assets[o.asset];
      if (!def) errors.push(`${where}: unknown character or prop "${o.asset}".`);
      else if (def.type === 'puppet' && !def.faces.includes(o.face)) errors.push(`${where}: "${o.id}" has no face "${o.face}".`);
      if (!num(o.x) || !num(o.y) || !num(o.size)) errors.push(`${where}: "${o.id}" needs numbers for x, y and size.`);
    }
    const lines = new Set(s.lines.map((l) => l.id));
    for (const l of s.lines) if (typeof l.text !== 'string') errors.push(`${where}: a line has no text.`);
    for (const a of s.actions) {
      if (!ids.has(a.target)) errors.push(`${where}: action for missing object "${a.target}".`);
      if (!motionById(a.motion)) errors.push(`${where}: unknown motion "${a.motion}".`);
      if (a.line && !lines.has(a.line)) errors.push(`${where}: action points to missing line "${a.line}".`);
      if (!num(a.at) || !num(a.seconds)) errors.push(`${where}: action "${a.motion}" needs numbers for at and seconds.`);
    }
  });
  return errors;
}
