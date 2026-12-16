import type { GameSummary } from "./db";
import { LOCALE_TAGS, translator, type Locale } from "./i18n";
import { tcLabel, toUi, type UiGame } from "./gameUi";

/** BCP-47-Tag einer Locale · für `toLocaleDateString` der Achsenbeschriftung. */
const localeTag = (locale: Locale): string => LOCALE_TAGS[locale];

// ── Dashboard ────────────────────────────────────────────────────────────────

export interface RatingCard {
  id: string;
  platform: "chess.com" | "lichess";
  tc: string;
  timeClass: string;
  variant?: "standard" | "chess960";
  value: number;
  delta: number;
  spark: number[];
  url: string;
}

export interface HistoryPoint {
  /**
   * Beschriftung der X-Achse · nur am ersten Tag eines Monats gesetzt, sonst
   * leer. Die Achse trägt dadurch weiterhin sechs Monatsnamen, obwohl die
   * Linie tagesfein aufgelöst ist.
   */
  month: string;
  /** Monatsname des Stützpunkts. */
  monthLabel: string;
  /** Ausgeschriebener Tag · Kopfzeile des Tooltips. */
  dayLabel: string;
  [key: string]: string | number | null;
}

export interface RatingHistorySeries {
  /** Punktfreier Schlüssel für Recharts; Plattformnamen enthalten Punkte. */
  key: string;
  id: string;
  platform: "chess.com" | "lichess";
  timeClass: string;
  /** Chess960 führt eine eigene Wertung · eine eigene Linie, nicht dieselbe. */
  variant?: "standard" | "chess960";
  label: string;
}

/** Variante einer Partie · ohne Angabe Standardschach. */
export function variantOf(game: GameSummary): "standard" | "chess960" {
  return game.variant === "chess960" ? "chess960" : "standard";
}

/**
 * Kennung einer Wertungsreihe · Plattform, Modus und bei Chess960 der Zusatz.
 * Dieselbe Kennung benutzen Karten, Verlauf und Farben.
 */
export function seriesId(source: string, timeClass: string, variant: "standard" | "chess960"): string {
  return variant === "chess960" ? `${source}-${timeClass}-960` : `${source}-${timeClass}`;
}

export interface LiveDashboard {
  cards: RatingCard[];
  history: HistoryPoint[];
  historySeries: RatingHistorySeries[];
  recent: UiGame[];
  unanalyzed: number;
}

/** Monate, die der Ratingverlauf zurückreicht. */
const HISTORY_MONTHS = 6;

/**
 * Ohne Partie in diesem Fenster gilt ein Modus als ruhend und die Linie setzt
 * aus · sonst zöge ein seit Monaten unbespieltes Rating als waagerechte Linie
 * bis heute durch.
 */
export const HISTORY_IDLE_DAYS = 35;

/**
 * Zählt die Wertung dieser Partie für ihre Plattform-/Modus-Reihe?
 *
 * chess.com legt Varianten (Chess960, Crazyhouse, …) unter demselben Modus ab
 * wie normales Schach, führt für sie aber eine eigene Wertung. Ein Daily-960
 * bei 730 neben einem Daily bei 1.000 zog die Linie Tag für Tag zwischen
 * beiden hin und her. Heute trägt eine 960-Partie ihre Variante und bekommt
 * ihre eigene Reihe (`seriesId`). Aus älteren Importen liegen aber noch
 * 960-Partien ohne Züge und ohne Variante in der Datenbank · sie sind daran
 * erkennbar, dass chess.com zu jeder normalen Partie lesbare Züge liefert.
 */
export function countsForRating(game: GameSummary): boolean {
  if (game.my_elo <= 0) return false;
  if (game.source !== "chess.com") return true;
  return game.has_moves ?? Boolean(game.moves?.trim());
}

/**
 * Eine Kurve auf höchstens `max` Punkte ausdünnen · erster und letzter Punkt
 * bleiben, denn zwischen ihnen liegt die Veränderung, die daneben steht.
 */
export function thinSpark(values: number[], max: number): number[] {
  if (values.length <= max) return [...values];
  const step = (values.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, index) => values[Math.round(index * step)]);
}

export interface DashboardOptions {
  locale: Locale;
  ccUser: string;
  liUser: string;
}

/** Partien je Sparkline einer Wertungskarte. */
const SPARK_LENGTH = 12;
/** „Letzte 30 Tage" · Delta der Karten und Aktivität der Reihen. */
const RECENT_DAYS = 30;

/** Erster Tag des Ratingverlaufs · der Erste des Monats vor fünf Monaten. */
function historyFirstDay(nowMs: number): Date {
  const today = new Date(nowMs);
  today.setHours(0, 0, 0, 0);
  return new Date(today.getFullYear(), today.getMonth() - (HISTORY_MONTHS - 1), 1);
}

/**
 * Zeitgrenzen für `dashboard_data` (db.rs). Das Backend sucht damit genau die
 * Partien heraus, die `buildDashboard` braucht · die Regeln stehen hier, nicht
 * doppelt in Rust.
 */
export interface DashboardWindow {
  /** Unix-Sekunden · jünger zählt als „letzte 30 Tage". */
  recent_from: number;
  /** Unix-Sekunden · ab hier braucht der Verlauf jede gewertete Partie. */
  history_from: number;
  spark: number;
}

export function dashboardWindow(nowMs = Date.now()): DashboardWindow {
  const now = Math.floor(nowMs / 1000);
  // Der erste Stützpunkt des Verlaufs sieht bis zu `HISTORY_IDLE_DAYS` zurück.
  const firstDay = Math.floor(historyFirstDay(nowMs).getTime() / 1000);
  return {
    recent_from: now - RECENT_DAYS * 86400,
    history_from: firstDay - HISTORY_IDLE_DAYS * 86400,
    spark: SPARK_LENGTH,
  };
}

/**
 * Was die Bibliothek beisteuert, wenn `buildDashboard` nur die Auswahl aus
 * `dashboard_data` bekommt: die fünf jüngsten (auch ausgeschlossene) und die
 * Länge der Warteschlange.
 */
export interface DashboardLibrary {
  recent: GameSummary[];
  unanalyzed: number;
}

export function buildDashboard(
  records: GameSummary[],
  opts: DashboardOptions = { locale: "de", ccUser: "Torim98", liUser: "Torim98" },
  library?: DashboardLibrary
): LiveDashboard {
  const libraryRecords = library?.recent ?? records;
  records = records.filter((game) => !game.analysis_excluded);
  const profileUrl: Record<string, string> = {
    "chess.com": `https://www.chess.com/member/${opts.ccUser}`,
    lichess: `https://lichess.org/@/${opts.liUser}`,
  };
  const asc = [...records].sort((a, b) => a.played_ts - b.played_ts);
  const nowMs = Date.now();
  const now = Math.floor(nowMs / 1000);
  const cutoff30d = now - RECENT_DAYS * 86400;

  const cards: RatingCard[] = [];
  for (const platform of ["chess.com", "lichess"] as const) {
    for (const tc of ["rapid", "blitz", "bullet", "daily"]) {
      for (const variant of ["standard", "chess960"] as const) {
        const bucket = asc.filter(
          (g) =>
            g.source === platform && g.time_class === tc && variantOf(g) === variant && countsForRating(g)
        );
        if (bucket.length === 0) continue;
        const value = bucket[bucket.length - 1].my_elo;
        const older = bucket.filter((g) => g.played_ts <= cutoff30d);
        const ref = older.length > 0 ? older[older.length - 1].my_elo : bucket[0].my_elo;
        // Die Kurve zeigt dasselbe Fenster wie die Zahl daneben: vom Stand vor
        // 30 Tagen bis heute. Vorher waren es die letzten zwölf Partien, wie
        // alt auch immer · ein ruhender Modus zeigte dann „+0 · 30 Tage“ neben
        // einer sichtbar fallenden Linie.
        const recentElo = bucket.filter((g) => g.played_ts > cutoff30d).map((g) => g.my_elo);
        const spark = thinSpark(
          recentElo.length > 0 && older.length > 0 ? [ref, ...recentElo] : recentElo,
          SPARK_LENGTH
        );
        if (spark.length === 0) spark.push(value);
        if (spark.length === 1) spark.push(spark[0]);
        cards.push({
          id: seriesId(platform, tc, variant),
          platform,
          tc: variant === "chess960" ? `${tcLabel(tc, opts.locale)} 960` : tcLabel(tc, opts.locale),
          timeClass: tc,
          variant,
          value,
          delta: value - ref,
          spark,
          url: profileUrl[platform],
        });
      }
    }
  }
  // Die zuletzt aktivsten Kategorien zuerst: Partienzahl der letzten 30 Tage,
  // bei Gleichstand (z. B. lange Pause) entscheidet die jüngste Partie.
  const activity = new Map<string, { recent: number; last: number }>();
  for (const g of records) {
    const key = seriesId(g.source, g.time_class, variantOf(g));
    const a = activity.get(key) ?? { recent: 0, last: 0 };
    if (g.played_ts > cutoff30d) a.recent++;
    if (g.played_ts > a.last) a.last = g.played_ts;
    activity.set(key, a);
  }
  cards.sort((a, b) => {
    const A = activity.get(a.id) ?? { recent: 0, last: 0 };
    const B = activity.get(b.id) ?? { recent: 0, last: 0 };
    return B.recent - A.recent || B.last - A.last;
  });

  const activeCards = cards.slice(0, 4);
  const historySeries: RatingHistorySeries[] = activeCards.map((card, index) => ({
    key: `rating${index}`,
    id: card.id,
    platform: card.platform,
    timeClass: card.timeClass,
    variant: card.variant,
    label: `${card.platform} · ${card.tc}`,
  }));

  const today = new Date(nowMs);
  today.setHours(0, 0, 0, 0);
  const firstDay = historyFirstDay(nowMs);
  const history = historyPoints(asc, historySeries, firstDay, today, opts.locale, 1).points;

  return {
    cards: activeCards,
    history,
    historySeries,
    recent: libraryRecords.slice(0, 5).map((r) => toUi(r, opts.locale)),
    // Keep this definition identical to the native analysis queue. Imported
    // metadata-only games without SAN moves cannot be analyzed and therefore
    // must not appear as a phantom backlog on the dashboard.
    unanalyzed:
      library?.unanalyzed ??
      records.filter((g) => !g.analyzed && (g.has_moves ?? Boolean(g.moves?.trim()))).length,
  };
}

// ── Ratingverlauf ────────────────────────────────────────────────────────────

/**
 * Die Stützpunkte eines Ratingverlaufs · einer je `stepDays` Tage.
 *
 * Verlauf für die übergebenen Plattform-/Modus-Paare: jede einzelne Partie
 * verschiebt die Linie sichtbar, statt in einem Fünf-Tage-Mittel unterzugehen.
 * Ein Tag ohne Partie behält den letzten Stand · das Rating ändert sich ja auch
 * nicht von selbst. Wer über `HISTORY_IDLE_DAYS` gar nicht gespielt hat, setzt
 * aus, damit ein seit Monaten ruhendes chess.com-Rating nicht als aktueller
 * Wert bis heute durchzieht.
 *
 * Beschriftet wird der erste Stützpunkt eines Monats. Reicht der Verlauf über
 * mehr als ein Jahr, nur jedes Quartal, über mehr als drei Jahre nur der
 * Januar · sonst stünden sechzig Monatsnamen unter einem Bild.
 */
export function historyPoints(
  asc: GameSummary[],
  series: RatingHistorySeries[],
  firstDay: Date,
  lastDay: Date,
  locale: Locale,
  stepDays: number
): { points: HistoryPoint[]; games: Map<string, GameSummary[]> } {
  const tag = localeTag(locale);
  const spanMonths =
    (lastDay.getFullYear() - firstDay.getFullYear()) * 12 + lastDay.getMonth() - firstDay.getMonth();
  const labelled = (month: number) =>
    spanMonths <= 13 ? true : spanMonths <= 37 ? month % 3 === 0 : month === 0;
  const seriesGames = new Map(
    series.map((entry) => [
      entry.key,
      asc.filter(
        (game) =>
          game.source === entry.platform
          && game.time_class === entry.timeClass
          && variantOf(game) === (entry.variant ?? "standard")
          && countsForRating(game)
      ),
    ])
  );
  const points: HistoryPoint[] = [];
  const cursor = new Map<string, number>();
  let previousMonth = -1;
  const day = new Date(firstDay);
  for (;;) {
    // Der letzte Tag steht immer da · sonst endete ein Wochenraster vor heute.
    const final = day >= lastDay;
    const at = final ? new Date(lastDay) : new Date(day);
    // Über die Tagesgrenze statt über 86 400 Sekunden gehen · sonst verrutscht
    // der Verlauf zweimal im Jahr um eine Stunde in die Sommerzeit hinein.
    const next = new Date(at);
    next.setDate(next.getDate() + 1);
    const dayEnd = Math.floor(next.getTime() / 1000);
    const monthLabel = at.toLocaleDateString(tag, { month: "short" });
    const monthKey = at.getFullYear() * 12 + at.getMonth();
    const newMonth = monthKey !== previousMonth;
    previousMonth = monthKey;
    // Tagesraster: beschriftet ist der Monatserste. Wochenraster: der erste
    // Stützpunkt, der in einen neuen Monat fällt.
    const labelHere = stepDays > 1 ? newMonth : at.getDate() === 1;
    const point: HistoryPoint = {
      month:
        labelHere && labelled(at.getMonth())
          ? spanMonths > 13 && at.getMonth() === 0
            ? String(at.getFullYear())
            : monthLabel
          : "",
      monthLabel,
      dayLabel: at.toLocaleDateString(tag, { day: "numeric", month: "short", year: "numeric" }),
    };
    for (const entry of series) {
      const games = seriesGames.get(entry.key) ?? [];
      // Die Stützpunkte laufen zeitlich vorwärts, also wandert je Serie ein
      // Zeiger mit, statt für jeden Punkt die ganze Partienliste zu prüfen.
      let index = cursor.get(entry.key) ?? 0;
      while (index < games.length && games[index].played_ts < dayEnd) index++;
      cursor.set(entry.key, index);
      const last = index > 0 ? games[index - 1] : null;
      point[entry.key] =
        last != null && last.played_ts >= dayEnd - HISTORY_IDLE_DAYS * 86400
          ? last.my_elo
          : null;
    }
    points.push(point);
    if (final) break;
    day.setDate(day.getDate() + stepDays);
  }
  return { points, games: seriesGames };
}

// ── Insights ─────────────────────────────────────────────────────────────────

export interface LiveInsights {
  totalGames: number;
  /** Von der Auswertung ausgenommene Partien · erklärt den Abstand zur Datenbank. */
  excludedGames: number;
  winRate: number;
  avgAccuracy: number | null;
  avgOppElo: number;
  openings: { name: string; games: number; win: number }[];
  byColor: { color: string; win: number; draw: number; loss: number }[];
  byTimeControl: { tc: string; games: number; winRate: number }[];
  byOppStrength: { bucket: string; games: number; winRate: number }[];
  accuracyTrend: { month: string; acc: number }[];
  phaseAccuracy: { phase: "opening" | "middlegame" | "endgame"; accuracy: number | null; games: number }[];
  activity: { days: string[]; slots: string[]; values: number[][] };
  whiteAdvantagePts: number;
  topSlot: { label: string; games: number } | null;
  scoreRate: number;
  analysisCoverage: number;
  accuracyConsistency: number | null;
  recentForm: {
    games: number;
    scorePct: number;
    previousScorePct: number | null;
    accuracy: number | null;
    previousAccuracy: number | null;
  };
  openingDetails: {
    name: string;
    color: "white" | "black";
    games: number;
    scorePct: number;
    accuracy: number | null;
  }[];
  resultTrend: { month: string; scorePct: number; games: number }[];
  byWeekday: { day: string; games: number; scorePct: number; accuracy: number | null }[];
  byTimeSlot: { slot: string; games: number; scorePct: number; accuracy: number | null }[];
  byLength: { bucket: string; games: number; scorePct: number; accuracy: number | null }[];
  bounceBack: { games: number; scorePct: number };
  longestLossStreak: number;
}

/**
 * Monats- und Wochentagsnamen kommen aus `Intl`, nicht aus einer Tabelle je
 * Sprache · so bringt jede neue Sprache ihre Namen selbst mit.
 */
function monthNames(locale: Locale): string[] {
  const format = new Intl.DateTimeFormat(LOCALE_TAGS[locale], { month: "short" });
  return Array.from({ length: 12 }, (_, month) => format.format(new Date(2021, month, 1)));
}

/** Wochentage ab Montag · der 1. März 2021 war ein Montag. */
function weekdayNames(locale: Locale): string[] {
  const format = new Intl.DateTimeFormat(LOCALE_TAGS[locale], { weekday: "short" });
  return Array.from({ length: 7 }, (_, index) => format.format(new Date(2021, 2, 1 + index)));
}

const SLOTS = ["0–4", "4–8", "8–12", "12–16", "16–20", "20–24"];

const TC_ORDER = ["bullet", "blitz", "rapid", "classical", "daily"];

function winPct(games: GameSummary[]): number {
  if (games.length === 0) return 0;
  return (games.filter((g) => g.result === "win").length / games.length) * 100;
}

function scorePct(games: GameSummary[]): number {
  if (games.length === 0) return 0;
  const points = games.reduce(
    (sum, game) => sum + (game.result === "win" ? 1 : game.result === "draw" ? 0.5 : 0),
    0
  );
  return (points / games.length) * 100;
}

function averageAccuracy(games: GameSummary[]): number | null {
  const values = games.map((game) => game.accuracy).filter((value): value is number => value != null);
  if (values.length === 0) return null;
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10;
}

export function buildInsights(records: GameSummary[], locale: Locale = "en"): LiveInsights {
  const excludedGames = records.filter((game) => game.analysis_excluded).length;
  records = records.filter((game) => !game.analysis_excluded);
  const t = translator(locale);
  const months = monthNames(locale);
  const dayNames = weekdayNames(locale);
  const total = records.length;
  const asc = [...records].sort((a, b) => a.played_ts - b.played_ts);

  const withAcc = records.filter((g) => g.accuracy != null);
  const avgAccuracy =
    withAcc.length > 0
      ? withAcc.reduce((s, g) => s + (g.accuracy ?? 0), 0) / withAcc.length
      : null;
  const accuracyConsistency = withAcc.length > 1 && avgAccuracy != null
    ? Math.round(Math.sqrt(withAcc.reduce((sum, game) => sum + (game.accuracy! - avgAccuracy) ** 2, 0) / withAcc.length) * 10) / 10
    : null;

  const phaseAccuracy = (
    [
      ["opening", "accuracy_opening"],
      ["middlegame", "accuracy_middlegame"],
      ["endgame", "accuracy_endgame"],
    ] as const
  ).map(([phase, field]) => {
    const values = records.map((g) => g[field]).filter((v): v is number => v != null);
    return {
      phase,
      games: values.length,
      accuracy: values.length ? Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 10) / 10 : null,
    };
  });

  const rated = records.filter((g) => g.opp_elo > 0);
  const avgOppElo =
    rated.length > 0 ? Math.round(rated.reduce((s, g) => s + g.opp_elo, 0) / rated.length) : 0;

  // Eröffnungen: Top 6 nach Häufigkeit
  const byOpening = new Map<string, GameSummary[]>();
  for (const g of records) {
    const key = g.opening || "Unbekannt";
    byOpening.set(key, [...(byOpening.get(key) ?? []), g]);
  }
  const openings = [...byOpening.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 6)
    .map(([name, gs]) => ({
      name: name.length > 30 ? name.slice(0, 29) + "…" : name,
      games: gs.length,
      win: Math.round(winPct(gs)),
    }));

  const openingDetails = [...byOpening.entries()]
    .flatMap(([name, games]) =>
      (["white", "black"] as const).map((color) => {
        const subset = games.filter((game) => game.color === color);
        return {
          name,
          color,
          games: subset.length,
          scorePct: Math.round(scorePct(subset)),
          accuracy: averageAccuracy(subset),
        };
      })
    )
    .filter((opening) => opening.games > 0)
    .sort((a, b) => b.games - a.games || b.scorePct - a.scorePct)
    .slice(0, 20);

  // Farben
  const byColor = (["white", "black"] as const).map((c) => {
    const gs = records.filter((g) => g.color === c);
    return {
      color: t(c === "white" ? "common.white" : "common.black"),
      win: gs.filter((g) => g.result === "win").length,
      draw: gs.filter((g) => g.result === "draw").length,
      loss: gs.filter((g) => g.result === "loss").length,
    };
  });
  const wWhite = winPct(records.filter((g) => g.color === "white"));
  const wBlack = winPct(records.filter((g) => g.color === "black"));

  // Zeitkontrollen
  const byTimeControl = TC_ORDER.filter((tc) => records.some((g) => g.time_class === tc)).map(
    (tc) => {
      const gs = records.filter((g) => g.time_class === tc);
      return { tc: tcLabel(tc, locale), games: gs.length, winRate: Math.round(winPct(gs)) };
    }
  );

  // Gegnerstärke relativ zum eigenen Rating
  const strengthBuckets: [string, (d: number) => boolean][] = [
    [t("ins.oppWeaker"), (d) => d <= -100],
    [t("ins.oppSimilar"), (d) => d > -100 && d < 100],
    [t("ins.oppStronger"), (d) => d >= 100],
  ];
  const byOppStrength = strengthBuckets.map(([bucket, match]) => {
    const gs = rated.filter((g) => g.my_elo > 0 && match(g.opp_elo - g.my_elo));
    return { bucket, games: gs.length, winRate: Math.round(winPct(gs)) };
  });

  // Genauigkeit pro Monat (letzte 12 Monate mit Daten)
  const byMonth = new Map<string, number[]>();
  for (const g of withAcc) {
    const d = new Date(g.played_ts * 1000);
    const key = `${d.getFullYear()}-${String(d.getMonth()).padStart(2, "0")}`;
    byMonth.set(key, [...(byMonth.get(key) ?? []), g.accuracy!]);
  }
  const accuracyTrend = [...byMonth.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-12)
    .map(([key, accs]) => {
      const monthIdx = Number(key.split("-")[1]);
      return {
        month: months[monthIdx],
        acc: Math.round((accs.reduce((s, a) => s + a, 0) / accs.length) * 10) / 10,
      };
    });

  const resultTrend = [...new Set(asc.map((game) => {
    const date = new Date(game.played_ts * 1000);
    return `${date.getFullYear()}-${String(date.getMonth()).padStart(2, "0")}`;
  }))]
    .sort()
    .slice(-12)
    .map((key) => {
      const games = asc.filter((game) => {
        const date = new Date(game.played_ts * 1000);
        return `${date.getFullYear()}-${String(date.getMonth()).padStart(2, "0")}` === key;
      });
      return {
        month: months[Number(key.split("-")[1])],
        scorePct: Math.round(scorePct(games)),
        games: games.length,
      };
    });

  // Aktivität: Wochentag × 4h-Slot (lokale Zeit)
  const values = dayNames.map(() => SLOTS.map(() => 0));
  for (const g of records) {
    if (g.played_ts <= 0) continue;
    const d = new Date(g.played_ts * 1000);
    const day = (d.getDay() + 6) % 7; // Mo = 0
    const slot = Math.floor(d.getHours() / 4);
    values[day][slot]++;
  }
  let topSlot: LiveInsights["topSlot"] = null;
  let max = 0;
  for (let di = 0; di < 7; di++) {
    for (let si = 0; si < 6; si++) {
      if (values[di][si] > max) {
        max = values[di][si];
        topSlot = {
          label: t("ins.slotLabel", { d: dayNames[di], s: SLOTS[si] }),
          games: max,
        };
      }
    }
  }

  const byWeekday = dayNames.map((day, index) => {
    const games = records.filter((game) => {
      if (game.played_ts <= 0) return false;
      return (new Date(game.played_ts * 1000).getDay() + 6) % 7 === index;
    });
    return { day, games: games.length, scorePct: Math.round(scorePct(games)), accuracy: averageAccuracy(games) };
  });
  const byTimeSlot = SLOTS.map((slot, index) => {
    const games = records.filter((game) => game.played_ts > 0 && Math.floor(new Date(game.played_ts * 1000).getHours() / 4) === index);
    return { slot, games: games.length, scorePct: Math.round(scorePct(games)), accuracy: averageAccuracy(games) };
  });
  const lengthLabels = [t("ins.lenShort"), t("ins.lenMedium"), t("ins.lenLong")];
  const lengthGroups = [
    records.filter((game) => game.moves_count <= 20),
    records.filter((game) => game.moves_count > 20 && game.moves_count <= 40),
    records.filter((game) => game.moves_count > 40),
  ];
  const byLength = lengthGroups.map((games, index) => ({
    bucket: lengthLabels[index],
    games: games.length,
    scorePct: Math.round(scorePct(games)),
    accuracy: averageAccuracy(games),
  }));

  const recentGames = asc.slice(-20);
  const previousGames = asc.slice(Math.max(0, asc.length - 40), Math.max(0, asc.length - 20));
  const bounceGames = asc.filter((_, index) => index > 0 && asc[index - 1].result === "loss");
  let longestLossStreak = 0;
  let currentLossStreak = 0;
  for (const game of asc) {
    currentLossStreak = game.result === "loss" ? currentLossStreak + 1 : 0;
    longestLossStreak = Math.max(longestLossStreak, currentLossStreak);
  }

  return {
    totalGames: total,
    excludedGames,
    winRate: winPct(records),
    avgAccuracy,
    avgOppElo,
    openings,
    byColor,
    byTimeControl,
    byOppStrength,
    accuracyTrend,
    phaseAccuracy,
    activity: { days: dayNames, slots: SLOTS, values },
    whiteAdvantagePts: Math.round((wWhite - wBlack) * 10) / 10,
    topSlot,
    scoreRate: scorePct(records),
    // Partien ohne Züge kann keine Engine analysieren · die Warteschlange auf
    // der Übersicht zählt sie nicht, also zählen sie hier auch nicht mit.
    analysisCoverage: (() => {
      const playable = records.filter((game) => game.moves_count > 0);
      return playable.length > 0
        ? Math.floor((playable.filter((game) => game.analyzed).length / playable.length) * 100)
        : 0;
    })(),
    accuracyConsistency,
    recentForm: {
      games: recentGames.length,
      scorePct: Math.round(scorePct(recentGames)),
      previousScorePct: previousGames.length ? Math.round(scorePct(previousGames)) : null,
      accuracy: averageAccuracy(recentGames),
      previousAccuracy: previousGames.length ? averageAccuracy(previousGames) : null,
    },
    openingDetails,
    resultTrend,
    byWeekday,
    byTimeSlot,
    byLength,
    bounceBack: { games: bounceGames.length, scorePct: Math.round(scorePct(bounceGames)) },
    longestLossStreak,
  };
}
