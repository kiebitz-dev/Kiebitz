import { Chess } from "chess.js";
import openingNames from "../data/opening-names.json";

/**
 * Namen aus lichess-org/chess-openings, Revision
 * 51b886249b9e418498d25b6e39b926c3de99c29a (CC0 1.0).
 */
const names = openingNames as Record<string, string>;

const positionKey = (fen: string) => fen.split(" ").slice(0, 4).join(" ");

/** Vergleichsschlüssel: „Caro-Kann", „Caro Kann" und „caro kann" sind gleich. */
const openingKey = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

let canonicalByKey: Map<string, string> | null = null;

/**
 * Die Lichess-Schreibweise zu einem Eröffnungsnamen („Caro Kann Defense" aus
 * dem chess.com-Slug → „Caro-Kann Defense"). Familie und Zwischenstufen der
 * Lichess-Namen zählen mit; ohne Treffer bleibt der Name, wie er ist. Dieselbe
 * Regel rechnet das Backend für bestehende Partien (`opening_names.rs`).
 */
export function canonicalOpening(name: string): string {
  if (!canonicalByKey) {
    canonicalByKey = new Map();
    for (const full of Object.values(names)) {
      const ends = [...full.matchAll(/[:,]/g)].map((m) => m.index ?? full.length);
      for (const end of [...ends, full.length]) {
        const part = full.slice(0, end).trim();
        const key = openingKey(part);
        if (!canonicalByKey.has(key)) canonicalByKey.set(key, part);
      }
    }
  }
  return canonicalByKey.get(openingKey(name)) ?? name.trim();
}

/** Zu einer Zugfolge die zuletzt erreichte benannte Eröffnung finden. */
export function openingName(sans: string[]): string {
  const chess = new Chess();
  let found = "";
  for (const san of sans) {
    try {
      chess.move(san);
    } catch {
      break;
    }
    found = names[positionKey(chess.fen())] ?? found;
  }
  return found;
}
