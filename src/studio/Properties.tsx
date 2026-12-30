// Right side: change whatever is selected.
import { CAMERA, CAMERA_MOVES, cameraMoveById, lineSeconds, type Action, type Library, type TimedScene, type Timeline } from '../engine';
import { ActionPanel } from './ActionPanel';
import { sceneOf, setCameraMove, type Selection } from './editing';
import type { Store } from './store';

export interface PropsProps {
  store: Store; lib: Library; ts: TimedScene; timeline: Timeline; time: number;
  selection: Selection; select: (s: Selection) => void; seek: (t: number) => void;
  play: (project: Store['project'], scene: string, action: string) => void; onMaterials: () => void;
  onVoice: (lineId: string, file: File) => void; onMusic: (file: File) => void;
}

export function NumberField({ label, value, step = 1, onChange }: { label: string; value: number; step?: number; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="number" step={step} value={Math.round(value * 100) / 100}
        onChange={(e) => e.target.value !== '' && Number.isFinite(+e.target.value) && onChange(+e.target.value)} />
    </label>
  );
}

export function Properties(props: PropsProps) {
  const { store, lib, ts, timeline, time, selection, select, seek, play, onMaterials, onVoice, onMusic } = props;
  const scene = sceneOf(store.project, ts.scene.id);
  const action = selection?.type === 'action' ? scene.actions.find((a) => a.id === selection.id) : undefined;
  const objectId = selection?.type === 'object' ? selection.id : action?.target;
  const object = scene.objects.find((o) => o.id === objectId);
  const line = selection?.type === 'line' ? scene.lines.find((l) => l.id === selection.id) : undefined;
  const edit = (fn: (s: typeof scene) => void) => store.change((p) => fn(sceneOf(p, scene.id)));

  if (action?.target === CAMERA) {
    const start = ts.actions.find((a) => a.id === action.id)?.start ?? 0;
    const change = (fn: (a: Action, s: typeof scene) => void) => edit((s) => fn(s.actions.find((x) => x.id === action.id)!, s));
    return (
      <aside className="right">
        <header><b>Camera</b><small>move</small></header>
        <h2>Move</h2>
        <div className="choices two">
          {CAMERA_MOVES.map((m) => <button key={m.id} className={action.motion === m.id ? 'on' : ''} onClick={() => change((a, s) => setCameraMove(a, s, m.id))}>{m.label}</button>)}
        </div>
        {action.motion === 'camZoom' && (
          <label className="field"><span>Look at</span>
            <select value={action.focus ?? ''} onChange={(e) => change((a) => { if (e.target.value) a.focus = e.target.value; else delete a.focus; })}>
              <option value="">The middle</option>
              {scene.objects.map((o) => <option key={o.id} value={o.id}>{(lib.assets[o.asset]?.name ?? o.id) + (o.id !== o.asset ? ` (${o.id})` : '')}</option>)}
            </select>
          </label>
        )}
        {cameraMoveById(action.motion)?.zoom && (
          <NumberField label="How close (%)" step={10} value={(action.zoom ?? cameraMoveById(action.motion)!.zoom!) * 100}
            onChange={(v) => { if (v >= 100 && v <= 400) change((a) => { a.zoom = v / 100; }); }} />
        )}
        <NumberField label="Starts at (s)" step={0.1} value={start} onChange={(v) => change((a) => { a.at += v - start; })} />
        <NumberField label="Lasts (s)" step={0.1} value={action.seconds} onChange={(v) => change((a) => { a.seconds = Math.max(0.1, v); })} />
        <button className="wide" onClick={() => seek(ts.start + start + action.seconds - 0.01)}>Show the end</button>
        <button className="wide danger" onClick={() => { edit((s) => { s.actions = s.actions.filter((x) => x.id !== action.id); }); select(null); }}>Delete camera move</button>
        <p className="hint">{action.motion === 'camShake' ? 'After the shake the camera is where it was.' : 'The camera stays like this until its next move, or the end of the scene.'}
          {action.motion === 'camZoom' && ' It follows a character that walks.'}</p>
      </aside>
    );
  }

  if (object && lib.assets[object.asset]) return (
    <ActionPanel store={store} lib={lib} ts={ts} timeline={timeline} time={time} objectId={object.id} action={action} select={select} play={play} onMaterials={onMaterials} />
  );

  if (line) {
    const speakers = ['narrator', ...scene.objects.map((o) => o.id)];
    const set = (fn: (l: NonNullable<typeof line>) => void) => edit((s) => fn(s.lines.find((l) => l.id === line.id)!));
    return (
      <aside className="right">
        <header><b>Line</b><small>voice + subtitle</small></header>
        <label className="field"><span>Who says it</span>
          <select value={line.who} onChange={(e) => set((l) => { l.who = e.target.value; })}>
            {speakers.map((id) => <option key={id} value={id}>{id}</option>)}
          </select>
        </label>
        <textarea rows={4} value={line.text} aria-label="Text of the line" onChange={(e) => set((l) => { l.text = e.target.value; })} />
        <h2>Voice file</h2>
        {line.audio ? <p>{line.audio.name} · {line.audio.seconds.toFixed(1)} s</p> : <p>No voice yet. The length below is used.</p>}
        <label className="upload">{line.audio ? 'Change voice file' : 'Add voice file (WAV or MP3)'}
          <input type="file" accept="audio/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) onVoice(line.id, f); e.target.value = ''; }} />
        </label>
        {line.audio
          ? <button className="wide" onClick={() => set((l) => { delete l.audio; })}>Remove voice</button>
          : <NumberField label="Length (s)" step={0.1} value={lineSeconds(line)} onChange={(v) => set((l) => { l.seconds = Math.max(0.5, v); })} />}
        <button className="wide danger" onClick={() => { edit((s) => {
          const timed = new Map(ts.actions.map((a) => [a.id, a.start]));
          s.lines = s.lines.filter((l) => l.id !== line.id);
          for (const a of s.actions) if (a.line === line.id) { delete a.line; a.at = timed.get(a.id) ?? 0; }
        }); select(null); }}>Delete line</button>
      </aside>
    );
  }

  return (
    <aside className="right">
      <header><b>Scene</b><small>nothing selected</small></header>
      <label className="field"><span>Name</span><input value={scene.name} onChange={(e) => edit((s) => { s.name = e.target.value; })} /></label>
      <label className="field"><span>Background</span>
        <select value={scene.background} onChange={(e) => edit((s) => { s.background = e.target.value; })}>
          {Object.values(lib.backgrounds).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </label>
      <button className="wide danger" disabled={store.project.scenes.length < 2}
        onClick={() => { store.change((p) => { p.scenes = p.scenes.filter((s) => s.id !== scene.id); }); seek(0); }}>Delete scene</button>
      <h2>Video</h2>
      <label className="check"><input type="checkbox" checked={store.project.subtitles} onChange={(e) => store.change((p) => { p.subtitles = e.target.checked; })} /> Show subtitles</label>
      <h2>Music</h2>
      {store.project.music && <p>{store.project.music.name}</p>}
      <label className="upload">{store.project.music ? 'Change music' : 'Add music file'}
        <input type="file" accept="audio/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) onMusic(f); e.target.value = ''; }} />
      </label>
      {store.project.music && (<>
        <NumberField label="Volume %" step={5} value={store.project.music.volume * 100} onChange={(v) => store.change((p) => { p.music!.volume = Math.min(100, Math.max(0, v)) / 100; })} />
        <button className="wide" onClick={() => store.change((p) => { delete p.music; })}>Remove music</button>
      </>)}
      <p className="hint">Click a character, a motion block or a voice block to change it.</p>
    </aside>
  );
}
