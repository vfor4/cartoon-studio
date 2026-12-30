// Opens projects from before the characters were whole pictures (version 1).
import { actionsOf, type Action, type Library, type Project } from '../engine';

type Old = Record<string, any>;

export function upgradeProject(input: unknown, lib: Library): Project {
  const old = input as Old;
  if (!old || old.version !== 1 || !Array.isArray(old.scenes)) return input as Project;
  const p = structuredClone(old);
  p.version = 2;
  for (const s of p.scenes) {
    if (!s || !Array.isArray(s.objects) || !Array.isArray(s.actions)) continue;
    const faces = new Map<string, string>(); // the face an object has at this moment
    const can = (id: string, action: string) => {
      const def = lib.assets[s.objects.find((o: Old) => o.id === id)?.asset];
      return !!def && actionsOf(def).has(action);
    };
    const looks = (id: string) => { const f = faces.get(id) ?? 'normal'; return f !== 'normal' && can(id, f) ? f : 'stand'; };
    for (const o of s.objects) {
      faces.set(o.id, o.face);
      if (looks(o.id) !== 'stand') o.start = looks(o.id);
      delete o.face;
    }
    s.actions = s.actions.flatMap((a: Old): Old[] => {
      if (a.target === 'camera') return [a];
      const { id, target, line, at, seconds, toX, toY } = a, object = s.objects.find((o: Old) => o.id === target);
      if (a.face) faces.set(target, a.face);
      const first = (...names: string[]) => names.find((n) => can(target, n)) ?? 'stand';
      const make = (change: Partial<Action>): Old[] => [{ id, target, motion: 'stand', ...(line ? { line } : {}), at, seconds, ...change }];
      const picture = (name: string, instead: Partial<Action> | null): Old[] => can(target, name) ? make({ motion: name }) : instead ? make(instead) : [];
      const to = { toX: toX ?? object?.x, toY: toY ?? object?.y };
      const mood = looks(target);
      const made = ((): Old[] => {
        switch (a.motion) {
          case 'walkIn': return make({ motion: first('walk'), go: (object?.x ?? 0) < 960 ? 'inLeft' : 'inRight' });
          case 'walkTo': case 'walkAway': return make({ motion: first('walk'), go: 'to', ...to });
          case 'runTo': return make({ motion: first('run', 'walk'), go: 'to', ...to });
          case 'jump': case 'cheer': case 'wave': return picture(a.motion, { motion: mood, effect: 'hop' });
          case 'sit': case 'crouch': case 'bend': return picture(a.motion, null);
          case 'pointLeft': case 'pointRight': return picture('point', null).map((x) => ({ ...x, look: a.motion === 'pointLeft' ? 'left' : 'right' }));
          case 'shake': return make({ motion: mood, effect: 'shake' });
          case 'breathe': return make({ motion: mood, effect: 'breathe' });
          case 'nod': return make({ motion: mood, effect: 'hop' });
          case 'popIn': return make({ motion: mood, go: 'appear' });
          case 'hide': return make({ motion: mood, go: 'vanish' });
          case 'fall': return make({ motion: mood, effect: 'tip' });
          case 'turnSide': return picture('side', null);
          case 'turnBack': return picture('back', null);
          case 'standUp': case 'face': return make({ motion: mood });
          default: return can(target, a.motion) ? make({}) : [];
        }
      })();
      // the new face stays after the action
      if (a.face && made.length && made[0].motion !== mood) made.push({ id: `${id}_face`, target, motion: mood, ...(line ? { line } : {}), at: at + seconds, seconds: 0.4 });
      return made;
    });
  }
  return p as unknown as Project;
}
