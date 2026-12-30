// The preview: the engine's picture, plus selecting and dragging on top of it.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { STAGE_H, STAGE_W, comesIn, evaluate, evaluateObject, type Library, type Timeline } from '../engine';
import type { Box, StageRenderer } from '../engine/render';
import { addObject, placeAt, sceneOf, type Selection } from './editing';
import type { Store } from './store';

interface Place { x: number; y: number }
interface Ghost { id: string; image: string; flip: boolean; from: Place; at: Place; left: number; top: number; w: number; h: number }

export function Stage(props: {
  renderer: StageRenderer; store: Store; lib: Library; timeline: Timeline; time: number;
  sceneId: string; selectedObject: string | null; locked: boolean;
  /** The selected action, if it goes to a place. Its end is shown as a see-through copy. */
  selectedAction: string | null;
  select: (s: Selection) => void; replay: (action: string) => void;
}) {
  const { renderer, store, lib, timeline, time, sceneId, selectedObject, selectedAction, locked, select, replay } = props;
  const host = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const pull = useRef<{ dx: number; dy: number; moved: boolean; toStage: (at: Place) => Place } | null>(null);
  const drag = useRef<{ id: string; dx: number; dy: number; moved: boolean; toStage: (at: Place) => Place } | null>(null);

  useEffect(() => { host.current!.prepend(renderer.canvas); }, [renderer]);

  useEffect(() => {
    if (locked) return; // the exporter is using the canvas
    renderer.draw(evaluate(store.project, timeline, lib, time));
    setBox(selectedObject ? renderer.bounds(selectedObject) : null);
    setGhost(findGhost());
  }, [renderer, store.project, timeline, lib, time, selectedObject, selectedAction, locked]);

  const ts = timeline.scenes.find((s) => s.scene.id === sceneId)!;
  const findGhost = (): Ghost | null => {
    const a = ts.actions.find((x) => x.id === selectedAction);
    const object = a && ts.scene.objects.find((o) => o.id === a.target), def = object && lib.assets[object.asset];
    if (!a || !def || a.toX === undefined || a.toY === undefined || !(a.go === 'to' || comesIn(a))) return null;
    const now = evaluateObject(ts, object, time - ts.start, lib, 0);
    if (now.visible && Math.hypot(now.x - a.toX, now.y - a.toY) < 12) return null; // it is there already
    const end = evaluateObject(ts, object, a.start + a.seconds, lib, 0, ts.actions.filter((x) => x.target === a.target && x.start <= a.start));
    const p = def.pictures[end.picture] ?? def.pictures.stand, at = renderer.toPicture({ x: a.toX, y: a.toY });
    const h = def.height * p.tall * object.size * at.zoom, w = (h * p.size[0]) / p.size[1];
    const foot = ((end.flip ? p.size[0] - p.feet : p.feet) / p.size[0]) * w;
    return { id: a.id, image: p.image, flip: end.flip, from: renderer.toPicture(now.visible ? now : { x: a.toX, y: a.toY }), at, left: at.x - foot, top: at.y - h, w, h };
  };

  const point = (e: { clientX: number; clientY: number }) => {
    const r = host.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * STAGE_W, y: ((e.clientY - r.top) / r.height) * STAGE_H };
  };

  const down = (e: PointerEvent) => {
    const at = point(e);
    const scene = sceneOf(store.project, sceneId);
    // front objects first
    const hit = [...scene.objects].reverse().find((o) => {
      const b = renderer.bounds(o.id);
      return b && at.x >= b.x && at.x <= b.x + b.w && at.y >= b.y && at.y <= b.y + b.h;
    });
    if (!hit) return select(null);
    select({ type: 'object', id: hit.id });
    const current = placeAt(scene, ts, hit.id, time - ts.start);
    // the view of this moment, also when the camera follows the object while you drag it
    const toStage = renderer.toStage(), from = toStage(at);
    drag.current = { id: hit.id, dx: from.x - current.x, dy: from.y - current.y, moved: false, toStage };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const at = d.toStage(point(e));
    if (!d.moved) { store.checkpoint(); d.moved = true; }
    store.change((p) => placeAt(sceneOf(p, sceneId), ts, d.id, time - ts.start).set(at.x - d.dx, at.y - d.dy), false);
  };

  const setEnd = (at: Place) => store.change((p) => {
    const a = sceneOf(p, sceneId).actions.find((x) => x.id === ghost!.id)!;
    a.toX = Math.round(at.x); a.toY = Math.round(at.y);
  }, false);

  return (
    <div className="stage" ref={host}
      onPointerDown={down} onPointerMove={move} onPointerUp={() => (drag.current = null)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const asset = e.dataTransfer.getData('asset');
        if (!lib.assets[asset]) return;
        const at = renderer.toStage()(point(e));
        let id = '';
        const next = structuredClone(store.project);
        id = addObject(next, sceneId, asset, at.x, at.y);
        store.replace(next);
        select({ type: 'object', id });
      }}>
      {box && (
        <div className="selection" style={{
          left: `${(box.x / STAGE_W) * 100}%`, top: `${(box.y / STAGE_H) * 100}%`,
          width: `${(box.w / STAGE_W) * 100}%`, height: `${(box.h / STAGE_H) * 100}%` }} />
      )}
      {ghost && (<>
        <svg className="way" viewBox={`0 0 ${STAGE_W} ${STAGE_H}`} aria-hidden="true"><line x1={ghost.from.x} y1={ghost.from.y} x2={ghost.at.x} y2={ghost.at.y} /></svg>
        <div className="ghost" title="Drag it to the place where the move ends" data-testid="ghost" style={{
          left: `${(ghost.left / STAGE_W) * 100}%`, top: `${(ghost.top / STAGE_H) * 100}%`, width: `${(ghost.w / STAGE_W) * 100}%`, height: `${(ghost.h / STAGE_H) * 100}%` }}
          onPointerDown={(e) => {
            e.stopPropagation();
            const toStage = renderer.toStage(), from = toStage(point(e)), a = ts.actions.find((x) => x.id === ghost.id)!;
            pull.current = { dx: from.x - a.toX!, dy: from.y - a.toY!, moved: false, toStage };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = pull.current;
            if (!d) return;
            e.stopPropagation();
            if (!d.moved) { store.checkpoint(); d.moved = true; }
            const at = d.toStage(point(e));
            setEnd({ x: at.x - d.dx, y: at.y - d.dy });
          }}
          onPointerUp={(e) => { e.stopPropagation(); const moved = pull.current?.moved; pull.current = null; if (moved) replay(ghost.id); }}>
          <img src={ghost.image} alt="" draggable={false} style={ghost.flip ? { transform: 'scaleX(-1)' } : undefined} /><span>Ends here · drag me</span>
        </div>
      </>)}
    </div>
  );
}
