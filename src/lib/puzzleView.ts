/**
 * Kleine Darstellungsregeln des Puzzle-Trainers · geteilt von beiden
 * Fassungen (pages/Puzzles.tsx und pages/blatt/PuzzlesBlatt.tsx).
 */
import type { CSSProperties } from "react";

/**
 * Farbe der Fehlerspur · ein fester Wert statt `var(--color-loss)`, weil der
 * Pfeil ein SVG-Attribut ist und Präsentationsattribute keine CSS-Variablen
 * auflösen. Derselbe Rotton wie der Umschalt-Pfeil auf dem Brett.
 */
export const WRONG_MOVE_COLOR = "rgb(190,48,48)";

/**
 * Der falsche Zug als Spur auf dem Brett · Pfeil von Ausgangs- zu Zielfeld,
 * beide Felder rot getönt.
 *
 * Der Stein springt nach einem Fehlversuch sofort zurück · vorher blieb vom
 * Zug nichts übrig als ein kurzes Wackeln, und wer per Ziehen gespielt hatte,
 * sah nicht mehr, *welchen* Zug das Brett abgelehnt hatte. Die Spur bleibt
 * stehen, bis der nächste Zug kommt.
 */
export function wrongMoveMarks(move: { from: string; to: string } | null): {
  arrows: [string, string, string][];
  squareStyles: Record<string, CSSProperties>;
} {
  if (!move) return { arrows: [], squareStyles: {} };
  const tint: CSSProperties = {
    background: "color-mix(in srgb, var(--color-loss) 38%, transparent)",
    boxShadow: "inset 0 0 0 3px var(--color-loss)",
  };
  return {
    arrows: [[move.from, move.to, WRONG_MOVE_COLOR]],
    squareStyles: { [move.from]: tint, [move.to]: tint },
  };
}

/**
 * Farbe eines Motivbalkens nach Trefferquote (0..100).
 *
 * Die alten Grenzen (grün ab 85, gelb ab 70) färbten fast jedes Motiv rot ·
 * auch 54 %, und das ist für Taktikaufgaben in Höhe des eigenen Ratings
 * ungefähr der Erwartungswert. Rot heißt jetzt: deutlich unter der Hälfte.
 */
export function motifRateColor(pct: number): string {
  if (pct >= 60) return "var(--color-win)";
  if (pct >= 40) return "var(--color-gold)";
  return "var(--color-loss)";
}
