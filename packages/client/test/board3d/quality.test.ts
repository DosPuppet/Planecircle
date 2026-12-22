/** 3D board (PLAN-W W6): quality presets, and the governor stepping down on slow frames only. */
import { describe, expect, it } from "vitest";
import {
  ArenaClock,
  Governor,
  lower,
  nextPicture,
  PRESETS,
  type Quality,
  restRate,
  SLOW_MS,
  WINDOW,
} from "../../src/board3d/quality";

describe("3D board quality", () => {
  it("presets get lighter from high to low", () => {
    expect([lower("high"), lower("medium"), lower("low")]).toEqual(["medium", "low", null]);
    expect(PRESETS.high.dpr).toBeGreaterThan(PRESETS.low.dpr);
    expect(PRESETS.high.shadows).toBeGreaterThan(PRESETS.medium.shadows);
    expect([PRESETS.low.shadows, PRESETS.low.bloom]).toEqual([0, false]);
  });

  it("an arena lives between moves in every quality; still with reduced motion, or in Low drawn by the processor", () => {
    const here = { speed: 1, software: false };
    expect((["high", "medium", "low"] as const).map((q) => restRate(q, here))).toEqual([60, 30, 20]);
    for (const speed of [5, Number.POSITIVE_INFINITY]) expect(restRate("high", { ...here, speed })).toBe(0);
    expect(restRate("low", { ...here, software: true })).toBe(0);
    expect(restRate("medium", { ...here, software: true })).toBe(30);
  });

  it("a picture asked for by the timer comes at the screen's refresh that keeps the rate, whatever the script took", () => {
    for (const hz of [60, 120])
      for (const fps of [PRESETS.medium.fps, PRESETS.low.fps])
        for (const spent of [0.5, 4, 12]) {
          const refresh = 1000 / hz;
          // The timer rings (a millisecond or three late), the browser draws at the next refresh.
          for (const late of [0.2, 3]) {
            const drawn = Math.ceil((spent + nextPicture(fps, spent) + late) / refresh) * refresh;
            expect(1000 / drawn).toBeCloseTo(fps, 5);
          }
        }
    // A picture that took longer than its share: the next one at once.
    expect(nextPicture(30, 80)).toBe(0);
  });

  it("an arena's clock keeps real time at any rate, and does not leap after a rest or a sleep", () => {
    // `dt`, the step of what moves, starts when a picture is asked for: next to nothing for one asked for by a timer.
    for (const fps of [60, 30, 20, 7]) {
      const clock = new ArenaClock();
      clock.tick(1000, true, 0);
      const from = clock.time;
      for (let i = 1; i <= fps * 4; i++) clock.tick(1000 + (i * 1000) / fps, true, 0.001);
      expect(clock.time - from).toBeCloseTo(4, 5);
    }
    const clock = new ArenaClock();
    clock.tick(1000, false, 0.016);
    // Six seconds at rest, then a card moves: a frame's worth.
    expect(clock.tick(7000, false, 0.016)).toBe(0.016);
    expect(clock.time).toBeCloseTo(0.032, 9);
    // An hour asleep: a quarter of a second.
    expect(clock.tick(3_607_000, true, 0.016)).toBe(0.25);
  });

  it("steps down after a window of slow frames, never up; frames after a pause do not count", () => {
    const changes: Quality[] = [];
    const g = new Governor("high", (q) => changes.push(q));
    for (let i = 0; i < WINDOW * 3; i++) g.frame(16.7, true);
    expect(changes).toEqual([]);
    // Long gaps after a pause (the board idle) are not slow frames.
    for (let i = 0; i < WINDOW * 3; i++) g.frame(800, false);
    expect(changes).toEqual([]);
    for (let i = 0; i < WINDOW; i++) g.frame(SLOW_MS + 10, true);
    expect(changes).toEqual(["medium"]);
    for (let i = 0; i < WINDOW; i++) g.frame(40, true);
    for (let i = 0; i < WINDOW; i++) g.frame(40, true);
    expect(changes).toEqual(["medium", "low"]);
    expect(g.level).toBe("low");
  });

  it("a few slow frames among fast ones (a texture uploaded) do not step down", () => {
    const changes: Quality[] = [];
    const g = new Governor("high", (q) => changes.push(q));
    for (let i = 0; i < WINDOW; i++) g.frame(i % 5 === 0 ? 60 : 16, true);
    expect(changes).toEqual([]);
  });
});
