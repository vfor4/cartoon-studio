// Right side, for a character or a prop: add actions, and change the selected one.
import { EFFECTS, actionInfo, actionsOf, comesIn, goesOut, staysAfter, type Action, type Effect, type Go, type Library, type TimedScene, type Timeline } from '../engine';
import { NumberField } from './Properties';
import { actionLabel, addAction, defaultSeconds, placeAt, placeBeside, queueOf, removeObject, sceneOf, setQueue, slotFor, stateAt, walkPicture, type Selection } from './editing';
import type { Store } from './store';

const GOES: { id: Go | ''; label: string }[] = [
  { id: '', label: 'Stays here' }, { id: 'to', label: 'Goes to a place' },
  { id: 'inLeft', label: 'Comes in from left' }, { id: 'inRight', label: 'Comes in from right' }, { id: 'appear', label: 'Appears' },
  { id: 'outLeft', label: 'Goes out left' }, { id: 'outRight', label: 'Goes out right' }, { id: 'vanish', label: 'Disappears' }];

export function ActionPanel({ store, lib, ts, timeline, time, objectId, action, select, play, onMaterials }: {
  store: Store; lib: Library; ts: TimedScene; timeline: Timeline; time: number; objectId: string; action: Action | undefined;
  select: (s: Selection) => void;
  /** Plays one action, in the project as it will be after this edit. */
  play: (project: Store['project'], scene: string, action: string) => void;
  onMaterials: () => void;
}) {
  const scene = sceneOf(store.project, ts.scene.id);
  const object = scene.objects.find((o) => o.id === objectId)!;
  const def = lib.assets[object.asset], can = actionsOf(def);
  const queue = queueOf(ts, objectId);
  const nameOf = (id: string) => lib.assets[scene.objects.find((o) => o.id === id)?.asset ?? '']?.name ?? id;
  const edit = (fn: (s: typeof scene) => void) => store.change((p) => fn(sceneOf(p, scene.id)));

  // ---- adding ----
  const slot = slotFor(ts, objectId, action?.id, time - ts.start);
  const now = stateAt(ts, lib, objectId, slot.index, slot.start);
  const first = slot.index === 0;
  const add = (what: Pick<Action, 'motion'> & Partial<Action>) => {
    const next = structuredClone(store.project);
    const added = addAction(next, timeline, lib, scene.id, objectId, what, slot);
    store.replace(next);
    select({ type: 'action', id: added.id });
    play(next, scene.id, added.id);
  };
  const walk = walkPicture(lib, object.asset);
  const moves: [string, Pick<Action, 'motion'> & Partial<Action>][] = now.visible
    ? [...(can.has('walk') ? [] : [['Move to a place', { motion: 'stand', go: 'to' }]] as [string, Pick<Action, 'motion'> & Partial<Action>][]),
      ...(first ? [['→ Come in', { motion: walk, go: 'inLeft' }], ['Come in ←', { motion: walk, go: 'inRight' }], ['Appear', { motion: now.rest, go: 'appear' }]] as [string, Pick<Action, 'motion'> & Partial<Action>][] : []),
      ['← Go out', { motion: walk, go: 'outLeft' }], ['Go out →', { motion: walk, go: 'outRight' }], ['Disappear', { motion: now.rest, go: 'vanish' }]]
    : [['→ Come in', { motion: walk, go: 'inLeft' }], ['Come in ←', { motion: walk, go: 'inRight' }], ['Appear', { motion: now.rest, go: 'appear' }]];

  // ---- the selected action ----
  const timed = action && queue.find((a) => a.id === action.id);
  const change = (fn: (a: Action) => void, replay = true) => {
    const next = structuredClone(store.project), s = sceneOf(next, scene.id);
    fn(s.actions.find((a) => a.id === action!.id)!);
    setQueue(s, ts, objectId, queue.map(({ id, start }) => ({ id, start })));
    store.replace(next);
    if (replay) play(next, scene.id, action!.id);
  };
  const setGo = (go: Go | '') => change((a) => {
    const before = stateAt(ts, lib, objectId, queue.findIndex((x) => x.id === a.id), timed!.start), usual = a.seconds === defaultSeconds(a);
    delete a.go; delete a.look;
    if (go) a.go = go;
    if (go === 'to' && (a.toX === undefined || Math.hypot(a.toX - before.x, a.toY! - before.y) < 60)) Object.assign(a, placeBeside(before));
    if (comesIn(a)) { a.toX ??= object.x; a.toY ??= object.y; }
    if (!go || goesOut(a)) { delete a.toX; delete a.toY; }
    if (usual) a.seconds = defaultSeconds(a);
  });
  const start = timed?.start ?? 0;
  const place = placeAt(scene, ts, objectId, time - ts.start);
  const setPlace = (x: number, y: number) => edit((s) => placeAt(s, ts, objectId, time - ts.start).set(x, y));

  return (
    <aside className="right split">
      <div className="scroll">
      <header><b>{def.name}{object.id !== object.asset ? ` (${object.id})` : ''}</b><small>{def.role}</small></header>

      <h2>Add an action</h2>
      <p className="hint" data-testid="slot">{slot.after ? <>Right after <b>{actionLabel(slot.after, nameOf)}</b>, at {slot.start.toFixed(1)} s</> : <>At the red line, {slot.start.toFixed(1)} s</>} of this scene.</p>
      {now.visible ? (
        (can.size > 1 || def.role === 'character') && <div className="choices pictures">
          {[...can].map(([m, names]) => (
            <button key={m} onClick={() => add(m === 'walk' || m === 'run' ? { motion: m, go: 'to' } : { motion: m })} title={m === 'walk' || m === 'run' ? `${actionInfo(m).label} to a place` : actionInfo(m).label}>
              <img src={def.pictures[names[0]].image} alt="" />{actionInfo(m).label}</button>
          ))}
          {def.role === 'character' && <button className="dashed" onClick={onMaterials} title="Every new picture is a new action"><span>+</span>Picture</button>}
        </div>
      ) : <p className="notes">{def.name} is not on the stage at this moment. Choose how it comes in:</p>}
      <h2>{now.visible ? 'Come and go' : 'Come in'}</h2>
      <div className="choices two">{moves.map(([label, what]) => <button key={label} onClick={() => add(what)}>{label}</button>)}</div>
      {now.visible && (<>
        <h2>Extra moves</h2>
        <div className="choices two">{EFFECTS.map((e) => <button key={e.id} onClick={() => add({ motion: now.rest, effect: e.id })}>{e.label}</button>)}</div>
      </>)}

      <h2>Place and size</h2>
      {can.size > 1 && (
        <label className="field"><span>At the start</span>
          <select value={object.start ?? 'stand'} onChange={(e) => edit((s) => { const o = s.objects.find((x) => x.id === objectId)!; if (e.target.value === 'stand') delete o.start; else o.start = e.target.value; })}>
            {[...can.keys()].map((m) => <option key={m} value={m}>{actionInfo(m).label}</option>)}
          </select></label>
      )}
      <NumberField label="Position X" value={place.x} onChange={(v) => setPlace(v, place.y)} />
      <NumberField label="Position Y" value={place.y} onChange={(v) => setPlace(place.x, v)} />
      <NumberField label="Size %" step={5} value={object.size * 100} onChange={(v) => edit((s) => { s.objects.find((o) => o.id === objectId)!.size = Math.max(5, v) / 100; })} />
      <button className="wide" onClick={() => edit((s) => { const o = s.objects.find((x) => x.id === objectId)!; o.flip = !o.flip; })}>Flip left / right</button>
      <div className="row">
        <button onClick={() => edit((s) => { const i = s.objects.findIndex((o) => o.id === objectId); s.objects.push(...s.objects.splice(i, 1)); })}>To front</button>
        <button onClick={() => edit((s) => { const i = s.objects.findIndex((o) => o.id === objectId); s.objects.unshift(...s.objects.splice(i, 1)); })}>To back</button>
      </div>
      <button className="wide danger" onClick={() => { edit((s) => removeObject(s, objectId)); select(null); }}>Remove from scene</button>
      </div>
      {action && timed && (
        <section className="chosen" data-testid="selected-action">
          <div className="row head"><b>{actionLabel(action, nameOf)}</b><button className="primary" onClick={() => play(store.project, scene.id, action.id)}>▶ Play it</button></div>
          {!can.has(action.motion) && <p className="error">There is no picture “{action.motion}”. {def.name} stands instead. <button onClick={onMaterials}>Add the picture</button></p>}
          {(can.size > 1 || !can.has(action.motion)) && <label className="field"><span>Does</span>
            <select value={action.motion} onChange={(e) => change((a) => {
              const usual = a.seconds === defaultSeconds(a);
              a.motion = e.target.value; delete a.stay;
              if (usual) a.seconds = defaultSeconds(a);
            })}>
              {!can.has(action.motion) && <option value={action.motion}>{actionInfo(action.motion).label} (no picture)</option>}
              {[...can.keys()].map((m) => <option key={m} value={m}>{actionInfo(m).label}</option>)}
            </select></label>}
          <label className="field"><span>Goes</span>
            <select value={action.go ?? ''} onChange={(e) => setGo(e.target.value as Go | '')}>
              {GOES.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select></label>
          {(action.go === 'to' || action.go === 'inLeft' || action.go === 'inRight') && <p className="hint">It ends at the see-through copy. Drag the copy to change that.</p>}
          <label className="field"><span>Extra</span>
            <select value={action.effect ?? ''} onChange={(e) => change((a) => { const usual = a.seconds === defaultSeconds(a); if (e.target.value) a.effect = e.target.value as Effect; else delete a.effect; if (usual) a.seconds = defaultSeconds(a); })}>
              <option value="">Normal</option><option value="none">None</option>
              {EFFECTS.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
            </select></label>
          <label className="field"><span>Looks</span>
            <select value={action.look ?? ''} onChange={(e) => change((a) => { if (e.target.value) a.look = e.target.value as 'left' | 'right'; else delete a.look; })}>
              <option value="">{action.go && action.go !== 'appear' && action.go !== 'vanish' ? 'where it goes' : 'same as before'}</option><option value="left">to the left</option><option value="right">to the right</option>
            </select></label>
          <div className="pair">
          <NumberField label="Starts (s)" step={0.1} value={start} onChange={(v) => edit((s) => {
            const others = queue.filter((a) => a.id !== action.id), at = Math.max(0, v);
            const index = others.filter((a) => a.start + a.seconds / 2 < at).length;
            setQueue(s, ts, objectId, [...others.slice(0, index), { id: action.id, start: at }, ...others.slice(index)]);
          })} />
          <NumberField label="Lasts (s)" step={0.1} value={action.seconds} onChange={(v) => change((a) => { a.seconds = Math.max(0.2, v); }, false)} />
          </div>
          <div className="row foot">
          {!goesOut(action) && <label className="check"><input type="checkbox" checked={staysAfter(action)} onChange={(e) => change((a) => { a.stay = e.target.checked; }, false)} /> Stay like this</label>}
          <button className="danger" onClick={() => { edit((s) => { s.actions = s.actions.filter((a) => a.id !== action.id); }); select({ type: 'object', id: objectId }); }}>Delete this action</button>
          </div>
        </section>
      )}
    </aside>
  );
}
