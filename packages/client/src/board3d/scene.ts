/**
 * The three.js scene of the 3D board (PLAN-W W3): the table (a ground in the texture's palette, a mat under each
 * battlefield, a raised rim), the lights, and a mesh for every card of the model. Drawn on demand only (a change, an
 * image arriving, a resize): an idle board costs nothing. A lost WebGL context calls `onLost` (back to the DOM board).
 */

import { type CardFace, HIDDEN_CARD_ID, type ObjectView } from "@mtgx/engine";
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Quaternion,
  RepeatWrapping,
  Scene,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  type Texture,
  Vector3,
  WebGLRenderer,
} from "three";
import { CARD_RATIO } from "../board/layout";
import { drawnInSoftware, probe3d } from "../graphics";
import type { Lang } from "../translate";
import type { Bounds } from "./arena";
import type { Arena } from "./assets";
import type { Framing } from "./camera";
import { DIORAMAS, type Diorama, type Places, seasonNow } from "./diorama";
import { type Burn, burnable } from "./fx/burn";
import { type Act, arrive, type Origin, perform, REST } from "./fx/moves";
import { BURNS, GOES, type Host, MOST_STEP, onScreen, Stage } from "./fx/stage";
import { comes, type Fx3d, type Spot } from "./fxmap";
import { type CardNode, PILES, pilePlace } from "./model";
import { Springs } from "./motion";
import { type BoardPost, Post } from "./post";
import type { CardPose } from "./project";
import { ArenaClock, Governor, lower, nextPicture, PICTURE_MS, PRESETS, type Quality, restRate, softer, Trial } from "./quality";
import { type Rect, type Table, toWorld } from "./seats";
import { CardTextures, textureKey } from "./textures";

/** Palette of the chosen table texture (`--bd-0` deep, `--bd-1` mid, `--bd-pool` light, styles.css). */
export interface Palette {
  deep: string;
  mid: string;
  pool: string;
}

/** A soft white rounded card, its edges fading (the glow of a card of the hand, tinted by its material). */
function haloTexture(): CanvasTexture {
  const w = 160;
  const h = 206;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.shadowColor = "#fff";
  g.shadowBlur = 16;
  g.shadowOffsetX = w * 3;
  g.fillStyle = "#fff";
  // The bright part reaches a little past the card's edge (the plane is 1.36 cards wide), the blur fades beyond it.
  g.fillRect(-w * 3 + w * 0.105, h * 0.085, w * 0.79, h * 0.83);
  return new CanvasTexture(c);
}

/** Margin of a card's contact shadow, in card widths. */
const SHADE = 0.12;

/** A soft dark rounded card (the contact shadow): a blurred shadow drawn off the canvas, only the shadow showing. */
function shadeTexture(): CanvasTexture {
  const w = 128;
  const h = 154;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.shadowColor = "#000";
  g.shadowBlur = 16;
  g.shadowOffsetX = w * 3;
  g.fillStyle = "#000";
  g.fillRect(-w * 3 + w * 0.12, h * 0.1, w * 0.76, h * 0.8);
  return new CanvasTexture(c);
}

/** Width of a card's glow rim, in card widths. */
const RIM = 0.045;
/** A glow rim shines above the bloom's threshold (its color times this). */
const RIM_GLOW = 0.9;

/** Render order of the hand: after everything on the table. */
const HAND_ORDER = 1_000_000;

/** Thickness of a card (world units): a sliver of edge under the face. */
const CARD_THICKNESS = 0.012;
/** Texture cache: about 100 card faces. */
const TEXTURE_BUDGET = 64 * 1024 * 1024;

/** A rounded rectangle centered on the origin, in the XY plane. */
function roundedRect(w: number, h: number, r: number): Shape {
  const s = new Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** A card of the hand on the screen (board px): its center, size and angle (radians, clockwise), as the DOM lays it. */
export interface HandPose {
  uid: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
  angle: number;
  /** Stacking order on the screen, as the DOM paints the hand (the hovered or dragged card in front). */
  order: number;
}

/** UVs over the whole card for a shape in the XY plane. */
function cardUvs(g: ShapeGeometry, ratio: number) {
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  if (pos && uv) for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) + 0.5, pos.getY(i) / ratio + 0.5);
}

/** Card geometries for one shape (height / width): the face, UVs over the whole card, and the body under it. */
function cardGeometries(ratio: number) {
  const shape = roundedRect(1, ratio, 0.06);
  const face = new ShapeGeometry(shape, 6);
  cardUvs(face, ratio);
  // Lying on the table: the shape's top edge away from the viewer.
  face.rotateX(-Math.PI / 2);
  const body = new ExtrudeGeometry(shape, { depth: CARD_THICKNESS, bevelEnabled: false, curveSegments: 6 });
  body.rotateX(-Math.PI / 2);
  // Just under the face (not level with it: the two would flicker).
  body.translate(0, -CARD_THICKNESS - 0.001, 0);
  // The contact shadow: a soft dark card on the table under it, larger (W6).
  const shade = new PlaneGeometry(1 + 2 * SHADE, ratio + 2 * SHADE);
  shade.rotateX(-Math.PI / 2);
  // The glow rim: a slightly larger card under the face, showing only around it (W6).
  const rim = new ShapeGeometry(roundedRect(1 + 2 * RIM, ratio + 2 * RIM, 0.06 + RIM), 6);
  rim.rotateX(-Math.PI / 2);
  rim.translate(0, -0.0005, 0);
  return { face, body, rim, shade };
}

/** Fine grain for the ground and the mats (a tiled noise canvas). */
function grainTexture(): CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  const img = g.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 200 + Math.random() * 55;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(canvas);
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.repeat.set(24, 24);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A card on the table: its meshes, and what it is doing (PLAN-AC). */
interface Body {
  uid: string;
  group: Group;
  face: Mesh;
  body: Mesh;
  rim: Mesh | null;
  /** Its soft shadow, on the table under it. */
  shade: Mesh;
  /** The face it shows (`textureKey`), and the one it will once it has turned over. */
  key: string;
  next: { key: string; map: Texture; at: number } | null;
  /** Its back, while it turns over. */
  back: Mesh | null;
  burn: Burn;
  acts: { start: number; act: Act }[];
  /** Not seen before then (the effects' clock): it has not come yet. */
  hidden: number;
  /** Where it comes from, for its arrival. */
  origin: Origin | null;
  kind: CardNode["kind"];
  player: string;
  /** It glows (its rim shows). */
  lit: boolean;
  /** Away from its place: its badges are hidden. */
  away: boolean;
  /** A ghost's place (no spring moves it any more). */
  fixed: CardPose | null;
}

const isPile = (kind: CardNode["kind"]) => (PILES as readonly string[]).includes(kind);

export class TableScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(34, 1, 0.1, 100);
  private textures: CardTextures;
  private grain = grainTexture();
  private ground = new MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
  private mat = new MeshStandardMaterial({ roughness: 0.75, metalness: 0.05 });
  private rimMat = new MeshStandardMaterial({ roughness: 0.55, metalness: 0.25 });
  private edgeMat = new MeshStandardMaterial({ color: "#16130f", roughness: 0.8 });
  private backMat: MeshStandardMaterial | null = null;
  private hemi = new HemisphereLight("#ffffff", "#000000", 0.55);
  private ambient = new AmbientLight("#ffffff", 0.18);
  private pool = new PointLight("#ffffff", 1, 0, 2);
  private tableGroup = new Group();
  /** The arena's diorama (PLAN-X), built in code around the table; none: the plain table. */
  private diorama: Diorama | null = null;
  private dioramaName: string | null = null;
  private arenaClock = new ArenaClock();
  private software = drawnInSoftware(probe3d());
  private places: Places | null = null;
  private cardGroup = new Group();
  private cards = new Map<string, Body>();
  /** Cards that have left the game's table but still show on it: one burning, the top of a pile until the next one comes. */
  private ghosts = new Set<{ uid: string; body: Body; until: number }>();
  /** The cards about to leave, and to come, with their effect (told before the cards change, `play`). */
  private leaving = new Map<string, { start: number; life: number }>();
  private coming = new Map<string, { start: number; fx: Fx3d }>();
  private turning = new Map<string, number>();
  /** Where each pile lies, empty or not ("graveyard:p1"). */
  private piles = new Map<string, { x: number; z: number }>();
  private shadeMap = shadeTexture();
  private geometries = new Map<number, ReturnType<typeof cardGeometries>>();
  private springs: Springs;
  private target = new Vector3();
  /** The hand: whole cards facing the camera, where the DOM hand lays them (`handSource`, read each frame). */
  private handGroup = new Group();
  /** The hand has a scene of its own, drawn after the post-processing: its cards keep their colors (no tone mapping). */
  private handScene = new Scene();
  private hand = new Map<string, { mesh: Mesh; halo: Mesh; shine: Mesh; key: string }>();
  /** The glow of a card of the hand (W6): a halo just behind it, in the hand's order (the next card covers it). */
  private haloMap = haloTexture();
  private haloFace = new PlaneGeometry(1.36, CARD_RATIO * 1.28);
  private handFace: ShapeGeometry;
  private handSource: () => HandPose[] = () => [];
  private viewport = { w: 1, h: 1 };
  /** Light, shadows and bloom (W6): the key light casts the shadows. */
  private key = new DirectionalLight("#fff4e6", 1.5);
  private post: BoardPost | null = null;
  /** The quality drawn. */
  private level: Quality;
  /** Automatic quality during a game: watches the frames, gives up pixels when they stay slow. */
  private governor = new Governor(() => this.slowed());
  /** Automatic quality being tried, behind the loading screen. */
  private trial: Trial | null = null;
  /** There is something to watch for: pixels to give up, and frames slow because of the pictures. */
  private watched = true;
  /** The most device pixels per CSS pixel: the quality's, less once the game was slow. */
  private sharpness = 1;
  private continued = false;
  private glowColors: Record<string, string> = {};
  private rimMaterials = new Map<string, MeshBasicMaterial>();
  /** A fire for a diorama that has one casting shadows (the shrine's kagaribi): out until it lights it. */
  private fire = new PointLight("#ff8a3c", 0, 0, 2);
  private ambientTimer = 0;
  /** Frames drawn (dev checks). */
  renders = 0;
  /** Times the arena was laid out, that is built (dev checks: a resize keeps it). */
  builds = 0;
  /** Effects (W7, PLAN-AC): what they are drawn with, and the cards' part in them. */
  private stage: Stage;
  private seats = new Map<string, { x: number; z: number; w: number; h: number; mine: boolean }>();
  private shaken = false;
  /** What the DOM does with the effects: the board's layers thrown with the view, the edges of the screen, badges hidden. */
  onShake: (x: number, y: number) => void = () => {};
  onPulse: (color: string, strength: number) => void = () => {};
  onAway: (uid: string, away: boolean) => void = () => {};
  /** Where a spell of the stack lies over the table (the DOM's place, projected). */
  stackAt: (uid: string) => { x: number; z: number } | undefined = () => undefined;
  private speed: number;
  /** Animated until then (ms, performance clock): the DOM hand's own springs. */
  private liveUntil = 0;
  private frame = 0;
  private last = 0;
  private lost = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private onLost: () => void,
    /** 1 normally, faster in the fast test mode, Infinity with reduced motion (cards jump). */
    speed = 1,
    quality: Quality = "high",
    /** The quality drawn, at the start and whenever it changes (shown in the Graphics setting). */
    private onQuality: (q: Quality) => void = () => {},
    /** Automatic quality: judged behind the loading screen, then watched; chosen by hand, it stays. */
    private auto = true,
    /** Automatic quality: the one to start the next game at (this one was too much for the device). */
    private onSettled: (q: Quality) => void = () => {},
  ) {
    this.springs = new Springs(speed);
    this.speed = speed;
    this.stage = new Stage(this.host, speed);
    this.handFace = new ShapeGeometry(roundedRect(1, CARD_RATIO, 0.045), 6);
    cardUvs(this.handFace, CARD_RATIO);
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    // Shadows drawn again only when something moves (`needsUpdate`), soft.
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    const anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.textures = new CardTextures(TEXTURE_BUDGET, anisotropy, () => this.requestRender());
    this.ground.map = this.grain;
    this.mat.map = this.grain;
    const ground = new Mesh(new PlaneGeometry(80, 80), this.ground);
    ground.rotateX(-Math.PI / 2);
    ground.position.y = -0.02;
    this.ground.userData.size = 80;
    this.scene.add(ground, this.tableGroup, this.cardGroup, this.stage.group);
    this.handScene.add(this.handGroup);
    // Light: a key light from the viewer's left, a soft fill from the sky, a pool of the texture's light over the middle.
    this.key.position.set(-6, 14, 9);
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.02;
    // A point light: its shadows fall all around it (six directions).
    this.fire.shadow.bias = -0.002;
    this.fire.shadow.normalBias = 0.03;
    this.fire.shadow.camera.near = 0.5;
    this.fire.shadow.camera.far = 70;
    this.scene.add(this.key, this.key.target, this.fire, this.ambient, this.hemi, this.pool);
    ground.receiveShadow = true;
    canvas.addEventListener("webglcontextlost", this.onContextLost);
    this.level = quality;
    this.applyQuality(quality);
  }

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.lost = true;
    cancelAnimationFrame(this.frame);
    this.onLost();
  };

  /**
   * Draws at the next frame, and goes on while a card flies or the hand moves: an idle board draws nothing (several
   * changes in a frame draw once).
   */
  requestRender(): void {
    if (this.lost || this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  /** Is a frame coming (a card flying, the hand moving)? An idle board draws nothing. */
  get drawing(): boolean {
    return this.frame !== 0;
  }

  /** The arena is drawn (dev checks), not the plain table. */
  get arenaShown(): boolean {
    return this.diorama !== null;
  }

  /** Frames a second the board keeps drawing between moves (dev checks). */
  get ambientRate(): number {
    return this.ambientFps();
  }

  /** The arena's clock, in seconds (dev checks). */
  get clock(): number {
    return this.arenaClock.time;
  }

  /** The diorama drawn, by name (dev checks). */
  get dioramaShown(): string | null {
    return this.dioramaName;
  }

  /** Card images asked for and settled (arrived or failed): the loading screen waits for them. */
  get cardImages(): { started: number; settled: number } {
    return { started: this.textures.started, settled: this.textures.settled };
  }

  /** Particles alive (dev checks). */
  get particlesAlive(): number {
    return this.stage.count;
  }

  /** Cards of the table not drawn (dev checks): at rest, none. */
  get unseen(): number {
    return [...this.cards.values()].filter((c) => !c.group.visible || c.burn.gone.value > 0).length + this.ghosts.size;
  }

  /** A quality chosen in the Graphics setting: a level by hand (it stays), or automatic from `level`. */
  setQuality(level: Quality, auto: boolean): void {
    this.auto = auto;
    this.trial = null;
    if (this.level !== level) this.applyQuality(level);
    // The loading screen waits for a picture, though nothing changed (a quality chosen, then the one before again).
    this.requestRender();
  }

  /**
   * Automatic quality, behind the loading screen, the arena drawn: called until it is true, that is once the quality drawn
   * keeps pace; a lower one is built when it does not (here, not during the game).
   */
  settle(): boolean {
    const next = this.auto && !this.lost ? lower(this.level) : null;
    if (!next) return true;
    this.trial ??= new Trial();
    // Drawn back to back until the next call.
    this.live(400);
    const verdict = this.trial.verdict();
    if (!verdict) return false;
    this.trial = null;
    if (verdict === "fast" || this.cost() <= PICTURE_MS) return true;
    this.onSettled(next);
    this.applyQuality(next);
    return false;
  }

  /** What a picture costs (ms), a card in flight (its shadow drawn too): several, waited for together. */
  private cost(): number {
    const count = 12;
    const gl = this.renderer.getContext();
    const pixel = new Uint8Array(4);
    const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    wait();
    const began = performance.now();
    for (let i = 0; i < count; i++) {
      this.renderer.shadowMap.needsUpdate = true;
      this.draw(performance.now());
    }
    wait();
    return (performance.now() - began) / count;
  }

  /**
   * The frames stay slow during a game. The arena is not built again under the player's eyes (it would hold the page):
   * fewer pixels at once, and a lower quality for the next game. Slow for another reason than the pictures (a browser
   * saving the battery draws at half the rate): nothing to give up.
   */
  private slowed(): void {
    const ours = this.cost() > PICTURE_MS;
    const next = ours ? softer(this.renderer.getPixelRatio()) : null;
    if (ours) this.onSettled(lower(this.level) ?? this.level);
    this.watched = next !== null;
    if (next === null) return;
    this.sharpness = next;
    this.resize();
  }

  /** The drawing buffer at the board's size and the pixel ratio in force. It comes back blank: a picture must follow. */
  private resize(): void {
    const { w, h } = this.viewport;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.sharpness));
    this.renderer.setSize(w, h, false);
    this.post?.setSize(w, h, this.renderer.getPixelRatio());
  }

  /** The quality drawn now (dev checks). */
  get quality(): Quality {
    return this.level;
  }

  /**
   * A quality preset: pixel ratio, shadows (materials recompiled when they appear or go), bloom and multisampling (the
   * composer made again).
   */
  private applyQuality(q: Quality) {
    const p = PRESETS[q];
    this.level = q;
    this.sharpness = p.dpr;
    this.watched = true;
    const shadows = p.shadows > 0;
    if (this.renderer.shadowMap.enabled !== shadows) {
      this.renderer.shadowMap.enabled = shadows;
      this.scene.traverse((o) => {
        for (const m of ([] as Material[]).concat((o as Mesh).material ?? [])) m.needsUpdate = true;
      });
    }
    // A diorama's fire casts the shadows when it burns, else the key light; with a fire, the key light casts them too at
    // the highest quality.
    const fireLit = !!this.diorama?.fireLit;
    this.fire.castShadow = shadows && fireLit;
    this.key.castShadow = shadows && (!fireLit || q === "high");
    // A point light's shadows are six maps: half the size of the preset's.
    for (const [light, size] of [
      [this.fire, p.shadows / 2],
      [this.key, p.shadows],
    ] as const)
      if (light.castShadow && light.shadow.mapSize.x !== size) {
        light.shadow.mapSize.set(size, size);
        light.shadow.map?.dispose();
        light.shadow.map = null;
      }
    this.onQuality(q);
    this.stage.setQuality(q);
    this.diorama?.setQuality(q);
    this.post?.dispose();
    this.post = p.bloom ? (this.diorama?.post?.(p.samples) ?? new Post(this.renderer, this.scene, this.camera, p.samples)) : null;
    this.resize();
    this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  /** Colors of the glows (CSS variables of the board: --playable, --target…), for the rims of the cards. */
  setGlowColors(colors: Record<string, string>): void {
    this.glowColors = colors;
    for (const [glow, m] of this.rimMaterials) m.color.set(colors[glow] ?? "#ffffff").multiplyScalar(RIM_GLOW);
    this.requestRender();
  }

  private rimMaterial(glow: string): MeshBasicMaterial {
    let m = this.rimMaterials.get(glow);
    if (!m) {
      m = new MeshBasicMaterial({ transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false });
      m.toneMapped = false;
      m.color.set(this.glowColors[glow] ?? "#ffffff").multiplyScalar(RIM_GLOW);
      this.rimMaterials.set(glow, m);
    }
    return m;
  }

  /** Cards of the hand shown (dev checks). */
  get handShown(): number {
    return [...this.hand.values()].filter((c) => c.mesh.visible).length;
  }

  /** Keeps drawing for `ms` milliseconds (the DOM hand is moving: hover, drag, a card coming in). */
  live(ms: number): void {
    this.liveUntil = Math.max(this.liveUntil, performance.now() + ms);
    this.requestRender();
  }

  private tick = (now: number) => {
    this.frame = 0;
    const ms = Math.max(0, now - this.last);
    if (this.continued) this.trial?.frame(ms);
    if (this.auto && this.watched) this.governor.frame(ms, this.continued);
    const busy = this.draw(now);
    // Animation frames follow each other (the governor judges them, and a diorama at the full rate); between them, a
    // diorama held to a lower rate, by a timer.
    const ambient = this.ambientFps();
    this.continued = busy || now < this.liveUntil || ambient >= 50;
    if (this.continued) this.frame = requestAnimationFrame(this.tick);
    else if (ambient > 0 && !this.ambientTimer)
      this.ambientTimer = window.setTimeout(
        () => {
          this.ambientTimer = 0;
          this.requestRender();
        },
        nextPicture(ambient, performance.now() - now),
      );
  };

  /** One picture, at `now`. True while something moves on the table (cards in flight, effects). */
  private draw(now: number): boolean {
    const ms = Math.max(0, now - this.last);
    const dt = Math.min(0.05, ms / 1000);
    this.last = now;
    const moving = this.springs.step(dt);
    // Effects go by the real time (a slow device must not make them last longer), within reason.
    const effects = this.runEffects(ms / 1000);
    let acting = false;
    for (const card of this.bodies()) {
      const p = card.fixed ?? this.springs.pose(card.uid);
      if (p) this.place(card, p);
      acting ||= card.acts.length > 0;
    }
    // A card in flight moves its shadow; still, the shadow map stays as it is.
    if (moving || acting) this.renderer.shadowMap.needsUpdate = true;
    this.syncHand();
    this.sway();
    const step = this.arenaClock.tick(now, this.ambientFps() > 0, dt);
    this.diorama?.update(step, this.arenaClock.time);
    this.renders++;
    if (this.post) this.post.render();
    else this.renderer.render(this.scene, this.camera);
    if (this.hand.size) {
      // (The hand keeps still when the table shakes: its cards lie under the DOM's.)
      if (this.camera.view?.enabled) this.camera.clearViewOffset();
      this.renderer.autoClear = false;
      this.renderer.render(this.handScene, this.camera);
      this.renderer.autoClear = true;
    }
    return moving || effects;
  }

  /** The view thrown by a blow, the canvas and what the DOM lays over it alike; the picture bent around the blow. */
  private sway(): void {
    const { w, h } = this.viewport;
    const now = this.stage.now;
    const o = this.stage.lens.offset(now);
    if (o) this.camera.setViewOffset(w, h, -o.x * h, -o.y * h, w, h);
    else if (this.camera.view?.enabled) this.camera.clearViewOffset();
    if (o || this.shaken) this.onShake(o ? o.x * h : 0, o ? o.y * h : 0);
    this.shaken = o !== null;
    this.post?.bend?.(this.stage.lens.waves(now));
  }

  /** Pictures a second between two moves: the arena's life, none on the plain table. */
  private ambientFps(): number {
    const { speed, software } = this;
    return this.diorama ? restRate(this.level, { speed, software }) : 0;
  }

  /**
   * The effects (W7, PLAN-AC), each at its time (`fx/stage.ts`). Called before the cards change: those that leave are noted
   * (they burn, or rise, where they still lie), and those that come (they fly in).
   */
  play(list: Fx3d[]): void {
    // Reduced motion: no effect (the DOM's numbers stay).
    if (this.speed === Number.POSITIVE_INFINITY || !list.length) return;
    // (The effects' clock stands where the last picture left it: a while ago, at rest.)
    const behind = Math.min(MOST_STEP, Math.max(0, performance.now() - this.last) / 1000);
    const now = this.stage.now + behind * this.speed;
    // A card gone and back in the same moment only comes back.
    const back = new Set(list.filter(comes).map((fx) => fx.uid));
    const kept = list.filter((fx) => fx.kind !== "depart" || !back.has(fx.uid));
    for (const fx of kept) {
      if (!fx.uid) continue;
      const start = now + fx.delay * this.speed;
      if (fx.kind === "embers" || fx.kind === "depart")
        this.leaving.set(fx.uid, { start, life: fx.kind === "embers" ? BURNS : GOES });
      else if (fx.kind === "flip") this.turning.set(fx.uid, start);
      else if (comes(fx)) this.coming.set(fx.uid, { start, fx });
    }
    this.stage.play(kept, behind);
    this.requestRender();
  }

  /** The side of a place, for its sound: from -1 (left) to 1 (right), never quite in one ear. */
  side(spot: Spot): number {
    return this.stage.side(spot) * 0.75;
  }

  private runEffects(dt: number): boolean {
    // (An arena that stays still takes no notice: nothing would be drawn once the effect is over, and arms stay up.)
    const notice = this.ambientFps() > 0;
    const playing = this.stage.step(dt, (fx) => {
      if (notice) this.diorama?.react?.(fx);
    });
    const now = this.stage.now;
    for (const [uid, l] of this.leaving) if (now > l.start + l.life + 0.5) this.leaving.delete(uid);
    for (const [uid, c] of this.coming) if (now > c.start + 2) this.coming.delete(uid);
    for (const [uid, start] of this.turning) if (now > start + 2) this.turning.delete(uid);
    // The cards that burnt, and the tops of piles kept until then.
    for (const g of this.ghosts)
      if (now >= g.until) {
        this.remove(g.body);
        this.ghosts.delete(g);
      }
    let acting = this.ghosts.size > 0;
    for (const body of this.bodies()) {
      if (body.acts.length) body.acts = body.acts.filter((a) => now < a.start + a.act.life);
      if (body.acts.length || body.hidden > now) acting = true;
    }
    if (!playing && !acting && !this.leaving.size && !this.coming.size && !this.turning.size) {
      this.stage.rewind();
      // (A time already past would be one to come on a clock back to 0: the card would never be seen again.)
      for (const body of this.bodies()) body.hidden = 0;
    }
    return playing || acting;
  }

  private *bodies(): Generator<Body> {
    yield* this.cards.values();
    for (const g of this.ghosts) yield g.body;
  }

  /** A card as it is on the table: the one still burning there first, not the one already in its graveyard. */
  private bodyOf(uid: string): Body | undefined {
    for (const g of this.ghosts) if (g.uid === uid) return g.body;
    return this.cards.get(uid);
  }

  /** What the effects play with (`fx/stage.ts`). */
  private host: Host = {
    card: (uid) => {
      const body = this.bodyOf(uid);
      // A card arriving: its place on the table, not where it flies from.
      const pose = body && (body.fixed ?? this.springs.target(uid));
      return body && pose && { pose, burn: body.burn };
    },
    now: (uid) => {
      const at = this.bodyOf(uid)?.group.position;
      return at && { x: at.x, y: at.y, z: at.z };
    },
    act: (uid, act, delay = 0) => {
      const body = this.bodyOf(uid);
      if (!body) return;
      body.acts.push({ start: this.stage.now + delay, act });
      body.hidden = 0;
    },
    arrive: (uid, time, how, weight) => {
      const body = this.bodyOf(uid);
      if (!body) return;
      const k = this.stage.unit.value;
      const { x, y, z, ...held } = body.origin ?? { x: 0, y: k, z: 0 };
      body.acts.push({ start: this.stage.now, act: arrive({ x: x / k, y: y / k, z: z / k, ...held }, time, how, weight) });
      body.origin = null;
      body.hidden = 0;
    },
    turn: (uid, delay) => {
      const body = this.bodyOf(uid);
      if (body?.next) body.next.at = this.stage.now + delay;
      if (body && !body.back) {
        body.back = new Mesh(body.face.geometry, this.backMaterial());
        body.back.rotation.z = Math.PI;
        body.back.position.y = -CARD_THICKNESS - 0.004;
        body.group.add(body.back);
      }
    },
    seat: (player) => this.seats.get(player),
    pile: (player, kind) => {
      const at = this.piles.get(`${kind}:${player}`);
      return at && { x: at.x, y: 0.1, z: at.z };
    },
    stack: (uid) => this.stackAt(uid),
    screen: (p) => onScreen(p, this.camera),
    pulse: (color, strength) => this.onPulse(color, strength),
  };

  /** The card's mesh where its spring and its acts put it; its soft shadow stays on the table under it. */
  private place(card: Body, p: CardPose) {
    const now = this.stage.now;
    const o = card.acts.length ? (perform(card.acts, now) ?? REST) : REST;
    card.group.visible = card.hidden <= now;
    card.shade.visible = card.group.visible;
    // (Acts are told in the effects' units.)
    const k = this.stage.unit.value;
    const x = p.x + o.x * k;
    const y = p.y + o.y * k;
    const z = p.z + o.z * k;
    const turn = (-p.rot * Math.PI) / 180 - o.yaw;
    const w = p.w * o.scale;
    card.group.position.set(x, y, z);
    card.group.rotation.set(o.pitch, turn, -o.roll, "XZY");
    card.group.scale.set(w, 1, w);
    // Its shadow on the table, cast away from the fire (on the left): wider and fainter as the card rises.
    const lift = Math.max(0, y);
    card.shade.position.set(x + 0.05 + lift * 0.35, 0.0006, z + lift * 0.15);
    card.shade.rotation.y = turn;
    card.shade.scale.setScalar(w * (1 + lift * 0.35));
    const gone = card.burn.gone.value;
    (card.shade.material as MeshBasicMaterial).opacity = 0.5 * Math.max(0, 1 - lift / 3) * (1 - gone);
    // A card that burns: its face alone (its thin edge goes first, then its cast shadow).
    card.body.visible = gone === 0;
    card.face.castShadow = gone < 0.4;
    if (card.rim) card.rim.visible = card.lit && gone === 0;
    if (card.back && !card.acts.length) {
      card.group.remove(card.back);
      card.back = null;
    }
    // Its new face, once it has turned over.
    if (card.next && now >= card.next.at) {
      this.dress(card, card.next.key, card.next.map);
      card.next = null;
    }
    const away = Math.abs(o.x) + Math.abs(o.y) + Math.abs(o.z) > 0.1 || !card.group.visible;
    if (away !== card.away) {
      card.away = away;
      this.onAway(card.uid, away);
    }
  }

  /** The back of the cards that turn over: the same material as their faces, so as not to compile another. */
  private backMaterial(): MeshStandardMaterial {
    if (!this.backMat) {
      this.backMat = new MeshStandardMaterial({ roughness: 0.55, metalness: 0 });
      burnable(this.backMat, this.stage.noise);
      this.diorama?.dressCard?.(this.backMat);
      this.backMat.map = this.textures.get({ defId: HIDDEN_CARD_ID } as CardFace, undefined, "en", new Set());
    }
    return this.backMat;
  }

  private dress(card: Body, key: string, map: Texture): void {
    const material = card.face.material as MeshStandardMaterial;
    material.map = map;
    material.needsUpdate = true;
    card.key = key;
  }

  private remove(body: Body): void {
    this.cardGroup.remove(body.group, body.shade);
    (body.face.material as MeshStandardMaterial).dispose();
    (body.shade.material as MeshBasicMaterial).dispose();
  }

  get webgl(): WebGLRenderer {
    return this.renderer;
  }

  setPalette(p: Palette): void {
    // A diorama has its own sky, light and mats.
    if (this.diorama) {
      this.requestRender();
      return;
    }
    this.scene.background = new Color(p.deep);
    this.ground.color.set(p.mid).multiplyScalar(0.55);
    this.mat.color.set(p.mid).multiplyScalar(0.8);
    this.rimMat.color.set(p.pool).multiplyScalar(0.35);
    this.hemi.color.set(p.pool);
    this.hemi.groundColor.set(p.deep);
    this.pool.color.set(p.pool);
    this.requestRender();
  }

  /** Size of the canvas (CSS px) and the camera's framing. */
  setView(width: number, height: number, framing: Framing): void {
    this.camera.fov = framing.fov;
    this.camera.aspect = width / Math.max(1, height);
    this.camera.near = framing.near;
    this.camera.far = framing.far;
    this.camera.position.set(...framing.eye);
    this.target.set(...framing.target);
    this.camera.lookAt(this.target);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    const same = this.viewport.w === width && this.viewport.h === height;
    this.viewport = { w: width, h: height };
    this.renderer.shadowMap.needsUpdate = true;
    if (!same) {
      this.resize();
      // At once: until the next picture, a canvas that has just changed size is blank.
      if (this.renders && !this.lost) this.draw(performance.now());
    }
    this.live(400);
  }

  /** The table: a mat under each battlefield and a raised rim around them. */
  setTable(table: Table): void {
    for (const child of [...this.tableGroup.children]) {
      this.tableGroup.remove(child);
      if (child instanceof Mesh) child.geometry.dispose();
    }
    const box = (r: Rect, inset: number) => {
      const a = toWorld(table, r.x + inset, r.y + inset);
      const b = toWorld(table, r.x + r.w - inset, r.y + r.h - inset);
      return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, w: b.x - a.x, h: b.z - a.z };
    };
    this.seats.clear();
    this.piles.clear();
    for (const seat of table.seats)
      for (const kind of PILES) this.piles.set(`${kind}:${seat.player}`, pilePlace(table, seat, kind));
    const bounds = (b: ReturnType<typeof box>): Bounds => ({
      x0: b.x - b.w / 2,
      x1: b.x + b.w / 2,
      z0: b.z - b.h / 2,
      z1: b.z + b.h / 2,
    });
    // The effects are as large as the cards, which a small table shrinks.
    const own = table.seats.find((s) => s.mine) ?? table.seats[0];
    if (own) this.stage.unit.value = Math.min(1, Math.max(0.25, box(own.zone, 6).h / 4));
    const mats: Bounds[] = [];
    for (const seat of table.seats) {
      const z = box(seat.zone, 6);
      this.seats.set(seat.player, { x: z.x, z: z.z, w: z.w, h: z.h, mine: seat.mine });
      if (z.w <= 0 || z.h <= 0) continue;
      const mat = new Mesh(new ExtrudeGeometry(roundedRect(z.w, z.h, 0.18), { depth: 0.015, bevelEnabled: false }), this.mat);
      mat.rotateX(-Math.PI / 2);
      mat.position.set(z.x, -0.015, z.z);
      mat.userData.mat = true;
      mat.visible = !this.diorama?.ownMats;
      mats.push(bounds(z));
      this.tableGroup.add(mat);
    }
    // Rim: four rails around the battlefields.
    const all = table.seats.map((s) => s.zone).concat(table.seats.map((s) => s.piles));
    const x0 = Math.min(...all.map((r) => r.x));
    const x1 = Math.max(...all.map((r) => r.x + r.w));
    const y0 = Math.min(...all.map((r) => r.y));
    const y1 = Math.max(...all.map((r) => r.y + r.h));
    const outer = box({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, -18);
    const rail = 0.22;
    const height = 0.09;
    for (const [x, z, w, d] of [
      [outer.x, outer.z - outer.h / 2, outer.w + rail, rail],
      [outer.x, outer.z + outer.h / 2, outer.w + rail, rail],
      [outer.x - outer.w / 2, outer.z, rail, outer.h + rail],
      [outer.x + outer.w / 2, outer.z, rail, outer.h + rail],
    ] as const) {
      const m = new Mesh(new BoxGeometry(w, height, d), this.rimMat);
      m.castShadow = true;
      m.userData.rim = true;
      m.visible = !this.diorama;
      m.position.set(x, height / 2 - 0.02, z);
      this.tableGroup.add(m);
    }
    this.places = { rim: bounds(outer), mats, piles: table.seats.map((s) => bounds(box(s.piles, 6))) };
    // The key light's shadows cover the table (a diorama aims them itself).
    const reach = Math.max(outer.w, outer.h) / 2 + 6;
    const cam = this.key.shadow.camera;
    cam.left = -reach;
    cam.right = reach;
    cam.top = reach;
    cam.bottom = -reach;
    cam.near = 1;
    cam.far = 80;
    cam.updateProjectionMatrix();
    for (const child of this.tableGroup.children) child.receiveShadow = true;
    this.layOut();
    this.renderer.shadowMap.needsUpdate = true;
    // The pool's light falls off with the square of its height: the same light on the table whatever its size.
    const lift = Math.max(outer.w, outer.h) * 0.45;
    this.pool.position.set(0, lift, 0);
    this.pool.intensity = 1.1 * lift * lift;
    this.requestRender();
  }

  /**
   * The arena (null, or none this version knows: the plain table): a diorama (PLAN-X: the shrine; PLAN-Y: the neon city;
   * PLAN-AB: the tavern), its code loaded (a chunk of its own), built around the table; the plain ground, rim and pool
   * give way to it. Done while the loading screen covers the board (its lights compile once).
   */
  async setArena(arena: Arena | null): Promise<void> {
    const name = arena?.manifest.diorama;
    const create = name ? await DIORAMAS[name]?.() : undefined;
    if (!arena || !name || !create) return;
    this.pool.visible = false;
    this.ground.visible = false;
    for (const child of this.tableGroup.children) if (child.userData.rim) child.visible = false;
    this.scene.environment = arena.environment;
    this.scene.environmentIntensity = 0.35;
    this.diorama = create({
      scene: this.scene,
      renderer: this.renderer,
      camera: this.camera,
      key: this.key,
      hemi: this.hemi,
      ambient: this.ambient,
      fire: this.fire,
      mats: this.mat,
      arena,
      quality: this.level,
      season: seasonNow(),
    });
    this.dioramaName = name;
    this.scene.add(this.diorama.group);
    if (this.diorama.ownMats) for (const child of this.tableGroup.children) if (child.userData.mat) child.visible = false;
    for (const card of this.cards.values()) this.diorama.dressCard?.(card.face.material as MeshStandardMaterial);
    this.diorama.dressCard?.(this.edgeMat);
    this.backMat?.dispose();
    this.backMat = null;
    this.layOut();
    this.applyQuality(this.level);
  }

  /** The arena built around the table (its first picture right after takes its shaders from the parts it replaces). */
  private layOut(): void {
    if (!this.diorama || !this.places) return;
    this.builds++;
    this.diorama.layout(this.places);
  }

  private geometry(ratio: number) {
    const key = Math.round(ratio * 1000);
    let g = this.geometries.get(key);
    if (!g) {
      g = cardGeometries(ratio);
      this.geometries.set(key, g);
    }
    return g;
  }

  /**
   * The cards of the table (battlefields and piles): added, moved and removed after the model, by uid. Each flies to
   * its place; a card seen nowhere before starts at `start` (the stack, above the table).
   */
  setCards(nodes: CardNode[], lang: Lang, start: (uid: string, target: CardPose) => CardPose | undefined): void {
    const pinned = new Set(nodes.map((n) => textureKey(n.obj, n.obj, lang)));
    const now = this.stage.now;
    this.release(nodes);
    const placed = new Set<string>();
    for (const n of nodes) {
      const key = textureKey(n.obj, n.obj, lang);
      const coming = this.coming.get(n.uid);
      let card = this.cards.get(n.uid);
      if (!card) {
        card = this.body(n);
        this.cards.set(n.uid, card);
        const burning = [...this.ghosts].find((g) => g.uid === n.uid);
        // In its graveyard once it has burnt; or coming to the table: unseen until its effect brings it.
        if (burning) card.hidden = burning.until;
        else if (coming) {
          placed.add(n.uid);
          card.origin = this.origin(n, coming.fx, start);
          card.hidden = coming.start + 0.6;
        }
      } else if (coming && !card.origin && !card.acts.length && now <= coming.start + 0.1) card.origin = { x: 0, y: 1.4, z: 0 };
      card.kind = n.kind;
      card.player = n.player;
      if (card.key !== key) {
        const map = this.textures.get(n.obj, n.obj, lang, pinned);
        // A card turning over shows its new face when its back is up (`fx/moves.ts`).
        if (card.key && this.turning.has(n.uid)) card.next = { key, map, at: now + 0.3 };
        else this.dress(card, key, map);
      }
      // Shadows behind a token pile are a little darker, as on the DOM board.
      (card.face.material as MeshStandardMaterial).color.setScalar(n.kind === "shadow" ? 0.7 : 1);
      // A pile is as thick as it is full: its body reaches down to the table.
      card.body.scale.y = n.count ? Math.max(1, n.pose.y / (CARD_THICKNESS + 0.001)) : 1;
      // Its glow (W6): a rim of the glow's color around it, which the bloom makes shine.
      card.lit = !!n.glow;
      if (n.glow && !card.rim) {
        card.rim = new Mesh(this.geometry(n.pose.h / n.pose.w).rim, this.rimMaterial(n.glow));
        card.group.add(card.rim);
      }
      if (card.rim) {
        card.rim.visible = card.lit;
        if (n.glow) card.rim.material = this.rimMaterial(n.glow);
      }
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.springs.setTargets(new Map(nodes.map((n) => [n.uid, n.pose])), start, placed);
    for (const [uid, card] of this.cards) {
      const p = this.springs.pose(uid);
      if (p) this.place(card, p);
    }
    this.requestRender();
  }

  /** A card's meshes, not on the table yet. */
  private body(n: CardNode): Body {
    const g = this.geometry(n.pose.h / n.pose.w);
    const material = new MeshStandardMaterial({ roughness: 0.55, metalness: 0 });
    const burn = burnable(material, this.stage.noise);
    this.diorama?.dressCard?.(material);
    const face = new Mesh(g.face, material);
    const body = new Mesh(g.body, this.edgeMat);
    face.castShadow = true;
    face.receiveShadow = true;
    body.castShadow = true;
    const shadeMaterial = new MeshBasicMaterial({ map: this.shadeMap, transparent: true, depthWrite: false, opacity: 0.5 });
    shadeMaterial.toneMapped = false;
    const shade = new Mesh(g.shade, shadeMaterial);
    shade.renderOrder = 1;
    const group = new Group();
    group.add(face, body);
    this.cardGroup.add(group, shade);
    const { uid, kind, player } = n;
    return {
      uid,
      group,
      face,
      body,
      shade,
      burn,
      kind,
      player,
      rim: null,
      key: "",
      next: null,
      acts: [],
      hidden: 0,
      origin: null,
      back: null,
      lit: false,
      away: false,
      fixed: null,
    };
  }

  /**
   * The cards that are no longer where they were: taken off, or kept on the table for the time of their effect (one that
   * burns, or rises), the top of the pile they go to with them.
   */
  private release(nodes: readonly CardNode[]): void {
    const at = new Map(nodes.map((n) => [n.uid, n]));
    const waiting = new Map<string, number>();
    const keep = (uid: string, body: Body, until: number) => {
      body.fixed = { ...(this.springs.pose(uid) as CardPose) };
      body.lit = false;
      this.ghosts.add({ uid, body, until });
      this.cards.delete(uid);
    };
    for (const [uid, body] of this.cards) {
      const leaving = this.leaving.get(uid);
      const n = at.get(uid);
      if (!leaving || isPile(body.kind) || (n && !isPile(n.kind)) || !this.springs.pose(uid)) continue;
      const until = leaving.start + leaving.life;
      keep(uid, body, until);
      if (n) waiting.set(`${n.kind}:${n.player}`, until);
    }
    for (const [uid, body] of this.cards) {
      if (at.has(uid)) continue;
      const until = isPile(body.kind) ? waiting.get(`${body.kind}:${body.player}`) : undefined;
      if (until !== undefined && this.springs.pose(uid)) keep(uid, body, until);
      else {
        this.remove(body);
        this.cards.delete(uid);
      }
    }
  }

  /** Where a card coming to the table starts from: the hand, the stack, a pile, its player's edge. */
  private origin(n: CardNode, fx: Fx3d, start: (uid: string, target: CardPose) => CardPose | undefined): Origin {
    const { pose } = n;
    const pile = fx.from?.pile && fx.from.player ? this.piles.get(`${fx.from.pile}:${fx.from.player}`) : undefined;
    if (pile) return { x: pile.x - pose.x, y: 0.3, z: pile.z - pose.z };
    const seen = this.springs.seen(n.uid);
    // From the hand or the stack it comes as it was held, facing the viewer.
    if (seen)
      return { x: seen.x - pose.x, y: seen.y - pose.y, z: seen.z - pose.z, scale: seen.w / pose.w, pitch: seen.y > 1 ? 0.9 : 0 };
    const seat = this.seats.get(n.player);
    if (fx.kind === "dust" && seat && !seat.mine)
      return { x: seat.x - pose.x, y: 1.2, z: seat.z - seat.h / 2 - 0.8 - pose.z, pitch: 0.5 };
    const from = start(n.uid, pose);
    return from ? { x: from.x - pose.x, y: from.y - pose.y, z: from.z - pose.z, pitch: 0.5 } : { x: 0, y: 1, z: 0 };
  }

  /** The spells of the stack, where the DOM shows them: each leaves from there, its picture ready. */
  setStack(items: readonly { uid: string; face: CardFace; x: number; z: number }[], lang: Lang): void {
    for (const i of items) {
      this.springs.remember(i.uid, { x: i.x, y: 1.1, z: i.z, w: 1.25, h: 1.5, rot: 0 });
      this.textures.fetch(i.face, lang);
    }
  }

  /** The cards of the hand (whole cards, unlit: their text keeps its colors); `source` says where the DOM lays them. */
  setHand(
    cards: { uid: string; face: CardFace; obj?: ObjectView; glow?: string | null }[],
    lang: Lang,
    source: () => HandPose[],
  ): void {
    this.handSource = source;
    const pinned = new Set(cards.map((c) => textureKey(c.face, c.obj, lang, "full")));
    const seen = new Set<string>();
    for (const c of cards) {
      seen.add(c.uid);
      // (What it will show on the table, fetched now: played, it arrives with its picture.)
      this.textures.fetch(c.face, lang);
      const key = textureKey(c.face, c.obj, lang, "full");
      let card = this.hand.get(c.uid);
      if (!card) {
        // The hand lies on one plane in front of the table: drawn without depth, in the DOM's order (overlapping cards
        // at the same depth would flicker, and transparent ones at the same distance swap places from frame to frame).
        const material = new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false });
        material.toneMapped = false;
        // Blended over the table (not added to it): its color stays the glow's on the warm wood.
        const haloMaterial = new MeshBasicMaterial({
          map: this.haloMap,
          alphaMap: this.haloMap,
          transparent: true,
          depthTest: false,
          depthWrite: false,
        });
        haloMaterial.toneMapped = false;
        // And a light added on top of it: the halo shines on the dark mats as on the wood.
        const shineMaterial = new MeshBasicMaterial({
          map: this.haloMap,
          transparent: true,
          blending: AdditiveBlending,
          depthTest: false,
          depthWrite: false,
        });
        shineMaterial.toneMapped = false;
        card = {
          mesh: new Mesh(this.handFace, material),
          halo: new Mesh(this.haloFace, haloMaterial),
          shine: new Mesh(this.haloFace, shineMaterial),
          key: "",
        };
        card.mesh.visible = false;
        card.halo.visible = false;
        card.shine.visible = false;
        this.handGroup.add(card.halo, card.shine, card.mesh);
        this.hand.set(c.uid, card);
      }
      const glow = this.glowColors[c.glow ?? ""] ?? "#000000";
      (card.halo.material as MeshBasicMaterial).color.set(glow);
      (card.shine.material as MeshBasicMaterial).color.set(glow).multiplyScalar(0.55);
      card.halo.userData.on = !!c.glow;
      if (card.key !== key) {
        const material = card.mesh.material as MeshBasicMaterial;
        material.map = this.textures.get(c.face, c.obj, lang, pinned, "full");
        material.needsUpdate = true;
        card.key = key;
      }
    }
    for (const [uid, card] of this.hand) {
      if (seen.has(uid)) continue;
      this.handGroup.remove(card.mesh, card.halo, card.shine);
      (card.mesh.material as MeshBasicMaterial).dispose();
      (card.halo.material as MeshBasicMaterial).dispose();
      (card.shine.material as MeshBasicMaterial).dispose();
      this.hand.delete(uid);
    }
    this.live(700);
  }

  /**
   * The hand's meshes where the DOM lays its cards: on a plane facing the camera, between it and the table, each card
   * where its DOM slot is on the screen. A card leaving the hand flies from there (its last pose is remembered).
   */
  private syncHand() {
    if (!this.hand.size) return;
    const distance = this.camera.position.distanceTo(this.target) * 0.45;
    const tanHalf = Math.tan((this.camera.fov * Math.PI) / 360);
    const unit = (2 * distance * tanHalf) / this.viewport.h;
    const spin = new Quaternion();
    const forward = new Vector3(0, 0, 1);
    for (const p of this.handSource()) {
      const card = this.hand.get(p.uid);
      if (!card) continue;
      const nx = (p.cx / this.viewport.w) * 2 - 1;
      const ny = 1 - (p.cy / this.viewport.h) * 2;
      const at = new Vector3(nx * distance * tanHalf * this.camera.aspect, ny * distance * tanHalf, -distance);
      at.applyMatrix4(this.camera.matrixWorld);
      card.mesh.position.copy(at);
      card.mesh.quaternion.copy(this.camera.quaternion).multiply(spin.setFromAxisAngle(forward, -p.angle));
      card.mesh.scale.setScalar(p.w * unit);
      // Each card above its own halo, under the next card (and its halo).
      card.mesh.renderOrder = HAND_ORDER + 2 * p.order;
      card.mesh.visible = true;
      card.halo.position.copy(card.mesh.position);
      card.halo.quaternion.copy(card.mesh.quaternion);
      card.halo.scale.copy(card.mesh.scale);
      card.halo.renderOrder = HAND_ORDER + 2 * p.order - 1;
      card.halo.visible = card.halo.userData.on === true;
      card.shine.position.copy(card.mesh.position);
      card.shine.quaternion.copy(card.mesh.quaternion);
      card.shine.scale.copy(card.mesh.scale);
      card.shine.renderOrder = HAND_ORDER + 2 * p.order - 0.5;
      card.shine.visible = card.halo.visible;
      this.springs.remember(p.uid, { x: at.x, y: at.y, z: at.z, w: p.w * unit, h: p.h * unit, rot: 0 });
    }
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.ambientTimer);
    this.canvas.removeEventListener("webglcontextlost", this.onContextLost);
    this.post?.dispose();
    this.diorama?.dispose();
    this.stage.dispose();
    this.backMat?.dispose();
    for (const m of this.rimMaterials.values()) m.dispose();
    this.textures.dispose();
    this.grain.dispose();
    this.shadeMap.dispose();
    this.haloMap.dispose();
    this.haloFace.dispose();
    this.handFace.dispose();
    for (const g of this.geometries.values()) {
      g.face.dispose();
      g.body.dispose();
      g.rim.dispose();
      g.shade.dispose();
    }
    this.renderer.dispose();
  }
}
