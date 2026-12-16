import { describe, expect, it } from "vitest";
import { motifRateColor, WRONG_MOVE_COLOR, wrongMoveMarks } from "./puzzleView";

describe("puzzle view helpers", () => {
  it("marks a wrong move with an arrow and both squares", () => {
    const marks = wrongMoveMarks({ from: "a2", to: "a3" });
    expect(marks.arrows).toEqual([["a2", "a3", WRONG_MOVE_COLOR]]);
    expect(Object.keys(marks.squareStyles).sort()).toEqual(["a2", "a3"]);
  });

  it("marks nothing without a wrong move", () => {
    expect(wrongMoveMarks(null)).toEqual({ arrows: [], squareStyles: {} });
  });

  it("colours motif hit rates on a scale instead of all red", () => {
    expect(motifRateColor(25)).toBe("var(--color-loss)");
    expect(motifRateColor(39.9)).toBe("var(--color-loss)");
    expect(motifRateColor(40)).toBe("var(--color-gold)");
    expect(motifRateColor(54)).toBe("var(--color-gold)");
    expect(motifRateColor(60)).toBe("var(--color-win)");
    expect(motifRateColor(92)).toBe("var(--color-win)");
  });
});
