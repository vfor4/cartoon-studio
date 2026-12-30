// "Copy for AI" and "Use the answer". The user's own AI chat is the director: it gets the story and
// the list of what exists, and answers with a simple plan. This file writes the question and turns the
// answer into scenes. The AI gives no positions and no times, and the words of the story always win.
import { CAMERA, EFFECTS, STAGE_W, actionsOf, comesIn, validateProject, type Action, type AssetDef, type Go, type Library, type Project, type Scene } from '../engine';
import { defaultSeconds, setCameraMove, walkPicture } from './editing';
import { newId } from './files';
import { PLACES, assetLabel, buildStory, parseStory, plain, putOnStage, type Speaker, type StoryScene } from './story';

const FIRST_LINE = 'You are the director of a short 2D cartoon.';
const GOES: Go[] = ['to', 'inLeft', 'inRight', 'appear', 'outLeft', 'outRight', 'vanish'];
const PLACE: Record<string, number> = { left: PLACES[0][1], middle: PLACES[1][1], right: PLACES[2][1] };
const CAMERA_WORDS: Record<string, string> = { zoom: 'camZoom', full: 'camFull', panleft: 'camPanLeft', panright: 'camPanRight', shake: 'camShake' };

// ---- the question ----

/** `choices` says who an unknown name in the story is, like in parseStory(). */
export function promptForAI(text: string, lib: Library, choices: Record<string, string> = {}): string {
  const all = Object.values(lib.assets);
  const alsoCalled = (id: string) => parseStory(text, lib).unknown.filter((n) => choices[plain(n)] === id);
  const names = (id: string) => (alsoCalled(id).length ? `, called ${alsoCalled(id).map((n) => `"${n}"`).join(' and ')} in the story` : '');
  const list = (rows: string[]) => (rows.length ? rows.join('\n') : '- (none)');
  return `${FIRST_LINE} Turn my story into a plan for my cartoon studio.
Answer with ONE JSON code block in the format below and nothing else.

RULES
- Never change, translate or correct the words of my story. Do not add new lines.
- If my story is already written as rows ("Name: words"), one row = one line: do not split, join or move rows. "# Name" starts a scene. A row without a name is said by "narrator".
- If my story is normal text, make one line of each sentence. What somebody says is said by that character, everything else by "narrator".
- Use only the characters, motions, props and backgrounds listed below, with exactly these ids. If you wish for something that is not there, take the nearest thing and write your wish in "missing".
- "stage" = who is already there when the scene starts. Everybody else comes in with an action.
- Show feelings and reactions, also of those who listen. Most lines need 1 or 2 actions, some need none.
- A feeling, "sit" and similar motions stay until the next action of the same character. While somebody has the motion "stand" and speaks, the mouth moves by itself: "talk" is not needed for that.
- All actions of a line start together with that line. Actions of the same character on one line follow each other.
- Give everybody a different place. Who stands on the right should come in from the right, so that they look at the others.
- Use the camera only at important moments, about every third line. After a zoom use "full" when we must see everybody again.

FORMAT
{
  "title": "short title",
  "scenes": [
    {
      "name": "name of the scene",
      "background": "background id",
      "stage": [ { "who": "id", "place": "left" } ],
      "lines": [
        {
          "who": "id or narrator",
          "text": "exactly my words",
          "actions": [ { "who": "id", "motion": "motion id", "go": "to", "place": "right" } ],
          "camera": { "move": "zoom", "on": "id" }
        }
      ]
    }
  ],
  "missing": [ "wishes" ]
}
- "place": "left", "middle", "right", or the id of somebody = next to them.
- "go" (leave it out to stay): "to" = walk to the place, "inLeft" / "inRight" = come in from that side and walk to the place, "appear" = pop up at the place, "outLeft" / "outRight" = leave, "vanish" = disappear.
- An action can also have "look": "left" or "right", and "effect": "hop", "shake" (fear, anger), "breathe" or "tip" (fall over, needs free room beside them).
- "camera" (leave it out for no move): "zoom" (needs "on"), "full", "panLeft", "panRight" or "shake".

CHARACTERS
${list(all.filter((a) => a.role === 'character').map((a) => `- ${a.id} = ${assetLabel(lib, a.id)}${names(a.id)}. Motions: ${[...actionsOf(a).keys()].join(', ')}`))}

PROPS (they can appear, vanish and move, motion "stand")
${list(all.filter((a) => a.role !== 'character').map((a) => `- ${a.id} = ${assetLabel(lib, a.id)}${names(a.id)}`))}

BACKGROUNDS
${list(Object.values(lib.backgrounds).map((b) => `- ${b.id} = ${b.name}`))}

MY STORY
${text.trim()}
`;
}

// ---- the answer ----

/** The answer cannot be used. The message is for the user. */
export class AnswerError extends Error {}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isObject) : []);
const str = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');
const short = (s: string) => `"${s.length > 60 ? `${s.slice(0, 57)}...` : s}"`;

/** Finds the JSON, also with words or ``` around it. */
function readJson(answer: string): Json {
  if (answer.includes(FIRST_LINE)) throw new AnswerError('This is the question for the AI, not its answer. Paste the question into your AI chat, then paste here what it answers.');
  const from = answer.indexOf('{'), to = answer.lastIndexOf('}');
  if (from < 0) throw new AnswerError('There is no plan in this text. Copy the whole answer of the AI: it starts with { and ends with }.');
  const text = answer.slice(from, to + 1);
  for (const attempt of [text, text.replace(/,(\s*[}\]])/g, '$1')]) { // a comma too many is a common slip
    try { const found = JSON.parse(attempt); if (isObject(found)) return found; } catch { /* next */ }
  }
  throw new AnswerError('The answer is not complete or has a mistake in it. Copy it again, or tell the AI: "Your JSON is broken, send all of it again."');
}

/** Words with accents, without capitals and punctuation. */
const wordsOf = (s: string) => s.normalize('NFC').toLowerCase().split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
const joined = (s: string) => ` ${wordsOf(s).join(' ')} `;
const holds = (whole: string, part: string) => joined(whole).includes(joined(part));
function alike(a: string, b: string): number {
  const x = wordsOf(plain(a)), left = wordsOf(plain(b)), size = Math.max(1, x.length, left.length);
  return x.filter((w) => { const i = left.indexOf(w); if (i >= 0) left.splice(i, 1); return i >= 0; }).length / size;
}

export interface Directed { project: Project; notes: string[] }

/** Puts the plan of the AI into the project. Voices of lines that are the same stay. Throws AnswerError. */
export function readAnswer(old: Project, lib: Library, text: string, choices: Record<string, string>, answer: string): Directed {
  const plan = readJson(answer);
  const scenes = list(plan.scenes).map((s) => ({ s, lines: list(s.lines).filter((l) => str(l.text)) })).filter((x) => x.lines.length);
  if (!scenes.length) throw new AnswerError('The answer has no scenes with lines. Press "Copy for AI" again and send the whole question.');
  const notes = new Set<string>();

  /** An id or a name -> the id of a character or prop. */
  const find = (v: unknown): string | undefined => {
    const name = str(v);
    if (Object.hasOwn(lib.assets, name)) return name;
    const key = plain(name), choice = choices[key];
    return Object.keys(lib.assets).find((id) => plain(id) === key || plain(lib.assets[id].name) === key || plain(assetLabel(lib, id)) === key)
      ?? (choice && Object.hasOwn(lib.assets, choice) ? choice : undefined);
  };
  const missing = (v: unknown) => { if (str(v)) notes.add(`"${str(v)}" is not in your materials, so it was left out.`); };

  // 1. The words. The story of the user wins over what the AI made of it.
  const rows = parseStory(text, lib, choices).scenes.flatMap((s) => s.lines);
  const used = new Set<typeof rows[number]>(), changed: string[] = [], added: string[] = [];
  const story: StoryScene[] = scenes.map(({ s, lines }, i) => ({
    name: str(s.name) || `Scene ${i + 1}`,
    lines: lines.map((l) => {
      let words = str(l.text);
      const said = str(l.who), asset = find(said);
      let who: Speaker = { asset: asset && lib.assets[asset].role === 'character' ? asset : 'narrator' };
      if (!asset && said && !['narrator', 'nguoi ke'].includes(plain(said)) && choices[plain(said)] !== 'narrator') {
        notes.add(`"${said}" is not one of your characters. The narrator says these lines now.`);
      }
      const free = rows.filter((r) => !used.has(r));
      let row = free.find((r) => joined(r.text) === joined(words));
      if (!row && !holds(text, words)) {
        const best = free.map((r) => ({ r, like: alike(r.text, words) })).sort((a, b) => b.like - a.like)[0];
        if (best?.like >= 0.6) { row = best.r; changed.push(row.text); } else added.push(words);
      }
      if (row) {
        used.add(row);
        words = row.text;
        if (row.who.asset !== 'narrator') who = row.who;
      }
      return { who, text: words };
    }),
  }));
  const spoken = story.flatMap((s) => s.lines.map((l) => l.text));
  const lost = rows.filter((r) => !used.has(r) // it may be split into some lines, or lost its "he said"
    && spoken.filter((t) => holds(r.text, t)).reduce((n, t) => n + wordsOf(t).length, 0) < wordsOf(r.text).length / 2);
  const some = (l: string[]) => l.slice(0, 5).map(short).join(', ') + (l.length > 5 ? ` and ${l.length - 5} more` : '');
  if (changed.length) notes.add(`The AI changed your words. Your own words were put back: ${some(changed)}`);
  if (added.length) notes.add(`Check these lines, their words are not in your story: ${some(added)}`);
  if (lost.length) notes.add(`The AI left out these lines of your story: ${some(lost.map((r) => r.text))}`);

  // 2. The scenes. Old voices and places stay, what we see is new.
  const { project, report } = buildStory(old, story, lib);
  if (report.checkVoice.length) notes.add(`These lines have new words but still the old voice file: ${some(report.checkVoice)}`);
  if (str(plan.title)) project.title = str(plan.title);

  // 3. Who does what.
  project.scenes.forEach((scene, i) => {
    const { s, lines } = scenes[i];
    const background = Object.values(lib.backgrounds).find((b) => b.id === str(s.background) || plain(b.name) === plain(str(s.background)));
    if (background) scene.background = background.id;
    else if (str(s.background)) notes.add(`There is no background "${str(s.background)}". Scene "${scene.name}" has "${lib.backgrounds[scene.background]?.name}" now.`);
    direct(scene, lib, list(s.stage), lines, find, missing, notes);
  });

  const wishes = (Array.isArray(plan.missing) ? plan.missing : []).map(str).filter(Boolean);
  if (wishes.length) notes.add(`The AI would like to have: ${wishes.join('; ')}`);
  const wrong = validateProject(project, lib);
  if (wrong.length) throw new AnswerError(`The answer cannot be used: ${wrong[0]}`);
  return { project, notes: [...notes] };
}

function direct(scene: Scene, lib: Library, stage: Json[], lines: Json[], find: (v: unknown) => string | undefined, missing: (v: unknown) => void, notes: Set<string>) {
  scene.actions = [];
  const before = [...scene.objects], needed = new Set(scene.lines.map((l) => l.who));
  const defOf = (id: string): AssetDef => lib.assets[scene.objects.find((o) => o.id === id)!.asset];
  const objectFor = (v: unknown): string | undefined => {
    const asset = find(v);
    if (!asset) { missing(v); return undefined; }
    const id = scene.objects.find((o) => o.asset === asset)?.id ?? putOnStage(scene, lib, asset);
    needed.add(id);
    return id;
  };

  /** Where everybody is now, to give everybody a place of their own. */
  const at = new Map<string, number>();
  const placeFor = (id: string, v: unknown): number | undefined => {
    const word = plain(str(v));
    const beside = word && !(word in PLACE) ? scene.objects.find((o) => o.id !== id && o.asset === find(v))?.id : undefined;
    const goal = Object.hasOwn(PLACE, word) ? PLACE[word] : beside ? at.get(beside) : undefined;
    if (goal === undefined) return undefined;
    const room = defOf(id).role === 'character' ? 330 : 230, from = at.get(id) ?? STAGE_W / 2;
    const others = [...at].filter(([other]) => other !== id).map(([, x]) => x);
    const side = from < goal ? -1 : 1; // stop on this side of somebody
    const tries = [0, side, -side, 2 * side, -2 * side].map((n) => goal + n * room).filter((x) => x >= 170 && x <= STAGE_W - 170);
    return tries.find((x) => others.every((o) => Math.abs(o - x) >= room - 1)) ?? goal;
  };

  for (const entry of stage) {
    const id = objectFor(entry.who);
    if (!id) continue;
    const object = scene.objects.find((o) => o.id === id)!;
    object.x = placeFor(id, entry.place) ?? object.x;
    at.set(id, object.x);
  }
  // Somebody the plan forgot in "stage" is there from the start too, unless the first action brings them in.
  const wishes = lines.flatMap((l) => list(l.actions));
  for (const id of new Set([...needed, ...wishes.map((w) => objectFor(w.who ?? w.target))])) {
    const object = scene.objects.find((o) => o.id === id);
    if (!object || at.has(object.id)) continue;
    const first = wishes.find((w) => find(w.who ?? w.target) === object.asset);
    if (/^(in(left|right)|appear)$/i.test(str(first?.go))) continue;
    if (!before.includes(object)) object.x = placeFor(object.id, 'middle')!;
    at.set(object.id, object.x);
  }

  scene.lines.forEach((line, j) => {
    const busy = new Map<string, number>(); // seconds of this line that somebody already has something to do
    for (const wish of list(lines[j].actions)) {
      const id = objectFor(wish.who ?? wish.target);
      if (!id) continue;
      const def = defOf(id), object = scene.objects.find((o) => o.id === id)!;
      const start = busy.get(id) ?? 0;
      const a: Action = { id: newId('a'), target: id, motion: 'stand', line: line.id, at: Math.round(start * 100) / 100, seconds: 1 };
      const motion = str(wish.motion), key = plain(motion).replace(/ /g, '-');
      if (actionsOf(def).has(motion)) a.motion = motion;
      else if (actionsOf(def).has(key)) a.motion = key;
      else if (motion && def.role === 'character') notes.add(`${assetLabel(lib, def.id)} has no picture for "${motion}" and stands there. Add the picture in Materials, or choose something else.`);
      const go = GOES.find((g) => g.toLowerCase() === str(wish.go).toLowerCase());
      const isFirst = !scene.actions.some((x) => x.target === id);
      if (go) {
        a.go = go;
        if (go !== 'appear' && go !== 'vanish' && a.motion === 'stand') a.motion = walkPicture(lib, def.id);
        if (go === 'to' || comesIn(a)) {
          // somebody who comes in was not there before
          if (comesIn(a)) { at.delete(id); if (go !== 'appear') at.set(id, go === 'inLeft' ? 0 : STAGE_W); }
          const x = placeFor(id, wish.place) ?? (go === 'to' ? at.get(id) ?? object.x : placeFor(id, go === 'inLeft' ? 'left' : go === 'inRight' ? 'right' : 'middle')!);
          a.toX = x;
          a.toY = object.y;
          at.set(id, x);
          if (isFirst && comesIn(a)) object.x = x;
        } else at.delete(id);
      }
      const look = str(wish.look).toLowerCase();
      if (look === 'left' || look === 'right') a.look = look;
      const effect = EFFECTS.find((e) => e.id === str(wish.effect).toLowerCase());
      if (effect) a.effect = effect.id;
      // "stand" and nothing else only matters to end what was before
      if (!go && !a.look && !a.effect && a.motion === 'stand' && isFirst) continue;
      a.seconds = defaultSeconds(a);
      busy.set(id, start + a.seconds);
      scene.actions.push(a);
    }

    const camera = isObject(lines[j].camera) ? lines[j].camera as Json : { move: lines[j].camera };
    const word = plain(str(camera.move)).replace(/[^a-z]/g, '').replace(/^cam(?=.)/, '').replace(/^zoomin$/, 'zoom').replace(/^(zoomout|fullview)$/, 'full');
    if (Object.hasOwn(CAMERA_WORDS, word)) {
      const a: Action = { id: newId('a'), target: CAMERA, motion: 'camZoom', line: line.id, at: 0, seconds: 1 };
      const on = word === 'zoom' && str(camera.on) ? objectFor(camera.on) : undefined;
      if (on) a.focus = on;
      setCameraMove(a, scene, CAMERA_WORDS[word]);
      scene.actions.push(a);
    }
  });

  const gone = before.filter((o) => !needed.has(o.id));
  if (gone.length) notes.add(`Not in the new plan, so taken out of scene "${scene.name}": ${gone.map((o) => lib.assets[o.asset]?.name ?? o.asset).join(', ')}`);
  scene.objects = scene.objects.filter((o) => needed.has(o.id));
  // who stands on the right side looks at the others
  const people = scene.objects.filter((o) => lib.assets[o.asset]?.role === 'character');
  if (people.length > 1) for (const o of people) o.flip = o.x > STAGE_W / 2;
  for (const entry of stage) {
    const o = scene.objects.find((x) => x.asset === find(entry.who)), look = str(entry.look).toLowerCase();
    if (o && (look === 'left' || look === 'right')) o.flip = look === 'left';
  }
}
