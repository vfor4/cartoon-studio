// Right side: change whatever is selected.
import { MOTIONS, lineSeconds, motionById, type Library, type TimedScene } from '../engine';
import { addAction, sceneOf, type Selection } from './editing';
import type { Store } from './store';

export interface PropsProps {
  store: Store; lib: Library; ts: TimedScene; timeline: Parameters<typeof addAction>[1]; time: number;
  selection: Selection; select: (s: Selection) => void; seek: (t: number) => void;
  onVoice: (lineId: string, file: File) => void; onMusic: (file: File) => void;
}

const title = (s: string) => s[0].toUpperCase() + s.slice(1);

function NumberField({ label, value, step = 1, onChange }: { label: string; value: number; step?: number; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="number" step={step} value={Math.round(value * 100) / 100}
        onChange={(e) => e.target.value !== '' && Number.isFinite(+e.target.value) && onChange(+e.target.value)} />
    </label>
  );
}

export function Properties(props: PropsProps) {
  const { store, lib, ts, timeline, time, selection, select, seek, onVoice, onMusic } = props;
  const scene = sceneOf(store.project, ts.scene.id);
  const action = selection?.type === 'action' ? scene.actions.find((a) => a.id === selection.id) : undefined;
  const objectId = selection?.type === 'object' ? selection.id : action?.target;
  const object = scene.objects.find((o) => o.id === objectId);
  const line = selection?.type === 'line' ? scene.lines.find((l) => l.id === selection.id) : undefined;
  const edit = (fn: (s: typeof scene) => void) => store.change((p) => fn(sceneOf(p, scene.id)));

  if (object && lib.assets[object.asset]) {
    const def = lib.assets[object.asset];
    const timedStart = action && ts.actions.find((a) => a.id === action.id)?.start;
    const motion = action && motionById(action.motion);
    const face = action?.face ?? object.face;
    const pick = (motionId: string) => {
      const m = motionById(motionId)!;
      if (action) {
        edit((s) => {
          const a = s.actions.find((x) => x.id === action.id)!;
          a.motion = motionId; a.seconds = m.seconds;
          if (m.travel === 'goto' && a.toX === undefined) { a.toX = object.x + 400; a.toY = object.y; }
        });
      } else {
        const next = structuredClone(store.project);
        const added = addAction(next, timeline, time, object.id, motionId);
        store.replace(next);
        select({ type: 'action', id: added.id });
        // show where it ends, so an entering character does not seem to vanish
        if (m.travel) seek(time + m.seconds - 0.01);
      }
    };
    return (
      <aside className="right">
        <header><b>{def.name}{object.id !== object.asset ? ` (${object.id})` : ''}</b><small>{def.type === 'puppet' ? 'character' : 'picture'}</small></header>
        {def.type === 'puppet' && (<>
          <h2>Face {action ? 'from this motion on' : 'at the start'}</h2>
          <div className="choices two">
            {def.faces.map((f) => (
              <button key={f} className={face === f ? 'on' : ''} onClick={() => edit((s) => {
                if (action) s.actions.find((x) => x.id === action.id)!.face = f;
                else s.objects.find((o) => o.id === object.id)!.face = f;
              })}>{title(f)}</button>
            ))}
          </div>
        </>)}
        <h2>{action ? 'Motion' : 'Add a motion at the playhead'}</h2>
        <div className="choices">
          {MOTIONS.map((m) => <button key={m.id} className={action?.motion === m.id ? 'on' : ''} onClick={() => pick(m.id)}>{m.label}</button>)}
        </div>
        {action && timedStart !== undefined && (<>
          <NumberField label="Starts at (s)" step={0.1} value={timedStart}
            onChange={(v) => edit((s) => { const a = s.actions.find((x) => x.id === action.id)!; a.at += v - timedStart; })} />
          <NumberField label="Lasts (s)" step={0.1} value={action.seconds}
            onChange={(v) => edit((s) => { s.actions.find((x) => x.id === action.id)!.seconds = Math.max(0.1, v); })} />
          {motion?.travel === 'goto' && (<>
            <NumberField label="Go to X" value={action.toX ?? object.x} onChange={(v) => edit((s) => { s.actions.find((x) => x.id === action.id)!.toX = v; })} />
            <NumberField label="Go to Y" value={action.toY ?? object.y} onChange={(v) => edit((s) => { s.actions.find((x) => x.id === action.id)!.toY = v; })} />
            <button className="wide" onClick={() => seek(ts.start + timedStart + action.seconds)}>Show the end, then drag to set it</button>
          </>)}
          <button className="wide danger" onClick={() => { edit((s) => { s.actions = s.actions.filter((x) => x.id !== action.id); }); select({ type: 'object', id: object.id }); }}>Delete motion</button>
        </>)}
        <h2>Place</h2>
        <NumberField label="Position X" value={object.x} onChange={(v) => edit((s) => { s.objects.find((o) => o.id === object.id)!.x = v; })} />
        <NumberField label="Position Y" value={object.y} onChange={(v) => edit((s) => { s.objects.find((o) => o.id === object.id)!.y = v; })} />
        <NumberField label="Size %" step={5} value={object.size * 100} onChange={(v) => edit((s) => { s.objects.find((o) => o.id === object.id)!.size = Math.max(5, v) / 100; })} />
        <button className="wide" onClick={() => edit((s) => { const o = s.objects.find((x) => x.id === object.id)!; o.flip = !o.flip; })}>Flip left / right</button>
        <div className="row">
          <button onClick={() => edit((s) => { const i = s.objects.findIndex((o) => o.id === object.id); s.objects.push(...s.objects.splice(i, 1)); })}>To front</button>
          <button onClick={() => edit((s) => { const i = s.objects.findIndex((o) => o.id === object.id); s.objects.unshift(...s.objects.splice(i, 1)); })}>To back</button>
        </div>
        <button className="wide danger" onClick={() => { edit((s) => { s.objects = s.objects.filter((o) => o.id !== object.id); s.actions = s.actions.filter((a) => a.target !== object.id); }); select(null); }}>Remove from scene</button>
      </aside>
    );
  }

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
