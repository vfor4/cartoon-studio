// Screen 2: write the story on the left, choose what we see on each line on the right.
import { useState } from 'react';
import { lineSeconds, motionById, type Action, type Buffers, type Library, type Line, type Project, type Scene } from '../engine';
import type { VoiceTarget } from './MaterialsScreen';
import { sceneOf } from './editing';
import type { Store } from './store';
import { PLACES, addShot, assetLabel, buildStory, motionsFor, parseStory, plain, setMotion, splitSentences, storyText, whoLabel } from './story';

const title = (s: string) => s[0].toUpperCase() + s.slice(1);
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

  const edit = (scene: Scene, fn: (s: Scene, p: Project) => void) => store.change((p) => fn(sceneOf(p, scene.id), p));

  const shot = (scene: Scene, a: Action) => {
    const object = scene.objects.find((o) => o.id === a.target);
    const def = object && lib.assets[object.asset];
    const change = (fn: (x: Action) => void) => edit(scene, (s) => fn(s.actions.find((x) => x.id === a.id)!));
    const name = whoLabel(lib, scene, a.target);
    return (
      <div className="shot" key={a.id}>
        <b>{name}</b>
        <select aria-label={`Motion of ${name}`} value={a.motion} onChange={(e) => store.change((p) => setMotion(p, scene.id, a.id, e.target.value))}>
          {!motionById(a.motion) && <option value={a.motion}>{a.motion}</option>}
          {object && motionsFor(lib, object.asset).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
        {motionById(a.motion)?.travel === 'goto' && (
          <select aria-label={`Where ${name} goes`} value={a.toX ?? ''} onChange={(e) => change((x) => { x.toX = +e.target.value; })}>
            {!PLACES.some(([, x]) => x === a.toX) && <option value={a.toX ?? ''}>to its place in Studio</option>}
            {PLACES.map(([label, x]) => <option key={x} value={x}>{label}</option>)}
          </select>
        )}
        {def?.type === 'puppet' && (
          <select aria-label={`Face of ${name}`} value={a.face ?? ''} onChange={(e) => change((x) => { if (e.target.value) x.face = e.target.value; else delete x.face; })}>
            <option value="">same face</option>
            {def.faces.map((f) => <option key={f} value={f}>{title(f)} face</option>)}
          </select>
        )}
        <button aria-label={`Remove this motion of ${name}`} title="Remove" onClick={() => edit(scene, (s) => { s.actions = s.actions.filter((x) => x.id !== a.id); })}>×</button>
      </div>
    );
  };

  const adder = (scene: Scene, line?: Line) => (
    <select className="add" aria-label="Add what we see" value="" onChange={(e) => {
      const [kind, id] = [e.target.value.slice(0, 2), e.target.value.slice(2)];
      store.change((p) => addShot(p, lib, scene.id, line?.id, kind === 'o:' ? { object: id } : { asset: id }));
    }}>
      <option value="">+ Add what we see</option>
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
        <p className="hint">{changed ? `Not built yet: ${count(story.scenes.length, 'scene')}, ${count(lines, 'line')}.` : 'The timeline matches this text.'}</p>
      </section>
      <section className="card shots">
        <h3>Shot list: you choose what happens on each line</h3>
        {notes.length > 0 && <div className="notes" role="status"><button onClick={() => setNotes([])} aria-label="Close">×</button>{notes.map((n, i) => <p key={i}>{n}</p>)}</div>}
        {changed && !notes.length && <div className="notes">You changed the text. Press <b>Build the timeline</b> to see your changes here.</div>}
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
