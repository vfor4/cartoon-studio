import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadLibrary } from '../src/engine';
import { forgetProject, keepProject, keptProjects, openSaved } from '../src/studio/rescue';

const lib = await loadLibrary('public/library', async (p) => JSON.parse(readFileSync(p, 'utf8')));
const demo = readFileSync('public/projects/demo.json', 'utf8');
const broken = demo.replace('"asset": "ti"', '"asset": "gone"');

function fakeStorage(full = false) {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { if (full) throw new Error('full'); data.set(k, v); },
    removeItem: (k: string) => void data.delete(k),
  };
}

describe('saved project', () => {
  it('opens a good one, also from before the whole pictures', () => {
    expect(openSaved(demo, lib).project?.version).toBe(2);
    expect(openSaved(readFileSync('tests/data/old-project.json', 'utf8'), lib)).toMatchObject({ project: { version: 2 }, problems: [] });
  });

  it('says nothing when there is none', () => expect(openSaved(null, lib)).toEqual({ project: null, problems: [] }));

  it('reports a bad one instead of dropping it', () => {
    expect(broken).not.toBe(demo);
    for (const raw of [broken, '{"version":1', '{"version":1,"fps":30,"scenes":[null]}', '{"version":2,"fps":30,"scenes":[null]}']) {
      const r = openSaved(raw, lib);
      expect(r.project).toBeNull();
      expect(r.problems.length).toBeGreaterThan(0);
    }
  });

  it('keeps each bad project once until it is deleted', () => {
    const s = fakeStorage();
    expect(keepProject(broken, s) && keepProject(broken, s) && keepProject('x', s)).toBe(true);
    expect(keptProjects(s)).toEqual([broken, 'x']);
    forgetProject(broken, s);
    expect(keptProjects(s)).toEqual(['x']);
    forgetProject('x', s);
    expect(keptProjects(s)).toEqual([]);
  });

  it('tells when the browser is full', () => expect(keepProject(broken, fakeStorage(true))).toBe(false));
});
