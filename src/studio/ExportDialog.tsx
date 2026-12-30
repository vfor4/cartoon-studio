import { useEffect, useRef, useState } from 'react';
import { missingSounds, mixSound, soundClips, type Buffers, type Library, type Project, type Timeline } from '../engine';
import { exportMp4, type ExportResult } from '../engine/export';
import type { StageRenderer } from '../engine/render';
import { loadSound, saveFile } from './files';

export function ExportDialog({ project, timeline, lib, renderer, buffers, onClose }: {
  project: Project; timeline: Timeline; lib: Library; renderer: StageRenderer; buffers: Buffers; onClose: () => void;
}) {
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<(ExportResult & { url: string }) | null>(null);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState<string[]>([]);
  const [anyway, setAnyway] = useState(false);
  const stop = useRef(new AbortController());

  useEffect(() => {
    const abort = (stop.current = new AbortController());
    let url = '';
    // a short wait, so that a test remount does not start two exports
    const timer = setTimeout(async () => {
      try {
        const clips = soundClips(project, timeline);
        const ready: Buffers = new Map(buffers);
        for (const src of new Set(clips.map((c) => c.src))) {
          const sound = ready.has(src) ? null : await loadSound(src);
          if (sound) ready.set(src, sound);
        }
        if (abort.signal.aborted) return;
        const lost = missingSounds(project, ready);
        if (lost.length && !anyway) return setMissing(lost);
        const audio = await mixSound(clips, ready, timeline.duration);
        const out = await exportMp4({ project, timeline, lib, renderer, audio, onProgress: setProgress, signal: abort.signal });
        url = URL.createObjectURL(out.blob);
        setResult({ ...out, url });
      } catch (e) {
        if (!abort.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      }
    }, 50);
    return () => { clearTimeout(timer); abort.abort(); if (url) URL.revokeObjectURL(url); };
  }, [anyway]);

  const name = project.title.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').replace(/[^\w ]+/g, '').trim().replace(/ +/g, '-') || 'video';
  const asking = missing.length > 0 && !anyway;
  return (
    <div className="modal">
      <div>
        <h3>Export video</h3>
        {error && <p className="error">{error}</p>}
        {asking && (<>
          <p className="error">These sounds are missing. They would be silent in the video:</p>
          <ul>{missing.map((m, i) => <li key={i}>{m}</li>)}</ul>
          <p>Close this window and add the files again, or export without them.</p>
          <button onClick={() => setAnyway(true)}>Export without them</button>
        </>)}
        {!error && !result && !asking && (<><progress value={progress} /><p>Drawing frames… {Math.round(progress * 100)}%. Keep this tab open.</p></>)}
        {result && (<>
          <video src={result.url} controls />
          <p>{(result.blob.size / 1e6).toFixed(1)} MB · {timeline.duration.toFixed(1)} s · 1920×1080 · video {result.videoCodec}
            {result.audioCodec ? ` · sound ${result.audioCodec}` : ' · no sound (no voice or music added)'}</p>
          <button className="primary" data-testid="download" onClick={() => saveFile(`${name}.mp4`, result.blob).catch((e) => setError(`Not saved: ${e.message ?? e.code}`))}>Download MP4</button>
        </>)}
        <button onClick={onClose}>{result || error || asking ? 'Close' : 'Cancel'}</button>
      </div>
    </div>
  );
}
