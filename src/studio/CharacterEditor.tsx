// Make a character: one box for each picture. Drop pictures in, see at once how they look.
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { ACTIONS, actionInfo, actionsOf, splitName, type AssetDef, type Project } from '../engine';
import { ConfirmButton } from './ConfirmButton';
import { cleanFile, mirrored, placed, withPicture, withoutPicture, type Cleaned } from './characters';
import { GROUPS, customName, nameFromFile, pictureLabel, promptFor } from './guide';
import { IMAGE_TYPES, urlOf, type Character } from './materials';

const DOTS = '#e4e8f0';

/** The character on a floor, with the standing picture behind it to compare the size. */
function Preview({ def, action, one }: { def: AssetDef; action: string; one?: string }) {
  const names = one ? [one] : actionsOf(def).get(action) ?? ['stand'];
  const [step, setStep] = useState(0);
  const frame = (actionInfo(action).frame ?? 0.4) * 1000;
  useEffect(() => { setStep(0); const timer = setInterval(() => setStep((s) => s + 1), frame); return () => clearInterval(timer); }, [action, one, frame]);
  const picture = (name: string, ghost = false) => {
    const p = def.pictures[name];
    if (!p) return null;
    const h = 66 * p.tall, w = `calc(${h}cqh * ${p.size[0] / p.size[1]})`;
    return <img key={ghost ? 'ghost' : 'now'} src={p.image} alt={ghost ? '' : pictureLabel(name)} className={ghost ? 'ghost' : ''}
      style={{ height: `${h}cqh`, width: w, left: '50%', marginLeft: `calc(${-(p.feet / p.size[0])} * ${h}cqh * ${p.size[0] / p.size[1]})` }} />;
  };
  const now = names[step % names.length];
  return <div className="preview" style={{ backgroundColor: DOTS }}>{now !== 'stand' && picture('stand', true)}{picture(now)}</div>;
}

function CopyPrompt({ name }: { name: string }) {
  const [state, setState] = useState<'' | 'copied' | 'show'>('');
  useEffect(() => { if (state !== 'copied') return; const t = setTimeout(() => setState(''), 1800); return () => clearTimeout(t); }, [state]);
  return (<>
    <button className="copy" title={promptFor(name)} onClick={async () => {
      try { await navigator.clipboard.writeText(promptFor(name)); setState('copied'); } catch { setState(state === 'show' ? '' : 'show'); }
    }}>{state === 'copied' ? 'Copied ✓' : 'Copy prompt'}</button>
    {state === 'show' && <textarea readOnly autoFocus rows={6} value={promptFor(name)} aria-label="Prompt" onFocus={(e) => e.target.select()} />}
  </>);
}

/** A picture whose name does not say what it shows. */
interface Waiting { id: number; file: string; url: string; picture: Cleaned }

export function CharacterEditor({ own, def, project, busy, work, onSave, onCreate, onRemove, onNotes }: {
  /** The character to change. null = a new one, or a built-in one (then `def` is there). */
  own: Character | null; def: AssetDef | null; project: Project; busy: boolean;
  work: (job: () => Promise<void>) => void;
  onSave: (c: Character) => Promise<void>;
  onCreate: (name: string, pictures: Character['pictures']) => Promise<Character>;
  onRemove: () => void;
  onNotes: (title: string, items: string[]) => void;
}) {
  const isNew = !own && !def;
  const [name, setName] = useState('');
  const [drafts, setDrafts] = useState<Character['pictures']>({}); // before there is a "stand"
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [picked, setPicked] = useState('stand');
  const [over, setOver] = useState('');
  const [mine, setMine] = useState('');
  const next = useRef(1);
  const pictures = own?.pictures ?? drafts;
  const shown: AssetDef = useMemo(() => def ?? { id: '', name, role: 'character', height: 640,
    pictures: Object.fromEntries(Object.entries(drafts).map(([k, p]) => [k, { ...p, image: urlOf(p.image) }])) }, [def, drafts, name]);
  const has = (n: string) => !!shown.pictures[n];
  const locked = !!def && !own;
  const current = has(picked) ? picked : has('stand') ? 'stand' : Object.keys(shown.pictures)[0];

  /** Puts clean pictures into their boxes. "stand" goes first: the others are measured against it. */
  const put = async (list: { name: string; picture: Cleaned }[]) => {
    let c: Character = own ?? { kind: 'character', id: '', name, height: 640, pictures: drafts };
    for (const { name: n, picture } of [...list].sort((a, b) => Number(b.name === 'stand') - Number(a.name === 'stand'))) c = withPicture(c, n, placed(n, picture, c.pictures.stand));
    if (own) await onSave(c);
    else if (c.pictures.stand) await onCreate(name.trim() || 'New character', c.pictures);
    else setDrafts(c.pictures);
    if (list.length) setPicked(list[list.length - 1].name);
  };

  /** `box` is the box they were dropped on. Without it the name of the file decides. */
  const add = (files: File[], box?: string) => work(async () => {
    const ready: { name: string; picture: Cleaned }[] = [], ask: Waiting[] = [], notes: string[] = [];
    for (const file of files) {
      try {
        const picture = await cleanFile(file);
        const n = files.length === 1 && box ? box : nameFromFile(file.name, own?.name ?? name) ?? (isNew && files.length === 1 && !drafts.stand ? 'stand' : null);
        if (n && !ready.some((r) => r.name === n)) { ready.push({ name: n, picture }); notes.push(...picture.notes.map((t) => `${pictureLabel(n)}: ${t}`)); }
        else ask.push({ id: next.current++, file: file.name, url: urlOf(picture.image), picture });
      } catch (e) { notes.push((e as Error).message); }
    }
    setWaiting((w) => [...w, ...ask]);
    if (ready.length) await put(ready);
    onNotes(ready.length ? 'Please check' : 'Not added', notes);
  });
  const answer = (w: Waiting, n: string) => work(async () => { setWaiting((list) => list.filter((x) => x.id !== w.id)); await put([{ name: n, picture: w.picture }]); });

  const drop = (box: string) => ({
    onDragOver: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(box || 'all'); },
    onDragLeave: () => setOver(''),
    onDrop: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(''); const files = [...e.dataTransfer.files]; if (files.length && !busy && !locked) add(files, box || undefined); },
  });

  const slot = (n: string, extra = false) => {
    const p = shown.pictures[n];
    return (
      <div key={n} className={`slot ${p ? 'full' : ''} ${over === n ? 'over' : ''} ${current === n && p ? 'on' : ''}`} data-slot={n} {...(locked ? {} : drop(n))}>
        {p ? <button className="show" onClick={() => setPicked(n)} aria-label={`Look at ${pictureLabel(n)}`}><img src={p.image} alt="" /></button>
          : <label className={`show ${busy ? 'off' : ''}`}><span>+</span><input type="file" accept={IMAGE_TYPES} disabled={busy} aria-label={`Add ${pictureLabel(n)}`}
            onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) add(f, n); }} /></label>}
        <b>{pictureLabel(n)}</b>
        {!p && <CopyPrompt name={n} />}
        {!p && extra && <small>optional: smoother</small>}
      </div>
    );
  };

  /** walk-1 and walk-2 are there: offer walk-3. */
  const more = (n: string): string | null => {
    const { action, frame } = splitName(n), next = `${action}-${frame + 1}`;
    return frame >= 2 && frame < 8 && has(n) && !has(next) ? next : null;
  };
  const standard = GROUPS.flatMap((g) => g.slots.map((s) => s.name));
  const others = Object.keys(shown.pictures).filter((n) => !standard.includes(n));
  const chosen = current && !locked ? pictures[current] : undefined;
  const change = (fn: (c: Character) => Character | Promise<Character>) => work(async () => {
    if (own) await onSave(await fn(own));
    else setDrafts((await fn({ kind: 'character', id: '', name, height: 640, pictures: drafts })).pictures);
  });
  const usedIn = own ? project.scenes.filter((s) => s.objects.some((o) => o.asset === own.id)).map((s) => s.name) : [];
  const newName = customName(mine);

  return (
    <div className="editor" data-testid="character-editor">
      <div className="side">
        {current ? <Preview def={shown} action={splitName(current).action} one={undefined} /> : <div className="preview empty">Your character will stand here</div>}
        {isNew || own ? <input aria-label="Name of the character" placeholder="Name of the character" key={own?.id ?? 'new'} defaultValue={own?.name ?? ''}
          onChange={(e) => isNew && setName(e.target.value)}
          onBlur={(e) => { const v = e.target.value.trim(); if (own && v && v !== own.name) change((c) => ({ ...c, name: v })); }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /> : <b className="built">{def!.name} <small>built in</small></b>}
        {chosen && current && (
          <div className="tools">
            <b>{pictureLabel(current)}</b>
            {current !== 'stand' && <div className="row"><span>Size {Math.round(chosen.tall * 100)}%</span>
              <button disabled={busy} aria-label="Smaller" onClick={() => change((c) => withPicture(c, current, { ...chosen, tall: Math.max(0.1, Math.round((chosen.tall - 0.03) * 100) / 100) }))}>−</button>
              <button disabled={busy} aria-label="Bigger" onClick={() => change((c) => withPicture(c, current, { ...chosen, tall: Math.min(2, Math.round((chosen.tall + 0.03) * 100) / 100) }))}>+</button></div>}
            <button disabled={busy} onClick={() => change(async (c) => withPicture(c, current, await mirrored(chosen)))} title="Walking, running and pointing pictures must look to the right">Turn to the other side</button>
            <label className={`upload ${busy ? 'off' : ''}`}>Change the picture<input type="file" accept={IMAGE_TYPES} disabled={busy}
              onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) add(f, current); }} /></label>
            {current !== 'stand' && <ConfirmButton label="Delete this picture" disabled={busy} onConfirm={() => change((c) => withoutPicture(c, current))} />}
          </div>
        )}
        {own && <label className="field"><span>Height on stage</span><input type="number" min={50} step={10} key={own.height} defaultValue={own.height} title="The stage is 1080 high"
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} onBlur={(e) => { const v = +e.target.value; if (v >= 20 && v !== own.height) change((c) => ({ ...c, height: v })); }} /></label>}
        {own && <ConfirmButton label={usedIn.length ? 'In use' : 'Delete character'} disabled={busy || usedIn.length > 0} title={usedIn.length ? `Used in: ${usedIn.join(', ')}` : 'Delete from this browser'} onConfirm={onRemove} />}
      </div>

      <div className="boxes">
        {!locked && (
          <label className={`dropzone ${over === 'all' ? 'over' : ''} ${busy ? 'off' : ''}`} {...drop('')}>
            <b>{busy ? 'Working on your pictures…' : 'Drop all your pictures here, or click to choose them'}</b>
            <span>One picture = one action. Files called stand, sit or walk-1 find their box. For other names the studio asks you.</span>
            <input type="file" multiple accept={IMAGE_TYPES} disabled={busy} aria-label="Add pictures" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) add(f); }} />
          </label>
        )}
        {locked && <p className="hint">This character is built in: you can use it, but not change it. Press <b>+ New character</b> to make your own.</p>}
        {waiting.length > 0 && (
          <div className="waiting" role="group" aria-label="What do these pictures show?">
            <b>What do these pictures show?</b>
            {waiting.map((w) => (
              <div key={w.id}><img src={w.url} alt="" /><small title={w.file}>{w.file}</small>
                <select aria-label={`What ${w.file} shows`} value="" disabled={busy} onChange={(e) => {
                  let n: string | null = e.target.value;
                  if (n === '*') n = customName(mine);
                  if (n) answer(w, n);
                }}>
                  <option value="">Choose…</option>
                  {GROUPS.map((g) => <optgroup key={g.title} label={g.title}>{g.slots.map((s) => <option key={s.name} value={s.name}>{pictureLabel(s.name)}{has(s.name) ? ' (replace)' : ''}</option>)}</optgroup>)}
                  {newName && <option value="*">{pictureLabel(newName)} (your own)</option>}
                </select>
                <button aria-label={`Do not use ${w.file}`} onClick={() => setWaiting((list) => list.filter((x) => x.id !== w.id))}>×</button></div>
            ))}
          </div>
        )}
        {GROUPS.map((g) => {
          const names = g.slots.flatMap((s) => { const m = more(s.name); return m ? [s.name, m] : [s.name]; }).filter((n) => !locked || has(n));
          return names.length > 0 && (
            <section key={g.title}><h3>{g.title}</h3>{!locked && <p className="hint">{g.hint}</p>}
              <div className="slots">{names.map((n) => slot(n, !standard.includes(n)))}</div></section>
          );
        })}
        {(others.length > 0 || !locked) && (
          <section><h3>{locked ? 'Other' : 'Your own actions'}</h3>
            <div className="slots">
              {others.map((n) => slot(n))}
              {others.flatMap((n) => more(n) ?? []).map((n) => slot(n, true))}
              {!locked && newName && !has(newName) && !standard.includes(newName) && slot(newName)}
            </div>
            {!locked && <label className="field own"><span>Name of a new action</span><input value={mine} placeholder="eat bread" aria-label="Name of a new action" onChange={(e) => setMine(e.target.value)} /></label>}
            {!locked && newName && Object.hasOwn(ACTIONS, newName) && has(newName) && <p className="hint">This action already has a picture.</p>}
          </section>
        )}
      </div>
    </div>
  );
}
