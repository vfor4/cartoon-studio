// The standard for characters: which pictures to make, how to name them, and what to ask the image tool.
import { FEELINGS, PICTURE_NAME, actionInfo, splitName } from '../engine';
import { slug } from './names';

export interface Slot { name: string; ask: string }

/** `ask` goes into the prompt. Side pictures look to the right: the studio turns them round when needed. */
export const GROUPS: { title: string; hint: string; slots: Slot[] }[] = [
  { title: 'Must have', hint: 'With this one picture the character can already be in a video.', slots: [
    { name: 'stand', ask: 'standing still, arms relaxed at the sides, facing the viewer, mouth closed' }] },
  { title: 'Good start', hint: 'Add these for a normal story.', slots: [
    { name: 'talk', ask: 'standing exactly like the reference, facing the viewer, mouth open as if talking' },
    { name: 'walk-1', ask: 'walking to the right, seen from the side, left leg in front, big step' },
    { name: 'walk-2', ask: 'walking to the right, seen from the side, legs close together, standing on one foot' },
    { name: 'sit', ask: 'sitting on the ground, legs in front' },
    { name: 'wave', ask: 'standing, one hand up, waving hello, smiling' },
    { name: 'happy', ask: 'standing exactly like the reference, very happy face, big smile' },
    { name: 'sad', ask: 'standing exactly like the reference, sad face, almost crying' }] },
  { title: 'More', hint: 'Only if your story needs them.', slots: [
    { name: 'run-1', ask: 'running fast to the right, seen from the side, left leg far in front' },
    { name: 'run-2', ask: 'running fast to the right, seen from the side, right leg far in front' },
    { name: 'jump', ask: 'jumping high in the air, knees bent, arms up, happy' },
    { name: 'point', ask: 'standing, pointing to the right with one arm' },
    { name: 'cheer', ask: 'standing, both arms up, cheering' },
    { name: 'angry', ask: 'standing exactly like the reference, angry face' },
    { name: 'surprised', ask: 'standing exactly like the reference, surprised face, mouth open' },
    { name: 'laugh', ask: 'standing exactly like the reference, laughing with closed eyes' },
    { name: 'crouch', ask: 'crouching down low, facing the viewer' },
    { name: 'lie', ask: 'lying on the ground on the back, head to the right' },
    { name: 'side', ask: 'standing still, seen exactly from the side, looking to the right' },
    { name: 'back', ask: 'standing still, seen from behind' }] },
];
const SLOTS = GROUPS.flatMap((g) => g.slots);

/** "Walk 1", "Eat bread" */
export function pictureLabel(name: string): string {
  const { action, frame } = splitName(name);
  return actionInfo(action).label + (frame ? ` ${frame}` : '');
}

export function promptFor(name: string): string {
  const { action, frame } = splitName(name);
  const ask = SLOTS.find((s) => s.name === name)?.ask ?? SLOTS.find((s) => s.name === action)?.ask
    ?? (action === 'walk' || action === 'run' ? `${action === 'walk' ? 'walking' : 'running fast'} to the right, seen from the side, step ${frame || 1} of the movement`
      : action.replace(/-/g, ' ') + (frame ? `, step ${frame} of the movement` : ''));
  const first = name === 'stand'
    ? 'Draw the character from the reference picture: same face, hair, clothes and colors.'
    : 'Same character as the reference picture: same face, hair, clothes, colors and size.';
  return `${first}
Action: ${ask}.
Whole body from head to shoes, nothing cut off, empty space on all sides. One character, one pose.
Plain solid green background #00FF00. No shadow, no floor, no text, no watermark.
2D cartoon, clean thick outline.`;
}

const OTHER_NAMES: Record<string, string> = {
  standing: 'stand', idle: 'stand', normal: 'stand', front: 'stand', dung: 'stand', talking: 'talk', speak: 'talk', speaking: 'talk', noi: 'talk',
  walking: 'walk', 'di-bo': 'walk', di: 'walk', running: 'run', chay: 'run', sitting: 'sit', ngoi: 'sit', waving: 'wave', 'vay-tay': 'wave', vay: 'wave',
  jumping: 'jump', nhay: 'jump', pointing: 'point', chi: 'point', 'chi-tay': 'point', cheering: 'cheer', smile: 'happy', vui: 'happy', crying: 'sad', cry: 'sad', buon: 'sad', khoc: 'sad',
  mad: 'angry', gian: 'angry', 'tuc-gian': 'angry', 'ngac-nhien': 'surprised', surprise: 'surprised', laughing: 'laugh', cuoi: 'laugh', crouching: 'crouch', lying: 'lie', nam: 'lie', 'lying-down': 'lie', behind: 'back',
};
/** Words that image tools and browsers use. They say nothing about the action. */
const NO_NAME = /^(image|img|picture|photo|download|untitled|unnamed|screenshot|generated|gemini|chatgpt|dall|flow|same|character|file|tai-xuong|hinh|anh|capture)(-|$)/;

/** What an uploaded file shows, from its name. null = the user has to say it. */
export function nameFromFile(file: string, character = ''): string | null {
  if (!customName(file.replace(/\.[^.]+$/, ''))) return null;
  let name = slug(file.replace(/\.[^.]+$/, ''));
  const who = slug(character);
  if (character && name.startsWith(`${who}-`)) name = name.slice(who.length + 1);
  const m = /^([a-z][a-z-]*?)-?(\d{1,2})?$/.exec(name);
  if (!m) return null;
  const action = OTHER_NAMES[m[1]] ?? m[1];
  const known = SLOTS.some((s) => splitName(s.name).action === action) || action === 'bend';
  if (!known && (NO_NAME.test(action) || action.split('-').length > 3 || action === who)) return null;
  if (!m[2] || (action === 'stand' && m[2] === '1')) return action;
  return `${action}-${Number(m[2])}`;
}

/** Turns what the user writes ("Eat bread") into a picture name, or null. */
export const customName = (text: string): string | null => {
  const s = slug(text);
  return (s === 'item' && !/item/i.test(text)) || !PICTURE_NAME.test(s) ? null : s; // slug() gives "item" when there are no letters it knows
};

/** How tall a picture is next to "stand". `ratio` compares how much of each picture the body fills; null = not known. */
export function tallFor(name: string, ratio: number | null): number {
  const { action } = splitName(name);
  const usual: Record<string, [number, number, number]> = { sit: [0.55, 0.8, 0.95], crouch: [0.5, 0.8, 0.95], bend: [0.6, 0.85, 1], lie: [0.15, 0.35, 0.6],
    jump: [0.8, 0.95, 1.25], cheer: [1, 1.05, 1.25], wave: [1, 1.02, 1.2] };
  if (['stand', 'talk', 'walk', 'point', 'side', 'back', ...FEELINGS].includes(action)) return 1;
  if (action === 'run') return 0.97;
  const [min, middle, max] = usual[action] ?? [0.3, 1, 1.4];
  return ratio !== null && ratio >= min && ratio <= max ? Math.round(ratio * 1000) / 1000 : middle;
}
