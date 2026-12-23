/** 3D board (PLAN-W W6): quality presets, and the governor stepping down on slow frames only. */
import { describe, expect, it } from "vitest";
import {
  ArenaClock,
  Governor,
  lower,
  nextPicture,
  PRESETS,
  restRate,
  SLOW_MS,
  SLOW_WINDOWS,
  softer,
  TRIAL,
  Trial,
  WARM_UP,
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

  it("a quality is tried behind the loading screen: fast at once, slow only once the graphics card has woken up", () => {
    const run = (t: Trial, ms: number, frames: number) => {
      for (let i = 0; i < frames; i++) t.frame(ms);
    };
    // The first frame holds the shaders' compiling: left out.
    const fast = new Trial();
    run(fast, 2500, 1);
    run(fast, 16.7, TRIAL - 1);
    expect(fast.verdict()).toBeNull();
    run(fast, 16.7, 1);
    expect(fast.verdict()).toBe("fast");
    // Just after the loading, a picture takes four or five times as long, for up to a second: not a slow device.
    const waking = new Trial();
    run(waking, 2500, 1);
    run(waking, 34, 35);
    expect(waking.verdict()).toBeNull();
    run(waking, 16.7, TRIAL);
    expect(waking.verdict()).toBe("fast");
    // Still slow after that: too much for this device.
    const slow = new Trial();
    run(slow, 2500, 1);
    run(slow, 40, Math.floor(WARM_UP / 40));
    expect(slow.verdict()).toBeNull();
    run(slow, 40, 2);
    expect(slow.verdict()).toBe("slow");
  });

  it("during a game, only frames slow for long are told; frames after a pause do not count", () => {
    let told = 0;
    const g = new Governor(() => told++);
    const run = (ms: number, windows: number, continued = true) => {
      for (let i = 0; i < WINDOW * windows; i++) g.frame(ms, continued);
    };
    run(16.7, 5);
    // Long gaps after a pause (the board idle) are not slow frames.
    run(800, 5, false);
    expect(told).toBe(0);
    // One busy moment, then the usual pace, again and again: nothing changes.
    for (let i = 0; i < 4; i++) {
      run(SLOW_MS + 10, SLOW_WINDOWS - 1);
      run(16.7, 1);
    }
    expect(told).toBe(0);
    run(SLOW_MS + 10, SLOW_WINDOWS);
    expect(told).toBe(1);
  });

  it("a few slow frames among fast ones (a texture uploaded) do not count", () => {
    let told = 0;
    const g = new Governor(() => told++);
    for (let i = 0; i < WINDOW * 6; i++) g.frame(i % 5 === 0 ? 60 : 16, true);
    expect(told).toBe(0);
  });

  it("a slow board gives up pixels, down to the screen's own", () => {
    expect([softer(1.5), softer(1.25), softer(1)]).toEqual([1.25, 1, null]);
    expect(softer(1.1)).toBe(1);
  });
});
