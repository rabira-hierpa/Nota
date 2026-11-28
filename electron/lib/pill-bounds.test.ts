import { describe, expect, it } from "vitest";
import { pillBounds } from "@main/lib/pill-bounds";

describe("pillBounds", () => {
  it("centres the pill at the bottom of the screen's work area", () => {
    expect(pillBounds({ x: 0, y: 25, width: 1512, height: 920 }, { width: 380, height: 84 })).toEqual({
      x: 566,
      y: 841,
      width: 380,
      height: 84,
    });
  });

  it("places it on a second screen, left of or above the main one", () => {
    expect(pillBounds({ x: -1920, y: -200, width: 1920, height: 1040 }, { width: 400, height: 80 })).toEqual({
      x: -1160,
      y: 740,
      width: 400,
      height: 80,
    });
  });
});
