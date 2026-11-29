import { describe, expect, it } from "vitest";
import { toggleInComparison } from "../src/client/comparison.js";

describe("toggleInComparison", () => {
  it("adds a scenario that isn't compared", () => {
    expect(toggleInComparison(["a"], "b")).toEqual(["a", "b"]);
  });

  it("takes out a scenario that is compared", () => {
    expect(toggleInComparison(["a", "b"], "a")).toEqual(["b"]);
  });

  it("won't add a scenario once the comparison is full", () => {
    expect(toggleInComparison(["a", "b"], "c", 2)).toEqual(["a", "b"]);
  });

  it("still takes a scenario out when the comparison is full", () => {
    expect(toggleInComparison(["a", "b"], "b", 2)).toEqual(["a"]);
  });
});
