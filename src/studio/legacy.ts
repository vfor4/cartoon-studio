// Characters from before: a paper doll made of parts, or one picture. They become whole pictures.
import type { Vec } from '../engine';
import { fromDataUrl, toDataUrl } from './files';

type Packed = Record<string, any>;
const LAYERS = ['leg_l', 'leg_r', 'hips', 'arm_l', 'arm_r', 'torso'];
const DRAWINGS: Record<string, string> = { walk: 'walk-1', turn: 'walk-2', run: 'run', jump: 'jump', sit: 'sit', crouch: 'crouch', bend: 'bend', cheer: 'cheer', wave: 'wave', point: 'point', side: 'side', back: 'back' };

/** `old` is a record of this browser (with files), or a part of a project file (with data URLs). */
export async function upgradePacked(old: Packed): Promise<Packed> {
  const url = async (v: unknown): Promise<string> => (v instanceof Blob ? toDataUrl(v) : String(v));
  const { id, name } = old ?? {};
  if (old?.kind === 'sprite' && old.role === 'character')
    return { kind: 'character', id, name, height: old.height, pictures: { stand: { image: await url(old.image), size: old.size, feet: old.size[0] / 2, tall: 1 } } };
  if (old?.kind !== 'puppet') {
    if (old?.image instanceof Blob) return { ...old, image: await url(old.image) };
    return old;
  }

  const def = old.def, [W, H] = def.size as Vec;
  const load = async (part: string) => {
    if (!/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(await url(old.pictures?.[part]))) throw new Error(`character "${name}": the picture ${part} is missing`);
    return createImageBitmap(fromDataUrl(await url(old.pictures[part])));
  };
  const save = async (canvas: OffscreenCanvas) => toDataUrl(await canvas.convertToBlob({ type: 'image/webp', quality: 0.92 }));
  const body = await Promise.all(LAYERS.map(load));
  const pictures: Packed = {};
  for (const face of def.faces as string[]) {
    const canvas = new OffscreenCanvas(W, H), ctx = canvas.getContext('2d')!;
    LAYERS.forEach((part, i) => ctx.drawImage(body[i], def.parts[part].x, def.parts[part].y, def.parts[part].w, def.parts[part].h));
    const head = def.parts[`head_${face}`];
    ctx.drawImage(await load(`head_${face}`), head.x, head.y, head.w, head.h);
    // up to the feet: what is below them is empty
    const h = Math.min(H, Math.round(def.feet[1])), out = new OffscreenCanvas(W, h);
    out.getContext('2d')!.drawImage(canvas, 0, 0);
    pictures[face === def.faces[0] ? 'stand' : face.replace(/_/g, '-').toLowerCase()] = { image: await save(out), size: [W, h], feet: def.feet[0], tall: 1 };
  }
  for (const [pose, d] of Object.entries((def.poses ?? {}) as Record<string, Packed>)) {
    if (!DRAWINGS[pose] || !old.pictures[`poses/${pose}`]) continue;
    pictures[DRAWINGS[pose]] = { image: await url(old.pictures[`poses/${pose}`]), size: [d.w, d.h], feet: d.feet[0], tall: (d.h * d.scale) / Math.round(def.feet[1]) };
  }
  return { kind: 'character', id, name, height: Math.round((def.height * Math.round(def.feet[1])) / H), pictures };
}
