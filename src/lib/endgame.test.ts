import { describe, expect, it } from "vitest";
import { holdStatus, holdVerdict, outcomeFromReply, plyOffset, takebackPlies } from "./endgame";

describe("endgame verdicts", () => {
  it("reads the engine score from the user's side", () => {
    // Die Engine ist am Zug · ihr Minus ist unser Plus.
    expect(outcomeFromReply({ eval_cp: -2000, mate_in: null })).toBe("win");
    expect(outcomeFromReply({ eval_cp: 120, mate_in: null })).toBe("draw");
    expect(outcomeFromReply({ eval_cp: 900, mate_in: null })).toBe("loss");
    expect(outcomeFromReply({ eval_cp: null, mate_in: -7 })).toBe("win");
    expect(outcomeFromReply({ eval_cp: null, mate_in: 3 })).toBe("loss");
    expect(outcomeFromReply({ eval_cp: null, mate_in: null })).toBeNull();
  });

  it("measures the outcome against the goal", () => {
    expect(holdVerdict("win", "win")).toBe("winHeld");
    expect(holdVerdict("win", "draw")).toBe("winToDraw");
    expect(holdVerdict("draw", "draw")).toBe("drawHeld");
    expect(holdVerdict("draw", "win")).toBe("drawToWin");
    expect(holdVerdict("draw", "loss")).toBe("lost");
  });

  it("names the move that changed the verdict", () => {
    expect(holdStatus("win", [])).toBeNull();
    expect(holdStatus("win", [{ ply: 0, outcome: "win" }])).toEqual({ verdict: "winHeld", changedAt: null });
    expect(
      holdStatus("win", [
        { ply: 0, outcome: "win" },
        { ply: 2, outcome: "draw" },
        { ply: 4, outcome: "draw" },
      ])
    ).toEqual({ verdict: "winToDraw", changedAt: 2 });
    // Zurückgeholt · der Zug, der den Gewinn zurückbrachte.
    expect(
      holdStatus("win", [
        { ply: 0, outcome: "draw" },
        { ply: 2, outcome: "win" },
      ])
    ).toEqual({ verdict: "winHeld", changedAt: 2 });
    // Nie als Gewinn gesehen · kein „verspielt", und kein Zug ist schuld.
    expect(
      holdStatus("win", [
        { ply: 0, outcome: "draw" },
        { ply: 2, outcome: "draw" },
      ])
    ).toEqual({ verdict: "drawHeld", changedAt: null });
  });

  it("takes back the own move with everything after it", () => {
    expect(takebackPlies([], "w", true)).toBe(0);
    expect(takebackPlies(["w", "b"], "w", true)).toBe(2);
    expect(takebackPlies(["w"], "w", true)).toBe(1);
    // Die Engine hat begonnen · ihr erster Zug bleibt stehen.
    expect(takebackPlies(["w"], "b", true)).toBe(0);
    expect(takebackPlies(["w", "b", "w"], "b", true)).toBe(2);
    // Ohne Engine: ein Halbzug.
    expect(takebackPlies(["w", "b"], "w", false)).toBe(1);
  });

  it("counts the plies before the start position", () => {
    expect(plyOffset("4k3/8/8/8/8/8/8/R3K3 w - - 0 1")).toBe(0);
    expect(plyOffset("2k5/8/K7/P7/8/8/8/8 b - - 0 1")).toBe(1);
    expect(plyOffset("8/8/8/8/8/8/8/K6k w - - 0 40")).toBe(78);
  });
});
