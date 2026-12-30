// The two file formats the engine understands: the asset library and the project (scene) file.

export type Vec = [number, number];

/** One drawing of the whole body, without empty space around it. */
export interface Picture {
  image: string;
  /** Its width and height in pixels. */
  size: Vec;
  /** Where the feet are, in pixels from the left side. The bottom is the ground. */
  feet: number;
  /** Its height next to the "stand" picture: 1 = the same, 0.8 = lower (sitting). */
  tall: number;
}

/**
 * A character or a prop: a set of whole pictures. The name of a picture says what it shows:
 * "stand" (every character has it), "sit", "wave", or your own word such as "eat-bread".
 * "walk-1", "walk-2"... are shown one after the other.
 */
export interface AssetDef {
  id: string; name: string;
  role: 'character' | 'prop';
  /** Height of "stand" on the 1920x1080 stage at size 100%. */
  height: number;
  pictures: Record<string, Picture>;
  /** Side pictures look to the right. "left" is for a set that was drawn the other way round. */
  looks?: 'left';
}

export interface Library {
  assets: Record<string, AssetDef>;
  backgrounds: Record<string, { id: string; name: string; image: string }>;
}

export interface AudioRef {
  /** "idb:<key>" for a file you added in the studio, or a path inside public/. */
  src: string;
  name: string;
  seconds: number;
}

export interface SceneObject {
  id: string;
  asset: string;
  /** Feet position on the 1920x1080 stage. */
  x: number; y: number;
  size: number;
  flip: boolean;
  /** What it does at the start of the scene. Without it: "stand". */
  start?: string;
}

/** One spoken sentence. Lines play one after another and set the timing of a scene. */
export interface Line {
  id: string;
  who: string;
  text: string;
  audio?: AudioRef;
  /** Used only while there is no voice file. */
  seconds?: number;
}

/** Where a character goes during an action. Without it: it stays where it is. */
export type Go = 'to' | 'inLeft' | 'inRight' | 'appear' | 'outLeft' | 'outRight' | 'vanish';
/** A small move of the whole picture. */
export type Effect = 'none' | 'hop' | 'shake' | 'breathe' | 'tip';

/**
 * One block on the timeline: what somebody does, and where they go.
 * The actions of one object never overlap: buildTimeline() puts them one after the other.
 */
export interface Action {
  id: string;
  /** An object of the scene, or "camera". */
  target: string;
  /** What we see: the name of a picture ("walk", "sit"), or a camera move. */
  motion: string;
  /** Start is counted from this line. Without a line it is counted from the scene start. */
  line?: string;
  at: number;
  seconds: number;
  go?: Go;
  /** The place to go to, or the place where an entrance ends. */
  toX?: number;
  toY?: number;
  /** Without it the picture decides: a jump jumps, a walk has small steps. */
  effect?: Effect;
  /** Without it: the way it moves, or as before. */
  look?: 'left' | 'right';
  /** true = stays like this until the next action, false = goes back to what it did before. */
  stay?: boolean;
  /** Camera only: the object to look at (none = the middle), and how close. */
  focus?: string;
  zoom?: number;
}

export interface Scene {
  id: string;
  name: string;
  background: string;
  objects: SceneObject[];
  lines: Line[];
  actions: Action[];
}

export interface Project {
  version: 2;
  title: string;
  fps: number;
  subtitles: boolean;
  music?: AudioRef & { volume: number };
  scenes: Scene[];
}

export const STAGE_W = 1920;
export const STAGE_H = 1080;
