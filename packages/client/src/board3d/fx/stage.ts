/**
 * The stage of the 3D board's effects (PLAN-AC): it takes what happens in the game (`fxmap.ts`) and plays it, each effect a
 * short scene of its own: the cards act (`moves.ts`), the magic flies, strikes and leaves its mark in the matter of its
 * color (`magic.ts`), a light falls on the cards and the mats, a hard blow shakes the view. Everything is drawn from three
 * fixed reserves (`sprites.ts`, `marks.ts`, `trails.ts`) and three lights: nothing is made during a game, no shader is
 * compiled.
 */
import { Color, Group, PointLight, type Texture, Vector3 } from "three";
import { ACTS, type Entrance } from "../../board/beats";
import type { Fx3d, Spot } from "../fxmap";
import type { CardPose } from "../project";
import type { Quality } from "../quality";
import type { Burn } from "./burn";
import { Lens } from "./lens";
import { BLOOD, DUST, GOLD, LIFE, MAGIC, type Magic, magics } from "./magic";
import { Marks } from "./marks";
import { type Act, condense, FLIPPED, flip, linger, rear, reel, rise, strike } from "./moves";
import { type Outline, type Point, Sprites } from "./sprites";
import { fxNoise, runeSheet, spriteSheet } from "./textures";
import { headOf, type Trail, Trails } from "./trails";

/** Lights shared by all the effects (a scene light costs on every pixel, and one more recompiles every material). */
const LIGHTS = 3;

/** How long a dying card burns, one taken away takes to go, a token to take shape, a card to turn over (s). */
export const BURNS = ACTS.burn;
export const GOES = ACTS.leave;
const SHAPES_UP = ACTS.condense;
const TURNS = ACTS.turn;

/** The clock moves by this much at most from one picture to the next (s). */
export const MOST_STEP = 0.5;

/** What the stage plays with: the cards as they are drawn, the places of the table. */
export interface Host {
  /** A card on the table (or the one still burning there): its place, its material; undefined: not there (yet). */
  card(uid: string): { pose: CardPose; burn: Burn } | undefined;
  /** Where a card is now, its act included. */
  now(uid: string): Point | undefined;
  act(uid: string, act: Act, delay?: number): void;
  /** A card comes to its place from where it was seen last. */
  arrive(uid: string, time: number, how: Entrance, weight: number): void;
  /** Its new face shows from then on (a card turning over). */
  turn(uid: string, delay: number): void;
  seat(player: string): { x: number; z: number; w: number; h: number; mine: boolean } | undefined;
  pile(player: string, kind: "library" | "graveyard" | "exile"): Point | undefined;
  /** Where a spell of the stack lies over the table. */
  stack(uid: string): { x: number; z: number } | undefined;
  /** A place on the screen (0 to 1 both ways, from the bottom left). */
  screen(p: Point): { x: number; y: number };
  /** The viewer is struck, healed, wins or loses: the edges of the screen say it. */
  pulse(color: string, strength: number): void;
}

/** How the 3D board draws at each quality: the share of the sprites thrown, the brightness (without bloom, less). */
const SHARE: Record<Quality, { density: number; gain: number; light: number }> = {
  high: { density: 1, gain: 1, light: 1 },
  medium: { density: 0.65, gain: 1, light: 1 },
  low: { density: 0.4, gain: 0.5, light: 0.75 },
};

/** The host as the effects see it: every place and every size in their own units (`Stage.unit`). */
function scaled(host: Host, unit: { readonly value: number }): Host {
  const down = <P extends { x: number; z: number; y?: number }>(p: P): P => {
    const k = 1 / unit.value;
    return { ...p, x: p.x * k, z: p.z * k, ...(p.y === undefined ? {} : { y: p.y * k }) };
  };
  return {
    ...host,
    card(uid) {
      const c = host.card(uid);
      return c && { burn: c.burn, pose: { ...down(c.pose), w: c.pose.w / unit.value, h: c.pose.h / unit.value } };
    },
    now(uid) {
      const p = host.now(uid);
      return p && down(p);
    },
    seat(player) {
      const s = host.seat(player);
      return s && { ...down(s), w: s.w / unit.value, h: s.h / unit.value };
    },
    pile(player, kind) {
      const p = host.pile(player, kind);
      return p && down(p);
    },
    stack(uid) {
      const p = host.stack(uid);
      return p && down(p);
    },
    screen: (p) => host.screen({ x: p.x * unit.value, y: p.y * unit.value, z: p.z * unit.value }),
  };
}

interface Glow {
  light: PointLight;
  start: number;
  life: number;
  peak: number;
  rise: number;
  follow?: () => Point | undefined;
}

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const times = (color: Color, k: number) => color.clone().multiplyScalar(k);
/** How bright a color looks: a pale light at the strength of a red one would wash a card out. */
const bright = (color: Color) => 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;

export class Stage {
  readonly group = new Group();
  readonly lens = new Lens();
  /** The effects' clock (s), back to 0 whenever nothing plays. */
  private clock = { value: 0 };
  private gain = { value: 1 };
  /**
   * World units in one of the effects': they are told for cards 1.6 wide, as on a computer, and shrink with the table
   * (on a phone, a card is less than half as wide).
   */
  readonly unit = { value: 1 };
  private host: Host;
  private light = 1;
  private textures: Texture[];
  readonly noise: Texture;
  private sprites: Sprites;
  private marks: Marks;
  private trails: Trails;
  private glows: Glow[] = [];
  private queue: { at: number; until: number; fx: Fx3d; asked?: Point }[] = [];
  private later: { at: number; run: () => void }[] = [];
  private bolts: { trail: Trail; start: number; shed: (at: Point, dt: number) => void; owed: number }[] = [];
  private burns: { burn: Burn; start: number; life: number; back: boolean }[] = [];
  private flashes: { burn: Burn; start: number; life: number; color: Color }[] = [];
  /** Pictures left in which everything is drawn once, out of sight: the shaders compiled behind the loading screen. */
  private warming = 3;

  constructor(
    host: Host,
    /** 1 normally, more in the fast test mode; Infinity: no effect (reduced motion). */
    private speed: number,
  ) {
    this.host = scaled(host, this.unit);
    this.noise = fxNoise();
    const sheet = spriteSheet();
    const runes = runeSheet();
    this.textures = [this.noise, sheet, runes];
    this.sprites = new Sprites(sheet, this.clock, this.gain, this.unit);
    this.marks = new Marks(runes, this.noise, this.clock, this.gain, this.unit);
    this.trails = new Trails(this.noise, this.clock, this.gain, this.unit);
    this.group.add(this.marks.mesh, this.trails.mesh, this.sprites.mesh);
    for (let i = 0; i < LIGHTS; i++) {
      const light = new PointLight("#ffffff", 0, 0, 2);
      this.glows.push({ light, start: 0, life: 0, peak: 0, rise: 0 });
      this.group.add(light);
    }
  }

  /** The effects' clock now. */
  get now(): number {
    return this.clock.value;
  }

  /** Sprites in the air (dev checks). */
  get count(): number {
    return this.sprites.count;
  }

  setQuality(q: Quality): void {
    const s = SHARE[q];
    this.sprites.density = s.density;
    this.gain.value = s.gain;
    this.light = s.light;
    this.warming = 3;
  }

  /**
   * Effects to play, each at its time. A card that is leaving (a creature dying, one hit and destroyed) is found now, where
   * it still lies. `behind`: how long ago the clock last moved (s, real time): without it an effect plays that much too
   * early, before its sound and its number.
   */
  play(list: readonly Fx3d[], behind = 0): void {
    if (this.speed === Number.POSITIVE_INFINITY) return;
    for (const fx of list) {
      const p = fx.uid ? this.host.card(fx.uid)?.pose : undefined;
      const at = this.now + (Math.min(MOST_STEP, behind) + fx.delay) * this.speed;
      // (A length of time is counted by the effects' clock, which runs faster in the fast mode.)
      const own = fx.time === undefined ? fx : { ...fx, time: fx.time * this.speed };
      this.queue.push({ at, until: at + 0.6 * this.speed, fx: own, ...(p ? { asked: { x: p.x, y: p.y + 0.05, z: p.z } } : {}) });
    }
  }

  /**
   * One step of `dt` seconds; `seen`: called with each effect as it plays (the arena takes notice). True while something
   * plays.
   */
  step(dt: number, seen: (fx: Fx3d) => void): boolean {
    const step = Math.min(MOST_STEP, dt) * (Number.isFinite(this.speed) ? this.speed : 1);
    this.clock.value += step;
    const now = this.now;
    if (this.queue.length) {
      const due = this.queue.filter((q) => q.at <= now);
      this.queue = this.queue.filter((q) => q.at > now);
      // A card that has just come (a permanent entering, a token) is on the table a frame or two after its update: its
      // effect waits for it a little.
      for (const q of due)
        if (this.perform(q.fx, q.asked)) seen(q.fx);
        else if (now < q.until) this.queue.push(q);
    }
    if (this.later.length) {
      const due = this.later.filter((l) => l.at <= now);
      this.later = this.later.filter((l) => l.at > now);
      for (const l of due) l.run();
    }
    for (const b of this.bolts) {
      const u = (now - b.start) / b.trail.flight;
      if (u >= 0 && u <= 1) b.shed(headOf(b.trail, u), step);
    }
    this.bolts = this.bolts.filter((b) => now - b.start <= b.trail.flight);
    for (const b of this.burns) {
      const t = clamp((now - b.start) / b.life);
      b.burn.gone.value = b.back ? 1 - t : t;
    }
    this.burns = this.burns.filter((b) => {
      if (now - b.start < b.life) return true;
      // (Burnt, its card is gone; still there after all, it is whole again.)
      b.burn.gone.value = 0;
      return false;
    });
    for (const f of this.flashes) {
      const t = clamp((now - f.start) / f.life);
      f.burn.flash.value.copy(f.color).multiplyScalar(t < 0.1 ? t * 10 : (1 - t) ** 2);
    }
    this.flashes = this.flashes.filter((f) => now - f.start < f.life);
    let lit = false;
    for (const g of this.glows) {
      const t = now - g.start;
      if (t >= g.life || !g.life) {
        g.light.intensity = 0;
        continue;
      }
      lit = true;
      const at = g.follow?.();
      if (at) this.shine(g.light, at);
      g.light.intensity = g.peak * (t < g.rise ? t / g.rise : (1 - (t - g.rise) / (g.life - g.rise)) ** 2);
    }
    const flying = [this.sprites.step(), this.marks.step(), this.trails.step()].some(Boolean);
    const shaken = this.lens.offset(now) !== null || this.lens.waves(now).length > 0;
    const busy =
      flying ||
      lit ||
      shaken ||
      this.queue.length + this.later.length + this.bolts.length + this.burns.length + this.flashes.length > 0;
    if (this.warming > 0) {
      this.warming--;
      for (const m of [this.sprites.mesh, this.marks.mesh, this.trails.mesh])
        m.geometry.instanceCount = Math.max(1, m.geometry.instanceCount);
    }
    return busy;
  }

  /** Where a place is on the screen, from -1 (left) to 1 (right): the side its sound comes from. */
  side(spot: Spot): number {
    const p = this.spot(spot);
    return p ? clamp(this.host.screen(p).x * 2 - 1, -1, 1) : 0;
  }

  /** Back to 0: nothing plays, no act either (a clock that runs for hours loses its precision in a shader). */
  rewind(): void {
    this.clock.value = 0;
    for (const g of this.glows) g.life = 0;
  }

  // The means -------------------------------------------------------------------------------------------------------------

  private after(delay: number, run: () => void): void {
    this.later.push({ at: this.now + delay, run });
  }

  /** A light at a place for a while (the weakest gives way). */
  private glow(
    at: Point,
    color: Color,
    power: number,
    life: number,
    o: { rise?: number; follow?: () => Point | undefined } = {},
  ): void {
    const left = (g: Glow) => (g.life && this.now - g.start < g.life ? g.light.intensity : -1);
    const g = this.glows.reduce((a, b) => (left(b) < left(a) ? b : a));
    g.light.color.copy(color);
    this.shine(g.light, at);
    g.start = this.now;
    g.life = life;
    g.rise = o.rise ?? 0.04;
    // (Nearer to what it lights on a small table: as bright there with less.)
    g.peak = (power * this.light * 0.87 * this.unit.value ** 2) / (0.55 + bright(color));
    if (o.follow) g.follow = o.follow;
    else delete g.follow;
  }

  private shine(light: PointLight, at: Point): void {
    light.position.set(at.x, Math.max(0.55, at.y), at.z).multiplyScalar(this.unit.value);
  }

  private flash(uid: string | undefined, color: Color, power: number, life = 0.35): void {
    const burn = uid ? this.host.card(uid)?.burn : undefined;
    if (burn) this.flashes.push({ burn, start: this.now, life, color: times(color, (power * 0.8) / (0.45 + bright(color))) });
  }

  private burn(uid: string, life: number, o: { color: Color; char: number; back?: boolean; from?: [number, number] }): void {
    const burn = this.host.card(uid)?.burn;
    if (!burn) return;
    burn.edge.value.copy(o.color);
    burn.char.value = o.char;
    burn.from.value.set(...(o.from ?? [0.2 + Math.random() * 0.6, 0.2 + Math.random() * 0.6]));
    this.burns.push({ burn, start: this.now, life, back: !!o.back });
  }

  private outline(uid: string | undefined, grow = 1): Outline {
    const p = uid ? this.host.card(uid)?.pose : undefined;
    return p ? { w: p.w * grow, h: p.h * grow, turn: (p.rot * Math.PI) / 180 } : { w: 0.9, h: 1.1 };
  }

  /** The place of a spot, `high` over the table. */
  private spot(s: Spot | undefined, high = 0.1): Point | undefined {
    if (!s) return undefined;
    if (s.pile && s.player) {
      const p = this.host.pile(s.player, s.pile);
      return p && { x: p.x, y: high, z: p.z };
    }
    if (s.stack) {
      const p = this.host.stack(s.stack);
      if (p) return { x: p.x, y: Math.max(high, 0.75), z: p.z };
    }
    const now = s.uid ? this.host.now(s.uid) : undefined;
    if (now) return { x: now.x, y: Math.max(high, now.y), z: now.z };
    return s.player ? this.edge(s.player, high) : undefined;
  }

  /** The middle of a player's edge of the table, a little inside. */
  private edge(player: string, high = 0.1): Point | undefined {
    const seat = this.host.seat(player);
    return seat && { x: seat.x, y: high, z: seat.z + (seat.mine ? 1 : -1) * (seat.h / 2 - 0.25) };
  }

  /** The screen bends around a blow, and the view is shaken by it. */
  private jolt(at: Point, power: number, dir?: { x: number; z: number }): void {
    if (power <= 0.05) return;
    const n = Math.hypot(dir?.x ?? 0, dir?.z ?? 0);
    this.lens.shake(
      this.now,
      0.0015 + 0.0085 * power,
      n ? (dir as { x: number }).x / n : 0,
      n ? (dir as { z: number }).z / n : 1,
    );
    if (power < 0.35) return;
    const s = this.host.screen(at);
    this.lens.wave(s.x, s.y, this.now, 0.003 + 0.011 * power, 0.22 + 0.36 * power);
  }

  // The matter of magic ---------------------------------------------------------------------------------------------------

  /** Magic strikes a place: its mark, a shock, what flies off, its smoke, its light. */
  private splash(
    at: Point,
    list: Magic[],
    power: number,
    o: { dir?: { x: number; z: number }; mark?: boolean; share?: number } = {},
  ): void {
    const { sprites, marks } = this;
    const share = (o.share ?? 1) / list.length;
    const n = Math.hypot(o.dir?.x ?? 0, o.dir?.z ?? 0);
    const towards = o.dir && n > 0 ? { x: o.dir.x / n, z: o.dir.z / n, tight: 0.45 } : undefined;
    const first = list[0] as Magic;
    marks.put({
      kind: "shock",
      at,
      size: 0.9 + 1.7 * power,
      life: 0.45 + 0.25 * power,
      colors: [times(first.core, 1.6), times(first.main, 1.2)],
    });
    for (const [i, m] of list.entries()) {
      if (o.mark !== false && i < 2)
        marks.put({
          kind: m.mark,
          at,
          size: 0.75 + 1.05 * power,
          life: m.mark === "scorch" || m.mark === "growth" ? 1.9 : 1.2,
          colors: [times(m.core, 1.3), times(m.main, 1.1)],
          cover: m.cover,
          strength: 0.9,
        });
      sprites.throw({
        at,
        count: Math.round((34 + 90 * power) * share),
        shape: m.sparks,
        colors: [times(m.core, 5), times(m.main, 4)],
        fade: [times(m.main, 1.4), times(m.deep, 1)],
        speed: [2.2, 6 + 6 * power],
        up: 0.52,
        spread: 0.9,
        life: [0.3, 0.85],
        size: m.sparks === "star" ? [0.12, 0.3] : [0.06, 0.13 + 0.05 * power],
        gravity: 7,
        drag: 2,
        ...(m.sparks === "star" ? { spin: 3 } : { stretch: 0.28 }),
        ...(towards ? { towards } : {}),
      });
      this.motes(at, m, Math.round((12 + 26 * power) * share), 0.35 + 0.5 * power);
      if (m.smoke)
        sprites.throw({
          at,
          count: Math.round((6 + 12 * power) * share),
          shape: "smoke",
          colors: [m.smoke.color],
          cover: m.smoke.cover,
          speed: [0.8, 2 + 1.6 * power],
          up: 0.4,
          radius: 0.4,
          life: [0.6, 1.3],
          size: [0.3, 0.6 + 0.4 * power],
          grow: 2.2,
          gravity: -0.5,
          drag: 1.8,
          spin: 0.8,
        });
    }
    const mix = new Color(0, 0, 0);
    for (const m of list) mix.add(times(m.main, 1 / list.length));
    this.glow({ ...at, y: at.y + 0.7 }, mix, 14 + 34 * power, 0.5 + 0.35 * power);
  }

  /** The slow, light things a magic leaves in the air: feathers, bubbles, leaves, embers. */
  private motes(
    at: Point,
    m: Magic,
    count: number,
    wide: number,
    o: { area?: Outline; edge?: Outline; up?: number; over?: number } = {},
  ): void {
    // Leaves and feathers are things, lit as things are; the rest is light.
    const solid = m.motes === "leaf" || m.motes === "feather";
    this.sprites.throw({
      at,
      count,
      shape: m.motes,
      colors: solid ? [times(m.main, 1.1), times(m.core, 0.9), m.main] : [times(m.core, 2.6), times(m.main, 2.4)],
      fade: solid ? [m.deep, times(m.main, 0.7)] : [m.main, times(m.deep, 0.8)],
      cover: solid ? 0.85 : 0,
      speed: [0.5, 1.9],
      up: o.up ?? 0.72,
      life: [0.8, 1.7],
      size: solid ? [0.11, 0.21] : [0.05, 0.13],
      grow: solid ? 0.8 : 0.3,
      gravity: m.fall,
      drag: 1.5,
      spin: m.spin,
      radius: wide,
      ...(solid ? { swirl: 0.8 } : {}),
      ...(o.area ? { area: o.area } : {}),
      ...(o.edge ? { edge: o.edge } : {}),
      ...(o.over ? { over: o.over } : {}),
    });
  }

  /** Dust blown out from under a card's edges. */
  private dust(at: Point, edge: Outline, power: number, tint?: Color): void {
    this.sprites.throw({
      at: { ...at, y: 0.05 },
      count: Math.round(16 + 34 * power),
      shape: "smoke",
      colors: tint ? [times(DUST.light, 0.35).lerp(times(tint, 0.35), 0.5)] : [times(DUST.light, 0.35)],
      fade: [times(DUST.dark, 0.3)],
      cover: 0.32,
      speed: [0.7, 1.5 + 2.4 * power],
      up: 0.14,
      spread: 0.2,
      life: [0.45, 0.95],
      size: [0.16, 0.34 + 0.2 * power],
      grow: 2.4,
      drag: 3.2,
      spin: 1,
      edge,
    });
  }

  /** A thread of light from a place to another. */
  private thread(from: Point, to: Point, m: Pick<Magic, "core" | "main">, o: Partial<Trail> = {}): void {
    this.trails.let({
      kind: "thread",
      from,
      to,
      flight: 0.42,
      fade: 0.25,
      width: 0.11,
      length: 0.5,
      colors: [times(m.core, 1.6), times(m.main, 1.6)],
      ...o,
    });
  }

  // The scenes ------------------------------------------------------------------------------------------------------------

  /**
   * One effect: where it happens (the card now, else its place when it was asked, else its player's side). False when that
   * place is not known yet (a card not on the table yet).
   */
  private perform(fx: Fx3d, asked?: Point): boolean {
    const card = fx.uid ? this.host.card(fx.uid) : undefined;
    const pose = card?.pose;
    const place = pose ? { x: pose.x, y: pose.y + 0.05, z: pose.z } : asked;
    const list = magics(fx.colors);
    const power = clamp(fx.power ?? 0.3);
    const amount = fx.amount ?? 1;
    const hard = clamp(amount / 7);
    /** The way of a blow: from where it comes to where it lands. */
    const way = (to: Point) => {
      const from = this.spot(fx.from);
      return from ? { x: to.x - from.x, z: to.z - from.z } : undefined;
    };
    switch (fx.kind) {
      case "rune":
        if (fx.rune === "spell") return this.cast(fx, list, power);
        if (!place || !fx.uid || (fx.rune === "summon" && !card)) return false;
        if (fx.rune === "ability") this.invoke(fx.uid, place, list);
        else this.summon(fx, place, list, power);
        return true;
      case "dust":
        if (!card || !place || !fx.uid) return false;
        this.host.arrive(fx.uid, fx.time ?? 0, (fx.how ?? "drop") as Entrance, power);
        this.after(fx.time ?? 0, () => this.settle(fx.uid as string, place, list));
        return true;
      case "spawn":
        if (!card || !place || !fx.uid) return false;
        this.spawn(fx.uid, place, list, power);
        return true;
      case "burst":
        if (!place) return false;
        this.hit(fx.uid, place, list, hard, way(place));
        return true;
      case "wound":
        return this.wound(fx, list, hard, way);
      case "strike": {
        const to = this.spot(fx.to);
        if (!place || !to || !fx.uid) return false;
        this.lunge(fx.uid, place, to, list, !!fx.to?.uid);
        return true;
      }
      case "clash":
        if (!place || !fx.uid) return false;
        this.clash(fx.uid, place, this.spot(fx.to));
        return true;
      case "charge":
        if (!place || !fx.uid) return false;
        this.charge(fx.uid, place, power);
        return true;
      case "embers":
        if (!place || !fx.uid) return false;
        this.die(fx, place, list, power);
        return true;
      case "depart":
        if (!place || !fx.uid) return false;
        this.leave(fx, place, list);
        return true;
      case "heal":
        return this.heal(fx.player, amount);
      case "sparkle":
      case "wither":
        if (!place || !fx.uid) return false;
        this.counters(fx.uid, place, fx.kind === "sparkle", amount);
        return true;
      case "flip":
        if (!place || !fx.uid) return false;
        this.turnOver(fx.uid, place, list);
        return true;
      case "bind": {
        const to = this.spot(fx.to);
        if (!place || !to) return false;
        this.bind(fx, place, to, list);
        return true;
      }
      case "gather": {
        const at = this.spot(fx.from, 0.5);
        if (!at) return false;
        this.gather(at, list, power, fx.time ?? 0.6);
        return true;
      }
      case "bolt": {
        const from = this.spot(fx.from, 0.5);
        const to = this.spot(fx.to);
        if (!from || !to) return false;
        this.bolt(from, to, list, power, fx.time ?? 0.36, fx.to);
        return true;
      }
      case "nova": {
        const at = this.spot(fx.from, 0.3);
        if (!at) return false;
        this.nova({ ...at, y: 0.2 }, list, power);
        return true;
      }
      case "shatter": {
        const at = this.spot(fx.from, 0.6) ?? (fx.player ? this.edge(fx.player, 0.6) : undefined);
        if (!at) return false;
        this.shatter(at, list);
        return true;
      }
      case "flow":
        return this.flow(fx, list);
      case "taint":
      case "crown":
        return this.mark(fx.player, fx.kind, amount);
      case "sweep":
        return this.sweep(fx.player);
      case "finale":
        return this.finale(fx.player);
    }
  }

  /** A spell is cast: its circle writes itself on its caster's side, what it is made of rises, a thread goes to the stack. */
  private cast(fx: Fx3d, list: Magic[], power: number): boolean {
    const seat = fx.player ? this.host.seat(fx.player) : undefined;
    if (!seat) return false;
    const at = { x: seat.x, y: 0.1, z: seat.z };
    const [a, b] = [list[0] as Magic, (list[1] ?? list[0]) as Magic];
    const size = 2.15 + 1.1 * power;
    const life = 1.35 + 0.5 * power;
    this.marks.put({ kind: "circle", at, size, life, colors: [times(a.main, 1.7), times(b.main, 1.3)], strength: 1 });
    this.marks.put({ kind: "pool", at, size: size * 1.35, life, colors: [times(a.main, 0.7), times(b.deep, 0.5)] });
    for (const m of list) {
      this.sprites.throw({
        at,
        count: Math.round((30 + 50 * power) / list.length),
        shape: "spark",
        colors: [times(m.core, 3), times(m.main, 3)],
        fade: [times(m.main, 1)],
        speed: [0.9, 2.4],
        up: 0.97,
        spread: 0.1,
        life: [0.5, 1.1],
        size: [0.05, 0.1],
        stretch: 0.7,
        ring: size * 0.86,
        swirl: 0.9,
        over: life * 0.45,
      });
      this.motes(at, m, Math.round((10 + 22 * power) / list.length), size * 0.8, { up: 0.95, over: 0.4 });
    }
    const to = this.spot(fx.to, 0.7);
    if (to)
      for (let i = 0; i < 3; i++) {
        const m = list[i % list.length] as Magic;
        const way = (i / 3) * Math.PI * 2;
        this.thread({ x: at.x + Math.cos(way) * size * 0.8, y: 0.05, z: at.z + Math.sin(way) * size * 0.8 }, to, m, {
          delay: 0.22 + i * 0.07,
          width: 0.13 + 0.06 * power,
          twist: 0.16,
        });
      }
    this.glow({ ...at, y: 1.1 }, times(a.main, 0.5).add(times(b.main, 0.5)), 22 + 26 * power, life, { rise: 0.2 });
    return true;
  }

  /** An ability: a small circle under its source, which shines. */
  private invoke(uid: string, at: Point, list: Magic[]): void {
    const m = list[0] as Magic;
    const o = this.outline(uid);
    this.marks.put({
      kind: "circle",
      at,
      size: Math.max(o.w, o.h) * 0.92,
      life: 1.05,
      colors: [times(m.main, 1.6), times(m.main, 1)],
      strength: 0.85,
    });
    this.flash(uid, m.main, 0.55, 0.5);
    this.sprites.throw({
      at: { ...at, y: 0.05 },
      count: 16,
      shape: "spark",
      colors: [times(m.core, 3), times(m.main, 3)],
      speed: [0.6, 1.5],
      up: 0.96,
      spread: 0.1,
      life: [0.4, 0.8],
      size: [0.04, 0.08],
      stretch: 0.6,
      edge: o,
      over: 0.25,
    });
    this.glow({ ...at, y: 0.8 }, m.main, 9, 0.7, { rise: 0.12 });
  }

  /** A permanent comes to the table: a light where it will land, a tail behind it, then its landing. */
  private summon(fx: Fx3d, at: Point, list: Magic[], power: number): void {
    const uid = fx.uid as string;
    const time = fx.time ?? 0;
    const how = (fx.how ?? "slam") as Entrance;
    const m = list[0] as Magic;
    const second = (list[1] ?? m) as Magic;
    const o = this.outline(uid);
    const big = Math.max(o.w, o.h);
    this.host.arrive(uid, time, how, power);
    if (how === "descend" || power > 0.72) {
      // Someone of importance: the light comes down first.
      this.trails.let({
        kind: "pillar",
        from: { x: at.x, y: 0, z: at.z },
        bend: { x: at.x, y: 2.4, z: at.z },
        to: { x: at.x, y: 5, z: at.z },
        flight: time * 0.8,
        fade: 0.9,
        width: big * 0.72,
        length: 1,
        colors: [times(m.core, 0.8), times(m.main, 0.75)],
      });
      this.marks.put({
        kind: "circle",
        at,
        size: big * (1.25 + 0.4 * power),
        life: time + 1.3,
        colors: [times(m.main, 1.6), times(second.main, 1.3)],
      });
      this.glow({ ...at, y: 1.2 }, m.main, 26, time + 0.5, { rise: time * 0.8 });
    } else {
      this.marks.put({
        kind: "circle",
        at,
        size: big * 1.02,
        life: time + 0.95,
        colors: [times(m.main, 1.5), times(second.main, 1.2)],
        strength: 0.85,
      });
      this.glow({ ...at, y: 0.9 }, m.main, 12, time + 0.35, { rise: time });
    }
    // Its tail: what it is made of, shed as it flies.
    const pose = {
      trail: { kind: "thread", from: at, to: at, flight: time, fade: 0, width: 0, colors: [m.core, m.main] } as Trail,
    };
    this.bolts.push({
      ...pose,
      start: this.now,
      owed: 0,
      shed: (_, dt) => {
        const now = this.host.now(uid);
        if (!now || now.y < 0.15) return;
        const b = this.bolts.find((x) => x.trail === pose.trail);
        if (!b) return;
        b.owed += dt * (60 + 90 * power);
        const count = Math.floor(b.owed);
        b.owed -= count;
        if (count > 0)
          this.sprites.throw({
            at: now,
            count,
            shape: "glow",
            colors: [times(m.core, 2.2), times(second.main, 2.2)],
            fade: [times(m.main, 0.8)],
            speed: [0.1, 0.5],
            up: 0.2,
            life: [0.3, 0.65],
            size: [0.05, 0.13],
            grow: 0.2,
            gravity: 0.6,
            area: { w: o.w * 0.9, h: o.h * 0.9, ...(o.turn ? { turn: o.turn } : {}) },
          });
      },
    });
    this.after(time, () => this.land(uid, at, list, power, how));
  }

  /** It lands: dust from under its edges, a shock, its mark around it, and the table shakes under a heavy one. */
  private land(uid: string, at: Point, list: Magic[], power: number, how: Entrance): void {
    const m = list[0] as Magic;
    const o = this.outline(uid);
    const big = Math.max(o.w, o.h);
    const soft = how === "drift" || how === "descend";
    this.marks.put({
      kind: "shock",
      at,
      size: big * (1.05 + 1.35 * power),
      life: 0.42 + 0.3 * power,
      colors: [times(m.core, soft ? 0.9 : 1.6), times(m.main, soft ? 0.8 : 1.2)],
    });
    for (const [i, x] of list.slice(0, 2).entries())
      this.marks.put({
        kind: x.mark,
        at,
        size: big * (0.98 + 0.55 * power) * (i ? 0.85 : 1),
        life: x.mark === "scorch" || x.mark === "growth" ? 1.7 : 1.15,
        colors: [times(x.core, 1.2), times(x.main, 1.05)],
        cover: x.cover,
        strength: 0.55 + 0.45 * power,
      });
    if (!soft) this.dust(at, o, power, m.main);
    for (const x of list) {
      this.sprites.throw({
        at: { ...at, y: 0.06 },
        count: Math.round((18 + 56 * power) / list.length),
        shape: x.sparks,
        colors: [times(x.core, 4.5), times(x.main, 3.6)],
        fade: [times(x.main, 1.2), x.deep],
        speed: [1, 2.6 + 3.2 * power],
        up: soft ? 0.7 : 0.36,
        spread: 0.5,
        life: [0.3, 0.75],
        size: x.sparks === "star" ? [0.1, 0.24] : [0.05, 0.12],
        gravity: 5,
        drag: 1.4,
        ...(x.sparks === "star" ? { spin: 3 } : { stretch: 0.5 }),
        edge: o,
      });
      this.motes({ ...at, y: 0.1 }, x, Math.round((8 + 24 * power) / list.length), 0.4, { edge: o, up: 0.55 });
      if (x.smoke && power > 0.35)
        this.sprites.throw({
          at: { ...at, y: 0.08 },
          count: Math.round(12 * power),
          shape: "smoke",
          colors: [x.smoke.color],
          cover: x.smoke.cover,
          speed: [0.4, 1.4],
          up: 0.35,
          life: [0.7, 1.3],
          size: [0.3, 0.6],
          grow: 2,
          gravity: -0.4,
          drag: 2,
          spin: 0.7,
          edge: o,
        });
    }
    this.flash(uid, m.main, 0.5 + 0.5 * power, 0.45);
    this.glow({ ...at, y: 0.75 }, m.main, 16 + 36 * power, 0.45 + 0.35 * power);
    if (!soft) this.jolt(at, power * 0.9);
  }

  /** A land is laid: a soft blow, and its color takes the ground around it. */
  private settle(uid: string, at: Point, list: Magic[]): void {
    const o = this.outline(uid);
    const big = Math.max(o.w, o.h);
    this.dust(at, o, 0.25, (list[0] as Magic).main);
    for (const [i, m] of list.slice(0, 2).entries()) {
      this.marks.put({
        kind: m.mark,
        at,
        size: big * (1.25 - 0.2 * i),
        life: 1.7,
        colors: [times(m.core, 1.15), m.main],
        cover: m.cover * 0.8,
        strength: 0.85,
      });
      this.motes({ ...at, y: 0.08 }, m, Math.round(18 / Math.min(2, list.length)), 0.4, { edge: o, up: 0.7 });
    }
    const m = list[0] as Magic;
    this.marks.put({ kind: "shock", at, size: big * 1.25, life: 0.5, colors: [times(m.core, 0.8), m.main], strength: 0.7 });
    this.flash(uid, m.main, 0.45, 0.5);
    this.glow({ ...at, y: 0.8 }, m.main, 13, 0.75);
  }

  /** A token takes shape out of what gathers there. */
  private spawn(uid: string, at: Point, list: Magic[], power: number): void {
    const m = list[0] as Magic;
    const o = this.outline(uid);
    this.host.act(uid, condense(SHAPES_UP));
    this.burn(uid, SHAPES_UP * 0.92, { color: times(m.main, 1), char: 0, back: true, from: [0.5, 0.5] });
    for (const x of list)
      this.sprites.throw({
        at: { ...at, y: 0.3 },
        count: Math.round(46 / list.length),
        shape: "glow",
        colors: [times(x.core, 3), times(x.main, 3)],
        speed: [0.1, 0.4],
        up: 0.5,
        life: [0.35, SHAPES_UP],
        size: [0.05, 0.12],
        grow: 0.4,
        ring: Math.max(o.w, o.h) * 1.15,
        swirl: 3.4,
        gather: true,
      });
    this.marks.put({
      kind: "circle",
      at,
      size: Math.max(o.w, o.h) * 0.95,
      life: 1,
      colors: [times(m.main, 1.4), m.main],
      strength: 0.75,
    });
    this.glow({ ...at, y: 0.8 }, m.main, 11, 0.8, { rise: 0.35 });
    this.after(SHAPES_UP * 0.92, () => {
      this.marks.put({
        kind: "shock",
        at,
        size: Math.max(o.w, o.h) * (1.1 + power),
        life: 0.4,
        colors: [m.core, m.main],
        strength: 0.8,
      });
      this.dust(at, o, 0.12, m.main);
      this.flash(uid, m.main, 0.6);
    });
  }

  /** A blow on a permanent: it flashes and reels, splinters fly the way of the blow. */
  private hit(uid: string | undefined, at: Point, list: Magic[], hard: number, dir?: { x: number; z: number }): void {
    const away = dir ?? { x: Math.random() - 0.5, z: Math.random() - 0.5 };
    if (uid) this.host.act(uid, reel(away.x, away.z, hard));
    this.flash(uid, times(BLOOD.main, 0.5).add(times((list[0] as Magic).core, 0.7)), 0.5 + 0.7 * hard, 0.34);
    const over = { ...at, y: at.y + 0.14 };
    this.splash(over, list, 0.12 + 0.75 * hard, { dir: away, share: 0.8 });
    // Splinters of the card itself, and a star where the blow lands.
    const n = Math.hypot(away.x, away.z) || 1;
    this.sprites.throw({
      at: over,
      count: Math.round(10 + 26 * hard),
      shape: "shard",
      colors: [times(DUST.light, 0.8), times(DUST.dark, 1.4)],
      cover: 1,
      radius: 0.35,
      speed: [2, 4.4 + 4 * hard],
      up: 0.6,
      spread: 0.6,
      life: [0.45, 0.9],
      size: [0.05, 0.12],
      grow: 0.7,
      gravity: 9,
      spin: 14,
      towards: { x: away.x / n, z: away.z / n, tight: 0.4 },
    });
    this.sprites.throw({
      at: { ...over, y: over.y + 0.1 },
      count: 2,
      shape: "star",
      colors: [times(BLOOD.core, 6)],
      fade: [times(BLOOD.main, 2)],
      speed: [0, 0],
      up: 1,
      life: [0.14, 0.22],
      size: [0.7 + 0.8 * hard, 1.1 + 1.3 * hard],
      grow: 1.3,
      spin: 2,
    });
    this.jolt(at, hard, away);
  }

  /** A player loses life: the blow lands on their edge; the viewer's own blood shows at the edges of the screen. */
  private wound(fx: Fx3d, list: Magic[], hard: number, way: (to: Point) => { x: number; z: number } | undefined): boolean {
    const seat = fx.player ? this.host.seat(fx.player) : undefined;
    const edge = fx.player ? this.edge(fx.player, 0.2) : undefined;
    if (!seat || !edge) return false;
    const from = this.spot(fx.from);
    // Struck in front of who strikes, not always in the middle.
    if (from) edge.x += clamp(from.x - edge.x, -seat.w * 0.3, seat.w * 0.3);
    const inward = { x: 0, z: seat.mine ? -1 : 1 };
    this.splash(edge, list, 0.25 + 0.75 * hard, { dir: inward, share: 1.1 });
    this.sprites.throw({
      at: edge,
      count: Math.round(18 + 40 * hard),
      shape: "spark",
      colors: [times(BLOOD.core, 5), times(BLOOD.main, 5)],
      fade: [times(BLOOD.deep, 2)],
      speed: [1.5, 5 + 4 * hard],
      up: 0.45,
      spread: 0.7,
      life: [0.3, 0.8],
      size: [0.06, 0.15],
      gravity: 5,
      drag: 1.2,
      stretch: 0.5,
      towards: { x: 0, z: inward.z, tight: 0.35 },
    });
    this.marks.put({
      kind: "shock",
      at: edge,
      size: 2.2 + 3 * hard,
      life: 0.7,
      colors: [times(BLOOD.core, 1.5), times(BLOOD.main, 1.4)],
      delay: 0.05,
    });
    this.marks.put({ kind: "pool", at: edge, size: 2.6 + 2 * hard, life: 0.9, colors: [times(BLOOD.main, 1.2), BLOOD.deep] });
    this.jolt(edge, 0.25 + 0.75 * hard, way(edge) ?? inward);
    if (seat.mine) this.host.pulse("#ff2a12", 0.35 + 0.65 * hard);
    return true;
  }

  /** A fighter throws itself at what it strikes, a streak of light behind it. */
  private lunge(uid: string, from: Point, to: Point, list: Magic[], card: boolean): void {
    const hit = ACTS.strike;
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const far = Math.hypot(dx, dz) || 1;
    // Up to the edge of the card it strikes; well short of a player's.
    const reach = card ? clamp((far - 0.85) / far, 0.25, 0.92) : clamp((far - 1.6) / far, 0.35, 0.8);
    this.host.act(uid, strike(dx, dz, hit, reach));
    const m = list[0] as Magic;
    const o = this.outline(uid);
    // (Its streaks go on to a player's edge, where the blow lands.)
    const go = card ? reach : 1;
    const end = { x: from.x + dx * go, y: 0.25, z: from.z + dz * go };
    for (const s of [-0.32, 0, 0.32]) {
      const shift = { x: (-dz / far) * s * o.w, z: (dx / far) * s * o.w };
      this.trails.let({
        kind: "light",
        from: { x: from.x + shift.x, y: 0.12, z: from.z + shift.z },
        to: { x: end.x + shift.x * 0.6, y: 0.16, z: end.z + shift.z * 0.6 },
        lift: 0.1,
        flight: hit * 0.62,
        fade: 0.26,
        delay: hit * 0.38,
        width: s ? 0.09 : 0.2,
        length: 0.9,
        colors: [times(m.core, 0.9), times(m.main, 1.1)],
      });
    }
    this.dust({ ...from }, o, 0.12);
  }

  /** A blocker steps in: a bound towards its attacker, sparks between them. */
  private clash(uid: string, at: Point, to: Point | undefined): void {
    const dx = (to?.x ?? at.x) - at.x;
    const dz = (to?.z ?? at.z - 1) - at.z;
    this.host.act(uid, strike(dx, dz, ACTS.guard, 0.3));
    this.after(ACTS.guard, () => {
      const mid = { x: at.x + dx * 0.5, y: 0.25, z: at.z + dz * 0.5 };
      this.sprites.throw({
        at: mid,
        count: 46,
        shape: "spark",
        colors: [times(GOLD.core, 5), times(GOLD.main, 5)],
        fade: [times(BLOOD.main, 1.6)],
        speed: [2, 5.5],
        up: 0.5,
        spread: 0.9,
        life: [0.2, 0.5],
        size: [0.05, 0.1],
        gravity: 7,
        stretch: 0.5,
      });
      this.sprites.throw({
        at: mid,
        count: 1,
        shape: "star",
        colors: [times(GOLD.core, 6)],
        speed: [0, 0],
        up: 1,
        life: [0.16, 0.2],
        size: [1, 1.3],
        grow: 1.2,
        spin: 2,
      });
      this.marks.put({ kind: "shock", at: mid, size: 1.2, life: 0.4, colors: [times(GOLD.core, 1.3), GOLD.main] });
      this.glow({ ...mid, y: 0.7 }, GOLD.main, 16, 0.35);
    });
  }

  /** An attacker is declared: it rears up; the ground takes it back with a red light. */
  private charge(uid: string, at: Point, power: number): void {
    this.host.act(uid, rear());
    const o = this.outline(uid);
    this.flash(uid, BLOOD.main, 0.6, 0.6);
    this.after(ACTS.rear, () => {
      this.dust(at, o, 0.2 + 0.5 * power);
      this.marks.put({
        kind: "shock",
        at,
        size: Math.max(o.w, o.h) * (1 + 0.6 * power),
        life: 0.45,
        colors: [times(BLOOD.main, 1.7), times(BLOOD.main, 1.1)],
      });
      this.jolt(at, power * 0.35);
    });
  }

  /** A permanent dies: lifted off the table, it burns from a point outwards; its last light goes to the graveyard. */
  private die(fx: Fx3d, at: Point, list: Magic[], power: number): void {
    const uid = fx.uid as string;
    const m = list[0] as Magic;
    // Colorless and white kills burn like any fire; the others in their own color.
    const own = m === MAGIC.C || m === MAGIC.W ? (MAGIC.R as Magic) : m;
    const o = this.outline(uid);
    this.host.act(uid, linger(BURNS + 0.1, 0.22));
    this.burn(uid, BURNS, { color: own.main, char: 1 });
    this.flash(uid, own.main, 0.8, 0.4);
    const over = { ...at, y: at.y + 0.2 };
    this.sprites.throw({
      at: over,
      count: Math.round(70 + 70 * power),
      shape: "glow",
      colors: [times(own.core, 4), times(own.main, 4)],
      fade: [times(own.main, 1.2), own.deep],
      speed: [0.3, 1.3],
      up: 0.9,
      life: [0.6, 1.4],
      size: [0.03, 0.085],
      grow: 0.25,
      gravity: -1.3,
      drag: 0.8,
      swirl: 0.7,
      area: o,
      over: BURNS * 0.8,
    });
    this.sprites.throw({
      at: over,
      count: 22,
      shape: "smoke",
      colors: [times(DUST.dark, 0.16)],
      cover: 0.42,
      speed: [0.2, 0.7],
      up: 0.9,
      life: [0.8, 1.6],
      size: [0.22, 0.45],
      grow: 2.4,
      gravity: -0.7,
      drag: 1,
      spin: 0.6,
      area: o,
      over: BURNS * 0.7,
    });
    // Ashes.
    this.sprites.throw({
      at: over,
      count: 26,
      shape: "leaf",
      colors: [times(DUST.dark, 0.35), times(DUST.dark, 0.2)],
      cover: 0.9,
      speed: [0.2, 1],
      up: 0.6,
      life: [0.8, 1.5],
      size: [0.03, 0.08],
      gravity: 0.5,
      drag: 1.6,
      spin: 4,
      swirl: 0.6,
      area: o,
      over: BURNS * 0.8,
    });
    this.after(0.12, () => {
      this.marks.put({
        kind: own.mark === "shade" ? "shade" : "scorch",
        at,
        size: Math.max(o.w, o.h) * (0.95 + 0.4 * power),
        life: 2.1,
        colors: [times(own.core, 1.3), times(own.main, 1.2)],
        cover: 0.85,
      });
      this.glow({ ...at, y: 0.9 }, own.main, 15 + 16 * power, BURNS + 0.2, { rise: 0.3 });
    });
    const grave = fx.player ? this.host.pile(fx.player, "graveyard") : undefined;
    if (grave)
      this.after(BURNS * 0.62, () => {
        for (let i = 0; i < 2; i++)
          this.thread(over, { ...grave, y: 0.15 }, own, {
            flight: 0.5,
            width: 0.16 - i * 0.06,
            twist: 0.14,
            turns: 1.2,
            delay: i * 0.06,
            lift: 0.8,
          });
      });
  }

  /** Taken away: exiled in a pillar of light, called back to a hand, or phased out where it lies. */
  private leave(fx: Fx3d, at: Point, list: Magic[]): void {
    const uid = fx.uid as string;
    const o = this.outline(uid);
    const big = Math.max(o.w, o.h);
    const m = (fx.how === "exile" ? MAGIC.W : fx.how === "phase" ? MAGIC.C : list[0] === MAGIC.W ? MAGIC.W : MAGIC.U) as Magic;
    if (fx.how === "exile") {
      this.host.act(uid, rise(GOES, 1.5, 0.5));
      this.trails.let({
        kind: "pillar",
        from: { x: at.x, y: 0, z: at.z },
        bend: { x: at.x, y: 2.2, z: at.z },
        to: { x: at.x, y: 4.6, z: at.z },
        flight: 0.3,
        fade: 0.85,
        width: big * 0.72,
        length: 1,
        colors: [times(m.core, 0.9), times(m.main, 0.8)],
      });
      this.marks.put({ kind: "rays", at, size: big * 1.7, life: 1.3, colors: [times(m.core, 1.3), m.main] });
    } else if (fx.how === "bounce") {
      this.host.act(uid, rise(GOES, 1.2, 2.4));
      this.marks.put({ kind: "ripple", at, size: big * 1.4, life: 1.1, colors: [times(m.core, 1.2), m.main] });
      const to = fx.player ? this.edge(fx.player, 0.4) : undefined;
      if (to)
        this.after(GOES * 0.6, () => {
          for (let i = 0; i < 3; i++) this.thread({ ...at, y: 1 }, to, m, { twist: 0.2, delay: i * 0.05, width: 0.14 });
        });
    }
    this.after(GOES * 0.25, () => this.burn(uid, GOES * 0.75, { color: m.main, char: 0, from: [0.5, 0] }));
    this.flash(uid, m.main, 0.9, GOES * 0.8);
    this.sprites.throw({
      at: { ...at, y: 0.3 },
      count: 70,
      shape: m.motes === "feather" ? "glow" : m.sparks,
      colors: [times(m.core, 3.4), times(m.main, 3)],
      fade: [times(m.main, 1)],
      speed: [0.8, 2.6],
      up: 0.95,
      spread: 0.15,
      life: [0.5, 1.1],
      size: [0.04, 0.1],
      stretch: 0.4,
      swirl: fx.how === "bounce" ? 4 : 0.8,
      area: o,
      over: GOES * 0.8,
    });
    if (fx.how === "exile") this.motes({ ...at, y: 0.6 }, m, 16, 0.5, { area: o, over: GOES });
    this.glow({ ...at, y: 1.1 }, m.main, 22, GOES + 0.3, { rise: 0.25 });
  }

  private heal(player: string | undefined, amount: number): boolean {
    const seat = player ? this.host.seat(player) : undefined;
    const edge = player ? this.edge(player, 0.08) : undefined;
    if (!seat || !edge) return false;
    const share = clamp(amount / 8, 0.25);
    const wide = Math.min(seat.w * 0.42, 2.2 + 2.4 * share);
    this.marks.put({
      kind: "pool",
      at: edge,
      size: wide * 1.2,
      depth: 1.5,
      life: 1.3,
      colors: [times(LIFE.main, 0.9), times(LIFE.deep, 0.9)],
    });
    this.marks.put({
      kind: "growth",
      at: edge,
      size: 1.3 + share,
      life: 1.7,
      colors: [LIFE.core, LIFE.main],
      cover: 0.3,
      strength: 0.7,
    });
    this.sprites.throw({
      at: edge,
      count: Math.round(50 + 60 * share),
      shape: "spark",
      colors: [times(LIFE.core, 3), times(LIFE.main, 3)],
      fade: [times(LIFE.main, 1)],
      speed: [0.6, 1.9],
      up: 0.99,
      spread: 0.05,
      life: [0.7, 1.3],
      size: [0.05, 0.1],
      stretch: 0.6,
      area: { w: wide * 2, h: 0.5 },
      over: 0.45,
    });
    this.sprites.throw({
      at: edge,
      count: 16,
      shape: "star",
      colors: [times(LIFE.core, 3.4)],
      fade: [LIFE.main],
      speed: [0.4, 1],
      up: 1,
      life: [0.5, 1.1],
      size: [0.14, 0.3],
      spin: 2,
      area: { w: wide * 2, h: 0.5 },
      over: 0.6,
    });
    this.glow({ ...edge, y: 1 }, LIFE.main, 16 + 14 * share, 1.1, { rise: 0.25 });
    if (seat.mine) this.host.pulse("#3dff8a", 0.25 + 0.3 * share);
    return true;
  }

  /** Counters: threads wind up around a card that grows, a dark falls on one that withers. */
  private counters(uid: string, at: Point, good: boolean, amount: number): void {
    const o = this.outline(uid);
    const big = Math.max(o.w, o.h);
    const share = clamp(amount / 5, 0.3);
    const tint = good ? { core: GOLD.core, main: LIFE.main, deep: LIFE.deep } : (MAGIC.B as Magic);
    this.flash(uid, tint.main, 0.9, 0.6);
    if (good) {
      for (let i = 0; i < 3; i++)
        this.trails.let({
          kind: "thread",
          from: { x: at.x, y: 0.02, z: at.z },
          bend: { x: at.x, y: 0.6, z: at.z },
          to: { x: at.x, y: 1.25, z: at.z },
          flight: 0.6,
          fade: 0.3,
          width: 0.1,
          length: 0.6,
          twist: big * 0.62,
          turns: 1.2,
          seed: i / 3,
          colors: [times(tint.core, 2), times(tint.main, 1.8)],
        });
      this.sprites.throw({
        at: { ...at, y: 0.1 },
        count: Math.round(20 + 40 * share),
        shape: "star",
        colors: [times(tint.core, 3), times(tint.main, 3)],
        speed: [0.5, 1.4],
        up: 0.98,
        spread: 0.06,
        life: [0.5, 1],
        size: [0.07, 0.17],
        spin: 2,
        area: o,
        over: 0.35,
      });
      this.marks.put({ kind: "pool", at, size: big * 1.2, life: 0.9, colors: [tint.main, tint.deep] });
    } else {
      const smoke = (MAGIC.B as Magic).smoke as { color: Color; cover: number };
      this.sprites.throw({
        at: { ...at, y: 0.7 },
        count: 24,
        shape: "smoke",
        colors: [smoke.color],
        cover: smoke.cover,
        speed: [0.3, 0.7],
        up: -0.9,
        spread: 0.1,
        life: [0.6, 1.1],
        size: [0.2, 0.4],
        grow: 1.8,
        swirl: 1.4,
        area: o,
        over: 0.3,
      });
      this.marks.put({ kind: "shade", at, size: big * 1.15, life: 1.2, colors: [tint.core, tint.main], cover: 0.8 });
    }
    this.glow({ ...at, y: 0.8 }, tint.main, 11, 0.7, { rise: 0.15 });
  }

  /** A card turns over in the air and comes down with its other face. */
  private turnOver(uid: string, at: Point, list: Magic[]): void {
    const m = list[0] as Magic;
    const o = this.outline(uid);
    this.host.act(uid, flip(TURNS));
    this.host.turn(uid, TURNS * FLIPPED);
    this.after(TURNS * 0.45, () => {
      this.flash(uid, m.core, 1.6, 0.4);
      this.sprites.throw({
        at: { ...at, y: 0.9 },
        count: 44,
        shape: m.sparks,
        colors: [times(m.core, 4), times(m.main, 3.5)],
        speed: [1, 3],
        up: 0.2,
        spread: 1.6,
        life: [0.3, 0.7],
        size: [0.05, 0.13],
        drag: 2,
        ...(m.sparks === "star" ? { spin: 3 } : { stretch: 0.4 }),
      });
      this.glow({ ...at, y: 1.3 }, m.main, 24, 0.5);
    });
    this.after(TURNS, () => {
      this.dust(at, o, 0.3, m.main);
      this.marks.put({ kind: "shock", at, size: Math.max(o.w, o.h) * 1.5, life: 0.5, colors: [times(m.core, 1.4), m.main] });
      this.jolt(at, 0.3);
    });
  }

  /** An Equipment, an Aura takes hold: threads from one card to the other, which rings. */
  private bind(fx: Fx3d, from: Point, to: Point, list: Magic[]): void {
    const m = list[0] as Magic;
    const other = fx.to?.uid;
    if (fx.uid) this.flash(fx.uid, m.main, 0.6, 0.4);
    for (let i = 0; i < 3; i++)
      this.thread({ ...from, y: 0.15 }, { ...to, y: 0.2 }, m, {
        twist: 0.18,
        turns: 1.4,
        seed: i / 3,
        width: 0.13,
        flight: 0.34,
        lift: 0.7,
      });
    this.after(ACTS.bind, () => {
      this.flash(other, m.core, 1.1, 0.45);
      const o = this.outline(other);
      this.sprites.throw({
        at: { ...to, y: 0.1 },
        count: 34,
        shape: "spark",
        colors: [times(m.core, 4.5), times(m.main, 4)],
        speed: [0.6, 2],
        up: 0.6,
        life: [0.25, 0.6],
        size: [0.05, 0.1],
        gravity: 4,
        stretch: 0.5,
        edge: o,
      });
      this.marks.put({ kind: "cells", at: to, size: Math.max(o.w, o.h) * 1.2, life: 0.8, colors: [times(m.core, 1.2), m.main] });
      this.glow({ ...to, y: 0.8 }, m.main, 14, 0.5);
    });
  }

  /** The magic of a spell about to resolve gathers around it, faster and faster. */
  private gather(at: Point, list: Magic[], power: number, time: number): void {
    const [a, b] = [list[0] as Magic, (list[1] ?? list[0]) as Magic];
    const size = 0.75 + 0.75 * power;
    this.marks.put({ kind: "circle", at, size, life: time + 0.4, colors: [times(a.main, 1.7), times(b.main, 1.3)] });
    for (const m of list)
      this.sprites.throw({
        at,
        count: Math.round((50 + 90 * power) / list.length),
        shape: "glow",
        colors: [times(m.core, 3), times(m.main, 3)],
        fade: [times(m.core, 5)],
        speed: [0.05, 0.4],
        up: 0.3,
        spread: 1.2,
        life: [time * 0.45, time * 0.75],
        size: [0.04, 0.1],
        ring: size * 1.5,
        swirl: 3,
        gather: true,
        over: time * 0.35,
      });
    this.glow({ ...at, y: 1 }, times(a.main, 0.5).add(times(b.main, 0.5)), 12 + 22 * power, time + 0.15, { rise: time * 0.95 });
  }

  /** The magic flies to its target, and strikes it. */
  private bolt(from: Point, to: Point, list: Magic[], power: number, time: number, spot?: Spot): void {
    const far = Math.hypot(to.x - from.x, to.z - from.z);
    for (const [i, m] of list.entries()) {
      const side = list.length > 1 ? i - (list.length - 1) / 2 : 0;
      const trail: Trail = {
        kind: m.trail,
        from,
        to: { ...to, y: 0.18 },
        bend: { x: (from.x + to.x) / 2 + side * 0.9, y: 0.6 + Math.min(1.7, far * 0.22), z: (from.z + to.z) / 2 },
        flight: time,
        fade: m.trail === "vine" || m.trail === "arc" ? 0.45 : 0.24,
        width:
          ({ fire: 0.56, water: 0.38, shadow: 0.6, light: 0.42, vine: 0.1, arc: 0.4, thread: 0.1, pillar: 0.3 } as const)[
            m.trail
          ] *
          (0.75 + 0.75 * power),
        length: m.trail === "vine" ? 1.6 : m.trail === "arc" ? 0.95 : 0.62,
        colors: m.trail === "vine" ? [times(m.core, 1.5), times(m.main, 0.55)] : [times(m.core, 1.2), times(m.main, 1.3)],
        twist: m.trail === "vine" ? 0.12 : 0,
      };
      this.trails.let(trail);
      if (m.trail === "vine") this.trails.let({ ...trail, seed: 0.5, twist: 0.16, delay: 0.03 });
      if (m.trail === "arc") this.trails.let({ ...trail, seed: 0.37, width: trail.width * 0.6 });
      // Threads wound around a strong one.
      if (power > 0.4)
        for (let k = 0; k < 2; k++)
          this.trails.let({
            ...trail,
            kind: "thread",
            seed: k * 0.5 + 0.2,
            width: 0.1,
            twist: 0.24,
            turns: 2,
            colors: [times(m.core, 1.6), times(m.main, 1.6)],
          });
      let head = 1;
      const b = {
        trail,
        start: this.now,
        owed: 0,
        shed: (at: Point, dt: number) => {
          // Its head, a light that burns the eye: so many a second, whatever the screen's rate (more pictures would add up
          // to a white blob).
          head += dt * 50;
          const lit = head >= 1 ? 1 : 0;
          head = lit ? Math.min(1, head - 1) : head;
          this.sprites.throw({
            at,
            count: lit,
            shape: "glow",
            colors: [times(m.core, 2.4 / (0.45 + bright(m.core)))],
            fade: [m.main],
            cover: 0,
            speed: [0, 0],
            up: 1,
            life: [0.07, 0.09],
            size: [0.3 + 0.3 * power, 0.36 + 0.3 * power],
            grow: 0.6,
          });
          b.owed += dt * (150 + 150 * power);
          const count = Math.floor(b.owed);
          b.owed -= count;
          if (count <= 0) return;
          this.sprites.throw({
            at,
            count,
            shape: m.motes === "leaf" ? "leaf" : m.sparks === "star" ? "star" : m.sparks,
            colors: m.motes === "leaf" ? [m.main, times(m.core, 0.8)] : [times(m.core, 3.5), times(m.main, 3.2)],
            fade: [times(m.main, 0.9), m.deep],
            cover: m.motes === "leaf" ? 0.8 : 0,
            speed: [0.2, 1.1],
            up: 0.3,
            spread: 1.4,
            life: [0.25, 0.7],
            size: m.sparks === "star" ? [0.07, 0.16] : [0.05, 0.12],
            gravity: m.fall * 0.7,
            drag: 1.2,
            spin: 4,
            radius: 0.08,
          });
        },
      };
      this.bolts.push(b);
    }
    const first = list[0] as Magic;
    const start = this.now;
    this.glow(from, first.main, 16 + 22 * power, time + 0.1, {
      rise: time * 0.3,
      follow: () => {
        const p = headOf({ from, to }, (this.now - start) / time);
        return { ...p, y: p.y + 0.35 };
      },
    });
    this.after(time, () => {
      // (On a card, the damage it deals adds its own blow at the same moment.)
      const share = spot?.uid ? 0.5 : 1;
      this.splash({ ...to, y: 0.16 }, list, 0.22 + 0.6 * power, { dir: { x: to.x - from.x, z: to.z - from.z }, share });
      this.flash(spot?.uid, first.main, 0.6, 0.45);
      this.jolt(to, power * 0.5, { x: to.x - from.x, z: to.z - from.z });
    });
  }

  /** A spell without a target bursts where it was. */
  private nova(at: Point, list: Magic[], power: number): void {
    const m = list[0] as Magic;
    this.splash(at, list, 0.35 + 0.65 * power);
    this.marks.put({
      kind: "shock",
      at,
      size: 2 + 4 * power,
      life: 0.8,
      colors: [times(m.core, 1.5), times(m.main, 1.4)],
      delay: 0.05,
    });
    this.trails.let({
      kind: "pillar",
      from: { x: at.x, y: 0, z: at.z },
      bend: { x: at.x, y: 1.6, z: at.z },
      to: { x: at.x, y: 3.4, z: at.z },
      flight: 0.18,
      fade: 0.6,
      width: 0.5 + 0.5 * power,
      length: 1,
      colors: [m.core, m.main],
      strength: 0.8,
    });
    this.jolt(at, power * 0.6);
  }

  /** A spell countered: it breaks like glass, and what was in it falls. */
  private shatter(at: Point, list: Magic[]): void {
    const u = MAGIC.U as Magic;
    const own = list[0] as Magic;
    this.sprites.throw({
      at,
      count: 80,
      shape: "shard",
      colors: [times(u.core, 1.6), times(u.main, 1.4), times(own.main, 1.5)],
      fade: [times(u.main, 0.6), times(own.deep, 0.6)],
      cover: 0.5,
      speed: [1.2, 5],
      up: 0.35,
      spread: 1.3,
      life: [0.5, 1.1],
      size: [0.08, 0.24],
      grow: 0.8,
      gravity: 7,
      drag: 0.8,
      spin: 11,
    });
    this.sprites.throw({
      at,
      count: 2,
      shape: "star",
      colors: [times(u.core, 5)],
      speed: [0, 0],
      up: 1,
      life: [0.18, 0.26],
      size: [1.3, 1.9],
      grow: 1.3,
      spin: 1.5,
    });
    this.splash({ ...at, y: 0.3 }, [u], 0.4);
    this.jolt(at, 0.45);
  }

  /** Threads of light: mana to what it pays for, a card to a hand, one thrown away; a land tapped for nothing only shines. */
  private flow(fx: Fx3d, list: Magic[]): boolean {
    const from = this.spot(fx.from);
    if (!from) return false;
    const m = list[0] as Magic;
    const mana = !!fx.from?.uid;
    if (mana) {
      this.flash(fx.from?.uid, m.main, 0.75, 0.45);
      this.sprites.throw({
        at: { ...from, y: 0.1 },
        count: 9,
        shape: "glow",
        colors: [times(m.core, 3), times(m.main, 3)],
        speed: [0.3, 1],
        up: 0.95,
        life: [0.4, 0.8],
        size: [0.05, 0.11],
        grow: 0.3,
        area: this.outline(fx.from?.uid, 0.7),
        over: 0.2,
      });
    }
    const to = this.spot(fx.to, 0.3);
    if (!to) return mana;
    const quiet = fx.colors?.[0] === "C" && !mana;
    const look = quiet ? GOLD : m;
    for (const [i, x] of (mana ? list : [look]).entries())
      this.thread({ ...from, y: 0.12 }, to, x, {
        flight: mana ? 0.38 : 0.5,
        width: mana ? 0.12 : 0.1,
        twist: mana ? 0.07 : 0,
        delay: i * 0.05,
        strength: quiet ? 0.55 : 1,
      });
    return true;
  }

  /** Poison or radiation takes a player; or a crown. */
  private mark(player: string | undefined, kind: "taint" | "crown", amount: number): boolean {
    const at = player ? this.edge(player, 0.12) : undefined;
    if (!at) return false;
    if (kind === "crown") {
      this.marks.put({ kind: "rays", at, size: 2.6, life: 1.8, colors: [times(GOLD.core, 1.4), GOLD.main] });
      this.sprites.throw({
        at,
        count: 60,
        shape: "star",
        colors: [times(GOLD.core, 3.4), times(GOLD.main, 3)],
        speed: [1, 3],
        up: 0.9,
        life: [0.8, 1.6],
        size: [0.09, 0.24],
        gravity: 2,
        drag: 1,
        spin: 3,
        radius: 0.6,
        over: 0.4,
      });
      this.glow({ ...at, y: 1.1 }, GOLD.main, 26, 1.3, { rise: 0.2 });
      return true;
    }
    const g = MAGIC.G as Magic;
    const share = clamp(amount / 4, 0.3);
    this.marks.put({
      kind: "shade",
      at,
      size: 1.7 + share,
      life: 1.7,
      colors: [times(g.core, 1.2), times(g.main, 1)],
      cover: 0.75,
    });
    this.sprites.throw({
      at,
      count: Math.round(30 + 40 * share),
      shape: "drop",
      colors: [times(g.main, 1.8), times(g.core, 1.2)],
      fade: [g.deep],
      speed: [0.3, 1.2],
      up: 0.95,
      life: [0.7, 1.4],
      size: [0.06, 0.2],
      grow: 1.3,
      drag: 0.6,
      radius: 1.3,
      over: 0.5,
    });
    this.sprites.throw({
      at,
      count: 14,
      shape: "smoke",
      colors: [times(g.deep, 0.25)],
      cover: 0.4,
      speed: [0.2, 0.7],
      up: 0.8,
      life: [0.9, 1.6],
      size: [0.4, 0.8],
      grow: 2,
      gravity: -0.3,
      drag: 1,
      spin: 0.6,
      radius: 1.1,
    });
    this.glow({ ...at, y: 0.9 }, g.main, 16, 1, { rise: 0.2 });
    return true;
  }

  /** A turn begins: a wave crosses its player's battlefield. */
  private sweep(player: string | undefined): boolean {
    const seat = player ? this.host.seat(player) : undefined;
    if (!seat) return false;
    const tint = seat.mine ? { core: GOLD.core, main: GOLD.main } : { core: BLOOD.core, main: BLOOD.main };
    const life = ACTS.sweep;
    this.marks.put({
      kind: "wave",
      at: { x: seat.x, y: 0, z: seat.z },
      size: seat.w / 2,
      depth: seat.h / 2,
      life,
      colors: [times(tint.main, 0.85), times(tint.main, 0.6)],
      spin: 1,
    });
    const start = this.now;
    const across = () => ({ x: seat.x + seat.w * (-0.62 + 1.3 * ((this.now - start) / life)), y: 1.2, z: seat.z });
    this.sprites.throw({
      at: { x: seat.x, y: 0.05, z: seat.z },
      count: 50,
      shape: "glow",
      colors: [times(tint.core, 2.6), times(tint.main, 2.4)],
      speed: [0.3, 0.9],
      up: 0.96,
      life: [0.6, 1.2],
      size: [0.03, 0.08],
      grow: 0.3,
      area: { w: seat.w, h: seat.h },
      over: life,
    });
    this.glow(across(), tint.main, 15, life, { rise: life * 0.45, follow: across });
    return true;
  }

  /** The game is over: gold rains on the winner's side. */
  private finale(player: string | undefined): boolean {
    const seat = player ? this.host.seat(player) : undefined;
    if (!seat) return false;
    const at = { x: seat.x, y: 0.1, z: seat.z };
    this.marks.put({ kind: "rays", at, size: 5, life: 3.2, colors: [times(GOLD.core, 1.3), GOLD.main] });
    this.marks.put({ kind: "circle", at, size: 3, life: 3.2, colors: [times(GOLD.main, 1.6), times(GOLD.core, 1.1)] });
    for (let i = 0; i < 4; i++)
      this.after(i * 0.45, () => {
        const x = seat.x + (Math.random() - 0.5) * seat.w * 0.7;
        const p = { x, y: 0.3, z: seat.z + (Math.random() - 0.5) * seat.h * 0.6 };
        this.sprites.throw({
          at: p,
          count: 110,
          shape: "star",
          colors: [times(GOLD.core, 4), times(GOLD.main, 4), times(LIFE.core, 3)],
          fade: [times(GOLD.main, 1)],
          speed: [2, 6],
          up: 0.85,
          spread: 0.4,
          life: [0.9, 1.9],
          size: [0.08, 0.2],
          gravity: 4,
          drag: 1,
          spin: 3,
        });
        this.marks.put({ kind: "shock", at: p, size: 3.2, life: 0.8, colors: [times(GOLD.core, 1.4), GOLD.main] });
        this.glow({ ...p, y: 1.2 }, GOLD.main, 34, 0.7);
      });
    this.host.pulse(seat.mine ? "#ffc04a" : "#5a1a8a", 0.7);
    return true;
  }

  dispose(): void {
    this.sprites.dispose();
    this.marks.dispose();
    this.trails.dispose();
    for (const t of this.textures) t.dispose();
  }
}

/** A place in front of the camera on the screen, 0 to 1 from the bottom left. */
export function onScreen(
  p: Point,
  camera: { projectionMatrix: import("three").Matrix4; matrixWorldInverse: import("three").Matrix4 },
): { x: number; y: number } {
  const v = new Vector3(p.x, p.y, p.z).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
  return { x: v.x * 0.5 + 0.5, y: v.y * 0.5 + 0.5 };
}
