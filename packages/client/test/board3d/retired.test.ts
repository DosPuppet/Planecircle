/** 3D board: what an arena built again replaces is thrown away once the new one is drawn (its shaders are kept so). */
import { describe, expect, it } from "vitest";
import { Retired } from "../../src/board3d/common/retired";

describe("3D board: parts replaced", () => {
  it("wait for two pictures of what replaces them, counted again when more come, and go once", () => {
    const gone: string[] = [];
    const part = (name: string) => ({ dispose: () => gone.push(name) });
    const retired = new Retired();
    retired.step();
    retired.add([part("a"), part("b")]);
    retired.step();
    retired.step();
    expect(gone).toEqual([]);
    retired.add([part("c")]);
    retired.step();
    retired.step();
    expect(gone).toEqual([]);
    retired.step();
    expect(gone).toEqual(["a", "b", "c"]);
    retired.step();
    retired.dispose();
    expect(gone).toHaveLength(3);
  });
});
