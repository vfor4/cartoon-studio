// Screen 1: everything you can use in a video, and the buttons to add your own.
import { useState, type ReactNode } from 'react';
import { partPicture, type AssetDef, type Buffers, type Library, type Project, type PuppetDef } from '../engine';
import { IMAGE_TYPES, freeId, isTaken, matchVoices, readCharacter, readPicture, slug, spriteSize, usedIn, type Material } from './materials';
import { assetPicture } from './Panels';

export interface VoiceTarget { scene: string; line: string }

const PIECES = [['head', 'Head'], ['torso', 'Body'], ['arm_l', 'Left arm'], ['arm_r', 'Right arm'], ['leg_l', 'Left leg'], ['leg_r', 'Right leg']];
const LAYERS = ['leg_l', 'leg_r', 'hips', 'arm_l', 'arm_r', 'torso', 'head'];
const GROUPS = ['Characters', 'Backgrounds', 'Props (objects)', 'Voices', 'Music'] as const;
type Group = (typeof GROUPS)[number];
const wide = (w: number, h: number) => Math.abs(w / h - 16 / 9) < 0.02;

/** The whole character, put together from its pieces. */
function WholePuppet({ def }: { def: PuppetDef }) {
  const [w, h] = def.size;
  return (
    <div className="whole" style={{ aspectRatio: `${w} / ${h}` }}>
      {LAYERS.map((layer) => {
        const name = layer === 'head' ? `head_${def.faces[0]}` : layer;
        const p = def.parts[name];
        return p && <img key={layer} src={partPicture(def, name)} alt="" style={{
          left: `${(p.x / w) * 100}%`, top: `${(p.y / h) * 100}%`, width: `${(p.w / w) * 100}%`, height: `${(p.h / h) * 100}%` }} />;
      })}
    </div>
  );
}

function Upload({ label, accept, folder, onFiles, disabled }: {
  label: string; accept?: string; folder?: boolean; disabled: boolean; onFiles: (files: File[]) => void;
}) {
  return (
    <label className={`upload small ${disabled ? 'off' : ''}`}>{label}
      <input type="file" multiple accept={accept} webkitdirectory={folder ? '' : undefined} disabled={disabled}
        onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) onFiles(files); }} />
    </label>
  );
}

/** A text or number box that is saved when you leave it or press Enter. */
function Edit({ label, value, type = 'text', onSave }: { label: string; value: string | number; type?: string; onSave: (v: string) => void }) {
  return <input key={String(value)} type={type} min={type === 'number' ? 1 : undefined} aria-label={label} title={label} defaultValue={value}
    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== String(value)) onSave(v); else e.target.value = String(value); }} />;
}

export function MaterialsScreen({ lib, list, project, buffers, busy, save, remove, onVoices, readMusic, onMusic, work }: {
  lib: Library; list: Material[]; project: Project; buffers: Buffers; busy: boolean;
  save: (items: Material[]) => Promise<void>; remove: (m: Material) => void;
  onVoices: (items: { file: File; to: VoiceTarget }[]) => Promise<string[]>;
  readMusic: (file: File) => Promise<{ src: string; seconds: number } | null>;
  onMusic: (m: Extract<Material, { kind: 'music' }>) => void;
  /** Runs one upload at a time. */
  work: (job: () => Promise<void>) => void;
}) {
  const [group, setGroup] = useState<Group>('Characters');
  const [shown, setShown] = useState('');
  const [notes, setNotes] = useState<{ title: string; items: string[] } | null>(null);

  const isCharacter = (a: AssetDef) => a.type === 'puppet' || a.role === 'character';
  const characters = Object.values(lib.assets).filter(isCharacter);
  const props = Object.values(lib.assets).filter((a) => !isCharacter(a));
  const backgrounds = Object.values(lib.backgrounds);
  const music = list.filter((m) => m.kind === 'music');
  const lines = project.scenes.flatMap((s) => s.lines.map((line) => ({ scene: s, line })));
  const character = characters.find((c) => c.id === shown) ?? characters[0];
  const counts: Record<Group, number> = { Characters: characters.length, Backgrounds: backgrounds.length, 'Props (objects)': props.length,
    Voices: lines.length, Music: music.length };

  const mine = (id: string, background = false) =>
    list.find((m) => m.id === id && m.kind !== 'music' && (m.kind === 'background') === background);
  const note = (title: string, items: string[]) => setNotes(items.length ? { title, items } : null);

  const addPictures = (files: File[], kind: 'background' | 'character' | 'prop') => work(async () => {
    const add: Material[] = [], problems: string[] = [];
    for (const file of files) {
      try {
        const p = await readPicture(file);
        const type = kind === 'background' ? 'background' : 'sprite';
        const taken = isTaken(lib, type, list);
        const base = { id: freeId(p.name, (id) => taken(id) || add.some((m) => m.id === id)), name: p.name, image: p.image };
        if (type === 'background') {
          add.push({ ...base, kind: 'background', size: p.size });
          if (!wide(...p.size)) problems.push(`"${p.name}" was added. It is ${p.size[0]}×${p.size[1]}, not 16:9, so its edges are cut off.`);
        } else {
          add.push({ ...base, kind: 'sprite', size: spriteSize(p.size), height: kind === 'character' ? 400 : 200, shadow: kind === 'character', role: kind as 'character' | 'prop' });
          if (!p.transparent) problems.push(`"${p.name}" was added, but it has no transparent background. It will look like a box on the stage.`);
        }
      } catch (e) { problems.push((e as Error).message); }
    }
    if (add.length) await save(add);
    if (kind === 'character' && add.length) setShown(add[0].id);
    note('Please check', problems);
  });

  const addCharacter = (files: File[]) => work(async () => {
    const c = await readCharacter(files);
    if ('problems' in c) return note('This character was not added. Fix these things in the folder, then upload it again:', c.problems);
    const id = freeId(c.name, isTaken(lib, 'puppet', list));
    await save([{ kind: 'puppet', id, name: c.name, def: c.def, pictures: c.pictures }]);
    setShown(id);
    setNotes(null);
  });

  const addVoices = (files: File[]) => work(async () => {
    const { pairs, rest } = matchVoices(files.map((f) => f.name), lines.length);
    const failed = await onVoices(pairs.map(({ file, line }) => ({ file: files[file], to: { scene: lines[line].scene.id, line: lines[line].line.id } })));
    note('These voice files were not used', [
      ...rest.map((name) => `${name}: start the name with the number of the line, for example 01_narrator.wav. Use each number once.`),
      ...failed.map((name) => `${name}: this browser cannot read the sound.`)]);
  });

  const addMusic = (files: File[]) => work(async () => {
    const add: Material[] = [], failed: string[] = [];
    for (const file of files) {
      const sound = await readMusic(file);
      const name = file.name.replace(/\.[^.]+$/, '') || 'Music';
      if (sound) add.push({ kind: 'music', id: freeId(name, isTaken(lib, 'music', [...list, ...add])), name, src: sound.src, seconds: sound.seconds });
      else failed.push(`${file.name}: this browser cannot read the sound.`);
    }
    if (add.length) await save(add);
    note('These music files were not added', failed);
  });

  const deleteButton = (m: Material, scenes: string[] = []) => (
    <button className="danger" disabled={busy || scenes.length > 0} title={scenes.length ? `Used in: ${scenes.join(', ')}` : 'Delete from this browser'}
      onClick={() => window.confirm(`Delete "${m.name}" from this browser? You cannot undo this.`) && remove(m)}>{scenes.length ? 'In use' : 'Delete'}</button>
  );
  const nameOf = (m: Material | undefined, name: string) => m
    ? <Edit label="Name" value={name} onSave={(v) => work(() => save([{ ...m, name: v }]))} />
    : <span><b>{name}</b> <small>built in</small></span>;
  const spriteRow = (a: AssetDef) => {
    const m = mine(a.id);
    return (
      <div className="item" key={a.id}>
        <img src={assetPicture(lib, a.id)} alt="" />
        {nameOf(m, a.name)}
        {m?.kind === 'sprite' && (<>
          <Edit label="Height on the stage (the stage is 1080 high)" type="number" value={m.height}
            onSave={(v) => +v > 0 && work(() => save([{ ...m, height: +v }]))} />
          {deleteButton(m, usedIn(project, 'asset', a.id))}
        </>)}
      </div>
    );
  };
  const section = (name: Group, hint: string, upload: ReactNode, children: ReactNode) => (
    <section className="card" id={`group-${GROUPS.indexOf(name)}`}>
      <header><h3>{name}</h3>{upload}</header>
      {children}
      <p className="hint">{hint}</p>
    </section>
  );
  const own = character && mine(character.id);

  return (
    <div className="materials">
      <nav aria-label="Materials">
        {GROUPS.map((g, i) => (
          <button key={g} className={g === group ? 'on' : ''} onClick={() => { setGroup(g); document.getElementById(`group-${i}`)?.scrollIntoView({ block: 'start' }); }}>
            {g}<b>{counts[g]}</b></button>
        ))}
      </nav>
      <div className="groups">
        {notes && (
          <div className="notes" role="alert"><button onClick={() => setNotes(null)} aria-label="Close">×</button>
            <b>{notes.title}</b><ul>{notes.items.map((t, i) => <li key={i}>{t}</li>)}</ul></div>
        )}
        {section('Characters', 'Easiest start: copy the folder public/library/characters/ti, change the pictures and character.json, then upload the folder.', <span>
          <Upload label="Upload character folder" folder disabled={busy} onFiles={addCharacter} />
          <Upload label="Upload one-picture character" accept={IMAGE_TYPES} disabled={busy} onFiles={(f) => addPictures(f, 'character')} />
        </span>, <>
          <div className="picker">
            {characters.map((c) => <button key={c.id} className={c.id === character?.id ? 'on' : ''} onClick={() => setShown(c.id)}>
              <img src={assetPicture(lib, c.id)} alt="" />{c.name}</button>)}
          </div>
          {character && (
            <div className="character">
              <div className="portrait">
                {character.type === 'puppet' ? <WholePuppet def={character} /> : <img src={character.image} alt="" />}
                {character.type === 'puppet' && nameOf(own, character.name)}
                {character.type === 'puppet' && own && deleteButton(own, usedIn(project, 'asset', character.id))}
              </div>
              {character.type === 'puppet' ? (
                <div>
                  <h3>A character = separate pieces, like a paper doll</h3>
                  <p className="hint">Each piece is one PNG file with a transparent background. The studio moves the pieces to make motion.</p>
                  <div className="pieces">{PIECES.map(([part, label]) => (
                    <figure key={part}><img src={partPicture(character, part === 'head' ? `head_${character.faces[0]}` : part)} alt="" /><figcaption>{label}</figcaption></figure>
                  ))}</div>
                  <h3>Faces (swap to show feeling)</h3>
                  <div className="pieces">{character.faces.map((f) => (
                    <figure key={f}><img src={partPicture(character, `head_${f}`)} alt="" /><figcaption>{f[0].toUpperCase() + f.slice(1)}</figcaption></figure>
                  ))}</div>
                </div>
              ) : (
                <div>
                  <h3>A character made of one picture</h3>
                  <p className="hint">It can walk, jump and shake as a whole. It has no moving arms and no faces.</p>
                  {spriteRow(character)}
                </div>
              )}
            </div>
          )}
        </>)}
        <div className="cards">
          {section('Backgrounds', '1920×1080 or bigger · no characters inside',
            <Upload label="Upload" accept={IMAGE_TYPES} disabled={busy} onFiles={(f) => addPictures(f, 'background')} />,
            backgrounds.map((b) => {
              const m = mine(b.id, true);
              return <div className="item tall" key={b.id}><img src={b.image} alt="" />{nameOf(m, b.name)}{m && deleteButton(m, usedIn(project, 'background', b.id))}</div>;
            }))}
          {section('Props (objects)', 'PNG or SVG with a transparent background',
            <Upload label="Upload" accept={IMAGE_TYPES} disabled={busy} onFiles={(f) => addPictures(f, 'prop')} />, props.map(spriteRow))}
          {section('Voices', 'One WAV or MP3 per line · quiet room · the number at the start of the file name gives the line',
            <Upload label="Upload" accept="audio/*" disabled={busy || !lines.length} onFiles={addVoices} />,
            <div className="voices">{lines.map(({ scene, line }, i) => {
              const asset = scene.objects.find((o) => o.id === line.who)?.asset;
              const ready = !!line.audio && buffers.has(line.audio.src);
              return (
                <div key={`${scene.id} ${line.id}`} title={line.text}>
                  <span><b>{String(i + 1).padStart(2, '0')}_{slug(asset ? lib.assets[asset]?.name ?? line.who : line.who)}</b> <small>{line.text}</small></span>
                  <em className={ready ? 'ready' : 'missing'}>{ready ? `Ready · ${line.audio!.seconds.toFixed(1)} s` : 'Missing'}</em>
                </div>
              );
            })}{!lines.length && <p>This project has no lines yet.</p>}</div>)}
          {section('Music', 'It plays through the whole video. Sound effects are not built yet.',
            <Upload label="Upload" accept="audio/*" disabled={busy} onFiles={addMusic} />, <>
              {project.music && !music.some((m) => m.kind === 'music' && m.src === project.music!.src) && <p>In this video: {project.music.name}</p>}
              {music.map((m) => m.kind === 'music' && (
                <div className="item" key={m.id}>
                  {nameOf(m, m.name)}<small>{m.seconds.toFixed(0)} s</small>
                  <button className={project.music?.src === m.src ? 'on' : ''} onClick={() => onMusic(m)}>{project.music?.src === m.src ? 'In this video' : 'Use'}</button>
                  {deleteButton(m)}
                </div>
              ))}
              {!music.length && !project.music && <p>No music yet.</p>}
            </>)}
        </div>
      </div>
    </div>
  );
}
