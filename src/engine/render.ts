// Draws one FrameState with PixiJS. It holds no time of its own.
import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import { FULL_VIEW } from './camera';
import type { FrameState, ObjectState } from './evaluate';
import { STAGE_H, STAGE_W, type Library } from './types';

export const SUBTITLE_FONT = 'Be Vietnam Pro';
const isDrawing = (src: string) => /[.#]svg$/.test(src);
export interface Box { x: number; y: number; w: number; h: number }

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Cannot load picture ${src}`));
    img.src = src;
  });
}

/**
 * SVG pictures are drawn to a bitmap once, at a size that stays sharp.
 * A picture with another shape than w x h fills it and loses its edges; it is never stretched.
 */
async function texture(src: string, w?: number, h?: number): Promise<Texture> {
  const img = await loadImage(src);
  const canvas = document.createElement('canvas');
  canvas.width = w ?? img.naturalWidth;
  canvas.height = h ?? img.naturalHeight;
  const k = Math.max(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight);
  const dw = img.naturalWidth * k, dh = img.naturalHeight * k;
  canvas.getContext('2d')!.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
  return Texture.from(canvas);
}

interface Node { root: Container; body: Container; shadow: Graphics; sprite: Sprite }

export class StageRenderer {
  private app = new Application();
  private textures = new Map<string, Texture>();
  /** Where each texture came from, to load only what is new. */
  private sources = new Map<string, string>();
  /** Everything the camera sees. Subtitles are outside of it. */
  private world = new Container();
  private view = FULL_VIEW;
  private background = new Sprite();
  private actors = new Container();
  private nodes = new Map<string, Node>();
  private plate = new Graphics();
  private caption = new Text({ text: '', style: {
    fontFamily: SUBTITLE_FONT, fontWeight: '600', fontSize: 48, fill: '#ffffff',
    align: 'center', wordWrap: true, wordWrapWidth: 1500, lineHeight: 64 } });
  private captionText = '';
  /** Pictures that could not be loaded. They are not drawn, the rest is. */
  problems: string[] = [];

  private constructor(private lib: Library) {}

  get canvas() { return this.app.canvas; }

  static async create(lib: Library): Promise<StageRenderer> {
    const r = new StageRenderer(lib);
    await r.app.init({ width: STAGE_W, height: STAGE_H, antialias: true, autoStart: false,
      background: '#000000', preference: 'webgl', resolution: 1 });
    await document.fonts.load(`600 48px "${SUBTITLE_FONT}"`, 'Tiếng Việt').catch(() => []);
    await r.setLibrary(lib);
    r.caption.anchor.set(0.5, 1);
    r.caption.position.set(STAGE_W / 2, STAGE_H - 28);
    r.world.addChild(r.background, r.actors);
    r.app.stage.addChild(r.world, r.plate, r.caption);
    return r;
  }

  /** Use another library, for example after an upload. Loads only the pictures that are new. */
  async setLibrary(lib: Library) {
    const problems: string[] = [];
    const jobs: Promise<void>[] = [];
    const wanted = new Set<string>();
    const loaded = new Map<string, { src: string; t: Texture }>();
    const add = (name: string, key: string, src: string, w?: number, h?: number) => {
      wanted.add(key);
      if (this.sources.get(key) === src) return;
      jobs.push(texture(src, w, h).then((t) => void loaded.set(key, { src, t }),
        () => void problems.push(`${name}: cannot load ${src}`)));
    };
    for (const b of Object.values(lib.backgrounds)) {
      const k = isDrawing(b.image) ? 1.5 : 1; // drawings stay sharp when the camera is close
      add(b.name, `bg:${b.id}`, b.image, STAGE_W * k, STAGE_H * k);
    }
    for (const a of Object.values(lib.assets)) for (const [name, p] of Object.entries(a.pictures)) {
      const k = isDrawing(p.image) ? 2 : 1; // drawings can be made bigger and stay sharp
      add(`${a.name}, ${name}`, `${a.id}:${name}`, p.image, p.size[0] * k, p.size[1] * k);
    }
    await Promise.all(jobs);

    // Everything is loaded: change over in one go. The next draw() makes the objects again.
    this.lib = lib;
    this.problems = problems;
    this.background.texture = Texture.EMPTY;
    for (const node of this.nodes.values()) node.root.destroy({ children: true });
    this.nodes.clear();
    for (const key of [...this.textures.keys()]) {
      if (wanted.has(key) && !loaded.has(key)) continue;
      this.textures.get(key)!.destroy(true);
      this.textures.delete(key);
      this.sources.delete(key);
    }
    for (const [key, { src, t }] of loaded) { this.textures.set(key, t); this.sources.set(key, src); }
  }

  private makeNode(assetId: string): Node {
    const def = this.lib.assets[assetId];
    const root = new Container(), body = new Container(), shadow = new Graphics(), sprite = new Sprite();
    body.addChild(sprite);
    // the size of the shadow comes from how the character stands
    const { size } = def.pictures.stand, w = (def.height * size[0]) / size[1];
    if (def.role === 'character') shadow.ellipse(0, 2, w * 0.36, def.height * 0.022 + 4).fill({ color: 0x000000, alpha: 0.16 });
    root.addChild(shadow, body);
    this.actors.addChild(root);
    return { root, body, shadow, sprite };
  }

  private pose(node: Node, o: ObjectState) {
    const def = this.lib.assets[o.asset], { pose } = o;
    // a picture that could not be loaded is not drawn; the standing one is shown
    const name = this.textures.has(`${def.id}:${o.picture}`) ? o.picture : 'stand';
    const p = def.pictures[name];
    node.sprite.texture = this.textures.get(`${def.id}:${name}`) ?? Texture.EMPTY;
    node.sprite.setSize((def.height * p.tall * p.size[0]) / p.size[1], def.height * p.tall);
    node.sprite.position.set((-p.feet * def.height * p.tall) / p.size[1], -def.height * p.tall);
    node.root.visible = o.visible;
    node.root.position.set(o.x, o.y);
    node.root.scale.set(o.size);
    const lift = Math.max(0, -pose.dy);
    node.shadow.position.set(pose.dx, 0);
    node.shadow.scale.set(Math.max(0.3, 1 - lift / 260) * pose.sx);
    node.body.position.set(pose.dx, pose.dy);
    node.body.scale.set((o.flip ? -1 : 1) * pose.sx, pose.sy);
    node.body.angle = pose.rotate;
  }

  draw(frame: FrameState) {
    const bg = this.textures.get(`bg:${frame.background}`);
    this.background.texture = bg ?? Texture.EMPTY;
    if (bg) this.background.setSize(STAGE_W, STAGE_H);
    const { x, y, zoom } = (this.view = frame.camera);
    this.world.scale.set(zoom);
    this.world.position.set(STAGE_W / 2 - x * zoom, STAGE_H / 2 - y * zoom);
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

  /** From a place in the picture to a place on the stage, for the view that was drawn last. */
  toStage(): (at: { x: number; y: number }) => { x: number; y: number } {
    const v = this.view;
    return (at) => ({ x: v.x + (at.x - STAGE_W / 2) / v.zoom, y: v.y + (at.y - STAGE_H / 2) / v.zoom });
  }

  /** The other way: from the stage to the picture. */
  toPicture({ x, y }: { x: number; y: number }) {
    const v = this.view;
    return { x: STAGE_W / 2 + (x - v.x) * v.zoom, y: STAGE_H / 2 + (y - v.y) * v.zoom, zoom: v.zoom };
  }

  /** Where an object is in the picture, for selecting and dragging it. */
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
