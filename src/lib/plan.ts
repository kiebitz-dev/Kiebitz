/**
 * Trainingsplan: aus Befunden werden Verordnungen.
 *
 * `findings.ts` sagt, *was* nicht stimmt. Diese Datei beantwortet die drei
 * Fragen danach: worauf entfällt wie viel Trainingszeit, was genau ist an
 * dieser Woche zu tun, und wann steht es im Kalender.
 *
 * Drei Entscheidungen prägen das Ergebnis:
 *
 * 1. **Ratingband-Priors.** Ohne Daten gibt es trotzdem eine sinnvolle
 *    Verteilung — unter 1400 dominieren Patzer, weiter oben gewinnen Eröffnung
 *    und Endspiel an Gewicht. Die Befunde *verschieben* diese Startverteilung,
 *    sie ersetzen sie nicht. Damit steht bei dünner Datenlage etwas
 *    Vernünftiges da, statt einer Empfehlung aus zwölf Partien.
 * 2. **Trainierbarkeit.** Ein Befund zählt nur so weit, wie Kiebitz ihn
 *    überhaupt trainieren kann (`Finding.lever`).
 * 3. **Priorität bleibt Priorität.** Der Soll-Anteil berücksichtigt die reale
 *    Trainingslücke; die Coaching-Insights selbst stehen strikt nach Schwere
 *    des Befunds, damit die wichtigste Baustelle immer zuerst kommt.
 *
 * Reine Funktionen ohne Backend-Zugriff · testbar wie `findings.ts`, und die
 * Seite reicht nur Rohdaten herein.
 */
import type { Key } from "./i18n";
import type { DeepInsights } from "./insights";
import { isoDay } from "./dates";
import type { LiveInsights } from "./stats";
import type { PuzzleInsights } from "./puzzles";
import type { Finding, FindingAction } from "./findings";
import type { StudyTemplate, TrainingProgram } from "./study";
import { AREAS, templateAreas, type Area } from "./study";
import type { WeekArea } from "./week";
import { toReference } from "./formatScale";
import { isMeaningful, recommendFormat } from "./formatChoice";

// ── Ratingband-Priors ───────────────────────────────────────────────────────

type Prior = Record<Area, number>;

/**
 * Startverteilung des Budgets je Spielstärke, in Prozent.
 *
 * Spielen bleibt überall bei 30 %: Training ohne Partien ist Theorie, und
 * Kiebitz misst seine Wirkung an Partien. Die Verschiebung passiert zwischen
 * Taktik (unten) und Eröffnung/Endspiel (oben) — das ist die
 * Standardempfehlung jedes Trainers und hier nur die Ausgangslage.
 */
const PRIORS: { upTo: number; prior: Prior }[] = [
  { upTo: 1200, prior: { play: 30, tactics: 40, openings: 10, endgames: 5, analysis: 15 } },
  { upTo: 1500, prior: { play: 30, tactics: 35, openings: 15, endgames: 5, analysis: 15 } },
  { upTo: 1800, prior: { play: 30, tactics: 28, openings: 20, endgames: 10, analysis: 12 } },
  { upTo: 2100, prior: { play: 30, tactics: 22, openings: 22, endgames: 16, analysis: 10 } },
  { upTo: Infinity, prior: { play: 30, tactics: 18, openings: 24, endgames: 20, analysis: 8 } },
];

/**
 * Spielstärke auf der Referenzskala, gewichtet nach Partien.
 *
 * Die Priors hängen an einer Zahl, also muss diese Zahl poolfrei sein: 1100
 * Blitz und 1100 Rapid stehen für verschiedene Spielstärken, und wer das
 * ignoriert, bekommt je nach Lieblingsformat ein anderes Trainingsprogramm.
 */
export function referenceRating(deep: DeepInsights): number | null {
  let weighted = 0;
  let games = 0;
  for (const format of deep.formats.formats) {
    if (format.rating == null || format.games <= 0) continue;
    const scaled = toReference(format.rating, format.source, format.time_class);
    if (scaled == null) continue;
    weighted += scaled.value * format.games;
    games += format.games;
  }
  return games > 0 ? Math.round(weighted / games) : null;
}

function priorFor(rating: number | null): Prior {
  // Ohne Rating die mittlere Verteilung · sie ist der beste blinde Tipp.
  const value = rating ?? 1500;
  return (PRIORS.find((band) => value < band.upTo) ?? PRIORS[PRIORS.length - 1]).prior;
}

// ── Allokation ──────────────────────────────────────────────────────────────

export interface AreaNeed {
  area: Area;
  /** Empfohlener Anteil am Wochenbudget in Prozent. */
  target: number;
  /** Empfohlene Minuten pro Woche. */
  minutes: number;
  /** Summierte Evidenz aus den Befunden · nur für die Sortierung. */
  evidence: number;
}

/** Wie stark die Befunde die Startverteilung verschieben dürfen. */
const EVIDENCE_GAIN = 0.6;

/**
 * Soll-Verteilung des Wochenbudgets.
 *
 * Nur noch das Soll: Das Ist steht in `week.ts` und ist die gemessene laufende
 * Woche. Früher trug diese Funktion beides, das Ist aber aus 28 Tagen ÷ 4 —
 * zwei Zeiträume, zwei Zahlen für dieselbe Frage, und im Zweifel widersprachen
 * sie einander auf demselben Bildschirm.
 */
export function buildAllocation(
  findings: Finding[],
  weeklyMinutes: number,
  rating: number | null
): AreaNeed[] {
  const prior = priorFor(rating);
  const evidence: Record<Area, number> = {
    play: 0,
    tactics: 0,
    openings: 0,
    endgames: 0,
    analysis: 0,
  };
  for (const finding of findings) {
    // Lob verschiebt kein Budget · es steht in der Liste, damit die Seite nicht
    // nur aus Mängeln besteht, aber es ist kein Trainingsbedarf.
    if (finding.tone === "good" || !finding.lever) continue;
    evidence[finding.lever.area] += (finding.severity / 100) * finding.lever.trainability;
  }

  const weights = AREAS.map((area) => ({
    area,
    weight: prior[area] * (1 + EVIDENCE_GAIN * evidence[area]),
  }));
  const total = weights.reduce((sum, entry) => sum + entry.weight, 0) || 1;

  // Minuten nach größtem Rest verteilen · einzeln gerundet ergaben 180
  // Minuten Budget in der Summe 181, und beide Zahlen standen untereinander.
  const exact = weights.map(({ weight }) => (weight / total) * weeklyMinutes);
  const minutes = exact.map(Math.floor);
  const remaining = Math.round(weeklyMinutes) - minutes.reduce((sum, m) => sum + m, 0);
  exact
    .map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest || a.index - b.index)
    .slice(0, Math.max(0, remaining))
    .forEach(({ index }) => {
      minutes[index] += 1;
    });

  return weights.map(({ area, weight }, index) => {
    const share = (weight / total) * 100;
    return {
      area,
      target: Math.round(share),
      minutes: minutes[index],
      evidence: Math.round(evidence[area] * 100) / 100,
    };
  });
}

// ── Verordnungen ────────────────────────────────────────────────────────────

/** Eine konkrete, quantifizierte Anweisung. */
export interface Prescription {
  id: string;
  area: Area;
  /** Der Befund dahinter · liefert Titel, Text und Zahlen. */
  finding: Finding;
  /** Die Dosis als eigener Satz: „15 Puzzles/Tag im Band 1420–1580". */
  doseKey: Key | null;
  doseParams: Record<string, string | number>;
  action?: FindingAction;
}

/** Empfohlenes Ratingband und die Tagesdosis für den Puzzle-Trainer. */
export interface PuzzleDose {
  minRating: number;
  maxRating: number;
  perDay: number;
  /** Motiv, falls ein schwaches erkennbar ist. */
  theme?: string;
}

/**
 * Lichess-Tags, die als Motiv nichts taugen: sie beschreiben Länge, Phase oder
 * Herkunft einer Aufgabe, nicht das Muster, das man üben könnte.
 */
const GENERIC_THEMES = new Set([
  "short", "long", "veryLong", "oneMove", "advantage", "crushing", "equality",
  "mate", "middlegame", "opening", "endgame", "master", "masterVsMaster", "superGM",
]);

/** Schwächstes Motiv mit belastbarer Zahl an Versuchen. */
export function weakestTheme(
  themes: { theme: string; attempts: number; solved: number }[],
  minAttempts = 8
): string | undefined {
  return themes
    .filter((entry) => !GENERIC_THEMES.has(entry.theme) && entry.attempts >= minAttempts)
    .map((entry) => ({ theme: entry.theme, rate: (entry.solved / entry.attempts) * 100 }))
    .filter((entry) => entry.rate < 70)
    .sort((a, b) => a.rate - b.rate)[0]?.theme;
}

/** Grobe Dauer einer Aufgabe · rechnet Taktikminuten in Puzzles um und zurück. */
export const MINUTES_PER_PUZZLE = 1.5;

/**
 * Das Band, in dem Training wirkt: schwer genug, dass es weh tut, leicht
 * genug, dass es gelingt. Gemessen an der eigenen Trefferquote, nicht an einer
 * Faustregel — die Buckets aus `puzzle_insights` sind genau dafür da.
 */
export function puzzleDose(
  puzzles: PuzzleInsights | null,
  minutesPerWeek: number,
  trainingDays: number
): PuzzleDose | null {
  if (!puzzles) return null;
  const rating = puzzles.personal_rating || 1500;
  const bucket = puzzles.by_rating.find(
    (entry) => rating >= entry.key && rating < entry.key + 400 && entry.attempts >= 10
  );
  const rate = bucket && bucket.attempts > 0 ? (bucket.solved / bucket.attempts) * 100 : null;

  // Unter 50 % ist das Material zu schwer (nur noch Frust), über 80 % zu
  // leicht (nur noch Bestätigung).
  const [low, high] =
    rate == null
      ? [rating - 100, rating + 150]
      : rate < 50
        ? [rating - 250, rating]
        : rate > 80
          ? [rating, rating + 250]
          : [rating - 100, rating + 150];

  const perWeek = minutesPerWeek / MINUTES_PER_PUZZLE;
  const days = Math.max(1, trainingDays);
  return {
    minRating: Math.max(400, Math.round(low)),
    maxRating: Math.round(high),
    perDay: Math.min(60, Math.max(5, Math.round(perWeek / days))),
    theme: weakestTheme(puzzles.themes),
  };
}

/**
 * Bis zu drei Fokusse. Mehr wäre keine Empfehlung mehr, sondern eine Liste ·
 * und drei gleichzeitige Baustellen sind für die Wirkungsmessung schon viel.
 */
const MAX_FOCUSES = 3;

export function buildPrescriptions(
  findings: Finding[],
  allocation: AreaNeed[],
  dose: PuzzleDose | null,
  trainingDays: number
): Prescription[] {
  const candidates = findings.filter((finding) => finding.tone !== "good" && finding.lever);

  // Die Befund-Engine berechnet die Priorität bereits aus Effekt und
  // Stichprobenvertrauen. Die Ist-/Soll-Lücke verändert das Budget, aber nicht
  // die Reihenfolge der Aussagen.
  const ranked = [...candidates].sort(
    (a, b) => b.severity - a.severity || a.id.localeCompare(b.id)
  );

  const out: Prescription[] = [];
  const usedAreas = new Set<Area>();
  for (const finding of ranked) {
    const area = finding.lever!.area;
    // Je Bereich höchstens eine Verordnung · sonst stehen drei Varianten
    // desselben Problems nebeneinander.
    if (usedAreas.has(area)) continue;
    usedAreas.add(area);
    out.push(toPrescription(finding, area, dose, allocation, trainingDays));
    if (out.length >= MAX_FOCUSES) break;
  }
  return out;
}

function minutesOf(allocation: AreaNeed[], area: Area): number {
  return allocation.find((need) => need.area === area)?.minutes ?? 0;
}

/** Länge einer Einheit an einem Trainingstag · Wochensoll ÷ Trainingstage, mindestens zehn Minuten. */
function sessionOf(allocation: AreaNeed[], area: Area, trainingDays: number): number {
  return Math.max(10, Math.round(minutesOf(allocation, area) / Math.max(1, trainingDays)));
}

function toPrescription(
  finding: Finding,
  area: Area,
  dose: PuzzleDose | null,
  allocation: AreaNeed[],
  trainingDays: number
): Prescription {
  const minutes = minutesOf(allocation, area);
  const perSession = sessionOf(allocation, area, trainingDays);
  // Das Motiv des Befunds hat Vorrang · es ist das konkretere. Sonst nimmt die
  // Dosis das schwächste gemessene Motiv.
  const theme = finding.action?.theme ?? dose?.theme;

  switch (area) {
    case "tactics":
      return {
        id: finding.id,
        area,
        finding,
        doseKey: dose ? (theme ? "plan.dosePuzzlesTheme" : "plan.dosePuzzles") : null,
        doseParams: dose
          ? { n: dose.perDay, lo: dose.minRating, hi: dose.maxRating, theme: theme ?? "" }
          : {},
        action: dose
          ? {
              kind: "puzzles",
              theme,
              minRating: dose.minRating,
              maxRating: dose.maxRating,
            }
          : (finding.action ?? { kind: "puzzles" }),
      };
    case "openings":
      return {
        id: finding.id,
        area,
        finding,
        doseKey: "plan.doseOpenings",
        doseParams: { m: perSession, d: trainingDays },
        action: finding.action ?? { kind: "repertoire" },
      };
    case "endgames":
      return {
        id: finding.id,
        area,
        finding,
        // Endspiele wirken über Wiederholung, nicht über Masse · zwei
        // Einheiten pro Woche sind realistisch und reichen.
        doseKey: "plan.doseEndgames",
        doseParams: { m: Math.max(15, perSession), n: Math.min(3, Math.max(1, trainingDays - 3)) },
        action: finding.action ?? { kind: "endgame" },
      };
    case "analysis":
      return {
        id: finding.id,
        area,
        finding,
        doseKey: "plan.doseAnalysis",
        doseParams: { m: perSession },
        action: finding.action ?? { kind: "analysis" },
      };
    default:
      return {
        id: finding.id,
        area,
        finding,
        doseKey: "plan.dosePlay",
        doseParams: { m: minutes },
        action: finding.action,
      };
  }
}

// ── Spielhygiene ────────────────────────────────────────────────────────────

/** Kein Trainingsinhalt, sondern *wie* gespielt wird · oft der schnellste Hebel. */
export interface HygieneTip {
  id: string;
  key: Key;
  params: Record<string, string | number>;
}

export function buildHygiene(deep: DeepInsights, live: LiveInsights): HygieneTip[] {
  const out: HygieneTip[] = [];
  const { sessions, time } = deep;

  // Das schwächste belastbar vergleichbare Format ist der Trainingsfokus. Die
  // Vergleichslogik selbst bleibt poolbereinigt; nur das Ziel ist bewusst
  // nicht mehr „spiele dort, wo du ohnehin schon am besten bist“.
  const format = recommendFormat(deep.formats.formats);
  if (format && isMeaningful(format)) {
    const alreadyFocused = format.weakest.key === format.busiest.key;
    out.push({
      id: "format",
      key: alreadyFocused ? "plan.hygieneFormatContinue" : "plan.hygieneFormatTrain",
      params: {
        best: format.best.timeClass,
        weak: format.weakest.timeClass,
        p: format.weakestShare,
      },
    });
  }

  if (sessions.recommended_length > 0 && sessions.by_index.length > 1) {
    out.push({
      id: "length",
      key: "plan.hygieneLength",
      params: { n: sessions.recommended_length },
    });
  }
  if (sessions.requeue.fast_games >= 10 && sessions.requeue.fast_score < sessions.requeue.slow_score - 6) {
    out.push({
      id: "requeue",
      key: "plan.hygieneRequeue",
      params: {
        m: Math.max(5, Math.round(sessions.requeue.threshold / 60)),
        p: Math.round(sessions.requeue.slow_score - sessions.requeue.fast_score),
      },
    });
  }
  if (sessions.warmup.primed_games >= 10 && sessions.warmup.primed_score > sessions.warmup.cold_score + 4) {
    out.push({
      id: "warmup",
      key: "plan.hygieneWarmup",
      params: { p: Math.round(sessions.warmup.primed_score - sessions.warmup.cold_score) },
    });
  }
  const bestSlot = [...live.byTimeSlot]
    .filter((slot) => slot.games >= 20)
    .sort((a, b) => b.scorePct - a.scorePct)[0];
  const worstSlot = [...live.byTimeSlot]
    .filter((slot) => slot.games >= 20)
    .sort((a, b) => a.scorePct - b.scorePct)[0];
  if (bestSlot && worstSlot && bestSlot.slot !== worstSlot.slot && bestSlot.scorePct - worstSlot.scorePct >= 8) {
    out.push({
      id: "slot",
      key: "plan.hygieneSlot",
      params: {
        best: bestSlot.slot,
        worst: worstSlot.slot,
        p: bestSlot.scorePct,
        o: worstSlot.scorePct,
      },
    });
  }
  if (time.trouble.share_pct >= 12 && time.trouble.first_move > 0) {
    out.push({
      id: "clock",
      key: "plan.hygieneClock",
      params: { m: Math.round(time.trouble.first_move), p: Math.round(time.trouble.share_pct) },
    });
  }
  return out;
}

// ── Wochenplan ───────────────────────────────────────────────────

export interface PlannedUnit {
  /** ISO-Tag "YYYY-MM-DD". */
  day: string;
  templateId: number;
  templateTitle: string;
  area: Area;
  minutes: number;
}

/**
 * Richtwert einer Sitzung je Bereich, in Minuten.
 *
 * Er bestimmt nur, in wie viele Termine eine Lücke zerfällt — die Länge selbst
 * kommt aus dem Budget. Taktik und Eröffnung stehen kurz und oft da, weil
 * verteiltes Üben schlägt, was man an einem Stück durchzieht; eine Partie unter
 * einer halben Stunde ist dagegen keine.
 */
const SESSION_TARGET: Record<Area, number> = {
  play: 40,
  tactics: 15,
  openings: 12,
  endgames: 20,
  analysis: 25,
};

/** Unterhalb davon wird aus einer Lücke keine sinnvolle Sitzung. */
const MIN_PLANNABLE_DEMAND = 8;

/** Eine einzelne Sitzung soll den Tag nicht unnötig dominieren. */
const MAX_DAILY_MINUTES = 60;

/** Sitzungslänge: in Fünf-Minuten-Schritten, und nie lächerlich kurz oder lang. */
export function sessionMinutes(minutes: number): number {
  return Math.round(Math.min(90, Math.max(10, minutes)) / 5) * 5;
}

/** Die Einheit, über die ein Bereich geplant wird. */
function templateFor(templates: StudyTemplate[], area: Area): StudyTemplate | undefined {
  return (
    templates.find((template) => template.builtin === area) ??
    templates.find((template) => templateAreas(template).includes(area))
  );
}

export interface WeekPlanInput {
  /** Ziel und gemessene Minuten dieser Woche je Bereich (aus `week.ts`). */
  week: WeekArea[];
  templates: StudyTemplate[];
  /** `StudyData.due_week` · Index 0 = heute. */
  dueWeek: number[];
  /** Trainingstage, Index 0 = Montag; alles false = jeder Tag. */
  trainingDayMask: boolean[];
  /** Erster Tag des Vorschlags (UTC-Mitternacht) · in aller Regel heute. */
  startDay: Date;
  /**
   * Offene Minuten je Bereich aus der Vorwoche · sie erhöhen den Bedarf.
   * Ohne Übertrag verschwindet eine ausgefallene Woche spurlos.
   */
  carryOver?: Partial<Record<Area, number>>;
  /**
   * Was in den nächsten sieben Tagen schon von Hand geplant und noch offen
   * ist. Der Vorschlag ersetzt nur seine eigenen Einheiten; was der Nutzer
   * selbst eingetragen hat, zählt hier als bereits gedeckt.
   */
  planned?: Partial<Record<Area, number>>;
}

/**
 * Wochenplan-Vorschlag aus den Lücken.
 *
 * Der Bedarf je Bereich ist keine Wunschliste, sondern die Differenz: was das
 * Budget vorsieht, minus was diese Woche schon gemessen wurde, minus was schon
 * im Kalender steht. Reicht das Fenster in die nächste Woche hinein — und das
 * tut es an jedem Tag außer Montag — kommt deren anteiliges Budget dazu.
 *
 * Die Befund-Evidenz aus der Allokation bestimmt, welche Baustelle zuerst
 * drankommt. Die Einheiten werden danach gemeinsam über die verfügbaren Tage
 * gelegt: keine unabhängige Bereichsschleife, die alles auf heute stapelt,
 * sondern eine ausgeglichene Tageslast. Wiederholungen bleiben verteilt,
 * Repertoire-Einheiten folgen den Tagen mit den meisten Fälligkeiten.
 */
export function buildWeekPlan(input: WeekPlanInput): PlannedUnit[] {
  const days: { day: string; index: number; due: number; allowed: boolean }[] = [];
  for (let index = 0; index < 7; index++) {
    const date = new Date(input.startDay);
    date.setUTCDate(date.getUTCDate() + index);
    // Wochentag der Maske: Index 0 = Montag.
    const weekday = (date.getUTCDay() + 6) % 7;
    days.push({
      day: isoDay(date),
      index,
      due: input.dueWeek[index] ?? 0,
      allowed: input.trainingDayMask.some(Boolean) ? input.trainingDayMask[weekday] : true,
    });
  }
  const usable = days.filter((day) => day.allowed);
  if (usable.length === 0) return [];

  // Tage des Fensters, die schon zur nächsten Woche gehören: genau der
  // Wochentag-Index des Starttages (montags null, sonntags sechs).
  const beyond = (input.startDay.getUTCDay() + 6) % 7;

  const candidates = input.week
    .map((entry) => {
      const template = templateFor(input.templates, entry.area);
      if (!template) return null;

      const rest =
        entry.target -
        entry.minutes +
        (input.carryOver?.[entry.area] ?? 0) -
        (input.planned?.[entry.area] ?? 0);
      const demand = Math.max(0, rest) + (entry.target * beyond) / 7;
      // Einheiten von 5–7 Minuten werden weder dem Spieler noch dem Budget
      // gerecht; ab 8 Minuten lässt sich eine 10-Minuten-Sitzung vertreten.
      if (demand < MIN_PLANNABLE_DEMAND) return null;

      // Die Lücke bleibt maßgeblich. Evidenz darf nur die Reihenfolge und
      // damit die Verteilung verbessern, nicht das Bereichsbudget aufblasen.
      const remainingRatio = demand / Math.max(10, entry.target);
      const weakness = Math.min(2, Math.max(0, entry.evidence ?? 0));
      return {
        entry,
        template,
        demand,
        priority: remainingRatio + weakness * 2,
      };
    })
    .filter((candidate): candidate is NonNullable<typeof candidate> => candidate != null)
    .sort(
      (a, b) =>
        b.priority - a.priority ||
        b.demand - a.demand ||
        a.entry.area.localeCompare(b.entry.area)
    );

  const loads = new Map<number, number>();
  const usedDaysByArea = new Map<Area, Set<number>>();
  const out: PlannedUnit[] = [];
  for (const { entry, template, demand } of candidates) {

    const count = Math.min(
      usable.length,
      Math.max(1, Math.round(demand / SESSION_TARGET[entry.area]))
    );
    const minutes = sessionMinutes(demand / count);
    const usedDays = usedDaysByArea.get(entry.area) ?? new Set<number>();
    usedDaysByArea.set(entry.area, usedDays);
    for (let ordinal = 0; ordinal < count; ordinal++) {
      // Für mehrere Einheiten desselben Bereichs liegt das Soll-Raster über
      // die ganze Woche. Die tatsächliche Wahl berücksichtigt anschließend
      // noch die bereits verplante Last anderer Bereiche.
      const preferredIndex = Math.floor((ordinal * usable.length) / count);
      const day = choosePlanningDay(
        usable,
        entry.area,
        preferredIndex,
        minutes,
        usedDays,
        loads
      );
      if (!day) continue;
      usedDays.add(day.index);
      loads.set(day.index, (loads.get(day.index) ?? 0) + minutes);
      out.push({
        day: day.day,
        templateId: template.id,
        templateTitle: template.title,
        area: entry.area,
        minutes,
      });
    }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.area.localeCompare(b.area));
}

interface PlanningDay {
  day: string;
  index: number;
  due: number;
  allowed: boolean;
}

/** Wählt den sinnvollsten freien Tag für genau eine Einheit. */
function choosePlanningDay(
  days: PlanningDay[],
  area: Area,
  preferredIndex: number,
  minutes: number,
  usedDays: Set<number>,
  loads: Map<number, number>
): PlanningDay | undefined {
  const available = days.filter((day) => !usedDays.has(day.index));
  if (available.length === 0) return undefined;
  const maxDue = Math.max(0, ...available.map((day) => day.due));

  return [...available].sort((a, b) => {
    const score = (day: PlanningDay): number => {
      const load = loads.get(day.index) ?? 0;
      const overload = Math.max(0, load + minutes - MAX_DAILY_MINUTES);
      const duePenalty = area === "openings" ? (maxDue - day.due) * 100 : 0;
      // Last ist wichtiger als ein kosmetisch perfektes Raster. Eine kleine
      // Distanz zum Wunschindex darf deshalb einen anderen Bereich nicht
      // wieder auf denselben Tag drängen.
      return duePenalty + load * 2 + overload * 100 + Math.abs(day.index - preferredIndex);
    };
    return score(a) - score(b) || a.index - b.index;
  })[0];
}

// ── Gesamtplan ──────────────────────────────────────────────────────────────

export interface PlanInput {
  deep: DeepInsights;
  live: LiveInsights;
  findings: Finding[];
  puzzles: PuzzleInsights | null;
  program: TrainingProgram | null;
  /** 0 = keine Vorgabe · dann entscheidet die beobachtete Aktivität. */
  weeklyMinutes: number;
  /** Bitmaske als Liste, Index 0 = Montag; alles false = keine Vorgabe. */
  trainingDays: boolean[];
  /**
   * Das eingestellte Puzzle-Tagesziel. Ist es gesetzt, ist es auch die Dosis:
   * Übersicht, Puzzle-Seite und Training zeigen sonst drei verschiedene Ziele.
   */
  puzzleGoal?: number;
}

export interface TrainingPlan {
  allocation: AreaNeed[];
  prescriptions: Prescription[];
  hygiene: HygieneTip[];
  dose: PuzzleDose | null;
  weeklyMinutes: number;
  /** Kam das Budget aus den Einstellungen oder aus der Beobachtung? */
  budgetFromSettings: boolean;
  /** Weder Vorgabe noch genug Messung · das Budget ist der Startwert. */
  budgetIsDefault: boolean;
  rating: number | null;
  trainingDayCount: number;
}

/** Fallback-Budget, wenn weder Vorgabe noch Historie etwas hergeben. */
const DEFAULT_WEEKLY_MINUTES = 180;

export function buildPlan(input: PlanInput): TrainingPlan {
  const { deep, live, findings, puzzles, program } = input;
  const observed = program?.observed_weekly_minutes ?? 0;
  const budgetFromSettings = input.weeklyMinutes > 0;
  const weeklyMinutes = budgetFromSettings
    ? input.weeklyMinutes
    : observed > 30
      ? observed
      : DEFAULT_WEEKLY_MINUTES;

  const dayCount = input.trainingDays.some(Boolean)
    ? input.trainingDays.filter(Boolean).length
    : 7;
  const rating = referenceRating(deep);
  const allocation = buildAllocation(findings, weeklyMinutes, rating);
  const measured = puzzleDose(
    puzzles,
    allocation.find((need) => need.area === "tactics")?.minutes ?? 0,
    dayCount
  );
  const dose =
    measured && input.puzzleGoal && input.puzzleGoal > 0
      ? { ...measured, perDay: input.puzzleGoal }
      : measured;

  return {
    allocation,
    prescriptions: buildPrescriptions(findings, allocation, dose, dayCount),
    hygiene: buildHygiene(deep, live),
    dose,
    weeklyMinutes,
    budgetFromSettings,
    budgetIsDefault: !budgetFromSettings && observed <= 30,
    rating,
    trainingDayCount: dayCount,
  };
}

// ── Coach-Tag ───────────────────────────────────────────────────────────────

/** Eine Aufgabe des Coachs für einen Trainingstag. */
export interface CoachItem {
  /** Die Verordnung dahinter. */
  id: string;
  area: Area;
  /** Vorgesehene Minuten an diesem Tag. */
  minutes: number;
  /** Bei Taktik: die Puzzle-Tagesdosis, dieselbe Zahl wie in der Verordnung. */
  puzzles?: number;
}

export interface CoachDay {
  /** Summe der Aufgaben · das Tagesziel, wenn nichts von Hand geplant ist. */
  minutes: number;
  items: CoachItem[];
}

/**
 * Was der Coach für einen Trainingstag vorsieht · die eine Quelle für Coach,
 * Wochenplan und Tagesliste.
 *
 * Vorher waren das drei Ebenen: Der Coach verordnete „9 Puzzles" und „10 Min.
 * Repertoire", der Wochenplan kannte nur Einheiten aus dem Kalender und stand
 * ohne sie bei „3 von 0 Min.", und die Tagesliste rechnete wieder für sich.
 * Hier wird aus denselben Verordnungen, derselben Allokation und derselben
 * Puzzle-Dosis eine Tagesliste mit Minuten.
 */
export function coachDay(
  plan: Pick<TrainingPlan, "prescriptions" | "allocation" | "dose" | "trainingDayCount">
): CoachDay {
  const days = plan.trainingDayCount;
  const items: CoachItem[] = plan.prescriptions.map((prescription) => {
    const { area } = prescription;
    if (area === "tactics" && plan.dose) {
      return {
        id: prescription.id,
        area,
        minutes: Math.round(plan.dose.perDay * MINUTES_PER_PUZZLE),
        puzzles: plan.dose.perDay,
      };
    }
    const perSession = sessionOf(plan.allocation, area, days);
    return {
      id: prescription.id,
      area,
      // Dieselbe Zahl, die in der Verordnung steht · Endspiele mit ihrer
      // Mindestlänge von einer Viertelstunde.
      minutes: area === "endgames" ? Math.max(15, perSession) : perSession,
    };
  });
  return { minutes: items.reduce((sum, item) => sum + item.minutes, 0), items };
}

/**
 * Das Coach-Ziel eines Kalendertags (`YYYY-MM-DD`) · 0 an Tagen, die in den
 * Einstellungen kein Trainingstag sind. Ohne Vorgabe ist jeder Tag einer.
 */
export function coachMinutesOn(day: string, coach: CoachDay, trainingDays: boolean[]): number {
  if (!trainingDays.some(Boolean)) return coach.minutes;
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  return trainingDays[weekday] ? coach.minutes : 0;
}
