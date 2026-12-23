/** 3D board (PLAN-W W2): the camera shows the whole table, as close as it can, whatever the screen's shape. */
import { describe, expect, it } from "vitest";
import { frameKept, frameSeats, frameTable, heldMeasures, type Measures, viewProjection } from "../../src/board3d/camera";
import { transform } from "../../src/board3d/project";
import { seatTable, tableBounds } from "../../src/board3d/seats";

const INSETS = { top: 70, center: 64, bottom: 150 };

describe("3D board camera", () => {
  for (const [w, h] of [
    [1024, 768],
    [1600, 900],
    [2560, 1080],
  ] as const)
    for (const players of [2, 4])
      it(`${w}×${h}, ${players} players: the table inside the band, filling it on one side`, () => {
        const table = seatTable({ w, h }, ["p1", "p2", "p3", "p4"].slice(0, players), INSETS);
        const bounds = tableBounds(table);
        const margin = { top: INSETS.top / h, bottom: INSETS.bottom / h, side: 0.01 };
        const f = frameTable({ aspect: w / h, bounds, margin });
        const vp = viewProjection(f, w / h);
        const ndc = (x: number, z: number) => {
          const [nx, ny, , nw] = transform(vp, [x, 0, z]);
          return { x: nx / nw, y: ny / nw };
        };
        const corners = [
          ndc(bounds.x0, bounds.z0),
          ndc(bounds.x1, bounds.z0),
          ndc(bounds.x1, bounds.z1),
          ndc(bounds.x0, bounds.z1),
        ];
        const eps = 1e-6;
        for (const c of corners) {
          expect(c.y).toBeLessThanOrEqual(1 - 2 * margin.top + eps);
          expect(c.y).toBeGreaterThanOrEqual(-1 + 2 * margin.bottom - eps);
          expect(Math.abs(c.x)).toBeLessThanOrEqual(1 - 2 * margin.side + eps);
        }
        // As close as possible: the height or the width of the band is filled.
        const [farL, farR, nearR, nearL] = corners as { x: number; y: number }[];
        const heightFill = ((farL?.y as number) - (nearL?.y as number)) / (2 - 2 * margin.top - 2 * margin.bottom);
        const widthFill = ((nearR?.x as number) - (nearL?.x as number)) / (2 - 4 * margin.side);
        expect(Math.max(heightFill, widthFill)).toBeGreaterThan(0.999);
        // Seen at an angle: the far side is narrower.
        expect((farR?.x as number) - (farL?.x as number)).toBeLessThan((nearR?.x as number) - (nearL?.x as number));
        // The camera looks down at the table from the viewer's side.
        expect(f.eye[1]).toBeGreaterThan(0);
        expect(f.eye[2]).toBeGreaterThan(f.target[2]);
      });
});

describe("3D board seats and camera together", () => {
  for (const [w, h] of [
    [1600, 900],
    [1280, 720],
    [2560, 1080],
  ] as const)
    it(`${w}×${h}: the battlefields deepen until the table fills the band in height and width`, () => {
      const { table, framing, depth } = frameSeats({ w, h }, ["p1", "p2"], INSETS);
      const vp = viewProjection(framing, w / h);
      const b = tableBounds(table);
      const ndc = (x: number, z: number) => {
        const [nx, ny, , nw] = transform(vp, [x, 0, z]);
        return { x: nx / nw, y: ny / nw };
      };
      const band = 2 - (2 * (INSETS.top + INSETS.bottom)) / h;
      expect((ndc(0, b.z0).y - ndc(0, b.z1).y) / band).toBeGreaterThan(0.995);
      expect(ndc(b.x1, b.z1).x - ndc(b.x0, b.z1).x).toBeGreaterThan(2 * 0.98 * 0.995);
      expect(depth).toBeGreaterThanOrEqual(1);
      expect(table.seats[0]?.zone.h).toBeCloseTo(((h - INSETS.top - INSETS.center - INSETS.bottom) / 2) * depth, 6);
    });

  it("a diorama's room: a narrower table, framed inside wider margins", () => {
    const [w, h] = [1600, 900];
    const room = { side: 0.06, top: 0.05 };
    const plain = tableBounds(frameSeats({ w, h }, ["p1", "p2"], INSETS).table);
    const { table, framing } = frameSeats({ w, h }, ["p1", "p2"], INSETS, room);
    const b = tableBounds(table);
    expect(b.x1 - b.x0).toBeCloseTo((plain.x1 - plain.x0) * (1 - 2 * room.side), 6);
    const vp = viewProjection(framing, w / h);
    const ndc = (x: number, z: number) => {
      const [nx, ny, , nw] = transform(vp, [x, 0, z]);
      return { x: nx / nw, y: ny / nw };
    };
    // The near corners inside the side margins, the far edge below the top one.
    expect(Math.abs(ndc(b.x0, b.z1).x)).toBeLessThanOrEqual(1 - 2 * (0.01 + room.side) + 1e-6);
    expect(ndc(0, b.z0).y).toBeLessThanOrEqual(1 - 2 * (INSETS.top / h + room.top) + 1e-6);
  });
});

describe("3D board: what moves the table during a game", () => {
  const at = (w: number, h: number, top = 86, center = 64, bottom = 113): Measures => ({ w, h, top, center, bottom });

  it("the HUD changing height does not: a target to choose, a line of commander chips", () => {
    // Heights measured in the application (phone, tablet, four players).
    for (const [rest, now] of [
      [at(844, 390, 50, 40, 57), at(844, 390, 52, 50, 57)],
      [at(1180, 820), at(1180, 820, 89, 66)],
      [at(1536, 730), at(1536, 730, 108)],
    ] as const) {
      expect(heldMeasures(rest, now)).toBe(rest);
      expect(heldMeasures(heldMeasures(rest, now), rest)).toBe(rest);
    }
  });

  it("a part that would cover the table gets its room, once", () => {
    const rest = at(1536, 730);
    const tall = heldMeasures(rest, at(1536, 730, 146, 60));
    expect(tall).toEqual(at(1536, 730, 146, 64));
    expect(heldMeasures(tall, rest)).toBe(tall);
  });

  it("another window: the measures as they are", () => {
    const next = at(1400, 730, 80);
    expect(heldMeasures(at(1536, 730), next)).toBe(next);
  });

  const room = { side: 0.06, top: 0.05 };
  const players = ["p1", "p2"];
  const laid = (m: Measures) => frameSeats(m, players, m, room);

  it("the same window: the table's own framing", () => {
    const m = at(1600, 900);
    const best = laid(m);
    expect(frameKept(m, best.table, m, room, best)).toEqual({ framing: best.framing, fits: true });
  });

  it("a window resized keeps its table, whole on the screen, clear of the HUD", () => {
    const { table } = laid(at(1600, 900));
    for (const m of [at(1500, 850), at(1750, 860), at(1920, 1080), at(1600, 820), at(1280, 720)]) {
      const { framing, fits } = frameKept(m, table, m, room, laid(m));
      expect(fits, `${m.w}x${m.h}`).toBe(true);
      const vp = viewProjection(framing, m.w / m.h);
      const b = tableBounds(table);
      for (const [x, z] of [
        [b.x0, b.z0],
        [b.x1, b.z0],
        [b.x0, b.z1],
        [b.x1, b.z1],
      ] as const) {
        const [nx, ny, , nw] = transform(vp, [x, 0, z]);
        expect(Math.abs(nx / nw)).toBeLessThanOrEqual(1 - 2 * room.side + 1e-6);
        expect(ny / nw).toBeLessThanOrEqual(1 - 2 * (m.top / m.h + room.top) + 1e-6);
        expect(ny / nw).toBeGreaterThanOrEqual(-1 + (2 * m.bottom) / m.h - 1e-6);
      }
    }
  });

  it("a window of quite another shape: worth laying out again", () => {
    const { table } = laid(at(1600, 900));
    for (const m of [at(1000, 900), at(2600, 900)]) expect(frameKept(m, table, m, room, laid(m)).fits).toBe(false);
  });
});
