// The two file formats the engine understands: the asset library and the project (scene) file.

export type Vec = [number, number];

export interface PartDef { x: number; y: number; w: number; h: number; pivot: Vec }

/** A character made of separate pieces, like a paper doll. */
export interface PuppetDef {
  id: string; type: 'puppet'; name: string;
  /** Height on the 1920x1080 stage at size 100%. */
  height: number;
  size: Vec; feet: Vec; faces: string[];
  parts: Record<string, PartDef>;
  /** Folder that holds parts/<name>.png (filled in by the loader). */
  base?: string;
  /** Or the address of each picture, for a character you uploaded. */
  pictures?: Record<string, string>;
}

/** A single picture: a prop, or a character without pieces. */
export interface SpriteDef {
  id: string; type: 'sprite'; name: string; image: string;
  size: Vec; height: number; shadow: boolean;
  /** Only decides where the Materials screen shows it. */
  role?: 'character' | 'prop';
}

export type AssetDef = PuppetDef | SpriteDef;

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
  face: string;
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

export interface Action {
  id: string;
  target: string;
  motion: string;
  /** Start is counted from this line. Without a line it is counted from the scene start. */
  line?: string;
  at: number;
  seconds: number;
  face?: string;
  toX?: number;
  toY?: number;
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
  version: 1;
  title: string;
  fps: number;
  subtitles: boolean;
  music?: AudioRef & { volume: number };
  scenes: Scene[];
}

export const STAGE_W = 1920;
export const STAGE_H = 1080;
