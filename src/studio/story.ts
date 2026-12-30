// Turns a written story into scenes and lines, and back. It keeps the voices, motions and
// places you already chose: only the lines you changed in the text change in the project.
import { CAMERA, STAGE_W, buildTimeline, type Action, type Go, type Library, type Line, type Project, type Scene } from '../engine';
import { defaultSeconds, newObject, queueOf, sceneOf, setCameraMove, setQueue, stateAt, walkPicture } from './editing';
import { newId } from './files';

/** `asset` is "narrator" or a character. `object` is set only for a second copy of it in a scene. */
export interface Speaker { asset: string; object?: string }
export interface StoryScene { name: string; lines: { who: Speaker; text: string }[] }
export interface ParsedStory {
  scenes: StoryScene[];
  /** Names before a colon that are not a character. The user says who they are. */
  unknown: string[];
}

/** For comparing: no accents, no capitals, single spaces. */
export const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().trim().replace(/\s+/g, ' ');
const oneLine = (s: string) => s.trim().replace(/\s+/g, ' ');

export const NARRATOR = 'Người kể';
const NARRATORS = ['narrator', 'nguoi ke', 'nguoi ke chuyen', 'nguoi dan chuyen', 'loi ke', 'loi dan', 'ke chuyen'];

/** The name of a character in the text. Two characters with the same name also show their id. */
export function assetLabel(lib: Library, id: string): string {
  const name = lib.assets[id]?.name ?? id;
  const same = Object.values(lib.assets).filter((a) => plain(a.name) === plain(name)).length;
  return same > 1 ? `${name} (${id})` : name;
}

export function whoLabel(lib: Library, scene: Scene, who: string): string {
  const object = scene.objects.find((o) => o.id === who);
  if (!object) return who === 'narrator' ? NARRATOR : assetLabel(lib, who);
  const first = scene.objects.find((o) => o.asset === object.asset)!;
  return assetLabel(lib, object.asset) + (first.id === who ? '' : ` (${who})`);
}

export const storyText = (p: Project, lib: Library) => p.scenes.map((s) => [`# ${oneLine(s.name)}`,
  ...s.lines.filter((l) => oneLine(l.text)).map((l) => `${whoLabel(lib, s, l.who)}: ${oneLine(l.text)}`)].join('\n')).join('\n\n');

function findSpeaker(name: string, lib: Library): Speaker | null {
  const key = plain(name);
  if (NARRATORS.includes(key)) return { asset: 'narrator' };
  const ids = Object.keys(lib.assets);
  const asset = ids.find((id) => plain(assetLabel(lib, id)) === key) ?? ids.find((id) => id === key);
  if (asset) return { asset };
  const copy = /^(.+) \(([^()]+)\)$/.exec(name.trim());
  const of = copy && findSpeaker(copy[1], lib);
  return of && of.asset !== 'narrator' && !of.object ? { asset: of.asset, object: copy[2] } : null;
}

/**
 * One row = one line. "Name: words" is speech, no name means the narrator.
 * "# Kitchen", "Scene 2: Yard" or "Cảnh 2: Sân" starts a scene.
 * `choices` says who an unknown name is: "narrator", a character, or "text" (it is not a name).
 */
export function parseStory(text: string, lib: Library, choices: Record<string, string> = {}): ParsedStory {
  const scenes: StoryScene[] = [];
  const unknown = new Map<string, string>();
  const add = (who: Speaker, words: string) => {
    if (!oneLine(words)) return;
    if (!scenes.length) scenes.push({ name: 'Scene 1', lines: [] });
    scenes[scenes.length - 1].lines.push({ who, text: oneLine(words) });
  };
  for (const raw of text.normalize('NFC').split(/\r?\n/)) {
    const row = raw.trim().replace(/^[-–—•*]\s+/, '');
    const heading = /^#+\s*(.*)$/.exec(row) ?? /^(?:cảnh|scene)\s+\d+\s*(?:$|[:.–-]\s*(.*)$)/i.exec(row);
    if (heading) { scenes.push({ name: oneLine(heading[1] ?? '') || `Scene ${scenes.length + 1}`, lines: [] }); continue; }
    const named = /^([^:：]{1,40})[:：](.*)$/.exec(row);
    const isTime = named && /\d$/.test(named[1]) && /^\d/.test(named[2]);
    if (!named || isTime || named[2].startsWith('//')) { add({ asset: 'narrator' }, row); continue; }
    const name = oneLine(named[1]);
    const speaker = findSpeaker(name, lib);
    const choice = choices[plain(name)];
    if (speaker) add(speaker, named[2]);
    else if (choice && choice !== 'text' && (choice === 'narrator' || lib.assets[choice])) add({ asset: choice }, named[2]);
    else {
      if (choice !== 'text' && name.split(' ').length <= 4) unknown.set(plain(name), name);
      add({ asset: 'narrator' }, row);
    }
  }
  return { scenes, unknown: [...unknown.values()] };
}

/** Gives every sentence its own row, and repeats the name of the speaker. */
export function splitSentences(text: string, lib: Library): string {
  return text.split(/\r?\n/).map((row) => {
    if (/^\s*#/.test(row)) return row;
    const named = /^([^:：]{1,40}[:：])\s*(.*)$/.exec(row);
    const name = named && findSpeaker(named[1].slice(0, -1), lib) ? named[1] : '';
    return (name ? named![2] : row).replace(/([.!?…]+["”’')]*)\s+(?=["“‘'(]?\p{Lu})/gu, '$1\n')
      .split('\n').map((s) => (name ? `${name} ${s}` : s)).join('\n');
  }).join('\n');
}

export interface BuildReport { scenes: number; lines: number; removedLines: number; removedScenes: number; checkVoice: string[] }

const words = (s: string) => plain(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
function likeness(a: string, b: string): number {
  const x = words(a), y = words(b);
  const left = [...y];
  let same = 0;
  for (const w of x) { const i = left.indexOf(w); if (i >= 0) { left.splice(i, 1); same++; } }
  return same / Math.max(1, x.length, y.length);
}

interface Found { from: Scene; line: Line; edited: boolean }

export function buildStory(old: Project, story: StoryScene[], lib: Library): { project: Project; report: BuildReport } {
  const project = structuredClone(old);
  const olds = project.scenes;
  const assetOf = (s: Scene, who: string) => (who === 'narrator' ? who : s.objects.find((o) => o.id === who)?.asset ?? who);
  const objectOf = (s: Scene, who: Speaker) => who.object ?? s.objects.find((o) => o.asset === who.asset)?.id ?? who.asset;
  const sameWords = (l: Line, text: string) => oneLine(l.text).normalize('NFC') === text;

  // Which old scene is each new scene? The one with the same lines, or else the same name.
  const pairs = story.flatMap((s, i) => olds.map((o, k) => ({ i, k,
    score: 10 * s.lines.filter((n) => o.lines.some((l) => sameWords(l, n.text) && assetOf(o, l.who) === n.who.asset)).length
      + (plain(s.name) === plain(o.name) ? 5 : 0) })))
    .filter((p) => p.score > 0).sort((a, b) => b.score - a.score || Math.abs(a.i - a.k) - Math.abs(b.i - b.k));
  const oldFor = new Map<number, Scene>();
  for (const { i, k } of pairs) if (!oldFor.has(i) && ![...oldFor.values()].includes(olds[k])) oldFor.set(i, olds[k]);

  // Which old line is each new line? Same words in the same scene, same words anywhere, then a changed line.
  const used = new Set<Line>();
  const found = story.map((s) => s.lines.map((): Found | null => null));
  const take = (i: number, j: number, from: Scene, line: Line | undefined, edited = false) => {
    if (line) { used.add(line); found[i][j] = { from, line, edited }; }
  };
  const each = (fn: (n: StoryScene['lines'][number], i: number, j: number) => void) =>
    story.forEach((s, i) => s.lines.forEach((n, j) => { if (!found[i][j]) fn(n, i, j); }));
  each((n, i, j) => {
    const o = oldFor.get(i);
    if (o) take(i, j, o, o.lines.find((l) => !used.has(l) && sameWords(l, n.text) && l.who === objectOf(o, n.who)));
  });
  each((n, i, j) => {
    for (const o of olds) if (!found[i][j]) take(i, j, o, o.lines.find((l) => !used.has(l) && sameWords(l, n.text) && assetOf(o, l.who) === n.who.asset));
  });
  each((n, i, j) => {
    const o = oldFor.get(i);
    if (!o) return;
    const free = o.lines.filter((l) => !used.has(l) && l.who === objectOf(o, n.who))
      .map((l) => ({ l, like: likeness(l.text, n.text) })).sort((a, b) => b.like - a.like);
    const inPlace = o.lines.length === story[i].lines.length ? free.find((f) => f.l === o.lines[j]) : undefined;
    take(i, j, o, free[0]?.like >= 0.4 ? free[0].l : inPlace?.l, true);
  });

  const report: BuildReport = { scenes: story.length, lines: 0, removedLines: 0, removedScenes: olds.length - oldFor.size, checkVoice: [] };
  let background = Object.keys(lib.backgrounds)[0];
  project.scenes = story.map((s, i) => {
    const o = oldFor.get(i);
    const title = ` ${plain(s.name)} `;
    const named = Object.values(lib.backgrounds).find((b) => title.includes(` ${plain(b.name)} `) || title.includes(` ${b.id} `));
    background = o?.background ?? named?.id ?? background;
    const scene: Scene = { id: o?.id ?? newId('s'), name: o && oneLine(o.name) === s.name ? o.name : s.name, background,
      objects: structuredClone(o?.objects ?? []), lines: [], actions: structuredClone(o?.actions.filter((a) => !a.line) ?? []) };
    const objectFor = (asset: string) => scene.objects.find((x) => x.asset === asset)?.id ?? putOnStage(scene, lib, asset);

    s.lines.forEach((n, j) => {
      const f = found[i][j];
      const who = n.who.asset === 'narrator' ? 'narrator'
        : scene.objects.some((x) => x.id === n.who.object) ? n.who.object! : objectFor(n.who.asset);
      const line: Line = f ? { ...f.line, who, text: f.edited ? n.text : f.line.text } : { id: newId('l'), who, text: n.text };
      if (scene.lines.some((l) => l.id === line.id)) line.id = newId('l');
      scene.lines.push(line);
      if (f?.edited && line.audio) report.checkVoice.push(n.text);
      for (const a of f ? f.from.actions.filter((x) => x.line === f.line.id) : []) {
        const copy: Action = { ...a, line: line.id };
        if (f!.from !== o) { // moved here from another scene
          if (a.target !== CAMERA) copy.target = objectFor(assetOf(f!.from, a.target));
          if (a.focus) copy.focus = objectFor(assetOf(f!.from, a.focus));
        }
        if (scene.actions.some((x) => x.id === copy.id)) copy.id = newId('a');
        scene.actions.push(copy);
      }
    });
    report.lines += scene.lines.length;
    return scene;
  });
  report.removedLines = olds.reduce((n, s) => n + s.lines.filter((l) => !used.has(l) && oneLine(l.text)).length, 0);
  return { project, report };
}

// ---- the shot list: what happens on a line ----

/** Puts something in a free place. Returns its id in the scene. */
export function putOnStage(scene: Scene, lib: Library, asset: string): string {
  const def = lib.assets[asset];
  const stands = def?.role === 'character';
  const gap = (x: number) => Math.min(...scene.objects.map((o) => Math.abs(o.x - x)), STAGE_W);
  const places = [700, 1250, 300, 1650, 960];
  const x = places.find((p) => gap(p) >= 350) ?? [...places].sort((a, b) => gap(b) - gap(a))[0];
  return newObject(scene, asset, x, stands ? 1000 : 900);
}

export const PLACES: [string, number][] = [['to the left side', 400], ['to the middle', 960], ['to the right side', 1520]];

const timedScene = (p: Project, scene: Scene) => buildTimeline({ ...p, scenes: [scene] }).scenes[0];

/** What it does. The rest of the action stays. */
export function setMotion(p: Project, sceneId: string, actionId: string, motion: string) {
  const a = sceneOf(p, sceneId).actions.find((x) => x.id === actionId)!;
  a.motion = motion;
  delete a.stay; delete a.effect;
  a.seconds = defaultSeconds(a);
}

/** Where it goes: nowhere (''), in, out, or to a place on the stage. */
export function setGo(p: Project, lib: Library, sceneId: string, actionId: string, go: Go | '', toX?: number) {
  const scene = sceneOf(p, sceneId), a = scene.actions.find((x) => x.id === actionId)!;
  const object = scene.objects.find((o) => o.id === a.target)!;
  const ts = timedScene(p, scene), queue = queueOf(ts, a.target), index = queue.findIndex((x) => x.id === a.id);
  const now = stateAt(ts, lib, a.target, index, queue[index].start);
  delete a.go; delete a.toX; delete a.toY; delete a.look;
  if (go) {
    a.go = go;
    if (go !== 'appear' && go !== 'vanish' && a.motion === 'stand') a.motion = walkPicture(lib, object.asset);
    if (go === 'to') { a.toX = toX ?? (now.x > STAGE_W / 2 ? 400 : 1520); a.toY = now.y; }
  } else if (a.motion === 'walk' || a.motion === 'run') a.motion = 'stand';
  a.seconds = defaultSeconds(a);
}

/** `what` is an object that is in the scene, or an asset that should come in. */
export function addShot(p: Project, lib: Library, sceneId: string, line: string | undefined, what: { object: string } | { asset: string }) {
  const scene = sceneOf(p, sceneId);
  if ('object' in what && what.object === CAMERA) {
    const at = scene.actions.filter((a) => a.line === line && a.target === CAMERA).reduce((m, a) => Math.max(m, a.at + a.seconds), 0);
    const move: Action = { id: newId('a'), target: CAMERA, motion: 'camZoom', seconds: 1, at: Math.round(at * 100) / 100, ...(line ? { line } : {}) };
    setCameraMove(move, scene, 'camZoom');
    scene.actions.push(move);
    return;
  }
  const isNew = 'asset' in what;
  const target = isNew ? putOnStage(scene, lib, what.asset) : what.object;
  const def = lib.assets[scene.objects.find((o) => o.id === target)!.asset];
  // after what it already does on this line
  const ts = timedScene(p, scene), queue = queueOf(ts, target);
  const from = ts.lines.find((l) => l.id === line)?.start ?? 0;
  const last = queue.filter((a) => a.line === line).pop();
  const index = last ? queue.indexOf(last) + 1 : queue.filter((a) => a.start < from).length;
  const id = newId('a');
  scene.actions.push({ id, target, motion: 'stand', at: 0, seconds: 1, ...(isNew ? {} : { effect: 'hop' }) });
  const list = queue.map(({ id, start }) => ({ id, start }));
  list.splice(index, 0, { id, start: last ? last.start + last.seconds : from });
  setQueue(scene, ts, target, list);
  // it belongs to this line, also when it has to wait
  const added = scene.actions.find((a) => a.id === id)!;
  if (line && added.line !== line) { added.at = Math.round((ts.lines.find((l) => l.id === added.line)!.start + added.at - from) * 100) / 100; added.line = line; }
  if (isNew) setGo(p, lib, sceneId, id, def.role === 'character' ? 'inLeft' : 'appear');
}
