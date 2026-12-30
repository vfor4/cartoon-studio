import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildTimeline, evaluate, loadLibrary, validateProject, type Library, type Project } from '../src/engine';
import { AnswerError, promptForAI, readAnswer } from '../src/studio/director';
import { emptyProject } from '../src/studio/editing';

const read = (p: string) => readFileSync(p, 'utf8');
const base = await loadLibrary('public/library', async (p) => JSON.parse(read(p)));
const { ti } = base.assets, { angry: _, ...noAngry } = ti.pictures;
const lib: Library = { ...base, assets: { ...base.assets, phuoc: { ...ti, id: 'phuoc', name: 'Phước', pictures: noAngry }, duy: { ...ti, id: 'duy', name: 'Duy' } } };
const story = read('docs/stories/one-line.txt'), answer = read('docs/stories/one-line.answer.json');
const empty = () => emptyProject('kitchen');
const use = (text: string, plan: unknown, old: Project = empty(), choices = {}) => readAnswer(old, lib, text, choices, typeof plan === 'string' ? plan : JSON.stringify(plan));
const one = (lines: unknown[], more = {}) => ({ scenes: [{ name: 'A', background: 'office', lines, ...more }] });
const texts = (p: Project) => p.scenes.flatMap((s) => s.lines.map((l) => l.text));

describe('the question for the AI', () => {
  it('has the story and only what exists', () => {
    const q = promptForAI(story, lib);
    expect(q).toContain('Hồi chiều em rút sợi dây này');
    expect(q).toMatch(/- ti = Tí\. Motions: stand, talk, walk,.*angry/);
    expect(q).toMatch(/- phuoc = Phước\. Motions: (?!.*angry)/);
    expect(q).toContain('- bread = Bread');
    expect(q).toContain('- office-night = Office at night');
  });
  it('says who an unknown name is', () => {
    expect(promptForAI('Lan: Chào!', lib, { lan: 'duy' })).toContain('- duy = Duy, called "Lan" in the story.');
  });
});

describe('the answer', () => {
  it('makes a whole video of the office story', () => {
    const { project, notes } = use(story, answer);
    expect(validateProject(project, lib)).toEqual([]);
    expect(project.title).toBe('Một dòng thôi mà');
    expect(project.scenes.map((s) => [s.background, s.lines.length])).toEqual([['office', 7], ['office-night', 6]]);
    expect(texts(project)).toEqual(story.split('\n').filter((r) => r && !r.startsWith('#')).map((r) => r.replace(/^[^:]+: /, '')));
    expect(notes).toEqual(['Phước has no picture for "angry" and stands there. Add the picture in Materials, or choose something else.',
      'The AI would like to have: a cable for Tí to hold; a phone']);
  });

  it('puts everybody in a place of their own, looking at the others', () => {
    const { project } = use(story, answer), timeline = buildTimeline(project);
    for (const ts of timeline.scenes) for (const line of ts.lines) {
      const on = evaluate(project, timeline, lib, ts.start + line.start + line.duration - 0.05).objects.filter((o) => o.visible && o.pose.rotate < 40);
      for (const a of on) for (const b of on) if (a !== b) expect(Math.abs(a.x - b.x), `${line.text}: ${a.id} ${b.id}`).toBeGreaterThan(200);
    }
    const first = evaluate(project, timeline, lib, 0).objects;
    expect(first.filter((o) => o.visible).map((o) => [o.id, o.x, o.flip])).toEqual([['phuoc', 1520, true]]);
    expect(evaluate(project, timeline, lib, timeline.scenes[1].start).objects.filter((o) => o.visible).map((o) => o.id).sort()).toEqual(['duy', 'phuoc']);
  });

  it('can be read with words, a code block or a comma too many around it', () => {
    const plan = JSON.stringify(one([{ who: 'Tí', text: 'Chào!' }]));
    for (const a of ['Here it is:\n```json\n' + plan + '\n```\nHave fun!', plan.replace(']', ',]')]) expect(texts(use('Tí: Chào!', a).project)).toEqual(['Chào!']);
  });

  it('explains an answer that cannot be used, and leaves the project alone', () => {
    const old = empty();
    expect(() => use('Tí: Chào!', 'Sure!', old)).toThrow(/no plan/);
    expect(() => use(story, answer.slice(0, 900), old)).toThrow(/not complete/);
    expect(() => use('Tí: Chào!', promptForAI('Tí: Chào!', lib), old)).toThrow(/question for the AI/);
    expect(() => use('Tí: Chào!', { scenes: [] }, old)).toThrow(AnswerError);
    for (const odd of [{ scenes: 5 }, { scenes: [null, { lines: [3, null, { text: 4 }] }] }]) expect(() => use('Tí: Chào!', odd, old)).toThrow(AnswerError);
    expect(old).toEqual(empty());
  });

  it('keeps the words of the story', () => {
    const { project, notes } = use('Tí: Bánh mì của tui đâu rồi?\nDuy: Tui không biết.\nTrời mưa to quá.', one([
      { who: 'duy', text: 'Bánh mì của tôi đâu rồi?' }, { who: 'duy', text: 'tui không biết' }, { who: 'ti', text: 'Hết phim.' }]));
    expect(texts(project)).toEqual(['Bánh mì của tui đâu rồi?', 'Tui không biết.', 'Hết phim.']);
    expect(project.scenes[0].lines.map((l) => l.who)).toEqual(['ti', 'duy', 'ti']);
    expect(notes.join('\n')).toMatch(/put back: "Bánh mì của tui[\s\S]*Check these lines.*"Hết phim\."[\s\S]*left out.*"Trời mưa to quá\."/);
  });

  it('takes a story in normal text apart', () => {
    const { project, notes } = use('Sáng nay trời đẹp. Tí nói: "Đi thôi!" rồi chạy.', one([
      { who: 'narrator', text: 'Sáng nay trời đẹp.' }, { who: 'ti', text: 'Đi thôi!' }]));
    expect(project.scenes[0].lines.map((l) => [l.who, l.text])).toEqual([['narrator', 'Sáng nay trời đẹp.'], ['ti', 'Đi thôi!']]);
    expect(notes).toEqual([]);
  });

  it('leaves out what does not exist and says so', () => {
    const { project, notes } = use('Tí: Chào!\nHết.', one([
      { who: 'ti', text: 'Chào!', actions: [{ who: 'robot', motion: 'fly' }, { who: 'ti', motion: 'dance' }, { who: 'bread', go: 'appear', place: 'ti' }, null], camera: 'spin' },
      { who: 'Lan', text: 'Hết.', actions: 'none', camera: { move: 'zoom', on: 'nobody' } }], { background: 'moon' }));
    expect(validateProject(project, lib)).toEqual([]);
    const s = project.scenes[0], at = (id: string) => s.objects.find((o) => o.id === id)!.x;
    expect(s.objects.map((o) => o.id).sort()).toEqual(['bread', 'ti']);
    expect(Math.abs(at('bread') - at('ti'))).toBe(230);
    expect(notes.join('\n')).toMatch(/"Lan" is not one[\s\S]*no background "moon"[\s\S]*"robot"[\s\S]*"dance"[\s\S]*"nobody"/);
  });

  it('keeps voices when the story is planned again', () => {
    const old = use(story, answer).project, voice = { src: 'idb:v', name: 'v.wav', seconds: 3.5 };
    old.scenes[1].lines[2].audio = voice;
    const again = use(story, answer, old).project;
    expect(again.scenes[1].lines[2].audio).toEqual(voice);
    expect(again.scenes.map((s) => s.actions.length)).toEqual(old.scenes.map((s) => s.actions.length));
  });
});
