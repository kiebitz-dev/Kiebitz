import { describe, expect, it } from "vitest";
import { canonicalOpening, openingName } from "./openings";

describe("openingName", () => {
  it.each([
    [["e4", "c5"], "Sicilian Defense"],
    [["e4", "c6"], "Caro-Kann Defense"],
    [["e4", "e5", "Nf3", "Nc6", "Bb5"], "Ruy Lopez"],
    [["e4", "e5", "Nf3", "Nc6", "Bc4"], "Italian Game"],
  ])("recognizes %j as %s", (sans, expected) => {
    expect(openingName(sans)).toBe(expected);
  });

  it("keeps the last recognized name beyond the catalogued position", () => {
    expect(openingName(["e4", "c5", "Na3", "a6"]))
      .toBe("Sicilian Defense: Kronberger Variation");
  });
});

describe("canonicalOpening", () => {
  it("brings chess.com slug names to the Lichess spelling", () => {
    expect(canonicalOpening("Caro Kann Defense")).toBe("Caro-Kann Defense");
    expect(canonicalOpening("Van t Kruijs Opening")).toBe("Van't Kruijs Opening");
    expect(canonicalOpening("Caro Kann Defense Advance Variation")).toBe(
      "Caro-Kann Defense: Advance Variation"
    );
    expect(canonicalOpening("Völlig Unbekannt")).toBe("Völlig Unbekannt");
  });
});
