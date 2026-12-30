// Left side: scenes and things you can put on the stage.
import { partPicture, type Library, type Timeline } from '../engine';

export function assetPicture(lib: Library, id: string): string {
  const def = lib.assets[id];
  return def.type === 'puppet' ? partPicture(def, `head_${def.faces[0]}`) : def.image;
}

export function ScenesPanel({ lib, timeline, sceneId, onScene, onAddScene, onAdd, onMaterials }: {
  lib: Library; timeline: Timeline; sceneId: string;
  onScene: (id: string) => void; onAddScene: () => void; onAdd: (asset: string) => void; onMaterials: () => void;
}) {
  return (
    <aside className="left">
      <h2>Scenes</h2>
      {timeline.scenes.map((s, i) => (
        <button key={s.scene.id} className={`scene ${s.scene.id === sceneId ? 'on' : ''}`} onClick={() => onScene(s.scene.id)}>
          <img src={lib.backgrounds[s.scene.background]?.image} alt="" />
          <span>{i + 1} · {s.scene.name} · {Math.round(s.start)}–{Math.round(s.start + s.duration)}s</span>
        </button>
      ))}
      <button className="dashed" onClick={onAddScene}>+ Add scene</button>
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
