/**
 * What the picture itself does at a hard blow (PLAN-AC): a wave that bends it as it runs over the screen (with an image
 * that has its post-processing, `common/imaging.ts`), and a shake of the view, the same for the canvas and for the DOM
 * laid over it. Pure.
 */

/** A wave on the screen: its center (0 to 1), its radius and its strength (shares of the picture's height). */
export interface Wave {
  x: number;
  y: number;
  radius: number;
  strength: number;
}

/** Waves shown at once. */
export const WAVES = 2;

export class Lens {
  private list: { x: number; y: number; start: number; life: number; reach: number; strength: number }[] = [];
  private jolts: { start: number; strength: number; x: number; y: number }[] = [];

  wave(x: number, y: number, now: number, strength: number, reach = 0.5): void {
    this.list.push({ x, y, start: now, life: 0.55, reach, strength });
    if (this.list.length > WAVES) this.list.shift();
  }

  /** The table takes a blow: `strength` in shares of the screen's height, away from (`x`, `y`). */
  shake(now: number, strength: number, x = 0, y = 1): void {
    this.jolts.push({ start: now, strength, x, y });
    if (this.jolts.length > 6) this.jolts.shift();
  }

  waves(now: number): Wave[] {
    this.list = this.list.filter((w) => now - w.start < w.life);
    return this.list.map((w) => {
      const t = Math.max(0, (now - w.start) / w.life);
      const radius = w.reach * (1 - (1 - t) ** 2.2);
      // (Not at its very start: a point would only be a stain.)
      return { x: w.x, y: w.y, radius, strength: w.strength * (1 - t) ** 1.5 * Math.min(1, radius / 0.08) };
    });
  }

  /** How far the view is thrown now (shares of the screen's height); null once it is still. */
  offset(now: number): { x: number; y: number } | null {
    this.jolts = this.jolts.filter((j) => now - j.start < 0.45);
    if (!this.jolts.length) return null;
    let x = 0;
    let y = 0;
    for (const j of this.jolts) {
      const t = now - j.start;
      const left = Math.exp(-t * 11) * (1 - t / 0.45) * j.strength;
      // First the way of the blow, then a shiver across it.
      x += left * (j.x * Math.cos(t * 62) + 0.45 * Math.sin(t * 47) * j.y);
      y += left * (j.y * Math.cos(t * 62) + 0.45 * Math.sin(t * 53) * j.x);
    }
    return { x, y };
  }
}
