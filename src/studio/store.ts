// The open project, with undo and autosave.
import { useCallback, useEffect, useState } from 'react';
import type { Project } from '../engine';

const KEY = 'cartoon-studio:project';

export function savedText(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

/** Story text that is not built into the project yet. */
const STORY = 'cartoon-studio:story';
export function useDraft() {
  const [draft, set] = useState<string | null>(() => { try { return localStorage.getItem(STORY); } catch { return null; } });
  const setDraft = useCallback((text: string | null) => {
    set(text);
    try { text === null ? localStorage.removeItem(STORY) : localStorage.setItem(STORY, text); } catch { /* storage is off */ }
  }, []);
  return [draft, setDraft] as const;
}

interface History { past: Project[]; now: Project; future: Project[] }

export function useProject(initial: Project) {
  const [h, setH] = useState<History>({ past: [], now: initial, future: [] });

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(h.now)); } catch { /* storage is off */ }
  }, [h.now]);

  /** `record: false` is for the small steps of a drag, after one `checkpoint()`. */
  const change = useCallback((edit: (draft: Project) => void, record = true) => {
    setH((old) => {
      const now = structuredClone(old.now);
      edit(now);
      return { past: record ? [...old.past.slice(-60), old.now] : old.past, now, future: [] };
    });
  }, []);
  const checkpoint = useCallback(() => setH((o) => ({ ...o, past: [...o.past.slice(-60), o.now] })), []);
  const undo = useCallback(() => setH((o) => o.past.length
    ? { past: o.past.slice(0, -1), now: o.past[o.past.length - 1], future: [o.now, ...o.future] } : o), []);
  const redo = useCallback(() => setH((o) => o.future.length
    ? { past: [...o.past, o.now], now: o.future[0], future: o.future.slice(1) } : o), []);
  const replace = useCallback((p: Project) => setH((o) => ({ past: [...o.past, o.now], now: p, future: [] })), []);

  return { project: h.now, change, checkpoint, undo, redo, replace, canUndo: h.past.length > 0, canRedo: h.future.length > 0 };
}
export type Store = ReturnType<typeof useProject>;
