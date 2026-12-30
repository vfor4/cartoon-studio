// Draws one FrameState with PixiJS. It holds no time of its own.
import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { FrameState, ObjectState } from './evaluate';
import { missingParts } from './library';
import { STAGE_H, STAGE_W, type Library, type PuppetDef } from './types';

export const SUBTITLE_FONT = 'Be Vietnam Pro';
export interface Box { x: number; y: number; w: number; h: number }

const BACK = ['leg_l', 'leg_r', 'hips', 'arm_l', 'arm_r', 'torso'];
const FRONT = ['eyes_closed', 'forearm_l', 'forearm_r'];

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Cannot load picture ${src}`));
    img.src = src;
  });
}

/** SVG pictures are drawn to a bitmap once, at a size that stays sharp. */
async function texture(src: string, w?: number, h?: number): Promise<Texture> {
  const img = await loadImage(src);
  const canvas = document.createElement('canvas');
  canvas.width = w ?? img.naturalWidth;
  canvas.height = h ?? img.naturalHeight;
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return Texture.from(canvas);
}

interface Node { root: Container; body: Container; shadow: Graphics; parts: Record<string, Sprite>; key: string }

export class StageRenderer {
  private app = new Application();
  private textures = new Map<string, Texture>();
  private background = new Sprite();
  private actors = new Container();
  private nodes = new Map<string, Node>();
  private plate = new Graphics();
  private caption = new Text({ text: '', style: {
    fontFamily: SUBTITLE_FONT, fontWeight: '600', fontSize: 48, fill: '#ffffff',
    align: 'center', wordWrap: true, wordWrapWidth: 1500, lineHeight: 64 } });
  private captionText = '';
  /** Pictures that could not be loaded. They are not drawn, the rest is. */
  readonly problems: string[] = [];

  private constructor(private lib: Library) {}

  get canvas() { return this.app.canvas; }

  static async create(lib: Library): Promise<StageRenderer> {
    const r = new StageRenderer(lib);
    await r.app.init({ width: STAGE_W, height: STAGE_H, antialias: true, autoStart: false,
      background: '#000000', preference: 'webgl', resolution: 1 });
    await document.fonts.load(`600 48px "${SUBTITLE_FONT}"`, 'Tiếng Việt').catch(() => []);
    await r.loadTextures();
    r.caption.anchor.set(0.5, 1);
    r.caption.position.set(STAGE_W / 2, STAGE_H - 28);
    r.app.stage.addChild(r.background, r.actors, r.plate, r.caption);
    return r;
  }

  private async loadTextures() {
    const jobs: Promise<void>[] = [];
    const add = (name: string, key: string, src: string, w?: number, h?: number) =>
      jobs.push(texture(src, w, h).then((t) => void this.textures.set(key, t),
        () => void this.problems.push(`${name}: cannot load ${src}`)));
    for (const b of Object.values(this.lib.backgrounds)) add(b.name, `bg:${b.id}`, b.image, STAGE_W, STAGE_H);
    for (const a of Object.values(this.lib.assets)) {
      if (a.type === 'sprite') add(a.name, `sprite:${a.id}`, a.image, a.size[0] * 2, a.size[1] * 2);
      else {
        for (const name of missingParts(a)) this.problems.push(`${a.name}: character.json does not describe "${name}"`);
        for (const name of Object.keys(a.parts)) add(a.name, `${a.id}:${name}`, `${a.base}/parts/${name}.png`);
      }
    }
    await Promise.all(jobs);
  }

  private makePart(def: PuppetDef, name: string): Sprite {
    const s = new Sprite(this.textures.get(`${def.id}:${name}`));
    const part = def.parts[name];
    s.pivot.set(part.pivot[0] - part.x, part.pivot[1] - part.y);
    s.position.set(part.pivot[0], part.pivot[1]);
    return s;
  }

  private makeNode(assetId: string): Node {
    const def = this.lib.assets[assetId];
    const root = new Container(), body = new Container(), shadow = new Graphics();
    const parts: Record<string, Sprite> = {};
    if (def.type === 'puppet') {
      for (const name of [...BACK, 'head', ...FRONT]) {
        const part = name === 'head' ? `head_${def.faces[0]}` : name;
        if (!def.parts[part]) continue; // reported in `problems`
        parts[name] = this.makePart(def, part);
        body.addChild(parts[name]);
      }
      body.pivot.set(def.feet[0], def.feet[1]);
      shadow.ellipse(0, 4, def.size[0] * 0.4, 30).fill({ color: 0x000000, alpha: 0.16 });
    } else {
      const s = new Sprite(this.textures.get(`sprite:${def.id}`));
      s.anchor.set(0.5, 1);
      s.width = def.size[0];
      s.height = def.size[1];
      body.addChild(s);
      if (def.shadow) shadow.ellipse(0, 2, def.size[0] * 0.34, def.size[1] * 0.05).fill({ color: 0x000000, alpha: 0.16 });
    }
    root.addChild(shadow, body);
    this.actors.addChild(root);
    return { root, body, shadow, parts, key: assetId };
  }

  private pose(node: Node, o: ObjectState) {
    const def = this.lib.assets[o.asset];
    const base = (def.height / def.size[1]) * o.size;
    const { pose } = o;
    node.root.visible = o.visible;
    node.root.position.set(o.x, o.y);
    node.root.scale.set(base);
    const lift = Math.max(0, -pose.dy);
    node.shadow.position.set(pose.dx, 0);
    node.shadow.scale.set(Math.max(0.3, 1 - lift / 500) * pose.sx);
    node.body.position.set(pose.dx, pose.dy);
    node.body.scale.set((o.flip ? -1 : 1) * pose.sx, pose.sy);
    node.body.angle = pose.rotate;
    if (def.type !== 'puppet') return;

    const turn = (name: string, angle: number, dy = 0) => {
      const s = node.parts[name];
      if (!s) return;
      s.angle = angle;
      s.position.y = def.parts[name === 'head' ? `head_${def.faces[0]}` : name].pivot[1] + dy;
    };
    const b = o.breathe;
    turn('leg_l', pose.legL); turn('leg_r', pose.legR); turn('hips', 0);
    turn('arm_l', pose.armL, b); turn('arm_r', pose.armR, b); turn('torso', 0, b * 0.5);
    turn('head', pose.head, b); turn('eyes_closed', pose.head, b);
    turn('forearm_l', pose.armL, b); turn('forearm_r', pose.armR, b);
    const { head, eyes_closed: eyes, forearm_l: left, forearm_r: right } = node.parts;
    if (head) head.texture = this.textures.get(`${def.id}:head_${o.face}`) ?? this.textures.get(`${def.id}:head_${def.faces[0]}`) ?? Texture.EMPTY;
    if (eyes) eyes.visible = o.blink;
    if (left) left.visible = Math.abs(pose.armL) > 50;
    if (right) right.visible = Math.abs(pose.armR) > 50;
  }

  draw(frame: FrameState) {
    const bg = this.textures.get(`bg:${frame.background}`);
    this.background.texture = bg ?? Texture.EMPTY;
    const seen = new Set<string>();
    frame.objects.forEach((o) => {
      if (!this.lib.assets[o.asset]) return;
      const key = `${o.id}|${o.asset}`;
      let node = this.nodes.get(key);
      if (!node) this.nodes.set(key, (node = this.makeNode(o.asset)));
      this.actors.addChild(node.root); // keeps the order of the list (back to front)
      this.pose(node, o);
      seen.add(key);
    });
    for (const [key, node] of this.nodes) if (!seen.has(key)) node.root.visible = false;

    const text = frame.subtitle ?? '';
    if (text !== this.captionText) {
      this.captionText = text;
      this.caption.text = text;
      this.plate.clear();
      if (text) {
        const w = this.caption.width + 56, h = this.caption.height + 16;
        this.plate.roundRect(STAGE_W / 2 - w / 2, STAGE_H - 20 - h, w, h, 14).fill({ color: 0x000000, alpha: 0.68 });
      }
    }
    this.caption.visible = !!text;
    this.app.renderer.render(this.app.stage);
  }

  /** Where an object is on the stage, for selecting and dragging it. */
  bounds(id: string): Box | null {
    for (const [key, node] of this.nodes) {
      if (key.startsWith(`${id}|`) && node.root.visible) {
        const b = node.body.getBounds();
        return { x: b.x, y: b.y, w: b.width, h: b.height };
      }
    }
    return null;
  }

  destroy() {
    this.app.destroy(true, { children: true });
  }
}
