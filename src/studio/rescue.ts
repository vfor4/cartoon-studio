// A saved project that cannot be opened is put aside here, so that autosave never replaces it.
import { validateProject, type Library, type Project } from '../engine';
import { upgradeProject } from './upgrade';

const KEPT = 'cartoon-studio:kept';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Reads the saved text. `problems` is filled when there is a project that cannot be used. */
export function openSaved(raw: string | null, lib: Library): { project: Project | null; problems: string[] } {
  if (!raw || raw === 'null') return { project: null, problems: [] };
  try {
    const project = upgradeProject(JSON.parse(raw), lib);
    const problems = validateProject(project, lib);
    return { project: problems.length ? null : project, problems };
  } catch {
    return { project: null, problems: ['The saved project is damaged.'] };
  }
}

export function keptProjects(store: Store): string[] {
  try {
    const list = JSON.parse(store.getItem(KEPT) ?? '[]');
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
  } catch { return []; }
}

/** Returns false when the browser has no room for it. */
export function keepProject(raw: string, store: Store): boolean {
  const list = keptProjects(store);
  if (list.includes(raw)) return true;
  try { store.setItem(KEPT, JSON.stringify([...list, raw])); return true; } catch { return false; }
}

export function forgetProject(raw: string, store: Store) {
  const list = keptProjects(store).filter((x) => x !== raw);
  try { list.length ? store.setItem(KEPT, JSON.stringify(list)) : store.removeItem(KEPT); } catch { /* storage is off */ }
}
