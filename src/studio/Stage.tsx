// The preview: the engine's picture, plus selecting and dragging on top of it.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { STAGE_H, STAGE_W, evaluate, motionById, type Library, type Project, type Timeline } from '../engine';
import type { Box, StageRenderer } from '../engine/render';
import { addObject, sceneOf, type Selection } from './editing';
import type { Store } from './store';

export function Stage(props: {
  renderer: StageRenderer; store: Store; lib: Library; timeline: Timeline; time: number;
  sceneId: string; selectedObject: string | null; locked: boolean;
  select: (s: Selection) => void;
}) {
  const { renderer, store, lib, timeline, time, sceneId, selectedObject, locked, select } = props;
  const host = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const drag = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);

  useEffect(() => { host.current!.prepend(renderer.canvas); }, [renderer]);

  useEffect(() => {
    if (locked) return; // the exporter is using the canvas
    renderer.draw(evaluate(store.project, timeline, lib, time));
    setBox(selectedObject ? renderer.bounds(selectedObject) : null);
  }, [renderer, store.project, timeline, lib, time, selectedObject, locked]);

  const point = (e: { clientX: number; clientY: number }) => {
    const r = host.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * STAGE_W, y: ((e.clientY - r.top) / r.height) * STAGE_H };
  };

  /** Dragging after a "walk to" moves its destination, otherwise the starting place. */
  const place = (p: Project, id: string) => {
    const scene = sceneOf(p, sceneId);
    const ts = timeline.scenes.find((s) => s.scene.id === sceneId)!;
    const local = time - ts.start;
    const move = [...ts.actions].reverse()
      .find((a) => a.target === id && motionById(a.motion)?.travel === 'goto' && a.start <= local);
    const action = move && scene.actions.find((a) => a.id === move.id);
    const object = scene.objects.find((o) => o.id === id)!;
    return {
      x: action?.toX ?? object.x, y: action?.toY ?? object.y,
      set: (x: number, y: number) => {
        if (action) { action.toX = x; action.toY = y; } else { object.x = x; object.y = y; }
      },
    };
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
    const current = place(structuredClone(store.project), hit.id);
    drag.current = { id: hit.id, dx: at.x - current.x, dy: at.y - current.y, moved: false };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const at = point(e);
    if (!d.moved) { store.checkpoint(); d.moved = true; }
    store.change((p) => place(p, d.id).set(Math.round(at.x - d.dx), Math.round(at.y - d.dy)), false);
  };

  return (
    <div className="stage" ref={host}
      onPointerDown={down} onPointerMove={move} onPointerUp={() => (drag.current = null)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const asset = e.dataTransfer.getData('asset');
        if (!lib.assets[asset]) return;
        const at = point(e);
        let id = '';
        const next = structuredClone(store.project);
        id = addObject(next, lib, sceneId, asset, at.x, at.y);
        store.replace(next);
        select({ type: 'object', id });
      }}>
      {box && (
        <div className="selection" style={{
          left: `${(box.x / STAGE_W) * 100}%`, top: `${(box.y / STAGE_H) * 100}%`,
          width: `${(box.w / STAGE_W) * 100}%`, height: `${(box.h / STAGE_H) * 100}%` }} />
      )}
    </div>
  );
}
