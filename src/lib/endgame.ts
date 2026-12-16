import { invoke } from "@tauri-apps/api/core";
import { emitDataChange } from "./changes";

/** Fortschritt eines Drills aus endgame_attempts. */
export interface DrillStat {
  drill_id: string;
  attempts: number;
  solved: number;
  last_solved_ts: number | null;
}

/** Engine-Zug (UCI, z. B. "e7e5" oder "d2d1q") für die Gegenseite. */
export function endgameMove(fen: string): Promise<string> {
  return invoke<string>("endgame_move", { fen });
}

export function endgameRecord(drillId: string, solved: boolean, moves: number): Promise<void> {
  return invoke<void>("endgame_record", { drillId, solved, moves }).then(() => emitDataChange("endgame"));
}

export function endgameStats(): Promise<DrillStat[]> {
  return invoke<DrillStat[]>("endgame_stats");
}

/**
 * Engine-Antwort samt Bewertung · `eval_cp`/`mate_in` aus Sicht der Seite am
 * Zug, also der Engine. Positives `mate_in` heißt: die Engine setzt matt.
 */
export interface EndgameReply {
  bestmove: string;
  eval_cp: number | null;
  mate_in: number | null;
}

export function endgameReply(fen: string): Promise<EndgameReply> {
  return invoke<EndgameReply>("endgame_reply", { fen });
}

/** Was nach Engine-Urteil auf dem Brett steht · aus Sicht des Übenden. */
export type EndgameOutcome = "win" | "draw" | "loss";

/**
 * Ab hier gilt eine Bewertung als entschieden.
 *
 * Mit Tablebases meldet Stockfish Gewinne als Matt oder als Wert um 20000 cp,
 * da ist jede Schwelle recht. Ohne sie zeigen gehaltene Remisstellungen mit
 * Mehrmaterial (Philidor, Turm gegen Leichtfigur) gern ein, zwei Bauern Vorteil
 * · drei Bauern sind in diesen Endspielen dagegen fast immer ein Gewinn.
 */
export const DECISIVE_CP = 300;

/** Urteil über die Stellung nach dem eigenen Zug, gelesen aus der Engine-Antwort. */
export function outcomeFromReply(reply: Pick<EndgameReply, "eval_cp" | "mate_in">): EndgameOutcome | null {
  if (reply.mate_in != null) {
    if (reply.mate_in === 0) return null;
    return reply.mate_in > 0 ? "loss" : "win";
  }
  if (reply.eval_cp == null) return null;
  const cp = -reply.eval_cp;
  if (cp >= DECISIVE_CP) return "win";
  if (cp <= -DECISIVE_CP) return "loss";
  return "draw";
}

/**
 * Das Urteil, gemessen am Ziel der Aufgabe.
 *
 * - `winHeld` · Gewinnaufgabe, Gewinn noch auf dem Brett
 * - `winToDraw` · Gewinnaufgabe, nur noch Remis
 * - `drawHeld` · Remisaufgabe, Remis gehalten
 * - `drawToWin` · Remisaufgabe, sogar Gewinn auf dem Brett
 * - `lost` · die Stellung ist verloren
 */
export type HoldVerdict = "winHeld" | "winToDraw" | "drawHeld" | "drawToWin" | "lost";

export function holdVerdict(goal: "win" | "draw", outcome: EndgameOutcome): HoldVerdict {
  if (outcome === "loss") return "lost";
  if (goal === "win") return outcome === "win" ? "winHeld" : "winToDraw";
  return outcome === "win" ? "drawToWin" : "drawHeld";
}

/** Ein Urteil über den eigenen Zug mit dem Halbzug-Index (0-basiert) in der Zugliste. */
export interface MoveOutcome {
  ply: number;
  outcome: EndgameOutcome;
}

export interface HoldStatus {
  verdict: HoldVerdict;
  /**
   * Der eigene Zug, mit dem das jetzige Urteil eintrat · null, solange die
   * Stellung seit Beginn so steht, wie die Aufgabe sie verlangt.
   */
  changedAt: number | null;
}

/**
 * Der Stand für die Anzeige · das letzte Urteil und der Zug, der es brachte.
 *
 * Ausgangspunkt ist das Ziel: Eine Gewinnaufgabe beginnt als Gewinn, eine
 * Remisaufgabe als Remis. Gesucht wird der letzte Wechsel; wer einen Gewinn
 * verspielt und zurückgeholt hat, sieht den Zug, mit dem er ihn zurückholte.
 */
export function holdStatus(goal: "win" | "draw", outcomes: readonly MoveOutcome[]): HoldStatus | null {
  if (outcomes.length === 0) return null;
  const last = outcomes[outcomes.length - 1];
  // Verspielt ist nur, was die Engine einmal als Gewinn gesehen hat. Manche
  // Gewinnaufgaben (Turm und Leichtfigur gegen Turm) stehen ohne Tablebase
  // schon zu Beginn als Remis da · dort hieß es sonst „Gewinn verspielt"
  // nach dem ersten Zug, ohne dass der Zug etwas dafür konnte.
  const everWon = outcomes.some((entry) => entry.outcome === "win");
  const start: EndgameOutcome = goal === "win" && !everWon ? "draw" : goal;
  let changedAt: number | null = null;
  let before: EndgameOutcome = start;
  for (const entry of outcomes) {
    if (entry.outcome !== before) changedAt = entry.ply;
    before = entry.outcome;
  }
  const verdict =
    goal === "win" && !everWon && last.outcome === "draw" ? "drawHeld" : holdVerdict(goal, last.outcome);
  return { verdict, changedAt };
}

/**
 * Wie viele Halbzüge die Zugrücknahme vom Ende der Zugliste nimmt.
 *
 * Gegen die Engine ist das der letzte eigene Zug samt allem, was danach kam
 * (die Antwort oder nichts, wenn sie noch rechnet). Einen Engine-Zug ohne
 * eigenen davor (sie beginnt die Aufgabe) nimmt sie nicht zurück. Ohne
 * Engine zieht man beide Seiten selbst, dann ist es ein einzelner Halbzug.
 */
export function takebackPlies(
  colors: readonly ("w" | "b")[],
  userColor: "w" | "b",
  engineReplies: boolean
): number {
  if (!engineReplies) return colors.length > 0 ? 1 : 0;
  let n = 0;
  while (n < colors.length && colors[colors.length - 1 - n] !== userColor) n++;
  return n < colors.length ? n + 1 : 0;
}

/** Halbzüge vor der Ausgangsstellung · für die Zugnummern der Zugliste. */
export function plyOffset(fen: string): number {
  const parts = fen.split(" ");
  const full = Number.parseInt(parts[5] ?? "1", 10);
  return (Number.isFinite(full) && full > 0 ? full - 1 : 0) * 2 + (parts[1] === "b" ? 1 : 0);
}
