// Bottom: who does what, and when. One second is the same width everywhere.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { CAMERA, actionsOf, staysAfter, type Library, type Timeline as Times } from '../engine';
import { actionLabel, addCameraMove, anchorFor, queueOf, sceneOf, setQueue, type Selection } from './editing';
import { newId } from './files';
import type { Store } from './store';

export function Timeline({ store, lib, timeline, time, seek, scrub: moveTo, selection, select }: {
  store: Store; lib: Library; timeline: Times; time: number; seek: (t: number) => void;
  /** Moves the red line by hand. */
  scrub: (t: number) => void;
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
  const drag = useRef<{ id: string; target: string; scene: string; x: number; start: number; seconds: number; resize: boolean; moved: boolean;
    /** The queue as it was when the drag began, so that the others go back when you go back. */
    queue: { id: string; start: number; seconds: number }[] } | null>(null);

  const ids = [...new Set(store.project.scenes.flatMap((s) => s.objects.map((o) => o.id)))];
  const name = (id: string) => {
    const object = store.project.scenes.flatMap((s) => s.objects).find((o) => o.id === id);
    if (!object) return id;
    return (lib.assets[object.asset]?.name ?? id) + (id !== object.asset ? ` (${id})` : '');
  };

  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    moveTo(Math.min(timeline.duration - 0.01, Math.max(0, (e.clientX - r.left) / px)));
  };

  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || Math.abs(e.clientX - d.x) < 3 && !d.moved) return;
    if (!d.moved) { store.checkpoint(); d.moved = true; }
    const by = (e.clientX - d.x) / px;
    const ts = timeline.scenes.find((s) => s.scene.id === d.scene)!;
    if (d.target !== CAMERA) return store.change((p) => {
      const scene = sceneOf(p, d.scene);
      if (d.resize) {
        scene.actions.find((x) => x.id === d.id)!.seconds = Math.max(0.2, Math.round((d.seconds + by) * 10) / 10);
        return setQueue(scene, ts, d.target, d.queue);
      }
      const start = Math.max(0, Math.round((d.start + by) * 10) / 10);
      const others = d.queue.filter((q) => q.id !== d.id);
      const index = others.filter((q) => q.start + q.seconds / 2 < start).length;
      setQueue(scene, ts, d.target, [...others.slice(0, index), { id: d.id, start }, ...others.slice(index)]);
    }, false);
    store.change((p) => {
      const a = sceneOf(p, d.scene).actions.find((x) => x.id === d.id)!;
      if (d.resize) a.seconds = Math.max(0.2, Math.round((d.seconds + by) * 10) / 10);
      else {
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

  const addCamera = () => {
    const next = structuredClone(store.project);
    const added = addCameraMove(next, timeline, time);
    store.replace(next);
    select({ type: 'action', id: added.id });
    seek(time + added.seconds - 0.01); // show where it ends
  };

  const total = timeline.duration * px;
  const step = px > 45 ? 1 : 5;
  return (
    <section className="timeline">
      <div className="labels">
        <b>TIMELINE</b>
        <span>Camera <button onClick={addCamera} title="Add a camera move at the playhead">+ move</button></span>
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
          {[CAMERA, ...ids].map((id) => (
            <div className="track" key={id}>
              {timeline.scenes.flatMap((ts) => queueOf(ts, id).map((a, i, queue) => {
                const def = lib.assets[ts.scene.objects.find((o) => o.id === id)?.asset ?? ''];
                const lost = def && !actionsOf(def).has(a.motion);
                const end = a.start + a.seconds, until = (queue[i + 1]?.start ?? ts.duration) - end;
                return [
                  id !== CAMERA && staysAfter(a) && until * px > 3 && <i key={`${ts.scene.id}${a.id}tail`} className="tail" title="It stays like this" style={{ left: (ts.start + end) * px, width: until * px }} />,
                  <button key={ts.scene.id + a.id}
                    className={`block motion ${id === CAMERA ? 'camera' : ''} ${lost ? 'lost' : ''} ${selection?.type === 'action' && selection.id === a.id ? 'on' : ''}`}
                    title={lost ? `There is no picture "${a.motion}"` : actionLabel(a, name)}
                    style={{ left: (ts.start + a.start) * px, width: Math.max(14, a.seconds * px - 1) }}
                    onPointerDown={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      drag.current = { id: a.id, target: id, scene: ts.scene.id, x: e.clientX, start: a.start, seconds: a.seconds, resize: r.right - e.clientX < 8, moved: false,
                        queue: queue.map(({ id, start, seconds }) => ({ id, start, seconds })) };
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={move} onPointerUp={() => {
                      // show the moment that was clicked
                      const at = ts.start + a.start;
                      if (!drag.current?.moved && (time < at || time > at + a.seconds)) seek(at + a.seconds * 0.6);
                      drag.current = null;
                      select({ type: 'action', id: a.id });
                    }} onClick={() => select({ type: 'action', id: a.id })}>
                    {actionLabel(a, name)}
                  </button>];
              }))}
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
