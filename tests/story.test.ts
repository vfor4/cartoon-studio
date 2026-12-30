import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildTimeline, evaluate, loadLibrary, validateProject, type Project } from '../src/engine';
import { addShot, buildStory, parseStory, setGo, setMotion, splitSentences, storyText } from '../src/studio/story';

const lib = await loadLibrary('public/library', async (p) => JSON.parse(readFileSync(p, 'utf8')));
const demo = (): Project => JSON.parse(readFileSync('public/projects/demo.json', 'utf8'));
const build = (p: Project, text: string, choices = {}) => buildStory(p, parseStory(text, lib, choices).scenes, lib);
const who = (text: string, choices = {}) => parseStory(text, lib, choices).scenes.flatMap((s) => s.lines.map((l) => [l.who.asset, l.text]));

describe('reading a story', () => {
  it('knows the narrator and the characters', () => {
    expect(who('Người kể: Sáng nay.\nTí: Thơm quá!\nti: Ừ\nMướp：Meo\nTrời đẹp.\n- Narrator: Hết.')).toEqual([
      ['narrator', 'Sáng nay.'], ['ti', 'Thơm quá!'], ['ti', 'Ừ'], ['muop', 'Meo'], ['narrator', 'Trời đẹp.'], ['narrator', 'Hết.']]);
  });

  it('starts scenes at headings', () => {
    const s = parseStory('# Bếp\nA\n\nCảnh 2: Sân\nB\nScene 3\nC\nCảnh 3 người ăn cơm.', lib).scenes;
    expect(s.map((x) => [x.name, x.lines.length])).toEqual([['Bếp', 1], ['Sân', 1], ['Scene 3', 2]]);
    expect(parseStory('A', lib).scenes[0].name).toBe('Scene 1');
    expect(parseStory(' \n\n', lib).scenes).toEqual([]);
  });

  it('asks about names it does not know, but not about times and long phrases', () => {
    const text = 'Lan: Chào!\nLúc 10:30 trời mưa.\nVà rồi cậu bé nói to: đi thôi!';
    expect(parseStory(text, lib).unknown).toEqual(['Lan']);
    expect(who(text, { lan: 'muop' })[0]).toEqual(['muop', 'Chào!']);
    expect(who(text, { lan: 'text' })[0]).toEqual(['narrator', 'Lan: Chào!']);
    expect(parseStory(text, lib, { lan: 'text' }).unknown).toEqual([]);
  });

  it('splits long lines into sentences and keeps the speaker', () => {
    expect(splitSentences('Tí: Thơm quá! Ăn thôi.\nTrời mưa. Ở nhà nhé... Ừ!\n# A. B', lib))
      .toBe('Tí: Thơm quá!\nTí: Ăn thôi.\nTrời mưa.\nỞ nhà nhé...\nỪ!\n# A. B');
  });
});

describe('building the timeline', () => {
  it('changes nothing when the text is the same', () => {
    const { project, report } = build(demo(), storyText(demo(), lib));
    expect(project).toEqual(demo());
    expect(report).toEqual({ scenes: 2, lines: 6, removedLines: 0, removedScenes: 0, checkVoice: [] });
  });

  it('also when there are two of one character and a line with a line break', () => {
    const p = demo();
    p.scenes[0].objects.push({ ...p.scenes[0].objects[0], id: 'ti2' });
    p.scenes[0].lines[2].who = 'ti2';
    p.scenes[0].lines[2].text = 'Một\nhai';
    p.scenes[1].lines[0].text = 'Cậu nói: # đi thôi';
    p.scenes[1].lines[0].who = 'narrator';
    expect(build(p, storyText(p, lib)).project).toEqual(p);
  });

  it('keeps voice, motions and places when lines are added, removed or changed', () => {
    const p = demo();
    p.scenes[0].lines[1].audio = { src: 'v', name: 'v.wav', seconds: 2 };
    const rows = storyText(p, lib).split('\n');
    rows[2] = 'Tí: Thơm quá đi! Ăn thôi!';          // changed
    rows.splice(2, 0, 'Trời rất đẹp.');              // added before it
    const { project, report } = build(p, rows.join('\n'));
    const [a, b] = [p.scenes[0], project.scenes[0]];
    expect(b.lines.map((l) => l.id)).toEqual([a.lines[0].id, expect.any(String), a.lines[1].id, a.lines[2].id]);
    expect(b.lines[2]).toMatchObject({ text: 'Thơm quá đi! Ăn thôi!', audio: { src: 'v' } });
    expect(report.checkVoice).toEqual(['Thơm quá đi! Ăn thôi!']);
    expect(b.objects).toEqual(a.objects);
    expect(new Set(b.actions)).toEqual(new Set(a.actions));
    expect(project.scenes[1]).toEqual(p.scenes[1]);

    const without = build(p, storyText(p, lib).split('\n').filter((_, i) => i !== 2).join('\n'));
    expect(without.report.removedLines).toBe(1);
    expect(without.project.scenes[0].actions.some((x) => x.line === a.lines[1].id)).toBe(false);
    expect(validateProject(without.project, lib)).toEqual([]);
  });

  it('takes a line with its voice and motions to another scene', () => {
    const p = demo();
    const line = p.scenes[0].lines[1];
    line.audio = { src: 'v', name: 'v.wav', seconds: 2 };
    const rows = storyText(p, lib).split('\n');
    const [moved] = rows.splice(2, 1);
    const { project, report } = build(p, [...rows, moved].join('\n'));
    const last = project.scenes[1].lines.at(-1)!;
    expect(last.audio?.src).toBe('v');
    expect(project.scenes[1].actions.filter((a) => a.line === last.id)).toHaveLength(p.scenes[0].actions.filter((a) => a.line === line.id).length);
    expect(report.removedLines).toBe(0);
    expect(validateProject(project, lib)).toEqual([]);
  });

  it('makes a second video from text only, without the old one in it', () => {
    const { project: p, report } = build(demo(), 'Scene 1: Yard\nNgày xưa có một con mèo.\nMướp: Meo!\nTí: Chào Mướp!\n# Kitchen\nTí: Ăn cơm thôi.');
    expect(report).toMatchObject({ scenes: 2, lines: 4, removedScenes: 2, removedLines: 6 });
    expect(p.scenes.map((s) => s.background)).toEqual(['yard', 'kitchen']);
    expect(p.scenes[0].objects.map((o) => o.asset)).toEqual(['muop', 'ti']);
    const [a, b] = p.scenes[0].objects;
    expect(Math.abs(a.x - b.x)).toBeGreaterThan(300);
    expect(p.scenes.flatMap((s) => s.actions)).toEqual([]);
    const s = p.scenes[0];
    addShot(p, lib, s.id, s.lines[0].id, { object: 'muop' });
    addShot(p, lib, s.id, s.lines[0].id, { object: 'muop' });
    addShot(p, lib, s.id, s.lines[1].id, { asset: 'bread' });
    expect(s.actions.map((x) => [x.effect, x.go])).toEqual([['hop', undefined], ['hop', undefined], [undefined, 'appear']]);
    expect(s.actions[1].at).toBe(s.actions[0].seconds); // one after the other
    expect(s.actions.map((x) => x.line)).toEqual([s.lines[0].id, s.lines[0].id, s.lines[1].id]);
    expect(validateProject(p, lib)).toEqual([]);
    const t = buildTimeline(p);
    for (let x = 0; x < t.duration; x += 0.5) evaluate(p, t, lib, x);
  });

  it('really moves on every walk', () => {
    const { project: p } = build(demo(), 'Tí: Một.\nTí: Hai.');
    const s = p.scenes[0];
    for (const l of s.lines) { addShot(p, lib, s.id, l.id, { object: 'ti' }); setGo(p, lib, s.id, s.actions.at(-1)!.id, 'to'); }
    expect(s.actions.map((a) => [a.motion, a.toX])).toEqual([['walk', 1520], ['walk', 400]]);
    setGo(p, lib, s.id, s.actions[0].id, '');
    expect(s.actions[0]).toMatchObject({ motion: 'stand' });
    expect(s.actions[0].toX).toBeUndefined();
    setMotion(p, s.id, s.actions[0].id, 'sit');
    expect(s.actions[0]).toMatchObject({ motion: 'sit', seconds: 1.5 });
    expect(validateProject(p, lib)).toEqual([]);
  });

  it('can change only the feeling', () => {
    const { project: p } = build(demo(), 'Tí: Ơ!');
    const s = p.scenes[0];
    addShot(p, lib, s.id, s.lines[0].id, { object: 'ti' });
    setMotion(p, s.id, s.actions[0].id, 'surprised');
    const o = evaluate(p, buildTimeline(p), lib, 1).objects[0];
    expect([o.picture, o.x]).toEqual(['surprised', 700]);
  });
});
