// Left side: scenes and things you can put on the stage.
import { useState } from 'react';
import type { Library, Timeline } from '../engine';

export const assetPicture = (lib: Library, id: string): string => lib.assets[id].pictures.stand.image;

export function ScenesPanel({ lib, timeline, sceneId, onScene, onAddScene, onAdd, onMaterials }: {
  lib: Library; timeline: Timeline; sceneId: string;
  onScene: (id: string) => void; onAddScene: (background: string) => void; onAdd: (asset: string) => void; onMaterials: () => void;
}) {
  const [picking, setPicking] = useState(false);
  return (
    <aside className="left">
      <h2>Scenes</h2>
      {timeline.scenes.map((s, i) => (
        <button key={s.scene.id} className={`scene ${s.scene.id === sceneId ? 'on' : ''}`} onClick={() => onScene(s.scene.id)}>
          <img src={lib.backgrounds[s.scene.background]?.image} alt="" />
          <span>{i + 1} · {s.scene.name} · {Math.round(s.start)}–{Math.round(s.start + s.duration)}s</span>
        </button>
      ))}
      <button className="dashed" aria-expanded={picking} onClick={() => setPicking(!picking)}>{picking ? 'Cancel' : '+ Add scene'}</button>
      {picking && (
        <div className="backgrounds" role="group" aria-label="Background of the new scene">
          <p className="hint">Choose the background:</p>
          {Object.values(lib.backgrounds).map((b) => (
            <button key={b.id} onClick={() => { setPicking(false); onAddScene(b.id); }}><img src={b.image} alt="" />{b.name}</button>
          ))}
          <button className="dashed" onClick={onMaterials}>+ Upload a background</button>
        </div>
      )}
      <h2>Drag onto stage</h2>
      <div className="assets">
        {Object.values(lib.assets).map((a) => (
          <button key={a.id} draggable title="Drag to the stage, or click to add" onClick={() => onAdd(a.id)}
            onDragStart={(e) => e.dataTransfer.setData('asset', a.id)}>
            <img src={assetPicture(lib, a.id)} alt="" draggable={false} />
            {a.name}
          </button>
        ))}
        <button className="dashed" onClick={onMaterials} title="Add your own on the Materials screen">+ Add</button>
      </div>
    </aside>
  );
}
