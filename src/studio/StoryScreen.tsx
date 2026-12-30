// Screen 2: write the story on the left, choose what we see on each line on the right.
import { useState } from 'react';
import { CAMERA, CAMERA_MOVES, EFFECTS, actionInfo, actionsOf, lineSeconds, type Action, type Buffers, type Effect, type Go, type Library, type Line, type Project, type Scene } from '../engine';
import { CopyButton } from './CopyButton';
import type { VoiceTarget } from './MaterialsScreen';
import { AnswerError, promptForAI, readAnswer } from './director';
import { sceneOf, setCameraMove } from './editing';
import type { Store } from './store';
import { PLACES, addShot, assetLabel, buildStory, parseStory, plain, setGo, setMotion, splitSentences, storyText, whoLabel } from './story';

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function StoryScreen({ store, lib, buffers, busy, work, draft, setDraft, onVoices, onShow }: {
  store: Store; lib: Library; buffers: Buffers; busy: boolean; work: (job: () => Promise<void>) => void;
  /** Text that is not built yet, or null. */
  draft: string | null; setDraft: (text: string | null) => void;
  onVoices: (items: { file: File; to: VoiceTarget }[]) => Promise<string[]>;
  /** Opens the Studio screen at this line. */
  onShow: (scene: string, line: string) => void;
}) {
  const { project } = store;
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<string[]>([]);
  const [answer, setAnswer] = useState('');
  const [problem, setProblem] = useState('');
  const built = storyText(project, lib);
  const text = draft ?? built;
  const changed = text !== built;
  const story = parseStory(text, lib, choices);
  // names that were chosen stay in the list, so that a choice can be changed
  const asked = changed ? parseStory(text, lib).unknown : [];
  const lines = story.scenes.reduce((n, s) => n + s.lines.length, 0);
  const long = story.scenes.some((s) => s.lines.some((l) => l.text.length > 120));

  const build = () => {
    const { project: next, report } = buildStory(project, story.scenes, lib);
    store.replace(next);
    setDraft(null);
    const gone = [report.removedScenes && count(report.removedScenes, 'old scene'), report.removedLines && count(report.removedLines, 'old line')].filter(Boolean);
    setNotes([`The timeline has ${count(report.scenes, 'scene')} and ${count(report.lines, 'line')}. Now choose what we see on each line.`,
      ...(gone.length ? [`Removed: ${gone.join(' and ')}. Press Undo to get everything back.`] : []),
      ...(report.checkVoice.length ? [`These lines have new words but still the old voice file. Check them: ${report.checkVoice.map((t) => `"${t}"`).join(', ')}`] : [])]);
  };

  /** The plan of the AI becomes the project. When it is not good, nothing changes. */
  const direct = () => {
    try {
      const { project: next, notes } = readAnswer(project, lib, text, choices, answer);
      store.replace(next);
      setDraft(null); setAnswer(''); setProblem('');
      const all = next.scenes.reduce((n, s) => n + s.lines.length, 0), what = next.scenes.reduce((n, s) => n + s.actions.length, 0);
      setNotes([`Your video has ${count(next.scenes.length, 'scene')}, ${count(all, 'line')} and ${count(what, 'action')} now. Click a line number to see it. Change here what you don't like, or press Undo.`, ...notes]);
    } catch (e) {
      if (!(e instanceof AnswerError)) console.error(e);
      setProblem(e instanceof AnswerError ? e.message : 'This answer cannot be used. Ask the AI for a new one.');
    }
  };

  const edit = (scene: Scene, fn: (s: Scene, p: Project) => void) => store.change((p) => fn(sceneOf(p, scene.id), p));

  const shot = (scene: Scene, a: Action) => {
    const object = scene.objects.find((o) => o.id === a.target);
    const def = object && lib.assets[object.asset];
    const change = (fn: (x: Action) => void) => edit(scene, (s) => fn(s.actions.find((x) => x.id === a.id)!));
    const remove = () => edit(scene, (s) => { s.actions = s.actions.filter((x) => x.id !== a.id); });
    if (a.target === CAMERA) return (
      <div className="shot" key={a.id}>
        <b>Camera</b>
        <select aria-label="Camera move" value={a.motion} onChange={(e) => edit(scene, (s) => setCameraMove(s.actions.find((x) => x.id === a.id)!, s, e.target.value))}>
          {CAMERA_MOVES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
        {a.motion === 'camZoom' && (
          <select aria-label="What the camera looks at" value={a.focus ?? ''} onChange={(e) => change((x) => { if (e.target.value) x.focus = e.target.value; else delete x.focus; })}>
            <option value="">to the middle</option>
            {scene.objects.map((o) => <option key={o.id} value={o.id}>to {whoLabel(lib, scene, o.id)}</option>)}
          </select>
        )}
        <button aria-label="Remove this camera move" title="Remove" onClick={remove}>×</button>
      </div>
    );
    const name = whoLabel(lib, scene, a.target);
    return (
      <div className="shot" key={a.id}>
        <b>{name}</b>
        {def && (actionsOf(def).size > 1 || !actionsOf(def).has(a.motion)) && <select aria-label={`What ${name} does`} value={a.motion} onChange={(e) => store.change((p) => setMotion(p, scene.id, a.id, e.target.value))}>
          {!actionsOf(def).has(a.motion) && <option value={a.motion}>{actionInfo(a.motion).label} (no picture)</option>}
          {[...actionsOf(def).keys()].map((m) => <option key={m} value={m}>{actionInfo(m).label}</option>)}
        </select>}
        <select aria-label={`Where ${name} goes`} value={a.go === 'to' ? `to:${a.toX}` : a.go ?? ''} onChange={(e) => {
          const [go, x] = e.target.value.split(':');
          store.change((p) => setGo(p, lib, scene.id, a.id, go as Go | '', x ? +x : undefined));
        }}>
          <option value="">stays there</option>
          {a.go === 'to' && !PLACES.some(([, x]) => x === a.toX) && <option value={`to:${a.toX}`}>to its place in Studio</option>}
          {PLACES.map(([label, x]) => <option key={x} value={`to:${x}`}>{label}</option>)}
          <option value="inLeft">comes in from the left</option><option value="inRight">comes in from the right</option><option value="appear">appears</option>
          <option value="outLeft">goes out to the left</option><option value="outRight">goes out to the right</option><option value="vanish">disappears</option>
        </select>
        {a.effect && <select aria-label={`Extra move of ${name}`} value={a.effect} onChange={(e) => change((x) => { if (e.target.value) x.effect = e.target.value as Effect; else delete x.effect; })}>
          <option value="">no extra move</option>
          {EFFECTS.map((e) => <option key={e.id} value={e.id}>+ {e.label.toLowerCase()}</option>)}
        </select>}
        <button aria-label={`Remove this motion of ${name}`} title="Remove" onClick={remove}>×</button>
      </div>
    );
  };

  const adder = (scene: Scene, line?: Line) => (
    <select className="add" aria-label="Add what we see" value="" onChange={(e) => {
      const [kind, id] = [e.target.value.slice(0, 2), e.target.value.slice(2)];
      store.change((p) => addShot(p, lib, scene.id, line?.id, kind === 'o:' ? { object: id } : { asset: id }));
    }}>
      <option value="">+ Add what we see</option>
      <option value={`o:${CAMERA}`}>Camera</option>
      {scene.objects.length > 0 && <optgroup label="In this scene">
        {scene.objects.filter((o) => lib.assets[o.asset]).map((o) => <option key={o.id} value={`o:${o.id}`}>{whoLabel(lib, scene, o.id)}</option>)}</optgroup>}
      <optgroup label="Bring into this scene">
        {Object.keys(lib.assets).filter((id) => !scene.objects.some((o) => o.asset === id)).map((id) => <option key={id} value={`a:${id}`}>{assetLabel(lib, id)}</option>)}</optgroup>
    </select>
  );

  const voice = (scene: Scene, line: Line) => {
    const ready = !!line.audio && buffers.has(line.audio.src);
    return (
      <label className={`upload small voice-button ${ready ? 'ready' : ''} ${busy ? 'off' : ''}`}
        title={ready ? `${line.audio!.name}. Click to use another file.` : line.audio ? `${line.audio.name} is missing. Add it again.` : `No voice yet: this line takes about ${lineSeconds(line).toFixed(1)} s`}>
        {ready ? `${line.audio!.seconds.toFixed(1)} s` : 'Add voice'}
        <input type="file" accept="audio/*" disabled={busy} onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) work(async () => {
            const failed = await onVoices([{ file, to: { scene: scene.id, line: line.id } }]);
            setNotes(failed.map((f) => `"${f}" is not a sound file this browser can read.`));
          });
        }} />
      </label>
    );
  };

  let number = 0;
  return (
    <div className="story">
      <section className="card write">
        <h3>Your story</h3>
        <p className="hint">Write or paste it. One sentence = one line. Start a new scene with <b># Kitchen</b>. Write <b>Tí: Thơm quá!</b> when a character speaks. Other lines are the narrator.</p>
        <textarea aria-label="Your story" spellCheck={false} value={text} onChange={(e) => { setDraft(e.target.value); setNotes([]); }} />
        {long && <button onClick={() => setDraft(splitSentences(text, lib))}>Some lines are long: put each sentence on its own line</button>}
        {asked.length > 0 && (
          <div className="notes">
            <b>Who is this?</b>
            {asked.map((name) => (
              <label className="field" key={name}><span>{name}</span>
                <select value={choices[plain(name)] ?? ''} onChange={(e) => setChoices({ ...choices, [plain(name)]: e.target.value })}>
                  <option value="">Choose…</option>
                  <option value="narrator">The narrator</option>
                  {Object.keys(lib.assets).map((id) => <option key={id} value={id}>{assetLabel(lib, id)}</option>)}
                  <option value="text">Not a name, just words</option>
                </select>
              </label>
            ))}
            <p>A new character? Add it on the Materials screen first.</p>
          </div>
        )}
        <div className="row">
          <button className="export" disabled={!changed || !lines || story.unknown.some((n) => !choices[plain(n)])} onClick={build}>Build the timeline</button>
          {changed && <button onClick={() => { setDraft(null); setNotes([]); }}>Forget my changes</button>}
        </div>
        <details className="ask" open>
          <summary>Let an AI choose the shots</summary>
          <p className="hint">1. Copy the question and paste it into your AI chat (Claude, Gemini, ChatGPT…).<br />2. Copy its answer and paste it here. Your words stay as you wrote them.</p>
          <CopyButton label="Copy for AI" disabled={!lines} title="Your story, your characters and what they can do" text={() => promptForAI(text, lib, choices)} />
          <textarea aria-label="Answer of the AI" placeholder="Paste the answer here" spellCheck={false} value={answer} onChange={(e) => { setAnswer(e.target.value); setProblem(''); }} />
          {problem && <p className="notes" role="alert">{problem}</p>}
          <button className="export" disabled={!answer.trim() || !lines} onClick={direct}>Use the answer</button>
        </details>
        <p className="hint">{changed ? `Not built yet: ${count(story.scenes.length, 'scene')}, ${count(lines, 'line')}.` : 'The timeline matches this text.'}</p>
      </section>
      <section className="card shots">
        <h3>Shot list: you choose what happens on each line</h3>
        {notes.length > 0 && <div className="notes" role="status"><button onClick={() => setNotes([])} aria-label="Close">×</button>{notes.map((n, i) => <p key={i}>{n}</p>)}</div>}
        {changed && !notes.length && <div className="notes">You changed the text. Press <b>Build the timeline</b> to see your changes here, or let an AI choose the shots.</div>}
        <div className="shot-row head"><span>#</span><span>Who</span><span>Says</span><span>What we see</span><span>Voice</span></div>
        {project.scenes.map((scene, i) => {
          const before = scene.actions.filter((a) => !a.line);
          return (
            <div key={scene.id}>
              <div className="scene-head"><b>Scene {i + 1} · {scene.name}</b>
                <label>Background <select value={scene.background} onChange={(e) => edit(scene, (s) => { s.background = e.target.value; })}>
                  {Object.values(lib.backgrounds).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select></label></div>
              {before.length > 0 && <div className="shot-row"><span /><span /><span className="hint">Counted from the start of the scene</span><div>{before.map((a) => shot(scene, a))}</div><span /></div>}
              {scene.lines.map((line) => (
                <div className="shot-row" key={line.id}>
                  <button title="Show this line in the Studio" onClick={() => onShow(scene.id, line.id)}>{++number}</button>
                  <span>{line.who === 'narrator' ? 'Narrator' : whoLabel(lib, scene, line.who)}</span>
                  <span>{line.text}</span>
                  <div>{scene.actions.filter((a) => a.line === line.id).sort((a, b) => a.at - b.at).map((a) => shot(scene, a))}{adder(scene, line)}</div>
                  {voice(scene, line)}
                </div>
              ))}
              {!scene.lines.length && <p className="hint">No lines in this scene yet.</p>}
            </div>
          );
        })}
        <p className="tip">The voice sets the timing: a 3.5 second voice file makes a 3.5 second shot (plus a short pause).</p>
      </section>
    </div>
  );
}
