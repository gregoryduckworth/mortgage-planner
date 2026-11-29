import { describe, expect, it } from "vitest";
import { placeNote } from "../src/client/tourPlacement.js";

const note = { width: 360, height: 200 };
const desktop = { width: 1440, height: 900 };

describe("placeNote", () => {
  it("puts the note below an area with room under it, lined up with its left edge", () => {
    const placement = placeNote({ top: 100, left: 200, width: 400, height: 100 }, note, desktop);

    expect(placement).toEqual({ side: "below", top: 212, left: 200 });
  });

  it("puts the note above an area near the bottom of the screen", () => {
    const placement = placeNote({ top: 600, left: 200, width: 400, height: 200 }, note, desktop);

    expect(placement).toEqual({ side: "above", top: 388, left: 200 });
  });

  it("puts the note beside an area too tall for it to go above or below", () => {
    const placement = placeNote({ top: 100, left: 100, width: 500, height: 700 }, note, desktop);

    expect(placement).toEqual({ side: "right", top: 100, left: 612 });
  });

  it("keeps the note inside the screen when the area is near its right edge", () => {
    const placement = placeNote({ top: 100, left: 1300, width: 120, height: 40 }, note, desktop);

    expect(placement.left).toBe(1440 - 360 - 12);
  });

  it("docks the note to the bottom corner when an area fills the screen", () => {
    const placement = placeNote({ top: 0, left: 0, width: 1440, height: 900 }, note, desktop);

    expect(placement).toEqual({ side: "docked", top: 900 - 200 - 12, left: 1440 - 360 - 12 });
  });

  it("always docks the note along the bottom on a phone", () => {
    const placement = placeNote({ top: 100, left: 16, width: 358, height: 100 }, note, { width: 390, height: 844 });

    expect(placement).toEqual({ side: "docked", top: 844 - 200 - 12, left: 12 });
  });
});
