import { dateLocale } from "./format";

/**
 * Kalendertag zur Anzeige, in der Schreibweise der Oberfläche ("12.12.2026",
 * "12/12/2026"). Nimmt "YYYY-MM-DD" oder einen ISO-Zeitstempel; was sich nicht
 * lesen lässt, kommt unverändert zurück.
 */
export function formatDay(iso: string, tag: string = dateLocale()): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  if (!match) return iso;
  const day = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(day.getTime())) return iso;
  return day.toLocaleDateString(tag, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * ISO-Kalenderwoche eines Datums.
 *
 * Die Woche gehört nach ISO 8601 dem Jahr ihres Donnerstags · deshalb der
 * Umweg über ihn statt einer Rechnung ab dem 1. Januar, die den Jahreswechsel
 * regelmäßig um eine Woche verfehlt.
 */
export function isoWeek(date: Date): number {
  const target = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
  target.setUTCDate(target.getUTCDate() + 3 - ((target.getUTCDay() + 6) % 7));
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  firstThursday.setUTCDate(
    firstThursday.getUTCDate() + 3 - ((firstThursday.getUTCDay() + 6) % 7)
  );
  return 1 + Math.round((target.getTime() - firstThursday.getTime()) / (7 * 86_400_000));
}
