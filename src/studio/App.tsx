import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildTimeline, goesOut, loadLibrary, missingSounds, playClips, sceneAt, soundClips, validateProject,
  type AudioRef, type Buffers, type Library, type Project } from '../engine';
import { StageRenderer } from '../engine/render';
import { addObject, sceneOf, type Selection } from './editing';
import { ConfirmButton } from './ConfirmButton';
import { ExportDialog } from './ExportDialog';
import { decodeSound, fromDataUrl, loadSound, newId, projectFile, putAudio, saveFile } from './files';
import { importMaterials, loadMaterials, materialKey, materialsOf, mergeLibrary, pack, storeMaterial, dropMaterial, type Material } from './materials';
import { MaterialsScreen, type VoiceTarget } from './MaterialsScreen';
import { ScenesPanel } from './Panels';
import { Properties } from './Properties';
import { forgetProject, keepProject, keptProjects, openSaved } from './rescue';
import { upgradeProject } from './upgrade';
import { Stage } from './Stage';
import { savedText, useDraft, useProject } from './store';
import { StoryScreen } from './StoryScreen';
import { Timeline } from './Timeline';

interface Loaded {
  /** The built-in library, and your own materials. */
  base: Library; materials: Material[];
  renderer: StageRenderer; project: Project; demo: Project;
  /** Saved projects that could not be opened, newest last. */
  kept: string[];
  notice: string;
}

const readJson = async (path: string) => {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`Cannot read ${path}`);
  return r.json().catch(() => { throw new Error(`${path} is missing or is not a correct JSON file`); });
};

let loading: Promise<Loaded> | null = null;
async function load(): Promise<Loaded> {
  const base = await loadLibrary('library', readJson);
  const materials = await loadMaterials();
  const lib = mergeLibrary(base, materials);
  const demo = (await readJson('projects/demo.json')) as Project;
  const raw = savedText();
  const saved = openSaved(raw, lib);
  let kept: string[] = [], notice = '';
  if (raw && saved.problems.length) {
    const stored = keepProject(raw, localStorage);
    kept = [raw];
    notice = `Your last project could not be opened, so the example is shown. ${saved.problems.slice(0, 3).join(' ')}`
      + (stored ? '' : ' The browser has no room to keep it: download it now.');
  }
  try { kept = [...new Set([...keptProjects(localStorage), ...kept])]; } catch { /* storage is off */ }
  const renderer = await StageRenderer.create(lib);
  if (renderer.problems.length) {
    const more = renderer.problems.length - 3;
    notice = `${notice} Some pictures are missing and are not drawn. ${renderer.problems.slice(0, 3).join('; ')}${more > 0 ? `; and ${more} more` : ''}.`.trim();
  }
  return { base, materials, demo, project: saved.project ?? demo, renderer, kept, notice };
}

export function App() {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { (loading ??= load()).then(setData, (e) => setError(String(e.message ?? e))); }, []);
  if (error) return <p className="splash">The studio could not start: {error}</p>;
  if (!data) return <p className="splash">Opening the studio…</p>;
  return <Studio {...data} />;
}

function Studio({ base, materials: stored, renderer, project: initial, demo, kept: keptAtStart, notice }: Loaded) {
  const store = useProject(initial);
  const { project } = store;
  const [materials, setMaterials] = useState(stored);
  const lib = useMemo(() => mergeLibrary(base, materials), [base, materials]);
  const [screen, setScreen] = useState<'materials' | 'story' | 'studio'>('studio');
  const [draft, setDraft] = useDraft();
  const [busy, setBusy] = useState(false);
  const timeline = useMemo(() => buildTimeline(project), [project]);
  const [time, setTime] = useState(3);
  /** `until`: stops there. `run` starts it again when it is already playing. */
  const [playback, setPlayback] = useState<{ until?: number; run: number } | null>(null);
  const playing = playback !== null;
  const stop = () => setPlayback(null);
  const [selection, select] = useState<Selection>(null);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState(notice);
  const [kept, setKept] = useState(keptAtStart);
  const [hideKept, setHideKept] = useState(false);
  const [buffers, setBuffers] = useState<Buffers>(new Map());
  const audioContext = useRef<AudioContext | null>(null);

  const now = Math.min(time, Math.max(0, timeline.duration - 0.001));
  const ts = sceneAt(timeline, now);
  const selectedAction = selection?.type === 'action' ? selection.id : null;
  const selectedObject = selection?.type === 'object' ? selection.id
    : selection?.type === 'action' ? ts.scene.actions.find((a) => a.id === selection.id)?.target ?? null : null;
  const context = () => (audioContext.current ??= new AudioContext());
  const seek = useCallback((t: number) => { setPlayback(null); setTime(Math.max(0, t)); }, []);

  // Decode any voice or music file that is not ready yet.
  useEffect(() => {
    const wanted = soundClips(project, timeline).map((c) => c.src).filter((src) => !buffers.has(src));
    if (!wanted.length) return;
    let gone = false;
    (async () => {
      const found: [string, AudioBuffer][] = [];
      for (const src of new Set(wanted)) {
        const sound = await loadSound(src);
        if (sound) found.push([src, sound]);
      }
      if (gone) return;
      const lost = missingSounds(project, new Map([...buffers, ...found]));
      if (lost.length) setMessage(`Sound missing. Add the file again: ${lost.join(', ')}`);
      if (found.length) setBuffers((old) => new Map([...old, ...found]));
    })();
    return () => { gone = true; };
  }, [project, timeline, buffers]);

  // Playback: the clock moves, the Stage draws. An edit that changes the sound or the
  // length starts it again from the same moment; other edits don't interrupt the sound.
  const clips = useMemo(() => soundClips(project, timeline), [project, timeline]);
  const heard = JSON.stringify([timeline.duration, clips.map((c) => [c, buffers.has(c.src)])]);
  useEffect(() => {
    if (!playback) return;
    const from = now, end = Math.min(playback.until ?? Infinity, timeline.duration);
    const stopSound = playClips(context(), clips, buffers, from);
    const began = performance.now();
    let frame = requestAnimationFrame(function tick() {
      const t = from + (performance.now() - began) / 1000;
      if (t >= end) { setTime(end - 0.001); setPlayback(null); return; }
      setTime(t);
      frame = requestAnimationFrame(tick);
    });
    return () => { cancelAnimationFrame(frame); stopSound(); };
  }, [playback, heard]);

  const togglePlay = () => {
    if (!playing) {
      void context().resume();
      if (now >= timeline.duration - 0.1) setTime(0); // at the end: play from the start
    }
    setPlayback(playing ? null : { run: 0 });
  };

  /** Shows one action from its beginning to its end. */
  const playAction = (p: Project, scene: string, action: string) => {
    const s = buildTimeline(p).scenes.find((x) => x.scene.id === scene)!, a = s.actions.find((x) => x.id === action);
    if (!a) return;
    void context().resume();
    const next = s.actions.filter((x) => x.target === a.target && x.start > a.start)[0]?.start ?? Infinity;
    setTime(s.start + a.start);
    // a little longer, to see how it ends
    setPlayback((old) => ({ until: s.start + Math.min(a.start + a.seconds + (goesOut(a) ? 0 : 0.3), next, s.duration), run: (old?.run ?? 0) + 1 }));
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select') || exporting || screen !== 'studio') return;
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? store.redo() : store.undo(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  async function addSound(file: File, tell = true): Promise<AudioRef | null> {
    try {
      const buffer = await decodeSound(await file.arrayBuffer());
      const key = newId('snd');
      await putAudio(key, file);
      setBuffers((old) => new Map(old).set(`idb:${key}`, buffer));
      return { src: `idb:${key}`, name: file.name, seconds: Math.round(buffer.duration * 100) / 100 };
    } catch {
      if (tell) setMessage(`"${file.name}" is not a sound file this browser can read.`);
      return null;
    }
  }

  const sceneStart = (id: string) => {
    const s = timeline.scenes.find((x) => x.scene.id === id)!;
    return s.start + Math.min(2.5, s.duration / 2);
  };

  const addScene = (background: string) => {
    const id = newId('s');
    store.change((p) => {
      p.scenes.push({ id, name: lib.backgrounds[background].name, background,
        objects: [], lines: [], actions: [] });
    });
    select(null);
    seek(timeline.duration + 0.5);
  };

  const add = (asset: string) => {
    const next = structuredClone(project);
    const id = addObject(next, ts.scene.id, asset, 960, lib.assets[asset].role === 'character' ? 1000 : 900);
    store.replace(next);
    select({ type: 'object', id });
  };

  /** Loads the pictures first, so the stage never draws something it does not have. */
  const showMaterials = async (next: Material[]) => {
    await renderer.setLibrary(mergeLibrary(base, next));
    setMaterials(next);
  };
  const saveMaterials = async (items: Material[]) => {
    const keys = new Set(items.map(materialKey));
    const old = new Map(items.map((m) => [materialKey(m), m]));
    const known = new Set(materials.map(materialKey));
    await showMaterials([...materials.map((m) => old.get(materialKey(m)) ?? m), ...items.filter((m) => !known.has(materialKey(m)))]);
    const kept = await Promise.all(items.map(storeMaterial));
    if (kept.includes(false)) setMessage(`The browser did not store ${keys.size > 1 ? 'all files' : 'this file'}. It works until you close the page. Press Save to keep your project with its files.`);
  };
  const removeMaterial = (m: Material) => work(async () => {
    await dropMaterial(m);
    await showMaterials(materials.filter((x) => x !== m));
  });
  const work = (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    job().catch((e) => setMessage(`That did not work: ${(e as Error).message ?? e}`)).finally(() => setBusy(false));
  };

  /** Adds voice files to lines. Returns the names of the files that could not be read. */
  async function addVoices(items: { file: File; to: VoiceTarget }[]): Promise<string[]> {
    const failed: string[] = [], ready: { to: VoiceTarget; audio: AudioRef }[] = [];
    for (const { file, to } of items) {
      const audio = await addSound(file, false);
      if (audio) ready.push({ to, audio }); else failed.push(file.name);
    }
    if (ready.length) store.change((p) => {
      for (const { to, audio } of ready) {
        const line = p.scenes.find((s) => s.id === to.scene)?.lines.find((l) => l.id === to.line);
        if (line) line.audio = audio;
      }
    });
    return failed;
  }

  const packUsed = (p: Project) => Promise.all(materialsOf(p, materials).map(pack));
  const download = async (name: string, text: string, packMaterials = packUsed) => {
    try { await saveFile(name, await projectFile(text, packMaterials)); }
    catch (e) { setMessage(`Not saved: ${(e as Error).message ?? (e as { code?: string }).code}`); }
  };
  const saveProject = () => download('cartoon-project.json', JSON.stringify(project));

  const oldProject = kept[kept.length - 1];
  // a damaged project may not even have scenes; its text is still worth keeping
  const packOld = async (p: Project) => { try { return await packUsed(p); } catch { return []; } };
  const forget = () => {
    forgetProject(oldProject, localStorage);
    setKept(kept.slice(0, -1));
  };

  async function openProject(file: File) {
    try {
      const { files = {}, materials: packed, ...read } = JSON.parse(await file.text());
      let next = read, added: Material[];
      try { added = await importMaterials(next, packed, materials, base); }
      catch (e) { return setMessage(`Cannot open this file: ${(e as Error).message}.`); }
      const all = mergeLibrary(base, [...materials, ...added]);
      next = upgradeProject(next, all);
      const problems = validateProject(next, all);
      if (problems.length) return setMessage(`Cannot open this file. ${problems.slice(0, 3).join(' ')}`);
      for (const [key, url] of Object.entries(files)) await putAudio(key, fromDataUrl(url as string));
      setMessage('');
      if (added.length) await saveMaterials(added);
      store.replace(next as Project);
      setDraft(null);
      select(null); seek(0.5);
    } catch {
      setMessage('Cannot open this file: it is not a project file.');
    }
  }

  return (
    <div className="studio">
      <header className="top">
        <div><b>Cartoon Studio</b>
          <input className="title" aria-label="Project title" value={project.title} onChange={(e) => store.change((p) => { p.title = e.target.value; })} />
        </div>
        <nav>
          <button className={screen === 'materials' ? 'on' : ''} onClick={() => { stop(); setScreen('materials'); }}>1 · Materials</button>
          <button className={screen === 'story' ? 'on' : ''} onClick={() => { stop(); setScreen('story'); }}>2 · Story</button>
          <button className={screen === 'studio' ? 'on' : ''} onClick={() => setScreen('studio')}>3 · Studio</button>
        </nav>
        <div>
          <button onClick={store.undo} disabled={!store.canUndo}>Undo</button>
          <button onClick={store.redo} disabled={!store.canRedo}>Redo</button>
          <label className="upload small">Open<input type="file" accept=".json,application/json" onChange={(e) => { const f = e.target.files?.[0]; if (f) void openProject(f); e.target.value = ''; }} /></label>
          <button onClick={saveProject}>Save</button>
          <button onClick={() => { store.replace(structuredClone(demo)); setDraft(null); select(null); seek(3); }} title="Go back to the example story (Undo brings yours back)">Example</button>
          <button disabled title="Phase 3">Ask AI (later)</button>
          <button className="export" onClick={() => { stop(); setExporting(true); }}>Export video (MP4)</button>
        </div>
      </header>
      {message && <div className="message" role="alert">{message}<button onClick={() => setMessage('')}>×</button></div>}
      {oldProject && !hideKept && (
        <div className="message kept" role="status">
          <span>An older project that could not be opened is kept safe in this browser.</span>
          <button onClick={() => download('cartoon-project-old.json', oldProject, packOld)}>Download it</button>
          <ConfirmButton label="Delete it" onConfirm={forget} />
          <button onClick={() => setHideKept(true)} aria-label="Hide for now">×</button>
        </div>
      )}
      {screen === 'materials' && (
        <MaterialsScreen lib={lib} list={materials} project={project} buffers={buffers} busy={busy} work={work}
          save={saveMaterials} remove={removeMaterial} onVoices={addVoices} readMusic={(file) => addSound(file, false)}
          onMusic={(m) => store.change((p) => { p.music = { src: m.src, name: m.name, seconds: m.seconds, volume: p.music?.volume ?? 0.25 }; })} />
      )}
      {screen === 'story' && (
        <StoryScreen store={store} lib={lib} buffers={buffers} busy={busy} work={work} draft={draft} setDraft={setDraft} onVoices={addVoices}
          onShow={(scene, line) => {
            const s = timeline.scenes.find((x) => x.scene.id === scene)!;
            seek(s.start + s.lines.find((l) => l.id === line)!.start + 0.05);
            select({ type: 'line', id: line });
            setScreen('studio');
          }} />
      )}
      {screen === 'studio' && <div className="desk"><div className="bench"><div className="middle">
        <ScenesPanel lib={lib} timeline={timeline} sceneId={ts.scene.id} onAdd={add} onAddScene={addScene} onMaterials={() => { stop(); setScreen('materials'); }}
          onScene={(id) => { select(null); seek(sceneStart(id)); }} />
        <main>
          <div className="caption-row"><span>{sceneOf(project, ts.scene.id).name}</span><span>Preview · 16:9 · 1920×1080</span></div>
          <div className="fit">
            <Stage renderer={renderer} store={store} lib={lib} timeline={timeline} time={now} sceneId={ts.scene.id}
              selectedObject={playing ? null : selectedObject} selectedAction={playing ? null : selectedAction} select={(s) => { stop(); select(s); }}
              replay={(id) => playAction(store.project, ts.scene.id, id)} locked={exporting} />
          </div>
          <div className="transport">
            <button onClick={() => seek(0)} aria-label="Back to start">⏮</button>
            <button className="primary" data-testid="play" onClick={togglePlay}>{playing ? '❚❚ Pause' : '▶ Play'}</button>
            <span>{now.toFixed(1)} / {timeline.duration.toFixed(1)} s</span>
          </div>
        </main>
      </div>
      <Timeline store={store} lib={lib} timeline={timeline} time={now} seek={seek} scrub={(t) => { seek(t); if (selectedAction && selectedObject) select({ type: 'object', id: selectedObject }); }} selection={selection} select={select} />
      </div>
      <Properties store={store} lib={lib} ts={ts} timeline={timeline} time={now} selection={selection} select={select} seek={seek} play={playAction} onMaterials={() => { stop(); setScreen('materials'); }}
        onVoice={async (lineId, file) => {
          const audio = await addSound(file);
          if (audio) store.change((p) => { sceneOf(p, ts.scene.id).lines.find((l) => l.id === lineId)!.audio = audio; });
        }}
        onMusic={async (file) => {
          const audio = await addSound(file);
          if (audio) store.change((p) => { p.music = { ...audio, volume: 0.25 }; });
        }} />
      </div>}
      {exporting && <ExportDialog project={project} timeline={timeline} lib={lib} renderer={renderer} buffers={buffers}
        onClose={() => setExporting(false)} />}
    </div>
  );
}
