// Turns an uploaded picture into a clean picture of a character: no background, no empty space.
import { splitName } from '../engine';
import { cutOut, middleOf } from './cutout';
import { tallFor } from './guide';
import type { Character, PictureFile } from './materials';

export type Cleaned = Omit<PictureFile, 'tall'> & { fills: number; middle: number; notes: string[] };
const BIGGEST = 1600; // pixels while cleaning
const TALLEST = 1200; // pixels that are kept: enough for a close camera

const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The browser could not store the picture.'))), 'image/webp', 0.92));
function canvasOf(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w)); canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}
async function imageOf(file: Blob, name: string): Promise<HTMLImageElement> {
  const img = new Image(), url = URL.createObjectURL(file);
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error(`"${name}" is not a picture this browser can read (PNG, JPG, WebP or SVG).`)); img.src = url; });
    if (!img.naturalWidth) throw new Error(`"${name}" has no width and height.`);
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}

/** Throws an Error with a message for the user when the picture cannot be used. */
export async function cleanFile(file: File): Promise<Cleaned> {
  const img = await imageOf(file, file.name);
  const vector = file.type === 'image/svg+xml';
  const k = vector ? BIGGEST / Math.max(img.naturalWidth, img.naturalHeight) : Math.min(1, BIGGEST / Math.max(img.naturalWidth, img.naturalHeight));
  const big = canvasOf(img.naturalWidth * k, img.naturalHeight * k), { width, height } = big.canvas;
  big.ctx.drawImage(img, 0, 0, width, height);
  const pixels = big.ctx.getImageData(0, 0, width, height);
  await new Promise((r) => setTimeout(r)); // let the screen breathe between pictures
  const cut = cutOut(pixels);
  if ('problem' in cut) throw new Error(`"${file.name}": ${cut.problem}`);
  big.ctx.putImageData(pixels, 0, 0);
  const { box } = cut, s = Math.min(1, TALLEST / box.h);
  const small = canvasOf(box.w * s, box.h * s);
  small.ctx.drawImage(big.canvas, box.x, box.y, box.w, box.h, 0, 0, small.canvas.width, small.canvas.height);
  return { image: await toBlob(small.canvas), size: [small.canvas.width, small.canvas.height], feet: cut.feet * s, middle: middleOf(pixels, box) * s, fills: box.h / height, notes: cut.notes };
}

export function placed(name: string, { notes: _, middle, ...p }: Cleaned, stand: PictureFile | undefined): PictureFile {
  const inTheAir = ['run', 'jump', 'lie'].includes(splitName(name).action);
  return { ...p, feet: inTheAir ? middle : p.feet, tall: tallFor(name, stand?.fills ? p.fills / stand.fills : null) };
}

export async function mirrored(p: PictureFile): Promise<PictureFile> {
  const img = await imageOf(p.image, 'picture'), { canvas, ctx } = canvasOf(...p.size);
  ctx.translate(canvas.width, 0); ctx.scale(-1, 1);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { ...p, image: await toBlob(canvas), feet: p.size[0] - p.feet };
}

export const withPicture = (c: Character, name: string, p: PictureFile): Character => ({ ...c, pictures: { ...c.pictures, [name]: p } });
export function withoutPicture(c: Character, name: string): Character {
  const { [name]: _, ...pictures } = c.pictures;
  return { ...c, pictures };
}
