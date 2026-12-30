// Bottom: who does what, and when. One second is the same width everywhere.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { motionById, type Library, type Timeline as Times } from '../engine';
import { anchorFor, sceneOf, type Selection } from './editing';
import { newId } from './files';
import type { Store } from './store';

export function Timeline({ store, lib, timeline, time, seek, selection, select }: {
  store: Store; lib: Library; timeline: Times; time: number; seek: (t: number) => void;
  selection: Selection; select: (s: Selection) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    watch.observe(scroller.current!);
    return () => watch.disconnect();
  }, []);
  const px = Math.max(28, (width - 8) / Math.max(1, timeline.duration)); // pixels per second
  const drag = useRef<{ id: string; scene: string; x: number; start: number; seconds: number; resize: boolean; moved: boolean } | null>(null);

  const ids = [...new Set(store.project.scenes.flatMap((s) => s.objects.map((o) => o.id)))];
  const name = (id: string) => {
    const object = store.project.scenes.flatMap((s) => s.objects).find((o) => o.id === id)!;
    return (lib.assets[object.asset]?.name ?? id) + (id !== object.asset ? ` (${id})` : '');
  };

  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    seek(Math.min(timeline.duration - 0.01, Math.max(0, (e.clientX - r.left) / px)));
  };

  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || Math.abs(e.clientX - d.x) < 3 && !d.moved) return;
    if (!d.moved) { store.checkpoint(); d.moved = true; }
    const by = (e.clientX - d.x) / px;
    store.change((p) => {
      const a = sceneOf(p, d.scene).actions.find((x) => x.id === d.id)!;
      if (d.resize) a.seconds = Math.max(0.2, Math.round((d.seconds + by) * 10) / 10);
      else {
        const ts = timeline.scenes.find((s) => s.scene.id === d.scene)!;
        const start = Math.max(0, Math.round((d.start + by) * 10) / 10);
        delete a.line;
        Object.assign(a, anchorFor(ts, start));
      }
    }, false);
  };

  const addLine = () => {
    const ts = timeline.scenes.find((s) => time < s.start + s.duration) ?? timeline.scenes[timeline.scenes.length - 1];
    const id = newId('l');
    store.change((p) => { sceneOf(p, ts.scene.id).lines.push({ id, who: 'narrator', text: 'Câu mới', seconds: 2 }); });
    select({ type: 'line', id });
  };

  const total = timeline.duration * px;
  const step = px > 45 ? 1 : 5;
  return (
    <section className="timeline">
      <div className="labels">
        <b>TIMELINE</b>
        {ids.map((id) => <span key={id}>{name(id)}</span>)}
        <span>Voice <button onClick={addLine} title="Add a line to this scene">+ line</button></span>
        <span>Music</span>
      </div>
      <div className="tracks" ref={scroller}>
        <div style={{ width: total, position: 'relative' }}>
          <div className="ruler" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrub(e); }}
            onPointerMove={(e) => e.buttons === 1 && scrub(e)}>
            {Array.from({ length: Math.floor(timeline.duration / step) + 1 }, (_, i) => (
              <i key={i} style={{ left: i * step * px }}>{i * step}s</i>
            ))}
          </div>
          {ids.map((id) => (
            <div className="track" key={id}>
              {timeline.scenes.flatMap((ts) => ts.actions.filter((a) => a.target === id).map((a) => (
                <button key={ts.scene.id + a.id}
                  className={`block motion ${selection?.type === 'action' && selection.id === a.id ? 'on' : ''}`}
                  style={{ left: (ts.start + a.start) * px, width: Math.max(14, a.seconds * px) }}
                  onPointerDown={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    drag.current = { id: a.id, scene: ts.scene.id, x: e.clientX, start: a.start, seconds: a.seconds, resize: r.right - e.clientX < 8, moved: false };
                    e.currentTarget.setPointerCapture(e.pointerId);
                    if (time < ts.start || time >= ts.start + ts.duration) seek(ts.start + a.start + a.seconds / 2);
                    select({ type: 'action', id: a.id });
                  }}
                  onPointerMove={move} onPointerUp={() => (drag.current = null)}>
                  {a.motion === 'face' && a.face ? a.face[0].toUpperCase() + a.face.slice(1) : motionById(a.motion)?.label}
                </button>
              )))}
            </div>
          ))}
          <div className="track">
            {timeline.scenes.flatMap((ts) => ts.lines.map((l) => (
              <button key={l.id} className={`block voice ${l.audio ? 'ready' : ''} ${selection?.type === 'line' && selection.id === l.id ? 'on' : ''}`}
                style={{ left: (ts.start + l.start) * px, width: l.duration * px }} title={l.text}
                onClick={() => { seek(ts.start + l.start + 0.05); select({ type: 'line', id: l.id }); }}>
                {l.audio ? '🔊 ' : ''}{l.text}
              </button>
            )))}
          </div>
          <div className="track">
            {store.project.music && <div className="block music" style={{ left: 0, width: total }}>{store.project.music.name}</div>}
          </div>
          {timeline.scenes.slice(1).map((s) => <div key={s.scene.id} className="cut" style={{ left: s.start * px }} />)}
          <div className="playhead" style={{ left: time * px }} />
        </div>
      </div>
    </section>
  );
}
