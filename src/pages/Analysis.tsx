import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Chess } from "chess.js";
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { chartSurface } from "../components/chartTheme";
import {
  BookOpen,
  ChevronDown,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cpu,
  FlipVertical2,
  Layers,
  LayoutGrid,
  Loader2,
  MoreHorizontal,
  Save,
  Search,
  Share2,
  Sparkles,
  Square,
  Swords,
  Zap,
  RotateCcw,
  Play,
  X,
} from "lucide-react";
import { featuredGame, games as demoGames } from "../data/demo";
import { useBackendInfo } from "../lib/backend";
import { useI18n, type Key, type Locale, type TFunc } from "../lib/i18n";
import { isStoreCapture } from "../lib/storeCapture";
import { useTrainingSession } from "../lib/session";
import { maybeRequestPlayReview } from "../lib/reviewPrompt";
import { getGame, listGameSummaries, setGameNote, setGameTags, type GameRecord, type GameSummary } from "../lib/db";
import { leseZeichen, type InformatorZeichen } from "../lib/informator";
import {
  chessdbQuery,
  explorerQuery,
  getSettings,
  refdbGame,
  refdbQuery,
  refdbStatus,
  type BookResult,
  type BookSource,
  type ChessDbMove,
  type ChessDbResult,
} from "../lib/settings";
import {
  bookLine,
  cancelAnalysis,
  gameAnalysis,
  onAnalysisDone,
  onAnalysisGameDone,
  onAnalysisProgress,
  searchPosition,
  startAnalysis,
  type AnalysisProgress,
  type BookLine,
  type MoveEvalRow,
  type PositionSearch,
} from "../lib/analysis";
import Board from "../components/Board";
import ShareDialog, { type ShareSubject } from "../components/ShareDialog";
import type { SharePayload } from "../lib/share/codec";
import { useBoardEndView } from "../components/BoardEndView";
import { endForPosition, gameEnd } from "../lib/boardEnd";
import { useMediaQuery } from "../lib/media";
import { BOARD_MAX } from "../lib/boardLayout";
import CapturedPieces from "../components/CapturedPieces";
import { useMobileShell } from "../components/MobileShell";
import { capturedFromFen } from "../lib/captured";
import LiveEngine from "../components/LiveEngine";
import TagEditor from "../components/TagEditor";
import { Button, Card, ExtLink, Menu, MenuItem, ResultBadge } from "../components/ui";
import FocusBoard, { FocusMenuItem } from "../components/FocusBoard";
import { PlusBadge, PlusLock } from "../components/PlusLock";
import { openPlusDialog } from "../lib/plus/dialog";
import { usePlusGate } from "../lib/plus/usePlus";
import type { PlusFeature } from "../lib/plus/types";
import { de, deInt, deShort } from "../lib/format";
import { openExternal } from "../lib/ext";
import { evalLabel, winProb } from "../lib/evaluation";
import { replaySans } from "../lib/position";
import { needsChess960, VariantChess } from "../lib/chess960";
import { plyOffset, shareHistory } from "../lib/share/notation";
import { selectionStyles } from "../lib/boardMoves";
import {
  clocksAtPly,
  formatClock,
  parseClocks,
  parseTimeControl,
  timeControlLabel,
} from "../lib/clocks";
import { gameDateKey, tcLabel } from "../lib/gameUi";
import { formatDay } from "../lib/dates";
import { accuraciesFromMoveEvals } from "../lib/accuracy";
import {
  begruendeZug,
  erklaereZug,
  istBemaengelt,
  kommentiereZug,
  LINIE,
} from "../lib/erklaerung";
import { fortsetzung } from "../lib/folge";
import { zugfakten } from "../lib/zugfakten";
import VariationLine, { aktiveZuege, type Variante } from "../components/VariationLine";
import { useDiagramMode } from "../lib/diagramMode";
import { momente } from "../lib/durchgang";
import {
  aufgabenKennung,
  beurteileVersuch,
  engineZahl,
  geloest,
  nochmalMoeglich,
  type Rueckmeldung,
} from "../lib/nochmal";
import { recordAttempt } from "../lib/puzzles";
import { partieRating } from "../lib/partierating";
import { fazitKernsatz } from "../lib/fazit";
import { soundsForMoment, soundsForTransition } from "../lib/boardSound";
import { playBoardSound } from "../lib/sound";
import {
  acpl,
  evalNum,
  JUDGMENT_COLOR,
  MARKED_IN_LIST,
  NAG,
  rowsToViewMoves,
  type MoveJudgment,
  type ViewMove,
} from "../lib/urteil";

/** Die kommentierte Partie kommt nach · siehe Dashboard.tsx. */
import { LeereSeite } from "../components/blatt/LeereSeite";
import { Laufzettel } from "../components/blatt/Laufzettel";
const AnalysisBlatt = lazy(() => import("./blatt/AnalysisBlatt"));
/** Der Stellungseditor kommt erst, wenn jemand ihn öffnet. */
const PositionEditor = lazy(() => import("../components/PositionEditor"));
// Die Informator-Zeichen laden erst, wenn eine Stellung welche trägt · die
// Startseite soll dafür nichts tragen.
const Zeichenebene = lazy(() =>
  import("../components/blatt/Zeichen").then((module) => ({ default: module.Zeichenebene }))
);
const Randzeichen = lazy(() =>
  import("../components/blatt/Zeichen").then((module) => ({ default: module.Randzeichen }))
);
const Zeichenschluessel = lazy(() =>
  import("../components/blatt/Zeichen").then((module) => ({ default: module.Zeichenschluessel }))
);

/** Leere Zugliste als Konstante · ein neues Array je Render würde die
    davon abhängigen useMemo-Ketten bei jedem Durchlauf neu rechnen. */
/** Grundstellung · steht nichts weiter auf dem Brett, ist „Gegen die Engine" eine neue Partie. */
const STANDARD_START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const NO_MOVES: string[] = [];

/** Dasselbe für die Sätze der Analyse · siehe `blattAnalysen`. */
const NO_ANALYSEN: { erklaerung?: string | null; grund?: string | null; gewicht?: number | null }[] =
  [];

/**
 * Kürzel bzw. Symbol einer Bewertung. Das Buch bleibt so groß wie die Kürzel
 * daneben, damit alle Marker gleich wirken.
 */
function judgmentMark(judgment: MoveJudgment, size: number | string = "48%"): ReactNode {
  return judgment === "book" ? <BookOpen size={size} strokeWidth={2.6} /> : NAG[judgment];
}

function judgmentLabel(t: TFunc, judgment: string): string {
  const labels: Record<string, Parameters<TFunc>[0]> = {
    book: "an.bookMove",
    brilliant: "an.brilliant",
    great: "an.great",
    best: "an.best",
    excellent: "an.excellent",
    good: "an.good",
    miss: "an.miss",
    inaccuracy: "an.inaccuracy",
    mistake: "an.mistake",
    blunder: "an.blunder",
  };
  return t(labels[judgment] ?? "an.good");
}

/**
 * Restzeit einer Seite an der gezeigten Stellung.
 *
 * Die Uhr ist keine laufende Uhr, sondern der Stand der Partie an genau diesem
 * Halbzug · beim Blättern läuft sie mit der Zugliste vor und zurück. Die Seite
 * am Zug ist hervorgehoben, darunter steht bei Bedarf, was ihr letzter Zug
 * gekostet hat.
 */
function ClockBadge({
  centiseconds,
  active,
  spent,
  locale,
}: {
  centiseconds: number | null;
  active: boolean;
  /** Verbrauchte Zeit des letzten Zuges dieser Seite (null = unbekannt). */
  spent: number | null;
  locale: Locale;
}) {
  if (centiseconds == null) return null;
  const low = centiseconds < 3000;
  return (
    <span className="flex items-baseline gap-1.5">
      {spent != null && (
        <span className="text-[11px] tabular-nums text-ink3">
          +{formatClock(spent, locale)}
        </span>
      )}
      <span
        className={`rounded-md border px-2 py-0.5 text-[13px] font-semibold tabular-nums ${
          active
            ? low
              ? "border-loss/50 bg-loss-soft text-loss"
              : "border-accent-dim bg-accent-soft text-accent"
            : "border-line bg-panel2 text-ink3"
        }`}
      >
        {formatClock(centiseconds, locale)}
      </span>
    </span>
  );
}

type Phase = "opening" | "middlegame" | "endgame";

/**
 * Halbzug, an dem Mittel- bzw. Endspiel beginnen · gleiche Regel wie
 * `chess::phase_of` im Backend: Endspiel ab höchstens sechs Offizieren,
 * Eröffnung bis Halbzug 20.
 */
function phaseStarts(sans: string[]): { middlegame: number | null; endgame: number | null } {
  const chess = new Chess();
  let middlegame: number | null = null;
  let endgame: number | null = null;
  for (let i = 0; i < sans.length; i++) {
    try {
      chess.move(sans[i]);
    } catch {
      break;
    }
    const ply = i + 1;
    const officers = chess
      .board()
      .flat()
      .filter((square) => square && "nbrq".includes(square.type)).length;
    const phase: Phase = officers <= 6 ? "endgame" : ply <= 20 ? "opening" : "middlegame";
    if (phase === "middlegame" && middlegame == null) middlegame = ply;
    if (phase === "endgame" && endgame == null) {
      endgame = ply;
      break;
    }
  }
  // Ein Endspiel, das vor Halbzug 21 beginnt, überspringt das Mittelspiel.
  if (endgame != null && middlegame != null && middlegame >= endgame) middlegame = null;
  return { middlegame, endgame };
}



/**
 * Die Stellung vor einem Halbzug · `null`, wo sich die Partie nicht bis dahin
 * nachspielen lässt.
 *
 * Gebraucht wird sie für die Tatsachen unter dem ruhigen Zug
 * (`lib/zugfakten.ts`). Das Blatt hat diese Stellungen schon, weil es ohnehin
 * die ganze Partie durchgeht; der Kasten unter der Zugliste braucht genau eine
 * und spielt deshalb nur bis dorthin — ein paar Dutzend Züge auf einen Klick,
 * und nicht die volle Rechnung des Blattes für einen einzigen Satz.
 */
function stellungVor(sans: readonly string[], anzahl: number): string | null {
  const brett = new Chess();
  try {
    for (const san of sans.slice(0, anzahl)) brett.move(san);
  } catch {
    return null;
  }
  return brett.fen();
}

/**
 * Die Anmerkung zu einem Zug · Urteil, Motiv, Fortsetzung, Alternative.
 *
 * Gesetzt wird sie in `lib/erklaerung.ts`; hier steht nur, was diese Seite
 * beisteuern kann. Das ist im Wesentlichen die Zeile der Auto-Analyse (Motiv
 * und Hauptvariante) und die Zeile danach, deren Hauptvariante die Fortsetzung
 * nach dem gespielten Zug ist — siehe docs/EXPLANATIONS.md.
 *
 * Der Rückfall mit chess.js bleibt für Partien, die vor der
 * Hauptvarianten-Spalte analysiert wurden: Sie haben `best_uci` und keine
 * Linie, und dann steht wenigstens der bessere Zug da. Nachgespielt wird dafür
 * die halbe Partie, deshalb nur, wenn die Linie wirklich fehlt.
 */
function commentFor(
  t: TFunc,
  locale: Locale,
  sansBefore: string[],
  m: ViewMove,
  ply: number,
  seed: string,
  row?: MoveEvalRow,
  next?: MoveEvalRow,
  /**
   * Steht die Linie nebenan als anklickbare Zeile? Dann nennt der Satz nur
   * noch den besseren Zug · siehe `ohneLinien` in lib/erklaerung.ts.
   */
  ohneLinien = false
): string | null {
  if (!m.judgment) return null;
  const bemaengelt = istBemaengelt(m.judgment);
  let besser = row?.pv?.[0] ?? "";
  if (!besser && bemaengelt && m.bestUci) {
    try {
      const chess = new Chess();
      for (const s of sansBefore) chess.move(s);
      const move = chess.move({
        from: m.bestUci.slice(0, 2),
        to: m.bestUci.slice(2, 4),
        promotion: m.bestUci.length > 4 ? m.bestUci[4] : undefined,
      });
      besser = move.san;
    } catch {
      /* Zug nicht rekonstruierbar · Kommentar ohne Alternative */
    }
  }
  return kommentiereZug(
    {
      ply,
      san: m.san,
      judgment: row?.judgment ?? "",
      motif: row?.motif,
      motif_detail: row?.motif_detail,
      loss_cp: row?.loss_cp,
    },
    {
      t,
      locale,
      seed,
      urteil: judgmentLabel(t, m.judgment),
      bemaengelt,
      verpasst: m.judgment === "miss",
      besser,
      linieDavor: row?.pv,
      linieDanach: next?.pv,
      // Gerechnet wird über die *ganze* gespeicherte Linie und nicht über die
      // fünf Halbzüge, die im Text stehen · sonst endete die Zählung mitten in
      // einem Abtausch. Siehe lib/folge.ts.
      folge: bemaengelt ? fortsetzung(sansBefore, m.san, next?.pv) : null,
      ohneLinien,
    }
  );
}

/**
 * Quellen des Eröffnungsbuchs.
 *
 * Drei davon zählen Partien und beantworten „was wird hier gespielt?" ·
 * Meisterpartien, der Online-Bestand und die eigene Referenzdatenbank. Die
 * vierte ist ChessDB und beantwortet etwas anderes: „was hält eine Engine
 * davon?". Beides gehört in dieselbe Karte, aber nicht in dieselbe Spalte.
 */
type BookTab = BookSource | "engine";

const BOOK_SOURCE_KEY = "kiebitz.book.source";

/**
 * Die zuletzt offene Partie samt Halbzug.
 *
 * Wer die Analyse verlässt und über die Navigation zurückkommt, soll dort
 * weiterlesen, wo er war · nicht im freien Brett. Das freie Brett bewusst zu
 * wählen, merkt sich die Seite genauso (dann steht hier nichts).
 */
const LAST_GAME_KEY = "kiebitz.analysis.last";

type LastGame = { gameId: number; ply: number };

function readLastGame(): LastGame | null {
  try {
    const raw = localStorage.getItem(LAST_GAME_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastGame>;
    if (typeof parsed.gameId === "number" && typeof parsed.ply === "number") {
      return { gameId: parsed.gameId, ply: parsed.ply };
    }
  } catch {
    /* Storage nicht verfügbar oder Eintrag kaputt */
  }
  return null;
}

function writeLastGame(value: LastGame | null): void {
  try {
    if (value) localStorage.setItem(LAST_GAME_KEY, JSON.stringify(value));
    else localStorage.removeItem(LAST_GAME_KEY);
  } catch {
    /* Storage nicht verfügbar */
  }
}

/**
 * Fehler des Eröffnungsbuchs in Worte fassen.
 *
 * Das Backend liefert für zwei Fälle eine Kennung statt eines Satzes, weil
 * beide eine Handlung nach sich ziehen und deshalb in der Sprache des Nutzers
 * stehen müssen: der fehlende oder abgelaufene Lichess-Token und die Bitte,
 * langsamer zu fragen. Alles andere ist Diagnose („Verbindung abgelehnt") und
 * wird durchgereicht — dort hilft der Wortlaut mehr als eine Umschreibung.
 */
function bookErrorText(error: string, t: TFunc): string {
  if (error.includes("explorer:auth")) return t("an.explorerAuth");
  if (error.includes("explorer:rate")) return t("an.explorerRate");
  return error;
}

/**
 * Welcher Reiter beim ersten Mal offen steht.
 *
 * ChessDB und nicht Meisterpartien · als einzige der vier Quellen braucht sie
 * weder Plus noch einen Lichess-Token und antwortet deshalb jedem sofort. Wer
 * die Analyse zum ersten Mal öffnet, bekam sonst dort, wo eine Auskunft stehen
 * sollte, die Aufforderung, erst einen Token anzulegen. Die Reiter stehen
 * daneben und sagen, was es sonst noch gibt; ein Klick genügt, und ab dann
 * merkt sich das Gerät die Wahl.
 */
function readBookSource(): BookTab {
  try {
    const stored = localStorage.getItem(BOOK_SOURCE_KEY);
    if (stored === "masters" || stored === "lichess" || stored === "own" || stored === "engine") {
      return stored;
    }
  } catch {
    /* Storage nicht verfügbar */
  }
  return "engine";
}

/**
 * Vorschau für die gesperrte Karte.
 *
 * Gesperrt wird nichts abgefragt · eine Netzanfrage für eine Funktion, die
 * nicht freigeschaltet ist, wäre verschwendet. Die Sperre legt ohnehin eine
 * Unschärfe darüber, gezeigt werden muss also nur die Form.
 */
const BOOK_PREVIEW: BookResult = {
  source: "masters",
  status: "ok",
  white: 1_240_113,
  draws: 812_004,
  black: 998_211,
  moves: [
    { uci: "e2e4", san: "e4", white: 620_000, draws: 400_000, black: 500_000, average_rating: 2412 },
    { uci: "d2d4", san: "d4", white: 300_000, draws: 260_000, black: 240_000, average_rating: 2388 },
    { uci: "g1f3", san: "Nf3", white: 140_000, draws: 90_000, black: 120_000, average_rating: 2401 },
    { uci: "c2c4", san: "c4", white: 96_000, draws: 62_000, black: 78_000, average_rating: 2396 },
  ],
  top_games: [],
  opening: null,
  cached: true,
};

/**
 * Was das Eröffnungsbuch gerade zu sagen hat.
 *
 * Laden, Fehler, Sperre, leerer Bestand, Auskunft · diese Kette ist die
 * eigentliche Arbeit der Karte, und sie ist in beiden Modi dieselbe. Sie
 * steht deshalb einmal da und wird zweimal gesetzt: als Karte in der
 * gewöhnlichen Fassung, als Rubrik im Blatt. Gerechnet wird sie nie zweimal ·
 * das ist die Regel des Modus (siehe docs/design.md).
 */
type BookView =
  /** Ein Satz statt einer Tabelle · warum hier gerade nichts steht. */
  | { kind: "note"; text: string }
  /** ChessDB · Bewertungen einer Engine, keine Häufigkeiten. */
  | { kind: "engine"; moves: ChessDbMove[]; cached: boolean }
  /** Häufigkeiten · gesperrt steht hier die Vorschau. */
  | { kind: "stats"; data: BookResult; locked: PlusFeature | null };

export default function Analysis({
  targetGameId,
  targetPly = null,
  shared = null,
  line = null,
  onPlay,
  onNewGame,
}: {
  targetGameId: number | null;
  /** Halbzug, an dem die Partie aufgeschlagen wird · ohne ihn am Ende. */
  targetPly?: number | null;
  /** Stellung aus einem geteilten Link · sie eröffnet das freie Brett. */
  shared?: SharePayload | null;
  /** Eine Zugfolge ab einer Stellung · etwa die Partie gegen die Engine. */
  line?: { fen: string; sans: string[]; chess960: boolean } | null;
  /**
   * Gegen die Engine weiterspielen, was auf dem Brett steht · Ausgangsstellung
   * und die Züge bis zur gezeigten Stellung, damit die Mitschrift weiterläuft.
   */
  onPlay?: (fen: string, chess960: boolean, sans?: string[]) => void;
  /** Leeres Brett · eine neue Partie mit den Einstellungen der Spielseite. */
  onNewGame?: () => void;
}) {
  const backend = useBackendInfo();
  const { locale, t } = useI18n();
  const storeCapture = isStoreCapture();
  const desktop = backend.mode === "desktop";
  // Telefonbreite · einige Teile der Seite stellen sich darauf um.
  const mobile = useMobileShell();
  const diagramMode = useDiagramMode();
  // Zwei Spalten (1100–1659 px): Die dritte Spalte fehlt, und was in ihr
  // stünde · Engine, Bilanz, Phasen · fiel in eine Reihe unter dem Brett. Auf
  // 1440×900 hieß das: Engine-Zeilen und Phasen-Genauigkeit erst nach dem
  // Scrollen. Engine und Phasen stehen dort deshalb neben dem Brett.
  const zweispaltig = useMediaQuery("(min-width: 1100px) and (max-width: 1659.98px)") && !mobile;
  // Analysebudget: die Zeit, die vor einer Partie verbracht wird. Bisher zählte
  // nur ein im Kalender abgehakter Termin · eine Engine, die im Hintergrund
  // 1.000 Partien rechnet, hat nie ein Partie-Review ersetzt, aber wer eine
  // Stunde lang durch seine Fehler blättert, hat sie auch nicht angesammelt.
  useTrainingSession("analysis", desktop);
  const batchGate = usePlusGate("background_analysis");

  const [games, setGames] = useState<GameSummary[]>([]);
  const [game, setGame] = useState<GameRecord | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [scratchSans, setScratchSans] = useState<string[]>([]);
  const [scratchSelected, setScratchSelected] = useState<string | null>(null);
  /**
   * Die Nebenvariante auf dem Brett · Abzweig, Züge und der Zug, um den es
   * dabei geht.
   *
   * `anker` steht nur dort, wo die Variante aus einer Empfehlung kommt: Die
   * Fortsetzung nach einem Fehler zweigt *hinter* dem Fehler ab, und ohne den
   * Anker wanderten die Zeilen beim ersten Klick zum nächsten Halbzug weiter —
   * genau weg von dem Zug, den man gerade verstehen will.
   */
  const [variation, setVariation] = useState<
    { basePly: number; sans: string[]; anker?: number } | null
  >(null);
  const [rows, setRows] = useState<MoveEvalRow[] | null>(null);
  /**
   * Wie weit die Partie im Buch lief · aus Referenzdatenbank und Explorer-
   * Zwischenspeicher, nie aus dem Netz (src-tauri/src/book.rs). `null` heißt:
   * keine Quelle weiß etwas, und die Zugliste bleibt bei der Faustregel.
   */
  const [buch, setBuch] = useState<BookLine | null>(null);
  const [ply, setPly] = useState(0);
  /**
   * Die Übersicht vor der Partie · offen, bis man in die Züge geht.
   *
   * Sie steht beim Öffnen einer Partie und klappt mit dem ersten Schritt in
   * die Partie ein (`goToPly`), denn dann liest man Züge und keine Bilanz
   * mehr. Wiederholen lässt sie sich über die Leiste darunter.
   */
  const [uebersichtOffen, setUebersichtOffen] = useState(true);
  /** Der laufende Durchgang · Index in `momentListe`, `null` heißt: keiner. */
  const [momentIndex, setMomentIndex] = useState<number | null>(null);
  /**
   * Der laufende „Nochmal"-Versuch · siehe lib/nochmal.ts.
   *
   * `basis` ist die Bewertung der Stellung vor dem Zug. Sie kommt aus der
   * gespeicherten Analyse und wird von der laufenden Engine überschrieben,
   * sobald diese sich zu derselben Stellung geäußert hat: Gegen die eigene
   * Zahl gemessen ist die Auskunft über den Versuch eine Auskunft über den
   * Zug und nicht über die Suchtiefe.
   */
  const [retry, setRetry] = useState<{
    ply: number;
    versuche: number;
    /** Der letzte Versuch als UCI · leer, solange keiner gespielt ist. */
    gespielt: string;
    basis: number | null;
    urteil: Rueckmeldung | null;
    geloest: boolean;
    /** Beim Trainer verbucht · genau einmal je Versuch. */
    gemeldet: boolean;
    /** Die Lösung steht offen · dann ist der Versuch vorbei. */
    aufgedeckt: boolean;
    /** Die Aufgabe im Trainer ist damit abgehakt · nur dann steht es da. */
    imTrainer: boolean;
  } | null>(null);
  const [liveEval, setLiveEval] = useState<{ cp: number | null; mate: number | null } | null>(null);
  const [liveBestUci, setLiveBestUci] = useState<string | null>(null);
  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Eine Meldung, die nur Bescheid gibt („Analyse abgeschlossen"), geht von
  // selbst wieder · sie stand sonst bis zum nächsten Lauf über dem Brett.
  // Fehler bleiben, bis man sie wegklickt.
  const [fluechtig, setFluechtig] = useState<string | null>(null);
  useEffect(() => {
    if (!notice || notice !== fluechtig) return;
    const timer = setTimeout(() => setNotice((current) => (current === notice ? null : current)), 6000);
    return () => clearTimeout(timer);
  }, [notice, fluechtig]);
  const [posSearch, setPosSearch] = useState<PositionSearch | null>(null);
  /**
   * ChessDB · `null`, solange die Einstellungen nicht gelesen sind.
   *
   * Zwei Dinge hängen daran und wollen den Zwischenstand verschieden gedeutet
   * haben: Der Reiter steht schon da (er ist ab Werk an, und auf ihm landet
   * `readBookSource` beim ersten Öffnen), gefragt wird aber noch nicht. Ein
   * `false` als Startwert nähme den Reiter für einen Moment weg, ein `true`
   * schickte eine Anfrage ins Netz für jemanden, der ChessDB abgeschaltet hat.
   */
  const [chessdbOn, setChessdbOn] = useState<boolean | null>(null);
  /**
   * Anmerkungen nur zu eigenen Zügen · die Wahl aus den Einstellungen.
   *
   * Sie hält nichts zurück, was gerechnet wurde: Bilanz, Genauigkeit und die
   * Kurve zählen weiter beide Seiten. Zurückgehalten wird das Lesbare — Urteil
   * am Zug, Marke auf dem Brett und die Anmerkung darunter.
   */
  const [nurEigene, setNurEigene] = useState(false);
  const [playerProfile, setPlayerProfile] = useState({ cc: "", li: "", display: "" });
  const [book, setBook] = useState<ChessDbResult | null>(null);
  // „Wird geladen" und nicht „keine Auskunft": Bis die Einstellungen gelesen
  // sind, steht noch keine Anfrage · das ist ein Warten und kein Ergebnis.
  const [bookState, setBookState] = useState<"idle" | "loading" | "error">("loading");
  // Eröffnungsbuch · welche Quelle zuletzt gewählt war, merkt sich das Gerät.
  // Das ist eine Ansichtssache und gehört deshalb nicht in die Einstellungen.
  const [bookSource, setBookSource] = useState<BookTab>(readBookSource);
  // Vorbelegt wie die Voreinstellung selbst · sonst stünde für den Moment bis
  // zum Laden der Einstellungen „abgeschaltet" in der Karte.
  const [explorerOn, setExplorerOn] = useState(true);
  const [explorerFilters, setExplorerFilters] = useState({ ratings: "", speeds: "" });
  const [stats, setStats] = useState<BookResult | null>(null);
  const [statsState, setStatsState] = useState<"idle" | "loading" | "error">("idle");
  const [statsError, setStatsError] = useState<string | null>(null);
  const [refGames, setRefGames] = useState(0);
  const explorerGate = usePlusGate("opening_explorer");
  const refdbGate = usePlusGate("reference_database");
  const [noteDraft, setNoteDraft] = useState("");
  const [noteSaved, setNoteSaved] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [sharing, setSharing] = useState<ShareSubject | null>(null);
  /**
   * Brett von Hand gedreht.
   *
   * Ab Werk zeigt das Brett die eigene Seite (bzw. die Seite, die ein geteilter
   * Link mitbringt) · das ist fast immer die richtige. „Fast" ist der Grund
   * für diesen Schalter: Wer die Stellung des Gegners nachrechnet, dreht sie
   * einmal um und will danach weiterblättern, ohne die Drehung zu verlieren.
   * Eine andere Partie hebt sie wieder auf: Dort gilt wieder die eigene Seite.
   */
  const [flipped, setFlipped] = useState(false);
  /** Brett allein · siehe components/FocusBoard.tsx. */
  const [focused, setFocused] = useState(false);
  /** Stellungseditor offen · siehe components/PositionEditor.tsx. */
  const [editing, setEditing] = useState(false);
  /**
   * Ausgangsstellung des freien Bretts · normalerweise die Grundstellung, nach
   * einem geteilten Link die Stellung aus dem Link.
   */
  const [opened, setOpened] = useState<SharePayload | null>(null);

  const selectedRef = useRef<number | null>(null);
  selectedRef.current = selectedId;

  /**
   * Wo die Partie aufgeschlagen werden soll, sobald ihre Züge da sind · aus dem
   * Absprung (`targetPly`) oder aus dem letzten Besuch. Danach ist der Merker
   * verbraucht, ein späterer Partiewechsel beginnt wieder am Ende.
   */
  const pendingPlyRef = useRef<LastGame | null>(null);
  /** Erst nach der ersten Auswahl wird gemerkt · sonst löschte der leere Start den Merker. */
  const restoredRef = useRef(false);

  const reloadGames = useCallback(() => {
    return listGameSummaries().then((gs) => {
      setGames(gs.filter((g) => g.has_moves));
      return gs;
    });
  }, []);

  // Partien laden und Auswahl initialisieren.
  useEffect(() => {
    if (!desktop) return;
    // Ohne Ziel kommt die zuletzt offene Partie zurück · außer ein Link oder
    // eine Zugfolge bringt ihre eigene Stellung mit.
    const last = targetGameId == null && !shared && !line ? readLastGame() : null;
    const wanted = targetGameId ?? last?.gameId ?? null;
    reloadGames().then((gs) => {
      const withMoves = gs.filter((g) => g.has_moves);
      const pick = wanted != null ? withMoves.find((g) => g.id === wanted) : null;
      if (pick && wanted != null) {
        const ply = targetGameId != null ? targetPly : last?.ply;
        pendingPlyRef.current = ply != null ? { gameId: wanted, ply } : null;
      }
      // Ein Link oder eine Zugfolge hat das freie Brett schon belegt.
      if (pick || (!shared && !line)) setSelectedId(pick?.id ?? null);
      restoredRef.current = true;
    });
    // `shared` und `line` haben eigene Effekte · hier zählt nur das Ziel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktop, targetGameId, targetPly, reloadGames]);

  // Eine andere Partie fängt wieder aus der eigenen Sicht an · die Drehung
  // gehört zu der Stellung, für die man sie gemacht hat.
  useEffect(() => {
    setFlipped(false);
  }, [selectedId]);

  // Eine geteilte Stellung ersetzt die Auswahl: Sie gehört an das freie Brett,
  // nicht in eine importierte Partie.
  useEffect(() => {
    if (!shared) return;
    setOpened(shared);
    setSelectedId(null);
    setFlipped(false);
    setScratchSans([]);
    setScratchSelected(null);
    setVariation(null);
    setPly(0);
    setLiveEval(null);
    setLiveBestUci(null);
    setNotice(shared.title?.trim() || t("sh.opened"));
  }, [shared, t]);

  // Eine Zugfolge ab einer Stellung · aufs freie Brett, am Ende stehend.
  useEffect(() => {
    if (!line) return;
    setOpened({ kind: "analysis", fen: line.fen, orientation: "white" });
    setSelectedId(null);
    setFlipped(false);
    setScratchSans(line.sans);
    setScratchSelected(null);
    setVariation(null);
    setPly(line.sans.length);
    setLiveEval(null);
    setLiveBestUci(null);
    setNotice(null);
  }, [line]);

  // Analyse-Events.
  useEffect(() => {
    if (!desktop) return;
    const cleanups: (() => void)[] = [];
    let disposed = false;
    const reg = (p: Promise<() => void>) =>
      p.then((u) => (disposed ? u() : cleanups.push(u)));
    reg(
      onAnalysisProgress((p) => {
        setRunning(true);
        setProgress(p);
      })
    );
    reg(
      onAnalysisGameDone((p) => {
        if (p.game_id === selectedRef.current) {
          gameAnalysis(p.game_id).then(setRows).catch(() => {});
        }
      })
    );
    reg(
      onAnalysisDone((p) => {
        setRunning(false);
        setProgress(null);
        const reloaded = reloadGames();
        if (!p.error && !p.canceled && p.analyzed > 0) {
          void reloaded
            .then((allGames) =>
              maybeRequestPlayReview(backend.info, {
                kind: "analysis-complete",
                totalAnalyzedGames: allGames.filter((game) => game.analyzed).length,
              })
            )
            .catch(() => {});
        }
        const text = p.error
          ? t("an.aborted", { e: p.error })
          : p.canceled
            ? t("an.stopped", { n: p.analyzed })
            : t("an.finished", { n: p.analyzed });
        setNotice(text);
        setFluechtig(p.error ? null : text);
      })
    );
    return () => {
      disposed = true;
      cleanups.forEach((u) => u());
    };
  }, [backend.info, desktop, reloadGames, t]);

  // ChessDB-Einstellung einmalig lesen.
  useEffect(() => {
    if (!desktop) return;
    getSettings()
      .then((s) => {
        setChessdbOn(s.chessdb_enabled);
        setNurEigene(s.annotate_own_only === true);
        setExplorerOn(s.explorer_enabled !== false);
        setExplorerFilters({
          ratings: s.explorer_ratings ?? "",
          speeds: s.explorer_speeds ?? "",
        });
        setPlayerProfile({ cc: s.cc_user ?? "", li: s.li_user ?? "", display: s.display_name ?? "" });
      })
      .catch(() => {});
  }, [desktop]);

  useEffect(() => {
    if (!desktop || selectedId == null) {
      setGame(null);
      return;
    }
    setGame(null);
    let current = true;
    getGame(selectedId)
      .then((record) => { if (current) setGame(record); })
      .catch(() => { if (current) setGame(null); });
    return () => { current = false; };
  }, [desktop, selectedId]);

  const scratch = desktop && selectedId == null;
  /**
   * Zwischen der Auswahl einer Partie und ihrem Datensatz liegt ein
   * Moment ohne Inhalt. Er gehört weder dem freien Brett noch der Demo:
   * Die Demo ist die Schaufensterpartie des Webs, und auf dem Desktop
   * hat sie nichts zu suchen · sie stünde für den Bruchteil einer
   * Sekunde als fremde Partie unter dem Kopf der eigenen.
   */
  const loadingGame = desktop && selectedId != null && game == null;

  // Wer eine Partie auswählt, verlässt die geteilte Stellung · sonst bliebe
  // ihre Ausgangsstellung unter der Partie liegen.
  useEffect(() => {
    if (selectedId != null) setOpened(null);
  }, [selectedId]);

  // Gespeicherte Analyse der gewählten Partie laden.
  useEffect(() => {
    if (!desktop || selectedId == null) return;
    setRows(null);
    gameAnalysis(selectedId).then(setRows).catch(() => setRows([]));
  }, [desktop, selectedId]);

  // Zug-Sicht: Demo im Web, echte Partie auf dem Desktop.
  const live = desktop && game != null;

  // Buchtiefe der gewählten Partie · lokal und schnell; schlägt sie fehl,
  // bleibt es bei der Faustregel, und niemand muss davon erfahren.
  const buchZuege = live ? game.moves : "";
  useEffect(() => {
    setBuch(null);
    if (!buchZuege) return;
    let aktuell = true;
    bookLine(buchZuege)
      .then((line) => {
        if (aktuell) setBuch(line);
      })
      .catch(() => {});
    return () => {
      aktuell = false;
    };
  }, [buchZuege]);
  /**
   * Bekommt dieser Halbzug seine Anmerkung zu sehen?
   *
   * Ohne die Einstellung „nur zu eigenen Zügen" bekommt jeder eine · das ist
   * die Werkseinstellung und der Grund, warum die Frage überhaupt eine
   * Funktion und keine Konstante ist. Mit ihr bleibt es bei den Zügen, die
   * man selbst gespielt hat: Halbzüge zählen ab eins, ungerade zieht Weiß.
   *
   * Am freien Brett und in der Web-Vorschau gibt es keine eigene Seite (es
   * gibt keinen Gegner) · dort gilt die Einstellung nicht, sonst verschwänden
   * die Anmerkungen der Schaufensterpartie zur Hälfte.
   *
   * Gerechnet wird davon nichts anders: Bilanz, Genauigkeit, ACPL und die
   * Kurve lesen weiterhin `viewMoves` und nicht diese Frage. Eine Auswertung,
   * die nur die halbe Partie zählte, wäre falsch und nicht knapp.
   */
  const zeigtUrteil = (ply: number) =>
    !nurEigene || !live || !game.color || (ply % 2 === 1) === (game.color === "white");
  const sans = useMemo(
    () => live
      ? game.moves.split(" ").filter(Boolean)
      : scratch
        ? scratchSans
        : loadingGame
          ? NO_MOVES
          : featuredGame.moves.map((m) => m.san),
    [live, game, scratch, scratchSans, loadingGame]
  );
  const viewMoves: ViewMove[] = useMemo(() => {
    if (!desktop) {
      const byNag: Record<string, MoveJudgment> = { "?!": "inaccuracy", "?": "mistake", "??": "blunder" };
      return featuredGame.moves.map((m) => ({
        san: m.san,
        evalCp: m.eval,
        mateIn: null,
        nag: m.nag,
        judgment: m.nag ? byNag[m.nag] : undefined,
      }));
    }
    return rowsToViewMoves(sans, live ? rows ?? [] : [], live ? buch : null);
  }, [desktop, live, sans, rows, buch]);

  const analyzedRows = live ? (rows?.length ?? 0) > 0 : !loadingGame;

  /**
   * Die Halte des Durchgangs · siehe lib/durchgang.ts.
   *
   * Ohne eigene Seite (freies Brett, Schaufensterpartie) zählen alle Züge;
   * sonst nur die eigenen — es ist der Durchgang durch die eigene Partie und
   * nicht durch die des Gegners.
   */
  const meineFarbe: "white" | "black" | null =
    live && game.color ? (game.color === "black" ? "black" : "white") : null;
  const momentListe = useMemo(() => momente(viewMoves, meineFarbe), [viewMoves, meineFarbe]);

  // Notizen und Tags der gewählten Partie in die Eingaben übernehmen.
  useEffect(() => {
    setNoteDraft(game?.note ?? "");
    setNoteSaved(false);
    setNotesError(null);
  }, [game?.id, game?.note]);

  /** Aktualisiert die Partie lokal, damit Liste und Panel sofort stimmen. */
  const patchGame = (patch: Partial<GameRecord>) => {
    setGame((current) => current ? { ...current, ...patch } : current);
    setGames((current) => current.map((g) =>
      g.id === selectedId
        ? { ...g, ...patch, has_note: patch.note == null ? g.has_note : Boolean(patch.note.trim()) }
        : g
    ));
  };

  const saveNote = async () => {
    if (!game?.id) return;
    setNotesError(null);
    try {
      await setGameNote(game.id, noteDraft);
      patchGame({ note: noteDraft });
      setNoteSaved(true);
      setTimeout(() => setNoteSaved(false), 1500);
    } catch (e) {
      setNotesError(String(e));
    }
  };

  const saveTags = async (next: string[]) => {
    if (!game?.id) return;
    setNotesError(null);
    try {
      patchGame({ tags: await setGameTags(game.id, next) });
    } catch (e) {
      setNotesError(String(e));
    }
  };

  // Beim Partiewechsel ans Ende springen · oder an den Halbzug, an dem die
  // Partie aufgeschlagen werden soll.
  useEffect(() => {
    const pending = pendingPlyRef.current;
    const aufschlagen = pending != null && live && pending.gameId === selectedId && sans.length > 0;
    if (aufschlagen) pendingPlyRef.current = null;
    const ziel = aufschlagen ? Math.max(0, Math.min(sans.length, pending.ply)) : sans.length;
    setPly(ziel);
    setLiveEval(null);
    setLiveBestUci(null);
    setScratchSelected(null);
    setVariation(null);
    // Ein Durchgang gehört zu einer Partie · in der nächsten wäre „Moment 3
    // von 5" eine Zählung durch fremde Halbzüge.
    setMomentIndex(null);
    setRetry(null);
    setUebersichtOffen(ziel === sans.length);
    // `live` folgt `sans.length` · eigens nachgefragt wird er nicht.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, sans.length]);

  // Partie und Halbzug für den nächsten Besuch merken.
  useEffect(() => {
    if (!desktop || !restoredRef.current) return;
    if (selectedId == null) writeLastGame(null);
    else if (live && game.id === selectedId && pendingPlyRef.current == null) {
      writeLastGame({ gameId: selectedId, ply: variation?.basePly ?? ply });
    }
  }, [desktop, selectedId, live, game, ply, variation]);

  /**
   * Die Ausgangsstellung des Bretts · beim freien Brett die geteilte oder
   * eingegebene Stellung, bei einer Chess960-Partie ihre Aufstellung. Ohne sie
   * ließen sich die Züge einer 960-Partie gar nicht nachspielen.
   */
  const openedFen = opened?.fen ?? (live && game?.start_fen ? game.start_fen : undefined);
  /**
   * Die Züge bis zur gezeigten Stellung · in einer Variante deren Ast, sonst
   * die Partie bis zum aktuellen Halbzug. Sie tragen beides: das Brett und die
   * Notation, die ein geteilter Link mitnimmt.
   */
  const shownSans = useMemo(
    () => variation
      ? [...sans.slice(0, variation.basePly), ...variation.sans]
      : sans.slice(0, ply),
    [sans, ply, variation]
  );
  /**
   * Stellung und der Zug, der zu ihr führte · in einem Durchgang nachgespielt,
   * weil das Brett beides zugleich zeigt.
   */
  const position = useMemo(
    () => replaySans(shownSans, undefined, openedFen),
    [shownSans, openedFen]
  );
  /**
   * Halbzüge vor dem ersten eigenen Zug · am freien Brett hinter einem
   * geteilten Link fängt die Zählung nicht bei eins an, sondern dort, wo die
   * geteilte Stellung steht.
   */
  const moveOffset = openedFen ? plyOffset(openedFen) : 0;
  const fen = position.fen;
  /**
   * Der markierte Zug. In der Ausgangsstellung einer geteilten Stellung gibt
   * es keinen nachgespielten Zug · dort kommt er aus dem Link, denn auch dann
   * soll zu sehen sein, woher die Stellung kommt.
   */
  const boardLastMove = useMemo(
    () => position.moves[position.moves.length - 1] ?? opened?.lastMove ?? null,
    [position, opened]
  );

  /**
   * Partieende · nur an der Schlussstellung der Partie selbst. Wer
   * zurückblättert oder in einer Variante steht, sieht eine Stellung, die so
   * nie das Ende war; dort wäre der Hinweis schlicht falsch.
   *
   * Bei importierten Partien schlägt der gespeicherte Grund die Ableitung: nur
   * er kennt Aufgabe und Zeitüberschreitung. Am freien Brett und in der
   * Web-Vorschau bleibt, was in der Stellung steht.
   */
  const boardEndState = useMemo(() => {
    if (variation || ply !== sans.length || sans.length === 0) return null;
    if (live && game) {
      return gameEnd({
        fen,
        termination: game.termination,
        result: game.result,
        color: game.color,
      });
    }
    return endForPosition(fen);
  }, [variation, ply, sans.length, live, game, fen]);
  const boardEnd = useBoardEndView(boardEndState);

  const playBoardMove = (from: string, to: string, promotion = "q"): boolean => {
    if (!scratch && !live) return false;
    try {
      // Über die eigene Regelschicht statt chess.js · sie spielt dieselben Züge
      // und dazu die Chess960-Rochade (König auf den eigenen Turm).
      const chess = new VariantChess(fen, { chess960: needsChess960(fen) });
      const move = chess.move({ from, to, promotion });
      if (!move) return false;
      if (scratch) {
        const next = [...scratchSans.slice(0, ply), move.san];
        setScratchSans(next);
        setPly(next.length);
      } else {
        setVariation((current) => current
          ? { ...current, sans: [...current.sans, move.san] }
          : { basePly: ply, sans: [move.san] });
        // Ein Versuch zählt nur aus der Stellung vor dem Fehler selbst · wer
        // in der eigenen Variante weiterzieht, spielt nach, er versucht nicht.
        if (retry && !retry.geloest && !retry.aufgedeckt && !variation && ply === retry.ply - 1) {
          const gespielt = `${move.from}${move.to}${move.promotion ?? ""}`;
          if (retry.versuche >= 1 && !retry.gemeldet) meldeVersuch(retry.ply, false);
          const urteil = beurteileVersuch({
            gespielt,
            beste: viewMoves[retry.ply - 1]?.bestUci,
            basis: retry.basis,
            nachher: null,
            weiss: retry.ply % 2 === 1,
          });
          setRetry((r) => r && {
            ...r,
            versuche: r.versuche + 1,
            gespielt,
            urteil,
            geloest: geloest(urteil),
          });
        }
      }
      setScratchSelected(null);
      setLiveEval(null);
      setLiveBestUci(null);
      return true;
    } catch {
      return false;
    }
  };

  const onBoardSquareClick = (square: string) => {
    if (!scratch && !live) return;
    const chess = new VariantChess(fen, { chess960: needsChess960(fen) });
    const piece = chess.get(square as Parameters<typeof chess.get>[0]);
    if (scratchSelected && scratchSelected !== square) {
      const moved = playBoardMove(scratchSelected, square);
      setScratchSelected(moved || !piece || piece.color !== chess.turn() ? null : square);
    } else if (piece && piece.color === chess.turn()) {
      setScratchSelected(scratchSelected === square ? null : square);
    }
  };

  /**
   * Tastatur-Navigation · dieselben Tasten wie auf den großen Schachseiten:
   * Pfeile blättern Halbzüge, Pos1/Ende springen an die Ränder, „f" dreht das
   * Brett.
   *
   * Der Wächter oben ist kein Detail: Die Analyse hat ein Notizfeld, ein
   * Tag-Eingabefeld und die Partieauswahl. Ohne ihn sprang beim Schreiben
   * einer Notiz mit jedem Pfeil zusätzlich das Brett · der Cursor wanderte im
   * Text, und die Stellung darunter wechselte gleich mit.
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.isContentEditable
        || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "")
      ) {
        return;
      }
      const jump = (next: (p: number) => number) => {
        e.preventDefault();
        setVariation(null);
        setPly((p) => Math.max(0, Math.min(sans.length, next(p))));
      };
      if (e.key === "ArrowLeft") jump((p) => p - 1);
      else if (e.key === "ArrowRight") jump((p) => p + 1);
      else if (e.key === "Home") jump(() => 0);
      else if (e.key === "End") jump(() => sans.length);
      else if (e.key === "f" || e.key === "F") setFlipped((value) => !value);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sans.length]);

  // Positionssuche (entprellt).
  useEffect(() => {
    if (!desktop) return;
    const timer = setTimeout(() => {
      searchPosition(fen).then(setPosSearch).catch(() => setPosSearch(null));
    }, 350);
    return () => clearTimeout(timer);
  }, [desktop, fen]);

  // Gewählte Quelle merken · nächste Sitzung beginnt, wo diese aufgehört hat.
  useEffect(() => {
    try {
      localStorage.setItem(BOOK_SOURCE_KEY, bookSource);
    } catch {
      /* Storage nicht verfügbar */
    }
  }, [bookSource]);

  // Ohne ChessDB gibt es den Engine-Reiter nicht · dann steht die Karte auf
  // der Quelle, die sie ohne ihn hätte.
  useEffect(() => {
    if (chessdbOn === false && bookSource === "engine") setBookSource("masters");
  }, [chessdbOn, bookSource]);

  // Bestand der Referenzdatenbank · entscheidet, ob der Reiter „Meine
  // Datenbank" etwas zu zeigen hat oder erst auf den Import verweist.
  useEffect(() => {
    if (!desktop) return;
    refdbStatus()
      .then((status) => setRefGames(status.games))
      .catch(() => setRefGames(0));
  }, [desktop]);

  /**
   * Häufigkeiten zur aktuellen Stellung · Meister, Online oder eigene
   * Datenbank.
   *
   * Entprellt wie die Stellungssuche: Wer durch eine Partie blättert, erzeugt
   * sonst pro Halbzug eine Anfrage. Gesperrt (kein Plus) wird gar nicht erst
   * gefragt · die Karte zeigt dann die Vorschau.
   */
  useEffect(() => {
    if (!desktop || bookSource === "engine") return;
    const gate = bookSource === "own" ? refdbGate : explorerGate;
    if (!gate.unlocked) return;
    if (bookSource !== "own" && !explorerOn) return;
    setStatsState("loading");
    let stale = false;
    const timer = setTimeout(() => {
      const request =
        bookSource === "own"
          ? refdbQuery(fen)
          : explorerQuery(fen, bookSource, explorerFilters.ratings, explorerFilters.speeds);
      request
        .then((result) => {
          if (stale) return;
          setStats(result);
          setStatsError(null);
          setStatsState("idle");
        })
        .catch((error) => {
          if (stale) return;
          setStats(null);
          setStatsError(bookErrorText(String(error), t));
          setStatsState("error");
        });
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [
    desktop,
    fen,
    bookSource,
    explorerOn,
    explorerFilters.ratings,
    explorerFilters.speeds,
    explorerGate.unlocked,
    refdbGate.unlocked,
  ]);

  // ChessDB-Eröffnungsbuch (entprellt, cache-gestützt im Backend).
  useEffect(() => {
    if (!desktop || chessdbOn !== true) return;
    setBookState("loading");
    let stale = false;
    const timer = setTimeout(() => {
      chessdbQuery(fen)
        .then((r) => {
          if (!stale) {
            setBook(r);
            setBookState("idle");
          }
        })
        .catch(() => {
          if (!stale) {
            setBook(null);
            setBookState("error");
          }
        });
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [desktop, chessdbOn, fen]);

  // Eval an der aktuellen Stellung: live von der Engine, sonst gespeichert.
  const storedPly = variation?.basePly ?? ply;
  const storedEval = storedPly === 0 ? 20 : evalNum(viewMoves[storedPly - 1]?.evalCp ?? null, viewMoves[storedPly - 1]?.mateIn ?? null);
  const shownEval = liveEval ? evalNum(liveEval.cp, liveEval.mate) : storedEval;
  const whitePct = winProb(shownEval);
  const currentMove = !variation && ply > 0 ? viewMoves[ply - 1] : null;
  /**
   * Die Zeilen der Auto-Analyse nach Halbzug.
   *
   * Gebraucht wird nicht nur die Zeile zum Zug, sondern auch die danach: Ihre
   * Hauptvariante ist die Fortsetzung *nach* dem gespielten Zug und damit die
   * Herkunft der Zahl, die die Anmerkung nennt (docs/EXPLANATIONS.md).
   */
  const rowsByPly = useMemo(
    () => new Map((rows ?? []).map((row) => [row.ply, row])),
    [rows]
  );
  /**
   * Der Kasten unter der Zugliste · derselbe Wortlaut wie im Diagramm-Modus.
   *
   * Die Aufteilung stammt von dort und ist die Antwort auf zwei verschiedene
   * Fragen: Ein bemängelter Zug bekommt die **Anmerkung** (Urteil, Motiv,
   * Preis, bessere Fortsetzung — `kommentiereZug`), jeder andere den Satz
   * **aus der Analyse** (`erklaereZug` samt seiner Begründung). Bis 1.4 stand
   * hier in beiden Fällen die Anmerkung, und ein gutgeheißener Zug las sich
   * deshalb je nach Modus verschieden: „Bester Zug. Rxe2 trifft die
   * Hauptvariante. Die Engine rechnet weiter mit …" gegen „Rxe2 trifft die
   * Hauptvariante." Zwei Fassungen desselben Satzes sind keine zwei Modi,
   * sondern ein Fehler.
   */
  const currentComment = useMemo(() => {
    if (!currentMove) return null;
    if (scratch || variation) return null;
    if (!zeigtUrteil(ply)) return null;
    if (!live) return featuredGame.moves[ply - 1]?.comment ?? null;
    if (istBemaengelt(currentMove.judgment)) {
      return commentFor(
        t,
        locale,
        sans.slice(0, ply - 1),
        currentMove,
        ply,
        `${game?.id}:${ply}`,
        rowsByPly.get(ply),
        rowsByPly.get(ply + 1),
        // Die Linien stehen als anklickbare Zeile darunter · zweimal dieselbe
        // Notation, einmal zum Lesen und einmal zum Anfassen, wäre eine zu viel.
        true
      );
    }
    const row = rowsByPly.get(ply);
    if (!row) return null;
    // Nur für diesen einen Halbzug nachgespielt · das Blatt rechnet die ganze
    // Partie durch, weil es alle Sätze zugleich zeigt. Hier steht einer.
    const davor = stellungVor(sans, ply - 1);
    const satz = erklaereZug(row, {
      t,
      locale,
      seed: `${game?.id}:${ply}`,
      folge: fortsetzung(sans.slice(0, ply - 1), currentMove.san, rowsByPly.get(ply + 1)?.pv),
      // Was der Zug getan hat · der Satz für die siebzig Züge, zu denen die
      // Analyse weder ein Motiv noch ein Urteil hat (siehe lib/zugfakten.ts).
      fakten: davor ? zugfakten(davor, currentMove.san, sans[ply - 2]) : null,
    });
    const grund = begruendeZug(row, { t, locale });
    return [satz, grund].filter(Boolean).join(" ") || null;
  }, [scratch, variation, live, currentMove, ply, sans, viewMoves, t, locale, game?.id, game?.color, nurEigene, rowsByPly]);

  /**
   * Der Halbzug, um den es gerade geht.
   *
   * In einer Variante ist das nicht der Halbzug auf dem Brett, sondern der,
   * von dem sie abzweigt: Wer die Empfehlung anspielt, steht danach in ihr
   * drin — und soll die Zeile, aus der er kommt, weiter vor sich haben, um
   * den nächsten Zug anzutippen. Ohne diesen Anker verschwände sie beim
   * ersten Klick.
   */
  const ankerPly = variation ? (variation.anker ?? variation.basePly + 1) : ply;
  /** Der Zug an diesem Anker · in der Partie, nicht in der Variante. */
  const ankerMove = ankerPly > 0 ? viewMoves[ankerPly - 1] : null;

  /**
   * Die Varianten zum aufgeschlagenen Zug · zum Anklicken statt zum Lesen.
   *
   * Zwei, und beide stehen ohnehin schon in der Datenbank: die Hauptvariante
   * *vor* dem Zug — das ist die Empfehlung — und die *nach* ihm, also das,
   * was der Gegner mit einem Fehler anfängt (docs/EXPLANATIONS.md). Gekürzt
   * auf dieselben fünf Halbzüge, die auch die Anmerkung zeigt.
   *
   * Die Fortsetzung nur zu einem bemängelten Zug: Nach einem guten Zug ist
   * sie die Partie selbst, und die steht nebenan in der Zugliste.
   */
  const varianten = useMemo((): Variante[] => {
    if (!live || scratch) return [];
    const san = sans[ankerPly - 1];
    if (!san || !zeigtUrteil(ankerPly)) return [];
    const row = rowsByPly.get(ankerPly);
    const out: Variante[] = [];
    const davor = (row?.pv ?? []).slice(0, LINIE);
    if (davor.length >= 2) {
      out.push({
        basePly: ankerPly - 1,
        sans: davor,
        label: t(davor[0] === san ? "an.lineMain" : "an.lineBetter"),
      });
    }
    const danach = (rowsByPly.get(ankerPly + 1)?.pv ?? []).slice(0, LINIE);
    if (danach.length >= 2 && istBemaengelt(row?.judgment ?? "")) {
      out.push({ basePly: ankerPly, sans: danach, label: t("an.lineReply") });
    }
    return out;
  }, [live, scratch, sans, ankerPly, rowsByPly, t, game?.color, nurEigene]);

  /** Eine Empfehlung bis zu ihrem n-ten Halbzug aufs Brett legen. */
  const spieleVariante = (variante: Variante, halbzuege: number) => {
    // Das Brett klingt nur, wenn ein Zug dazukommt. Eine Empfehlung ersetzt
    // aber oft den Partiezug (6.Bc4 statt 6.Bf4), oder der Klick springt
    // mehrere Züge weit · dann bleibt das Brett stumm, und der Klang des
    // angeklickten Zuges kommt von hier.
    const ziel = [...sans.slice(0, variante.basePly), ...variante.sans.slice(0, halbzuege)];
    const nachher = replaySans(ziel, undefined, openedFen).fen;
    if (nachher !== fen && soundsForTransition(fen, nachher).length === 0) {
      const vorher = replaySans(ziel.slice(0, -1), undefined, openedFen).fen;
      soundsForTransition(vorher, nachher).forEach((kind) => playBoardSound(kind));
    }
    setVariation({
      basePly: variante.basePly,
      sans: variante.sans.slice(0, halbzuege),
      anker: ankerPly,
    });
    setScratchSelected(null);
    setLiveEval(null);
    setLiveBestUci(null);
  };

  /**
   * Die Zeilen, fertig gesetzt · beide Fassungen bekommen dieselben.
   *
   * Gebaut hier und nicht im Blatt: Was eine Variante ist und wie sie aufs
   * Brett kommt, weiß diese Seite; wie sie aussieht, entscheidet der Satz.
   * Dieselbe Regel, nach der das Blatt auch den Motor hereingereicht bekommt.
   */
  const variantenZeilen = (blatt: boolean) =>
    varianten.length === 0 ? null : (
      <>
        {varianten.map((variante) => (
          <VariationLine
            key={`${variante.basePly}:${variante.label}`}
            variante={variante}
            aktiv={aktiveZuege(variante, variation)}
            onPlay={(halbzuege) => spieleVariante(variante, halbzuege)}
            blatt={blatt}
          />
        ))}
      </>
    );

  /**
   * Die Anmerkung zu einem beliebigen Zug · dieselbe Regel wie für den
   * laufenden. Im Buchsatz stehen sie alle, nicht nur die des Halbzugs, auf
   * dem man gerade steht.
   */
  const blattKommentar = (index: number): string | null => {
    const move = viewMoves[index];
    if (!move) return null;
    // Im Web steht die Demo-Partie; auf dem freien Brett steht nichts. Die
    // Anmerkungen der Demo gehören zu deren Zügen und nicht zu den eigenen —
    // ohne diese Unterscheidung hätte das freie Brett fremde Urteile über
    // selbst gespielte Züge geschrieben.
    if (!desktop) return featuredGame.moves[index]?.comment ?? null;
    if (!live) return null;
    if (!zeigtUrteil(index + 1)) return null;
    if (!move.judgment) return null;
    if (!istBemaengelt(move.judgment)) return null;
    return commentFor(
      t,
      locale,
      sans.slice(0, index),
      move,
      index + 1,
      `${game?.id}:${index + 1}`,
      rowsByPly.get(index + 1),
      rowsByPly.get(index + 2),
      // Nur die Anmerkung zu dem Zug, auf dem der Leser steht, gibt ihre
      // Notation an die Zeile darunter ab · die vier anderen im Satz haben
      // keine Zeile daneben und behalten sie deshalb im Wortlaut.
      index === ply - 1
    );
  };

  /**
   * Was die Analyse zu jedem Zug gefunden hat · Satz, Begründung, Preis.
   *
   * Dieselbe Satzmaschine wie auf dem Blatt des Dashboards, siehe
   * docs/EXPLANATIONS.md: Rust erkennt die Motive, `lib/erklaerung.ts` macht
   * Sätze daraus, und zwar in der Sprache, die gerade eingestellt ist. Der
   * Same hängt an Partie und Halbzug — derselbe Zug liest sich in jeder
   * Sitzung gleich, zwei Züge nebeneinander lesen sich verschieden.
   *
   * Nur im Diagramm-Modus: Die gewöhnliche Fassung zeigt die Sätze nicht, und
   * eine Partie mit 80 Halbzügen soll sie dann auch nicht bauen.
   */
  const blattAnalysen = useMemo(() => {
    if (!diagramMode) return NO_ANALYSEN;
    // Web-Vorschau · die Demo-Partie bringt die Daten selbst mit, und auch sie
    // gehen durch die Satzmaschine statt als fertiger Text im Datensatz zu
    // stehen.
    if (!desktop) {
      return featuredGame.moves.map((move, index) => {
        if (!move.motif) return {};
        const zeile = {
          ply: index + 1,
          san: move.san,
          judgment: move.nag === "??" ? "blunder" : "inaccuracy",
          motif: move.motif,
          motif_detail: move.motifDetail,
          loss_cp: move.lossCp,
        };
        return {
          erklaerung: erklaereZug(zeile, { t, locale, seed: `demo:${index + 1}` }),
          grund: begruendeZug(zeile, { t, locale }),
          gewicht: move.lossCp ?? null,
        };
      });
    }
    if (!live || !rows || rows.length === 0) return NO_ANALYSEN;
    // Die Partie wird *einmal* nachgespielt, nicht je Zug von vorn: Was jede
    // Zeile braucht, ist die Stellung vor ihrem Halbzug, und die entsteht
    // beim Durchgehen ohnehin. Von vorn wären es bei achtzig Halbzügen
    // dreitausendzweihundert Züge statt achtzig.
    const stellungen: string[] = [];
    const brett = new Chess();
    for (const san of sans) {
      stellungen.push(brett.fen());
      try {
        brett.move(san);
      } catch {
        // Ab hier ist die Partie nicht mehr nachzuspielen · die restlichen
        // Zeilen bekommen dann keinen Kostensatz, aber weiterhin ihr Motiv.
        break;
      }
    }
    return sans.map((san, index) => {
      const row = rowsByPly.get(index + 1);
      if (!row || !zeigtUrteil(index + 1)) return {};
      const davor = stellungen[index];
      return {
        erklaerung: erklaereZug(row, {
          t,
          locale,
          seed: `${game.id}:${row.ply}`,
          folge: davor ? fortsetzung([], san, rowsByPly.get(index + 2)?.pv, davor) : null,
          fakten: davor ? zugfakten(davor, san, sans[index - 1]) : null,
        }),
        grund: begruendeZug(row, { t, locale }),
        gewicht: row.loss_cp ?? null,
      };
    });
    // `nurEigene` und die eigene Farbe hängen mit drin: Beide entscheiden über
    // `zeigtUrteil`, und ohne sie behielte eine einmal gebaute Liste ihre Sätze
    // auch dann, wenn die Einstellung dazwischen umgestellt wurde.
  }, [diagramMode, desktop, live, game?.id, game?.color, nurEigene, rows, rowsByPly, sans, t, locale]);

  const evalSeries = viewMoves
    .map((m, i) => ({ ply: i + 1, eval: Math.max(-600, Math.min(600, evalNum(m.evalCp, m.mateIn))) / 100 }))
    .filter((_, i) => !live || (rows ?? []).length > i);

  // Phasengrenzen und aktuelle Position für die Bewertungskurve.
  const phaseMarkers = useMemo(() => {
    const { middlegame, endgame } = phaseStarts(sans);
    const marks: { phase: Phase; ply: number }[] = [{ phase: "opening", ply: 1 }];
    if (middlegame != null) marks.push({ phase: "middlegame", ply: middlegame });
    if (endgame != null) marks.push({ phase: "endgame", ply: endgame });
    return marks;
  }, [sans]);
  const currentPly = variation?.basePly ?? ply;

  /**
   * Die Informator-Zeichen der gezeigten Stellung · in beiden Fassungen.
   *
   * Gerechnet hat sie der Analyselauf (src-tauri/src/informator.rs): Die
   * Zeile des nächsten Halbzugs trägt die Stellung davor, die Partie selbst
   * die Schlussstellung. Eine Variante hat keine Analyse und damit keine
   * Zeichen · ein △ aus der Partie auf einem Brett, das woanders steht, wäre
   * eine falsche Anmerkung.
   */
  const alleStellungsZeichen = useMemo((): InformatorZeichen[] => {
    if (variation || scratch || loadingGame) return [];
    if (live) {
      if (ply === sans.length) return leseZeichen(game.end_signs);
      return rows?.find((row) => row.ply === ply + 1)?.signs ?? [];
    }
    if (desktop) return [];
    if (ply === sans.length) return featuredGame.endSigns;
    return featuredGame.signs[ply] ?? [];
  }, [variation, scratch, loadingGame, live, ply, sans.length, game, rows, desktop]);

  // ── Uhren ────────────────────────────────────────────────────────────────
  // Nur echte Partien bringen Zeitdaten mit; fehlen sie, entfällt die Anzeige
  // komplett statt Nullen zu zeigen.
  const clockValues = useMemo(
    () => (live ? parseClocks(game.clocks ?? "") : []),
    [live, game]
  );
  const timeControl = useMemo(
    () => (live ? parseTimeControl(game.time_control ?? "") : null),
    [live, game]
  );
  const clockPly = variation?.basePly ?? ply;
  const clockView = useMemo(
    () => clocksAtPly(clockValues, clockPly, timeControl),
    [clockValues, clockPly, timeControl]
  );
  const hasClocks = clockValues.length > 0;
  // Wer an der gezeigten Stellung am Zug ist · Weiß nach geraden Halbzügen.
  const whiteToMove = clockPly % 2 === 0;
  const spentBy = (white: boolean) =>
    hasClocks && clockView.spent != null && whiteToMove !== white ? clockView.spent : null;

  const summary = useMemo(() => {
    const counts: Record<MoveJudgment, number> = {
      book: 0,
      brilliant: 0,
      great: 0,
      best: 0,
      excellent: 0,
      good: 0,
      miss: 0,
      inaccuracy: 0,
      mistake: 0,
      blunder: 0,
    };
    viewMoves.forEach((m, i) => {
      const mine = !live || !game ? true : (game.color === "white") === (i % 2 === 0);
      if (m.judgment && mine) counts[m.judgment]++;
    });
    return { ...counts, acpl: acpl(viewMoves) };
  }, [viewMoves, live, game]);

  const derivedAccuracies = useMemo(
    () => game && rows?.length ? accuraciesFromMoveEvals(rows, game.color) : null,
    [game, rows]
  );

  const unanalyzed = games.filter((g) => !g.analyzed && !g.analysis_excluded);

  /**
   * In der Partienliste weiterblättern.
   *
   * Der Ablauf, den man an einem Abend am häufigsten wiederholt, ist „Partie
   * ansehen · nächste Partie ansehen". Über die Auswahlliste sind das drei
   * Griffe (aufklappen, suchen, treffen); hier ist es einer, und er steht
   * direkt neben der Liste, aus der er blättert.
   */
  const gameIndex = selectedId == null ? -1 : games.findIndex((g) => g.id === selectedId);
  const stepGame = (delta: number) => {
    const next = gameIndex < 0 ? games[0] : games[gameIndex + delta];
    if (next?.id != null) setSelectedId(next.id);
  };
  const canStepGame = (delta: number) =>
    gameIndex < 0 ? games.length > 0 && delta > 0 : games[gameIndex + delta]?.id != null;
  // Ein geteilter Link bringt die Blickrichtung mit · so sieht der Empfänger
  // dieselbe Seite wie der Absender.
  const baseOrientation = opened
    ? opened.orientation
    : live && game.color === "black"
      ? "black"
      : "white";
  const orientation: "white" | "black" = flipped
    ? baseOrientation === "white"
      ? "black"
      : "white"
    : baseOrientation;
  const ownPlayerName = live
    ? game.my_name?.trim()
      || (game.source === "chess.com" ? playerProfile.cc : game.source === "lichess" ? playerProfile.li : "")
      || playerProfile.display
      || t("an.me")
    : t("an.me");
  const demoPlayer = (label: string) => {
    const match = label.match(/^(.*?)\s*\((\d+)\)$/);
    return { name: match?.[1] ?? label, elo: match ? Number(match[2]) : 0 };
  };
  const captureWhite = "Alex (1462)";
  const captureBlack = locale === "de" ? "Springerfreund (1448)" : "KnightFriend (1448)";
  const whitePlayer = live
    ? { name: game.color === "white" ? ownPlayerName : game.opponent, elo: game.color === "white" ? game.my_elo : game.opp_elo }
    : scratch || loadingGame ? { name: t("common.white"), elo: 0 } : demoPlayer(storeCapture ? captureWhite : featuredGame.white);
  const blackPlayer = live
    ? { name: game.color === "black" ? ownPlayerName : game.opponent, elo: game.color === "black" ? game.my_elo : game.opp_elo }
    : scratch || loadingGame ? { name: t("common.black"), elo: 0 } : demoPlayer(storeCapture ? captureBlack : featuredGame.black);
  const topPlayer = orientation === "white" ? blackPlayer : whitePlayer;
  const bottomPlayer = orientation === "white" ? whitePlayer : blackPlayer;
  // Geschlagene Figuren zur gezeigten Stellung · jede Seite bekommt, was sie
  // selbst geschlagen hat, und der Führende zusätzlich seinen Vorsprung.
  const captured = capturedFromFen(fen);
  const topIsWhite = orientation !== "white";
  const accuracyCells = live ? [
    {
      key: "overall",
      label: t("an.overallAccuracy"),
      mine: game.accuracy ?? derivedAccuracies?.mine.overall ?? null,
      opponent: game.opponent_accuracy ?? derivedAccuracies?.opponent.overall ?? null,
    },
    {
      key: "opening",
      label: t("ins.phase.opening"),
      mine: game.accuracy_opening ?? derivedAccuracies?.mine.opening ?? null,
      opponent: game.opponent_accuracy_opening ?? derivedAccuracies?.opponent.opening ?? null,
    },
    {
      key: "middlegame",
      label: t("ins.phase.middlegame"),
      mine: game.accuracy_middlegame ?? derivedAccuracies?.mine.middlegame ?? null,
      opponent: game.opponent_accuracy_middlegame ?? derivedAccuracies?.opponent.middlegame ?? null,
    },
    {
      key: "endgame",
      label: t("ins.phase.endgame"),
      mine: game.accuracy_endgame ?? derivedAccuracies?.mine.endgame ?? null,
      opponent: game.opponent_accuracy_endgame ?? derivedAccuracies?.opponent.endgame ?? null,
    },
  ] : [];
  // Die Marke auf dem Brett gehört zum Urteil und folgt derselben Frage wie
  // das Kürzel in der Liste · sonst stünde am gegnerischen Zug kein „??" mehr,
  // aber weiterhin ein rotes Feld darüber.
  const currentQuality = zeigtUrteil(ply) ? currentMove?.judgment : undefined;
  const currentTarget = currentMove?.playedUci?.slice(2, 4);
  // Das Urteil über den Zug, der hierher führte, folgt derselben Regel wie
  // die Marke: Wo die Seite es nicht zeigt (nur eigene Züge), steht es auch
  // nicht im Schlüssel. Wo die Marke am Brett steht, bleibt das Feld frei.
  const stellungsZeichen = zeigtUrteil(ply)
    ? alleStellungsZeichen
    : alleStellungsZeichen.filter((zeichen) => zeichen.kind !== "nag");
  const brettZeichenListe =
    currentQuality && currentTarget
      ? stellungsZeichen.filter((zeichen) => zeichen.kind !== "nag")
      : stellungsZeichen;
  const nextMove = !variation ? viewMoves[ply] : null;
  const nextBestUci = liveBestUci || nextMove?.bestUci || "";
  const previewArrows: [string, string, string?][] = nextMove
    ? [
        ...(nextBestUci ? [[nextBestUci.slice(0, 2), nextBestUci.slice(2, 4), "rgba(34,192,138,0.78)"] as [string, string, string]] : []),
        ...(nextMove.playedUci && nextMove.playedUci.slice(0, 4) !== nextBestUci.slice(0, 4)
          ? [[nextMove.playedUci.slice(0, 2), nextMove.playedUci.slice(2, 4), "rgba(217,160,40,0.78)"] as [string, string, string]]
          : []),
      ]
    : nextBestUci ? [[nextBestUci.slice(0, 2), nextBestUci.slice(2, 4), "rgba(34,192,138,0.78)"]] : [];
  const liveArrows: [string, string, string?][] = liveBestUci
    ? [[liveBestUci.slice(0, 2), liveBestUci.slice(2, 4), "rgba(34,192,138,0.78)"]]
    : [];
  /**
   * Eine Stellung der Partie anspringen · aus dem Zugtext, den Tasten unter
   * dem Brett oder der Bewertungskurve.
   *
   * Der einzige Weg zu einem Halbzug; `setPly` allein bliebe hinter einer
   * offenen Variante stehen und zeigte ein Brett, das nicht zum angeklickten
   * Zug gehört.
   */
  const goToPly = (next: number) => {
    setVariation(null);
    setScratchSelected(null);
    setLiveEval(null);
    setLiveBestUci(null);
    setPly(Math.max(0, Math.min(sans.length, next)));
    setUebersichtOffen(false);
  };

  /**
   * Der Durchgang durch die Partie · von Moment zu Moment.
   *
   * Gesprungen wird über `goToPly`, also denselben Weg wie ein Klick in die
   * Zugliste: Die Erklärung unter der Liste gehört ohnehin zum gezeigten
   * Halbzug und steht damit ohne Zutun da. Dazu der Ton des Durchgangs — der
   * Brettklang bleibt beim Springen über mehrere Züge aus (siehe
   * `soundsForTransition`), und an dieser Stelle soll ohnehin der Halt zu
   * hören sein und nicht die Figur.
   */
  const geheZuMoment = (index: number) => {
    const moment = momentListe[index];
    if (!moment) return;
    setMomentIndex(index);
    goToPly(moment.ply);
    // Der Glanz setzt ein, wenn das Blatt aufliegt.
    soundsForMoment(moment.judgment).forEach((kind, index) => playBoardSound(kind, index * 0.2));
  };

  /**
   * Den Versuch beim Aufgabentrainer verbuchen · einmal, wie dort.
   *
   * Der Trainer zählt nur den ersten Versuch (`solvedFirstTry` in
   * pages/Puzzles.tsx), und dieselbe Regel gilt hier: Wer beim ersten Zug
   * trifft, hat die Aufgabe gelöst und bekommt sie nicht noch einmal
   * vorgelegt; wer daneben liegt, hat sie verfehlt, auch wenn der zweite Zug
   * sitzt. Gibt es zu dem Halbzug keine Aufgabe, lehnt das Backend ab, und es
   * bleibt beim Versuch auf dem Brett.
   */
  const meldeVersuch = (retryPly: number, solved: boolean) => {
    if (!live || game.id == null) return;
    setRetry((r) => (r ? { ...r, gemeldet: true } : r));
    recordAttempt(aufgabenKennung(game.id, retryPly), solved)
      .then(() => {
        if (solved) setRetry((r) => (r && r.ply === retryPly ? { ...r, imTrainer: true } : r));
      })
      .catch(() => {});
  };

  /** „Nochmal" · zurück vor den eigenen Fehler, ohne Lösung auf dem Brett. */
  const starteNochmal = (retryPly: number) => {
    setMomentIndex(null);
    goToPly(retryPly - 1);
    const davor = retryPly >= 2 ? viewMoves[retryPly - 2] : null;
    setRetry({
      ply: retryPly,
      versuche: 0,
      gespielt: "",
      basis: davor ? (davor.evalCp == null && davor.mateIn == null ? null : evalNum(davor.evalCp, davor.mateIn)) : 20,
      urteil: null,
      geloest: false,
      gemeldet: false,
      aufgedeckt: false,
      imTrainer: false,
    });
  };

  /** Den nächsten Versuch vorbereiten · die Stellung vor dem Fehler. */
  const nochEinmal = () => {
    if (!retry) return;
    goToPly(retry.ply - 1);
    setRetry({ ...retry, urteil: null, gespielt: "" });
  };

  /** Aufgeben · die Lösung zeigen und den Versuch als verfehlt verbuchen. */
  const deckeAuf = () => {
    if (!retry) return;
    if (retry.versuche >= 1 && !retry.gemeldet) meldeVersuch(retry.ply, false);
    goToPly(retry.ply - 1);
    setRetry((r) => (r ? { ...r, aufgedeckt: true } : r));
  };

  const beendeNochmal = () => {
    if (retry && retry.versuche >= 1 && !retry.gemeldet) meldeVersuch(retry.ply, false);
    setRetry(null);
  };

  // Solange die Stellung vor dem Fehler steht, ist die Engine-Bewertung die
  // Grundlinie · dieselbe Engine, die gleich den Versuch bewertet.
  const retryWartet = !!retry && !variation && !retry.gespielt && ply === retry.ply - 1;
  const liveZahl = engineZahl(liveEval);
  useEffect(() => {
    if (!retryWartet || liveZahl == null) return;
    setRetry((r) => (r && !r.gespielt && r.basis !== liveZahl ? { ...r, basis: liveZahl } : r));
  }, [retryWartet, liveZahl]);

  // Nach einem fremden Zug sagt die Engine, was er kostet · und schärft das
  // Urteil nach, solange sie tiefer rechnet und der Versuch nicht gelöst ist.
  const retryRechnet =
    !!retry && !!variation && !!retry.gespielt && !retry.geloest && !retry.aufgedeckt
    && retry.urteil?.art !== "gefunden";
  useEffect(() => {
    if (!retryRechnet || liveZahl == null) return;
    setRetry((r) => {
      if (!r || !r.gespielt || r.geloest) return r;
      const urteil = beurteileVersuch({
        gespielt: r.gespielt,
        beste: viewMoves[r.ply - 1]?.bestUci,
        basis: r.basis,
        nachher: liveZahl,
        weiss: r.ply % 2 === 1,
      });
      const alt = r.urteil;
      if (alt && alt.art === urteil.art && ("kosten" in alt ? alt.kosten : -1) === ("kosten" in urteil ? urteil.kosten : -1)) {
        return r;
      }
      return { ...r, urteil, geloest: geloest(urteil) };
    });
  }, [retryRechnet, liveZahl, viewMoves]);

  // Gelöst · beim ersten Versuch zählt das auch im Aufgabentrainer.
  useEffect(() => {
    if (!retry || !retry.geloest || retry.gemeldet) return;
    meldeVersuch(retry.ply, retry.versuche === 1);
    playBoardSound("glanz");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retry?.geloest, retry?.gemeldet]);

  /** Der Versuch ist offen · die Lösung darf nirgends auf dem Brett stehen. */
  const retryVerdeckt = !!retry && !retry.geloest && !retry.aufgedeckt;
  /**
   * Was von dieser Stellung nach draußen geht.
   *
   * Bewusst ohne Spielernamen: Geteilt wird eine Stellung, nicht die Partie
   * zweier Leute, die davon nichts wissen.
   */
  const openShare = () => {
    const best = nextBestUci;
    setSharing({
      kind: "analysis",
      fen,
      orientation,
      // Derselbe Zug, den auch das Brett hervorhebt · beim Empfänger soll die
      // Stellung so ankommen, wie sie hier steht.
      lastMove: boardLastMove,
      line: best ? [{ from: best.slice(0, 2), to: best.slice(2, 4) }] : [],
      // Wie die Stellung zustande kam · eine Analyse ohne ihre Züge ist nur ein
      // Diagramm. Kam die Stellung selbst aus einem Link, führt dessen Zeile
      // die eigenen Züge an.
      history: shareHistory(shownSans, moveOffset, opened?.history),
      eval: liveEval ?? (currentMove
        ? { cp: currentMove.evalCp ?? null, mate: currentMove.mateIn ?? null }
        : null),
    });
  };

  /**
   * Direktsprung zur Originalpartie, wie im Dashboard und im Partien-Tab.
   * Fehlt die gespeicherte URL (ältere Importe, PGN-Import), führt der Link
   * ersatzweise ins Partiearchiv des eigenen Kontos. Ohne konfigurierten
   * Kontonamen entfällt der Link ganz · eine Archiv-URL ohne Benutzernamen
   * wäre ein Link ins Leere. Manuell erfasste Partien haben kein Original.
   */
  const originUrl = useMemo(() => {
    if (!live || game.source === "manual") return null;
    if (game.url) return game.url;
    const handle = (game.source === "chess.com" ? playerProfile.cc : playerProfile.li).trim();
    if (!handle) return null;
    return game.source === "chess.com"
      ? `https://www.chess.com/games/archive/${encodeURIComponent(handle)}`
      : `https://lichess.org/@/${encodeURIComponent(handle)}/all`;
  }, [live, game, playerProfile.cc, playerProfile.li]);

  // Die Bedenkzeit-Vorgabe steht neben der Zeitklasse, sobald sie bekannt ist ·
  // "Blitz · 3+2" sagt mehr als "Blitz".
  const tcSuffix = live ? timeControlLabel(game.time_control ?? "", t) : null;
  // Die Kopfzeile einer geladenen Partie in ihren Teilen · auf dem Desktop zu
  // einer Zeile verkettet, mobil auf zwei Ebenen verteilt (siehe unten).
  const gamePlayers = live
    ? `${game.color === "white" ? ownPlayerName : game.opponent} vs. ${game.color === "white" ? game.opponent : ownPlayerName}`
    : null;
  const gameMeta = live
    ? [
        `${tcLabel(game.time_class, locale)}${tcSuffix ? ` ${tcSuffix}` : ""}`,
        game.opening || game.eco || "—",
        formatDay(gameDateKey(game)),
      ]
    : [];
  const headerSub = live
    ? [gamePlayers, ...gameMeta].join(" · ")
    : loadingGame
      ? ""
      : scratch
      ? t("an.freeBoardHint")
      : storeCapture
        ? `${captureWhite} vs. ${captureBlack} · Rapid · 1–0`
        : `${featuredGame.white} vs. ${featuredGame.black} · ${featuredGame.event} · ${featuredGame.result}`;

  /**
   * Die Bestandteile der Brettspalte · einmal beschrieben, zweimal gerendert:
   * hier in der Seite und im Fokus-Brett. Nur die Kennung des Bretts
   * unterscheidet sich, weil react-chessboard seine Instanzen daran auseinander
   * hält · alles andere ist derselbe Zustand und dieselbe Bedienung.
   *
   * Die Einrückung rechnet mit dem Bewertungsbalken: `--board-gutter` minus
   * dem Rand, um den das Brett nach außen tritt. So steht der Spielername in
   * beiden Umgebungen genau über der linken Brettkante.
   */
  const playerLine = (top: boolean) => {
    // Wer in dieser Zeile steht · oben spielt die Seite, die *nicht* unten
    // spielt. Uhr, geschlagene Figuren und Vorteil hängen alle daran.
    const white = top ? topIsWhite : !topIsWhite;
    return (
      <div
        className={`flex min-h-[26px] items-start justify-between gap-3 pl-[calc(var(--board-gutter)-var(--board-bleed))] text-[12.5px] ${
          top ? "mb-2" : "mt-2"
        }`}
      >
        <div className="min-w-0">
          <div className="truncate font-semibold text-ink2">
            {(top ? topPlayer : bottomPlayer).name}
            {(top ? topPlayer : bottomPlayer).elo > 0
              ? ` (${(top ? topPlayer : bottomPlayer).elo})`
              : ""}
          </div>
          <CapturedPieces
            pieces={white ? captured.white : captured.black}
            color={white ? "black" : "white"}
            advantage={white ? captured.diff : -captured.diff}
          />
        </div>
        {/* Rechts die Informator-Zeichen ohne Feld, wie im Blatt: an jeder
            Seite die ihren, unter dem Brett die der ganzen Stellung. */}
        <div className="flex shrink-0 items-center gap-3">
          {stellungsZeichen.length > 0 && (
            <Suspense fallback={null}>
              <Randzeichen zeichen={stellungsZeichen} teil={white ? "weiss" : "schwarz"} />
              {!top && <Randzeichen zeichen={stellungsZeichen} teil="stellung" />}
            </Suspense>
          )}
          {hasClocks && (
            <ClockBadge
              centiseconds={white ? clockView.white : clockView.black}
              active={white === whiteToMove}
              spent={spentBy(white)}
              locale={locale}
            />
          )}
        </div>
      </div>
    );
  };

  /**
   * Die Leiste des Durchgangs · einmal gebaut, zweimal gesetzt.
   *
   * Ausgeschaltet ist sie eine Einladung, eingeschaltet die Zählung samt
   * Tasten. Beides steht am selben Platz, direkt über der Zugliste: Wo die
   * Partie als Text steht, gehört auch der Weg durch sie hin.
   *
   * Sie kommt als fertiges Stück in beide Fassungen (siehe `griffe`): Das
   * Blatt setzt sie mit `blatt-formular` neu und baut sie nicht ein zweites
   * Mal.
   */
  /**
   * Die Übersicht vor der Partie · Rating, Genauigkeit, Bilanz, ein Satz.
   *
   * Kein zweiter Datenweg: Genauigkeit und Gegner-Elo stehen schon in den
   * Karten daneben (`accuracyCells`, `playerLine`), die Bilanz ist `summary`,
   * der Satz kommt aus dem gespeicherten Fazit (`verdict.rs`). Hier wird nur
   * zusammengestellt, und das Partie-Rating ist eine Zeile Rechnung auf
   * diesen Zahlen (lib/partierating.ts, dort auch die Herleitung).
   */
  const uebersichtTeil = () => {
    if (!live || !analyzedRows) return null;
    const meine = accuracyCells[0]?.mine ?? null;
    const gegner = accuracyCells[0]?.opponent ?? null;
    const rating = partieRating(game.opp_elo, meine, gegner);
    const satz = fazitKernsatz(game.verdict, { t, locale });
    const reihe = (["brilliant", "great", "best", "excellent", "good", "book", "miss", "inaccuracy", "mistake", "blunder"] as MoveJudgment[])
      .filter((quality) => summary[quality] > 0);
    const prozent = (wert: number | null) => (wert == null ? "–" : `${de(wert, 1)} %`);
    return (
      <div className="border-b border-line px-3 py-3" data-testid="game-overview">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          {rating != null && (
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-wide text-ink3">{t("an.ovRatingLabel")}</div>
              <div className="text-[22px] font-semibold leading-tight tabular-nums">
                {t("an.ovRating", { rating: deInt(rating) })}
              </div>
              <div className="text-[11px] text-ink3">
                {t("an.ovRatingHow", { opp: deInt(game.opp_elo), gap: `${(meine ?? 0) - (gegner ?? 0) >= 0 ? "+" : "−"}${de(Math.abs((meine ?? 0) - (gegner ?? 0)), 1)}` })}
              </div>
            </div>
          )}
          <div className="flex gap-4 text-right">
            <div>
              <div className="text-[11px] uppercase tracking-wide text-ink3">{t("an.ovYou")}</div>
              <div className="text-[15px] font-semibold tabular-nums">{prozent(meine)}</div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wide text-ink3">{t("an.ovOpponent")}</div>
              <div className="text-[15px] font-semibold tabular-nums text-ink2">{prozent(gegner)}</div>
            </div>
          </div>
        </div>
        {reihe.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={t("an.myMoves")}>
            {reihe.map((quality) => (
              <li
                key={quality}
                title={judgmentLabel(t, quality)}
                className="flex items-center gap-1 rounded-md bg-panel2 px-1.5 py-0.5 text-[12px] font-semibold tabular-nums"
                style={{ color: JUDGMENT_COLOR[quality] }}
              >
                <span aria-hidden="true">{judgmentMark(quality, 12)}</span>
                <span className="sr-only">{judgmentLabel(t, quality)}</span>
                {summary[quality]}
              </li>
            ))}
          </ul>
        )}
        {satz && <p className="mt-3 text-[12.5px] leading-relaxed text-ink2">{satz}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {momentListe.length > 0 && (
            <Button onClick={() => geheZuMoment(0)} primary compact>
              <Play size={13} /> {t("an.ovStart")}
            </Button>
          )}
          <Button onClick={() => setUebersichtOffen(false)} compact>
            {t("an.ovToMoves")}
          </Button>
        </div>
      </div>
    );
  };

  const nochmalTeil = () => {
    if (!retry) {
      // Angeboten wird es am eigenen, bemängelten Zug · genau dort, wo man
      // die Anmerkung zu ihm gerade liest.
      if (!live || variation || !nochmalMoeglich(viewMoves[ply - 1], ply, meineFarbe)) return null;
      return (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2">
          <span className="min-w-0 text-[12px] text-ink3">{t("an.retryOffer")}</span>
          <Button onClick={() => starteNochmal(ply)} compact>
            <RotateCcw size={13} /> {t("an.retry")}
          </Button>
        </div>
      );
    }
    const ziel = viewMoves[retry.ply - 1];
    const loesung = (() => {
      const vorher = stellungVor(sans, retry.ply - 1);
      if (!vorher || !ziel?.bestUci) return "";
      try {
        return new Chess(vorher).move({
          from: ziel.bestUci.slice(0, 2),
          to: ziel.bestUci.slice(2, 4),
          promotion: ziel.bestUci.length > 4 ? ziel.bestUci[4] : undefined,
        }).san;
      } catch {
        return "";
      }
    })();
    const u = retry.urteil;
    const satz = retry.aufgedeckt
      ? t("an.retrySolution", { san: loesung })
      : !u
        ? t("an.retryPrompt")
        : u.art === "gefunden"
          ? t("an.retryFound")
          : u.art === "gleichwertig"
            ? t("an.retryEqual")
            : u.art === "teurer"
              ? t("an.retryCosts", { loss: de(u.kosten / 100, 1) })
              : t("an.retryPending");
    const farbe = retry.geloest
      ? "var(--color-win)"
      : u?.art === "teurer"
        ? "var(--color-warn)"
        : "var(--color-accent)";
    const vorbei = retry.geloest || retry.aufgedeckt;
    return (
      <div className="rounded-lg border-l-2 bg-panel2 px-3 py-2" style={{ borderColor: farbe }}>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[11.5px] font-semibold uppercase tracking-wide text-ink3">
            {t("an.retryTitle", { n: Math.ceil(retry.ply / 2) })}
          </span>
          {retry.versuche > 0 && (
            <span className="text-[11px] tabular-nums text-ink3">
              {t("an.retryAttempts", { n: retry.versuche })}
            </span>
          )}
        </div>
        <p className="mt-1 text-[13px] leading-relaxed" style={{ color: u || retry.aufgedeckt ? farbe : undefined }}>
          {satz}
        </p>
        {retry.imTrainer && (
          <p className="mt-0.5 text-[11.5px] text-ink3">{t("an.retryPuzzleDone")}</p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {!vorbei && retry.gespielt && (
            <Button onClick={nochEinmal} primary compact>
              <RotateCcw size={13} /> {t("an.retryAgain")}
            </Button>
          )}
          {!vorbei && (
            <Button onClick={deckeAuf} compact>
              {t("an.retryReveal")}
            </Button>
          )}
          <Button onClick={beendeNochmal} compact>
            {t("an.retryClose")}
          </Button>
        </div>
      </div>
    );
  };

  const durchgangLeiste = () => {
    const laufend = momentIndex != null && momentIndex < momentListe.length;
    const uebersicht = !laufend && !retry && uebersichtOffen ? uebersichtTeil() : null;
    if (uebersicht) return uebersicht;
    if (momentListe.length === 0) return null;
    if (!laufend) {
      return (
        <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-2">
          <span className="min-w-0 truncate text-[12px] text-ink3">
            {t("an.walkOffer", { n: momentListe.length })}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {live && analyzedRows && (
              <Button onClick={() => setUebersichtOffen(true)} compact>
                {t("an.ovShow")}
              </Button>
            )}
            <Button onClick={() => geheZuMoment(0)} compact>
              <Play size={13} /> {t("an.walkStart")}
            </Button>
          </span>
        </div>
      );
    }
    const moment = momentListe[momentIndex];
    const farbe = JUDGMENT_COLOR[moment.judgment];
    return (
      <div className="border-b border-line px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            <span
              className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold"
              style={{ color: farbe, background: "var(--color-panel2)" }}
            >
              {judgmentMark(moment.judgment, 11)}
            </span>
            {/* Die Leiste ist schmal · die Kategorie passt, der Satz dazu
                nur noch als Tooltip. */}
            <span
              className="min-w-0 truncate text-[12px] text-ink2"
              title={t(`an.walk.${moment.art}` as Key)}
            >
              {judgmentLabel(t, moment.judgment)}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1">
            <span className="mr-1 text-[11px] tabular-nums text-ink3">
              {t("an.walkStep", { n: momentIndex + 1, total: momentListe.length })}
            </span>
            <Button
              onClick={() => geheZuMoment(momentIndex - 1)}
              disabled={momentIndex === 0}
              title={t("an.walkPrev")}
              label={t("an.walkPrev")}
              compact
            >
              <ChevronLeft size={13} />
            </Button>
            {momentIndex + 1 < momentListe.length ? (
              <Button onClick={() => geheZuMoment(momentIndex + 1)} primary compact>
                {t("an.walkNext")} <ChevronRight size={13} />
              </Button>
            ) : (
              <Button onClick={() => setMomentIndex(null)} primary compact>
                {t("an.walkDone")}
              </Button>
            )}
            <Button
              onClick={() => setMomentIndex(null)}
              title={t("an.walkStop")}
              label={t("an.walkStop")}
              compact
            >
              <X size={13} />
            </Button>
          </span>
        </div>
      </div>
    );
  };

  /**
   * Die Schlagliste einer Brettseite im Satz des Blattes.
   *
   * Dieselbe Rechnung wie in `playerLine` und derselbe Baustein · das Blatt
   * setzt ihn nur eckig und mit den Ziffern des Formulars. Ein zweiter Weg,
   * geschlagene Figuren zu zählen, wäre der Anfang zweier Wahrheiten.
   */
  const blattGeschlagen = (top: boolean) => {
    const white = top ? topIsWhite : !topIsWhite;
    return (
      <CapturedPieces
        blatt
        pieces={white ? captured.white : captured.black}
        color={white ? "black" : "white"}
        advantage={white ? captured.diff : -captured.diff}
      />
    );
  };

  const boardRow = (boardId: string) => (
    <div className="board-bleed flex gap-3">
      <div className="flex w-5 shrink-0 flex-col self-stretch overflow-hidden rounded-md border border-line">
        {/* Weiß und Schwarz nehmen die Feldfarben des Bretts daneben · so
            bleibt der Balken in jedem Thema hell über dunkel.

            Der Balken dreht sich mit dem Brett: Wessen Seite unten spielt,
            dessen Anteil wächst hier von unten. Andernfalls zeigte er nach dem
            Drehen in die falsche Richtung. */}
        <div
          className={`w-full ${orientation === "white" ? "bg-board-dark" : "bg-board-light"}`}
          style={{
            height: `${orientation === "white" ? 100 - whitePct : whitePct}%`,
            transition: "height 0.3s",
          }}
        />
        <div
          className={`w-full ${orientation === "white" ? "bg-board-light" : "bg-board-dark"}`}
          style={{
            height: `${orientation === "white" ? whitePct : 100 - whitePct}%`,
            transition: "height 0.3s",
          }}
        />
      </div>
      <div className="min-w-0 flex-1">
        <Board
          boardId={boardId}
          fen={fen}
          width={BOARD_MAX}
          orientation={orientation}
          draggable={scratch || live}
          onPieceDrop={scratch || live ? playBoardMove : undefined}
          onSquareClick={scratch || live ? onBoardSquareClick : undefined}
          lastMove={boardLastMove}
          squareStyles={selectionStyles(fen, scratchSelected)}
          arrows={retryVerdeckt ? [] : variation || scratch ? liveArrows : previewArrows}
          badges={currentQuality && currentTarget ? [{
            // Der Schlüssel trägt den Halbzug · so geht der Marker auch dann
            // wieder auf, wenn man denselben Zug ein zweites Mal ansteuert.
            id: `${boardId}-${ply}-${currentTarget}`,
            square: currentTarget,
            label: judgmentMark(currentQuality),
            color: JUDGMENT_COLOR[currentQuality],
            title: judgmentLabel(t, currentQuality),
            glanz: currentQuality === "brilliant" || currentQuality === "great",
          }] : []}
          muted={!!variation}
          end={boardEnd}
          mouseDrag
          overlay={
            brettZeichenListe.length > 0 ? (
              <Suspense fallback={null}>
                <Zeichenebene
                  zeichen={brettZeichenListe}
                  fen={fen}
                  orientation={orientation}
                  marke={currentQuality ? currentTarget : undefined}
                />
              </Suspense>
            ) : null
          }
        />
      </div>
    </div>
  );

  const variationHint = variation ? (
    <div className="ml-[calc(var(--board-gutter)-var(--board-bleed))] mt-2 flex items-center justify-between rounded-lg border border-line2 bg-panel2 px-3 py-2 text-[12px]">
      <span className="text-ink2">
        {t("an.variationAt", { n: Math.floor(variation.basePly / 2) + 1 })}:{" "}
        <strong className="text-accent">{variation.sans.join(" ")}</strong>
      </span>
      <button
        onClick={() => goToPly(variation.basePly)}
        className="ml-3 text-ink3 transition-colors hover:text-ink"
      >
        {t("an.returnToGame")}
      </button>
    </div>
  ) : null;

  /** Die Reiter der Buchkarte · nur Quellen, die es hier gibt. */
  const bookTabs: { id: BookTab; label: string; locked: boolean }[] = [
    { id: "masters", label: t("an.bookMasters"), locked: !explorerGate.unlocked },
    { id: "lichess", label: t("an.bookLichess"), locked: !explorerGate.unlocked },
    { id: "own", label: t("an.bookOwn"), locked: !refdbGate.unlocked },
    ...(chessdbOn !== false
      ? [{ id: "engine" as BookTab, label: t("an.bookEngine"), locked: false }]
      : []),
  ];
  const bookLocked =
    bookSource === "own" ? !refdbGate.unlocked && !refdbGate.pending
    : bookSource === "engine" ? false
    : !explorerGate.unlocked && !explorerGate.pending;

  /** Die Auskunft der gewählten Quelle · siehe BookView oben. */
  const bookView: BookView = (() => {
    if (bookSource === "engine") {
      if (bookState === "loading" && !book) return { kind: "note", text: t("an.bookLoading") };
      if (bookState === "error") return { kind: "note", text: t("an.bookError") };
      if (book && book.status === "ok" && book.moves.length > 0) {
        return { kind: "engine", moves: book.moves.slice(0, 5), cached: book.cached };
      }
      return { kind: "note", text: t("an.bookUnknown") };
    }
    // Gesperrt wird nichts abgefragt · die Vorschau zeigt die Form, die Sperre
    // legt die Unschärfe darüber.
    if (bookLocked) {
      return {
        kind: "stats",
        data: BOOK_PREVIEW,
        locked: bookSource === "own" ? "reference_database" : "opening_explorer",
      };
    }
    if (bookSource === "own" && refGames === 0) return { kind: "note", text: t("an.refdbEmpty") };
    if (bookSource !== "own" && !explorerOn) return { kind: "note", text: t("an.explorerOff") };
    if (statsState === "loading" && !stats) return { kind: "note", text: t("an.bookLoading") };
    if (statsState === "error") return { kind: "note", text: statsError ?? t("an.bookError") };
    if (stats && stats.status === "ok" && stats.moves.length > 0) {
      return { kind: "stats", data: stats, locked: null };
    }
    return { kind: "note", text: t("an.bookUnknown") };
  })();

  /**
   * Eine Zeile je Zug: wie oft er gespielt wurde, wie es ausging, von wem.
   *
   * Der Balken ist die eigentliche Auskunft · drei Abschnitte in den Farben,
   * die die App überall für Sieg, Remis und Niederlage benutzt, aus Sicht von
   * Weiß gelesen. Die Zahl daneben sagt, auf wie vielen Partien er steht;
   * ohne sie sähe eine einzelne Partie aus wie eine Statistik.
   */
  const statsRows = (data: BookResult) => {
    const total = data.white + data.draws + data.black;
    const share = (value: number, of: number) => (of > 0 ? `${(value / of) * 100}%` : "0%");
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-2 text-[11.5px] text-ink3">
          <span className="shrink-0 tabular-nums" title={deInt(total)}>
            {t(total === 1 ? "an.bookGames.one" : "an.bookGames.many", { n: deShort(total) })}
          </span>
          {data.opening && <span className="min-w-0 truncate">{data.opening}</span>}
        </div>
        {data.moves.slice(0, 8).map((m) => {
          const games = m.white + m.draws + m.black;
          return (
            <button
              key={m.uci || m.san}
              onClick={() => playBookMove(m.san)}
              title={t("an.bookPlay", { san: m.san })}
              className="flex items-center gap-2 rounded-md px-1 py-1 text-left transition-colors hover:bg-panel2"
            >
              <span className="w-11 shrink-0 text-[12.5px] font-medium">{m.san}</span>
              <span className="flex h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-panel3">
                <span style={{ width: share(m.white, games), background: "var(--color-win)" }} />
                <span style={{ width: share(m.draws, games), background: "var(--color-draw)" }} />
                <span style={{ width: share(m.black, games), background: "var(--color-loss)" }} />
              </span>
              {/* Der Online-Bestand zählt in Milliarden · ausgeschrieben wäre
                  das eine Zahl, die über die Spalte daneben läuft. Gerundet
                  passt sie; genau steht sie im Tooltip. */}
              <span
                title={deInt(games)}
                className="w-[68px] shrink-0 truncate text-right text-[11.5px] tabular-nums text-ink2"
              >
                {deShort(games)}
              </span>
              <span className="w-9 shrink-0 truncate text-right text-[11px] tabular-nums text-ink3">
                {m.average_rating ?? "—"}
              </span>
            </button>
          );
        })}
        {/* Legende einmal, damit der Balken sich selbst erklärt. */}
        <div className="flex items-center gap-2.5 pt-0.5 text-[10.5px] text-ink3">
          {([
            ["var(--color-win)", t("common.white")],
            ["var(--color-draw)", t("common.draw")],
            ["var(--color-loss)", t("common.black")],
          ] as const).map(([color, label]) => (
            <span key={label} className="inline-flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: color }} />
              {label}
            </span>
          ))}
        </div>
        {data.top_games.length > 0 && (
          <div className="mt-1 border-t border-line pt-1.5">
            <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-ink3">
              {t("an.bookTopGames")}
            </div>
            <div className="flex flex-col gap-0.5">
              {data.top_games.slice(0, 4).map((g) => {
                const line = `${g.white}${g.white_elo ? ` ${g.white_elo}` : ""} – ${g.black}${
                  g.black_elo ? ` ${g.black_elo}` : ""
                }`;
                const score = g.winner === "white" ? "1–0" : g.winner === "black" ? "0–1" : "½–½";
                const meta = `${g.year ?? ""} ${score}`.trim();
                // Die eigene Datenbank hat die Partie im Haus · sie kommt aufs
                // Brett. Bei Lichess liegt sie dort und wird dort geöffnet.
                return data.source === "own" ? (
                  <button
                    key={g.id}
                    onClick={() => openRefGame(g.id)}
                    className="flex items-center justify-between gap-2 rounded-md px-1 py-0.5 text-left text-[11.5px] text-ink2 transition-colors hover:bg-panel2"
                  >
                    <span className="min-w-0 truncate">{line}</span>
                    <span className="shrink-0 tabular-nums text-ink3">{meta}</span>
                  </button>
                ) : (
                  <a
                    key={g.id}
                    href={`https://lichess.org/${g.id}`}
                    onClick={(event) => {
                      event.preventDefault();
                      openExternal(`https://lichess.org/${g.id}`);
                    }}
                    className="flex items-center justify-between gap-2 rounded-md px-1 py-0.5 text-[11.5px] text-ink2 transition-colors hover:bg-panel2"
                  >
                    <span className="min-w-0 truncate">{line}</span>
                    <span className="shrink-0 tabular-nums text-ink3">{meta}</span>
                  </a>
                );
              })}
            </div>
          </div>
        )}
        {data.cached && data.source !== "own" && (
          <div className="pt-1 text-[11px] text-ink3">{t("an.bookCached")}</div>
        )}
      </div>
    );
  };

  /**
   * Einen Zug aus dem Buch aufs Brett bringen.
   *
   * Das Buch nennt Züge in SAN; das Brett will Feld und Ziel. Der Umweg über
   * chess.js ist der kürzeste Weg dahin und scheitert still, wenn der Zug in
   * dieser Stellung nicht geht · dann war die Auskunft veraltet.
   */
  const playBookMove = (san: string) => {
    try {
      const chess = new VariantChess(fen, { chess960: needsChess960(fen) });
      const move = chess.move(san);
      if (!move) return;
      playBoardMove(move.from, move.castle ? (move.rookFrom ?? move.to) : move.to, move.promotion ?? "q");
    } catch {
      /* Zug passt nicht zur Stellung */
    }
  };

  /**
   * Eine Musterpartie der eigenen Referenzdatenbank aufs Brett legen.
   *
   * Sie kommt als freies Brett, nicht als eigene Partie: Fremdpartien haben in
   * der eigenen Datenbank nichts verloren (siehe src-tauri/src/refdb.rs), und
   * durchblättern lässt sich das freie Brett genauso.
   */
  const openRefGame = async (id: string) => {
    try {
      const game = await refdbGame(Number(id));
      setSelectedId(null);
      setOpened(null);
      setVariation(null);
      setScratchSans(game.moves.split(" ").filter(Boolean));
      setScratchSelected(null);
      setPly(0);
      setLiveEval(null);
      setLiveBestUci(null);
      const elo = (value: number) => (value > 0 ? ` (${value})` : "");
      setNotice(
        `${game.white}${elo(game.white_elo)} – ${game.black}${elo(game.black_elo)} · ${formatDay(game.played_at)} · ${game.result}`
      );
    } catch (error) {
      setNotice(String(error));
    }
  };

  const flip = () => setFlipped((value) => !value);
  const newBoard = () => {
    setOpened(null);
    setScratchSans([]);
    setPly(0);
    setScratchSelected(null);
    setLiveEval(null);
    setLiveBestUci(null);
  };

  /**
   * Eine aufgebaute oder eingefügte Stellung ans freie Brett · derselbe Weg
   * wie eine geteilte Stellung, nur ohne Link davor.
   */
  const openPosition = (fen: string) => {
    setEditing(false);
    setOpened({ kind: "analysis", fen, orientation: fen.split(" ")[1] === "b" ? "black" : "white" });
    setSelectedId(null);
    setFlipped(false);
    setScratchSans([]);
    setScratchSelected(null);
    setVariation(null);
    setPly(0);
    setLiveEval(null);
    setLiveBestUci(null);
    setNotice(null);
  };

  /**
   * Die Nebengriffe zum Brett · Brett drehen, teilen, Fokus und · am freien
   * Brett · von vorn anfangen.
   *
   * Sie stehen für sich, weil zwei Leisten sie tragen: die Leiste der
   * gewöhnlichen Fassung (`boardControls`) und die Tastenreihe des Blattes
   * (`griffe` in pages/blatt/AnalysisBlatt.tsx). Im Blatt fehlten sie ganz ·
   * dort kam man an das Drehen des Bretts und an das Teilen gar nicht mehr
   * heran, und das ist kein Layout mehr, sondern eine Fassung, die weniger
   * kann.
   *
   * Auf beiden Größen liegen sie in einem Blatt am Ende der Tastengruppe.
   * Das ist die Regel, nach der die App ihre Menüs baut (siehe `Menu` in
   * components/ui.tsx): Was beim Durchsehen einer Partie ständig gebraucht
   * wird · Blättern · bleibt als eigene Taste stehen; was einmal pro Partie
   * vorkommt, rückt ins Blatt. Auf dem Desktop standen sie bis 1.6 noch
   * nebeneinander, und mit Stellungseditor und Engine-Partie waren das sechs
   * Zeichenknöpfe gleicher Lautstärke neben den vier zum Blättern. Das Blatt
   * klappt nach oben auf, weil unter der Leiste mobil die Navigationsleiste
   * steht und im Fokus die Kante des Bogens.
   *
   * Im Fokus fehlt der Griff zum Fokus · dort ist man schon.
   */
  const standardStart = fen === STANDARD_START_FEN;
  /**
   * Ein Griff statt zwei: Gespielt wird immer, was auf dem Brett steht. Steht
   * dort nur die Grundstellung, ist das eine neue Partie, und die Spielseite
   * nimmt Farbe und Aufstellung aus ihren eigenen Einstellungen.
   */
  const playVsEngine = () => {
    if (standardStart && onNewGame) {
      onNewGame();
      return;
    }
    const startFen = openedFen ?? STANDARD_START_FEN;
    onPlay?.(startFen, needsChess960(startFen) || needsChess960(fen), shownSans);
  };
  const boardExtras = (inFocus: boolean) => (
    <Menu label={t("an.boardActions")} align="end" up compact icon={<MoreHorizontal size={15} />}>
      <MenuItem onClick={flip}>
        <FlipVertical2 size={15} /> {t("an.flip")}
      </MenuItem>
      <MenuItem onClick={openShare}>
        <Share2 size={15} /> {t("sh.title")}
      </MenuItem>
      {!inFocus && <FocusMenuItem onClick={() => setFocused(true)} />}
      <MenuItem onClick={() => setEditing(true)}>
        <LayoutGrid size={15} /> {t("pe.open")}
      </MenuItem>
      {(onPlay || onNewGame) && (
        <MenuItem onClick={playVsEngine}>
          <Swords size={15} /> {t("play.title")}
        </MenuItem>
      )}
      {scratch && (
        <MenuItem onClick={newBoard}>
          <RotateCcw size={15} /> {t("an.newBoard")}
        </MenuItem>
      )}
    </Menu>
  );

  /**
   * Eine Leiste statt einer Reihe verstreuter Knöpfe.
   *
   * Links alles, was die gezeigte Stellung ändert: blättern und die
   * Nebengriffe von oben. Rechts die Bewertung, unverrückbar. Beide Gruppen
   * liegen in einer gemeinsamen Fläche, damit die Leiste als ein
   * Bedienelement gelesen wird und nicht als acht gleich laute Angebote.
   *
   * Die Leiste bleibt einzeilig · und auf dem Telefon auch vollständig
   * sichtbar. Dort ist für acht Tasten und die Bewertung kein Platz, und eine
   * Leiste, die man erst zur Seite schieben muss, um an das Drehen des Bretts
   * zu kommen, ist keine Leiste mehr, sondern ein Versteck.
   */
  const boardControls = (inFocus: boolean) => {
    return (
      <div className="ml-[calc(var(--board-gutter)-var(--board-bleed))] mt-3 flex items-center gap-2 rounded-xl border border-line bg-panel px-2 py-1.5">
        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          <Button onClick={() => goToPly(0)} title={t("an.toStart")} label={t("an.toStart")} compact>
            <ChevronFirst size={15} />
          </Button>
          <Button
            onClick={() => goToPly((variation?.basePly ?? ply) - 1)}
            title={t("an.prevMove")}
            label={t("an.prevMove")}
            compact
          >
            <ChevronLeft size={15} />
          </Button>
          <Button
            onClick={() => goToPly((variation?.basePly ?? ply) + 1)}
            title={t("an.nextMove")}
            label={t("an.nextMove")}
            compact
          >
            <ChevronRight size={15} />
          </Button>
          <Button onClick={() => goToPly(sans.length)} title={t("an.toEnd")} label={t("an.toEnd")} compact>
            <ChevronLast size={15} />
          </Button>
        </div>
        {/* Außerhalb der schiebbaren Gruppe · deren overflow schnitte das
            aufgeklappte Blatt sonst ab. */}
        <span className="h-6 w-px shrink-0 bg-line2" aria-hidden="true" />
        {boardExtras(inFocus)}
        <div
          className="shrink-0 px-1.5 text-[15px] font-semibold tabular-nums"
          style={{ color: shownEval >= 0 ? "var(--color-ink)" : "var(--color-ink2)" }}
        >
          {liveEval?.mate != null ? `#${liveEval.mate}` : evalLabel(shownEval)}
        </div>
      </div>
    );
  };

  // Eine angesteuerte Partie ist erst ausgewählt, wenn die Partienliste da ist.
  // Bis dahin sähe `scratch` wie das freie Brett aus, und die Seite stünde
  // einen Augenblick in ihrer gewöhnlichen Fassung (siehe LeereSeite.tsx).
  // Ohne Ziel bleibt es beim freien Brett · das ist keine Wartezeit, sondern
  // der Zustand, und für ihn gibt es kein Blatt.
  if (diagramMode && targetGameId != null && selectedId == null) return <LeereSeite />;

  // ── Die Laufleiste ────────────────────────────────────────────────────────
  //
  // Welche Partie gezeigt wird, ob sie gerechnet werden soll, wie weit ein Lauf
  // ist: Das steht in beiden Fassungen. Der Modus ändert das Layout und darf
  // keine Bedienung kosten — die Blatt-Fassung ohne Partiewahl hätte den Tab um
  // genau das gebracht, wofür man ihn öffnet.
  //
  // Gebaut wird sie deshalb nur einmal. Im Blatt trägt sie dieselben Teile im
  // Formularsatz: `blatt-formular` nimmt Rundungen und Flächen zurück (siehe
  // blatt.css), statt die Leiste ein zweites Mal zu setzen.
  /**
   * Die drei Wege, eine Analyse zu starten · einmal geschrieben, weil die
   * Leiste sie auf dem Rechner als Knopf plus Menü und in der App als ein
   * einziges Menü aufstellt.
   */
  const starteLauf = (options: Parameters<typeof startAnalysis>[0]) => {
    setNotice(null);
    setRunning(true);
    startAnalysis(options).catch((e) => {
      setRunning(false);
      setNotice(String(e));
    });
  };
  const analysiereDiese = () => {
    if (selectedId == null) return;
    starteLauf({ gameIds: [selectedId] });
  };
  /**
   * Der Stapel ist die automatische Hintergrundanalyse und damit eine
   * Plus-Funktion · sichtbar bleibt sie trotzdem, gesperrt führt sie in die
   * Erklärung. Eine einzelne Partie zu rechnen bleibt frei.
   */
  const starteStapel = (options: Parameters<typeof startAnalysis>[0]) => {
    if (!batchGate.unlocked) {
      openPlusDialog("background_analysis");
      return;
    }
    starteLauf(options);
  };
  const stapelBadge = !batchGate.unlocked && !batchGate.pending ? <PlusBadge /> : null;

  /** „Diese Partie analysieren" · der erste Weg im Menü. */
  const dieseAnalysieren = selectedId != null && (
    <MenuItem onClick={analysiereDiese}>
      <Zap size={15} /> {analyzedRows ? t("an.reanalyze") : t("an.analyzeThis")}
    </MenuItem>
  );

  /**
   * Der Stapel · alles, was noch offen ist.
   *
   * Eine Zehnerportion stand hier einmal daneben. Sie war die vorsichtige
   * Antwort auf einen Lauf, den man nicht überblickt — aber der Lauf lässt
   * sich jederzeit anhalten, und damit war sie nur ein zweiter Eintrag für
   * dieselbe Sache, zwischen dem man sich entscheiden musste.
   */
  const stapelEintrag = unanalyzed.length > 0 && (
    <MenuItem onClick={() => starteStapel({})}>
      <Layers size={15} /> {t("an.analyzeAll", { n: unanalyzed.length })}
      {stapelBadge}
    </MenuItem>
  );

  const laufleiste = desktop ? (
    <div
      className={
        diagramMode
          ? "blatt-formular flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line pb-2.5"
          : "mb-4 flex flex-wrap items-center gap-x-2 gap-y-2 rounded-xl border border-line bg-panel px-3 py-2.5"
      }
      data-tour="analysis-run"
    >
      {/* Links steht, welche Partie gezeigt wird · Auswahlliste und die
          beiden Pfeile, die in ihr weiterblättern, gehören zusammen und
          stehen deshalb in einer Gruppe.

          Auf Telefonbreite nimmt die Gruppe eine eigene Zeile (`basis-full`).
          `flex-1` allein hätte das nicht getan: Ein Element mit
          `flex-basis: 0` bricht nie um, es schrumpft · und die Auswahlliste
          war unter der laufenden Analyse auf ihren blossen Pfeil
          zusammengedrückt, mit den beiden Blätterknöpfen quer über dem
          Fortschrittstext. */}
      <div className="flex w-full min-w-0 basis-full items-center gap-1.5 sm:w-auto sm:flex-1 sm:basis-0">
        <select
          value={selectedId ?? ""}
          onChange={(e) => setSelectedId(e.target.value ? Number(e.target.value) : null)}
          className="min-w-0 max-w-[380px] flex-1 rounded-lg border border-line bg-panel2 px-2.5 py-1.5 text-[12.5px] text-ink focus:border-accent-dim focus:outline-none"
        >
          <option value="">{t("an.freeBoard")}</option>
          {games.map((g) => (
            <option key={g.id} value={g.id ?? undefined}>
              {g.analyzed ? "✓" : "○"} {formatDay(gameDateKey(g))} · {g.opponent} ·{" "}
              {g.result === "win" ? t("common.win") : g.result === "loss" ? t("common.loss") : t("common.draw")}
            </option>
          ))}
        </select>
        <Button
          onClick={() => stepGame(-1)}
          disabled={!canStepGame(-1)}
          title={t("an.prevGame")}
          label={t("an.prevGame")}
          className="shrink-0"
          compact
        >
          <ChevronUp size={15} />
        </Button>
        <Button
          onClick={() => stepGame(1)}
          disabled={!canStepGame(1)}
          title={t("an.nextGame")}
          label={t("an.nextGame")}
          className="shrink-0"
          compact
        >
          <ChevronDown size={15} />
        </Button>
      </div>

      {running && diagramMode ? (
        /* Auf dem Bogen ist der Stand eines Laufs ein Zettel und keine Pille ·
           siehe components/blatt/Laufzettel.tsx. Er nimmt die ganze Breite
           unter der Partiewahl, weil er zwei Zeilen führt statt einer. */
        <Laufzettel
          stand={
            progress
              ? {
                  partie: progress.game_index,
                  partienGesamt: progress.games_total,
                  opponent: progress.opponent,
                  halbzug: progress.ply,
                  halbzuege: progress.plies,
                }
              : null
          }
          onStopp={() => cancelAnalysis()}
        />
      ) : running ? (
        <>
          {/* Der Stand des Laufs · auf Telefonbreite eine eigene Zeile,
              in der Text und Balken übereinander stehen. Nebeneinander
              blieb für den Balken nichts übrig: Der Text brach auf zwei
              Zeilen um, der Balken schrumpfte auf null, und zu sehen war
              nur ein zerrissener Satz ohne jeden Fortschritt. */}
          <div className="flex w-full min-w-0 basis-full items-start gap-2 text-[12px] text-ink2 sm:w-auto sm:min-w-[220px] sm:flex-1 sm:basis-0 sm:items-center">
            {/* Der Kreisel steht an der ersten Textzeile, nicht in der
                Mitte eines mehrzeiligen Blocks. */}
            <Loader2 size={14} className="mt-0.5 shrink-0 animate-spin text-accent sm:mt-0" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
              <span className="min-w-0 leading-snug">
                {progress
                  ? t("an.progress", {
                      i: progress.game_index,
                      n: progress.games_total,
                      opp: progress.opponent,
                      a: Math.ceil(progress.ply / 2),
                      b: Math.ceil(progress.plies / 2),
                    })
                  : t("an.running")}
              </span>
              {progress && (
                <div className="h-1.5 w-full min-w-[72px] shrink-0 overflow-hidden rounded-full bg-panel3 sm:w-auto sm:flex-1 sm:shrink">
                  <div
                    className="h-full rounded-full bg-accent transition-all"
                    style={{ width: `${(progress.ply / progress.plies) * 100}%` }}
                  />
                </div>
              )}
            </div>
          </div>
          <Button className="ml-auto shrink-0" onClick={() => cancelAnalysis()}>
            <Square size={13} /> {t("an.stop")}
          </Button>
        </>
      ) : (
        /* Ein Knopf, zwei Wege · die Partie, die gerade offen ist, und der
           Stapel über alles, was noch aussteht.

           Beides als eigener Knopf nebeneinander hatte die Leiste um ihren
           Hauptknopf gebracht: zwei gleich laute Angebote, zwischen denen man
           sich erst entscheiden musste, bevor man rechnen ließ. Auf 360 px kam
           dazu, dass „Diese Partie analysieren" und „Mehrere Partien" nicht in
           eine Zeile passten. Auf dem Rechner steht jetzt dasselbe wie in der
           App: „Analysieren" mit einem Blatt darunter.

           In der App nimmt der Knopf die ganze Zeile · rechts angeklebt ließ
           er die halbe Leiste leer stehen. */
        <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-2 sm:w-auto sm:flex-nowrap sm:shrink-0">
          {(selectedId != null || unanalyzed.length > 0) && (
            <Menu
              label={t("an.analyze")}
              primary
              block={mobile}
              leading={<Zap size={14} />}
              className="max-sm:px-2.5"
            >
              {dieseAnalysieren}
              {/* Eine Partie analysieren bleibt frei. Der Lauf über die ganze
                  Historie ist die automatische Hintergrundanalyse und damit
                  eine Plus-Funktion · sichtbar bleibt sie trotzdem. */}
              {stapelEintrag}
            </Menu>
          )}
        </div>
      )}
    </div>
  ) : null;

  /**
   * Notizen und Stichwörter · einmal gebaut, in beiden Fassungen gesetzt.
   *
   * Eine Eingabe ist hier eine Eingabe und sonst nichts; das Blatt baut sie
   * deshalb nicht nach, sondern setzt sie neu (`.blatt-formular`, siehe
   * docs/design.md). Bis 1.3 stand sie nur in der gewöhnlichen Fassung — im
   * Modus fehlte damit eine Funktion, und das ist der eine Fehler, den ein
   * zweites Layout nicht machen darf.
   */
  const notizenFormular = live ? (
    <>
      <TagEditor key={game.id} tags={game.tags ?? []} onChange={saveTags} />
      <textarea
        value={noteDraft}
        onChange={(e) => setNoteDraft(e.target.value)}
        placeholder={t("games.notesPlaceholder")}
        rows={4}
        className="mt-3 w-full resize-y rounded-lg border border-line bg-panel2 p-2.5 text-[12.5px] leading-relaxed text-ink placeholder:text-ink3 focus:border-accent-dim focus:outline-none"
      />
      <div className="mt-2 flex justify-end">
        <Button primary onClick={saveNote} disabled={noteDraft === (game.note ?? "")}>
          <Save size={14} /> {noteSaved ? t("games.noteSaved") : t("games.saveNote")}
        </Button>
      </div>
      {notesError && (
        <div className="mt-2 rounded-lg border border-loss-dim bg-loss-soft px-3 py-2 text-[12px] text-loss">
          {notesError}
        </div>
      )}
    </>
  ) : null;

  /**
   * Meldung eines Laufs · dieselbe Auskunft, im Blatt ohne Kasten.
   *
   * In der gewöhnlichen Fassung schwebt sie über der Seite, statt im Fluss zu
   * stehen: Als Zeile über dem Brett schob sie es um ihre Höhe nach unten,
   * und mit ihm die Zugtasten unter die Kante.
   */
  const meldung = notice ? (
    diagramMode ? (
      <div className="border-b border-accent-dim pb-2 pt-2.5 text-[12.5px] text-accent">{notice}</div>
    ) : (
      <div
        role="status"
        className="fixed right-6 top-4 z-40 flex max-w-sm items-start gap-2 rounded-lg border border-accent-dim bg-panel px-4 py-2.5 text-[12.5px] text-accent shadow-xl"
      >
        <span className="min-w-0 flex-1">{notice}</span>
        <button
          type="button"
          onClick={() => setNotice(null)}
          aria-label={t("common.close")}
          title={t("common.close")}
          className="-mr-1 shrink-0 rounded p-0.5 text-ink3 transition-colors hover:text-ink"
        >
          <X size={14} />
        </button>
      </div>
    )
  ) : null;

  // ── Die kommentierte Partie ───────────────────────────────────────────────
  //
  // Dieselben Züge, dieselben Urteile, dasselbe Brett — anders gesetzt. Der
  // Kommentar kommt aus derselben `commentFor`-Regel, die die Seite unten
  // für den laufenden Zug benutzt; hier stehen sie alle.
  //
  // Auch das freie Brett gehört hierher. Der Modus ist eine Hülle über der
  // ganzen App: Wer über das Register auf „Analyse" geht, hat noch keine
  // Partie gewählt — stünde dort die gewöhnliche Fassung, wäre der Tab der
  // eine, der aus dem Buch herausfällt. Ohne Partie gibt es keine
  // Anmerkungen und keine Bilanz; was das freie Brett zu sagen hat, sagen
  // die Linien der Engine, und die stehen dann in der rechten Spalte.
  if (diagramMode) {
    return (
      <Suspense fallback={<LeereSeite />}>
        <AnalysisBlatt
          mobile={mobile}
          frei={scratch}
          zeichen={stellungsZeichen}
          laufleiste={laufleiste}
          meldung={meldung}
          /* Die Engine rechnet in beiden Lagen mit · am freien Brett trägt
             sie die rechte Spalte, mit Partie steht sie im Apparat über Buch
             und Stellungssuche. Sie war dort bis 1.3 nicht zu sehen, und
             damit fehlte dem Modus eine Funktion der gewöhnlichen Fassung. */
          motor={
            <LiveEngine
              blatt
              fen={fen}
              demoLines={scratch || loadingGame ? [] : featuredGame.pvLines}
              onEval={(cp, mate) => setLiveEval({ cp, mate })}
              onBestMove={setLiveBestUci}
              verdeckt={retryVerdeckt}
              onMove={(uci) => playBoardMove(uci.slice(0, 2), uci.slice(2, 4), uci[4] ?? "q")}
            />
          }
          vorlauf={opened?.history ?? null}
          kopfRechts={
            <>
              {live && game.id != null
                ? t("blatt.entryNo", { n: deInt(game.id) })
                : live || scratch || loadingGame
                  ? t("nav.analysis")
                  : featuredGame.engine}
            </>
          }
          original={
            originUrl && game
              ? {
                  label: t("blatt.originalAt", { p: game.source }),
                  onClick: () => openExternal(originUrl),
                }
              : undefined
          }
          felder={[
            {
              label: t("common.white"),
              wert: (
                <>
                  {whitePlayer.name}{" "}
                  {whitePlayer.elo > 0 && (
                    <span className="blatt-zahl text-ink3">{whitePlayer.elo}</span>
                  )}
                </>
              ),
              gross: true,
            },
            {
              label: t("common.black"),
              wert: (
                <>
                  {blackPlayer.name}{" "}
                  {blackPlayer.elo > 0 && (
                    <span className="blatt-zahl text-ink3">{blackPlayer.elo}</span>
                  )}
                </>
              ),
              gross: true,
            },
            {
              label: t("blatt.gameField"),
              wert: live
                ? gameMeta.slice(0, 1).concat(formatDay(gameDateKey(game))).join(" · ")
                : scratch || loadingGame
                  ? "—"
                  : featuredGame.event,
            },
            {
              label: t("games.colOpening"),
              // Ohne Partie steht hier nichts · erfunden wird keine.
              wert:
                live || (!scratch && !loadingGame) ? (
                  <>
                    <span className="blatt-zahl text-ink3">
                      {(live ? game.eco : demoGames[0]?.eco) ?? ""}{" "}
                    </span>
                    {(live ? game.opening : demoGames[0]?.opening) ?? ""}
                  </>
                ) : (
                  "—"
                ),
            },
          ]}
          ergebnis={
            live
              ? game.result === "draw"
                ? "½ : ½"
                : (game.result === "win") === (game.color === "white")
                  ? "1 : 0"
                  : "0 : 1"
              : "—"
          }
          oben={{
            name: topPlayer.name,
            elo: topPlayer.elo,
            farbe: topIsWhite ? "white" : "black",
            geschlagen: blattGeschlagen(true),
          }}
          unten={{
            name: bottomPlayer.name,
            elo: bottomPlayer.elo,
            farbe: topIsWhite ? "black" : "white",
            geschlagen: blattGeschlagen(false),
          }}
          brett={boardRow("blatt")}
          griffe={boardExtras(false)}
          // Dieselben Varianten wie drüben, im Satz des Blattes · die
          // Anmerkung im Fließsatz nennt den besseren Zug, hier steht seine
          // Linie zum Antippen.
          varianten={variantenZeilen(true)}
          zuege={viewMoves.map((move, index) => ({
            san: move.san,
            nag: move.judgment && MARKED_IN_LIST.includes(move.judgment) ? NAG[move.judgment] : undefined,
            farbe: move.judgment ? JUDGMENT_COLOR[move.judgment] : undefined,
            kommentar: blattKommentar(index),
            // Was die Analyse gefunden hat · das Blatt zeigt es unter dem
            // Satz, zum angeklickten Zug oder sonst zu den schwersten
            // Stellen der Partie.
            erklaerung: blattAnalysen[index]?.erklaerung,
            grund: blattAnalysen[index]?.grund,
            gewicht: blattAnalysen[index]?.gewicht,
          }))}
          durchgang={durchgangLeiste()}
          nochmal={nochmalTeil()}
          ply={ply}
          onPly={goToPly}
          kurve={evalSeries.map((point) => point.eval)}
          bewertung={shownEval / 100}
          bilanz={(["brilliant", "great", "excellent", "miss", "inaccuracy", "mistake", "blunder"] as const)
            .filter((key) => summary[key] > 0)
            .map((key) => ({
              name: judgmentLabel(t, key),
              zahl: summary[key],
              farbe: JUDGMENT_COLOR[key],
            }))}
          acpl={summary.acpl}
          genauigkeit={live ? (game.accuracy ?? derivedAccuracies?.mine.overall ?? null) : null}
          /* Der Apparat · dieselben Daten wie in den beiden Karten der
             gewöhnlichen Fassung, gesetzt als zwei Rubriken. Im Web gibt es
             weder Referenzdatenbank noch eigene Partien; dort steht er nicht. */
          buch={
            desktop && bookTabs.length > 0
              ? {
                  reiter: bookTabs.map((tab) => ({
                    id: tab.id,
                    name: tab.label,
                    plus: tab.locked,
                  })),
                  quelle: bookSource,
                  onQuelle: (id) => setBookSource(id as BookTab),
                  hinweis: bookView.kind === "note" ? bookView.text : undefined,
                  motor:
                    bookView.kind === "engine"
                      ? {
                          zuege: bookView.moves.map((move) => ({
                            san: move.san || move.uci,
                            bewertung: move.score == null ? null : move.score / 100,
                            quote: move.winrate,
                          })),
                          ausCache: bookView.cached,
                        }
                      : undefined,
                  stand:
                    bookView.kind === "stats"
                      ? {
                          partien: bookView.data.white + bookView.data.draws + bookView.data.black,
                          eroeffnung: bookView.data.opening,
                          zuege: bookView.data.moves.slice(0, 8).map((move) => ({
                            san: move.san,
                            weiss: move.white,
                            remis: move.draws,
                            schwarz: move.black,
                            elo: move.average_rating,
                          })),
                          musterpartien: bookView.data.top_games.slice(0, 4).map((game_) => ({
                            id: game_.id,
                            paarung: `${game_.white}${game_.white_elo ? ` ${game_.white_elo}` : ""} – ${
                              game_.black
                            }${game_.black_elo ? ` ${game_.black_elo}` : ""}`,
                            jahr: game_.year == null ? "" : String(game_.year),
                            ergebnis:
                              game_.winner === "white"
                                ? "1–0"
                                : game_.winner === "black"
                                  ? "0–1"
                                  : "½–½",
                            // Die eigene Datenbank hat die Partie im Haus · sie
                            // kommt aufs Brett. Bei Lichess liegt sie dort und
                            // wird dort geöffnet.
                            onOeffnen: () =>
                              bookView.data.source === "own"
                                ? void openRefGame(game_.id)
                                : openExternal(`https://lichess.org/${game_.id}`),
                          })),
                          ausCache: bookView.data.cached && bookView.data.source !== "own",
                        }
                      : undefined,
                  sperre: bookView.kind === "stats" ? (bookView.locked ?? undefined) : undefined,
                  onZug: playBookMove,
                }
              : undefined
          }
          /* Dieselben acht Zahlen wie in der Karte der gewöhnlichen Fassung,
             gesetzt als Tabelle statt als vier Kacheln. */
          genauigkeiten={
            live && accuracyCells.length > 0
              ? {
                  ich: ownPlayerName,
                  gegner: game.opponent,
                  zeilen: accuracyCells.map((zelle) => ({
                    name: zelle.label,
                    ich: zelle.mine,
                    gegner: zelle.opponent,
                  })),
                  hinweis: accuracyCells
                    .slice(1)
                    .every((zelle) => zelle.mine == null && zelle.opponent == null)
                    ? t("an.phaseAccuracyMissing")
                    : undefined,
                }
              : undefined
          }
          notizen={notizenFormular}
          stellungen={
            desktop
              ? {
                  gesamt: posSearch?.total_games ?? 0,
                  zuege: (posSearch?.next_moves ?? []).slice(0, 4).map((move) => ({
                    san: move.san,
                    partien: move.games,
                    quote: move.score_pct,
                  })),
                  treffer: (posSearch?.sample ?? [])
                    .filter((hit) => hit.game_id !== selectedId)
                    .slice(0, 4)
                    .map((hit) => ({
                      id: hit.game_id,
                      ply: hit.ply,
                      datum: formatDay(hit.played_at),
                      gegner: hit.opponent,
                      ergebnis: hit.result,
                      onOeffnen: () => {
                        setSelectedId(hit.game_id);
                        setTimeout(() => setPly(hit.ply), 0);
                      },
                    })),
                  onZug: playBookMove,
                }
              : undefined
          }
        />
        {/* Fokus und Teilen gehören zum Brett und nicht zum Layout · beide
            Fassungen setzen dieselbe Stellung, und wer sie im Blatt groß sehen
            oder weitergeben will, hat denselben Grund wie in der gewöhnlichen
            Fassung. Der Fokus zeigt das Brett dabei so, wie es hier steht:
            gedreht wie die Seite, in den Farben, die im Modus gelten. */}
        <FocusBoard
          open={focused}
          onClose={() => setFocused(false)}
          title={t("an.title")}
          subtitle={headerSub}
          frameWidth="var(--board-col)"
          above={playerLine(true)}
          below={
            <>
              {playerLine(false)}
              {variationHint}
              {boardControls(true)}
            </>
          }
        >
          {boardRow("analysis-blatt-focus")}
        </FocusBoard>
        {sharing && <ShareDialog subject={sharing} onClose={() => setSharing(null)} />}
        {editing && (
          <Suspense fallback={null}>
            <PositionEditor
              initialFen={fen}
              onClose={() => setEditing(false)}
              onAnalyze={({ fen: next }) => openPosition(next)}
              onPlay={onPlay ? ({ fen: next, chess960 }) => onPlay(next, chess960) : undefined}
            />
          </Suspense>
        )}
      </Suspense>
    );
  }

  /** Die Bewertungskurve · als Karte unter der Zugliste oder, zweispaltig, als ihr Fuß. */
  const verlauf = (
    <div className="px-2 pb-1 pt-2">
      {evalSeries.length >= 2 ? (
        <ResponsiveContainer width="100%" height={zweispaltig ? 80 : 110}>
          <AreaChart
            {...chartSurface}
            data={evalSeries}
            margin={{ top: 4, right: 6, bottom: 0, left: 6 }}
            onClick={(e) => e?.activeLabel != null && goToPly(Number(e.activeLabel))}
          >
            <XAxis dataKey="ply" hide />
            <YAxis domain={[-6, 6]} hide />
            <ReferenceLine y={0} stroke="var(--color-line2)" />
            {/* Phasengrenzen: dünne Linie mit stehendem Namen. */}
            {phaseMarkers.map((marker) => (
              <ReferenceLine
                key={marker.phase}
                x={marker.ply}
                stroke="var(--color-line2)"
                strokeDasharray="2 3"
                label={{
                  value: t(`ins.phase.${marker.phase}` as Key),
                  position: { x: 8, y: 6 },
                  angle: -90,
                  fill: "var(--color-ink3)",
                  fontSize: 9.5,
                }}
              />
            ))}
            {/* Aktueller Zug. */}
            {currentPly > 0 && currentPly <= evalSeries.length && (
              <ReferenceLine x={currentPly} stroke="var(--color-accent)" strokeWidth={1.5} />
            )}
            <Tooltip
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <div className="rounded-md border border-line2 bg-panel3 px-2 py-1 text-[12px]">
                    {t("an.moveTooltip", {
                      n: Math.ceil(Number(payload[0].payload.ply) / 2),
                      e: evalLabel(Number(payload[0].value) * 100),
                    })}
                  </div>
                ) : null
              }
            />
            <Area type="monotone" dataKey="eval" stroke="var(--color-accent)" strokeWidth={2}
              fill="var(--color-accent)" fillOpacity={0.12} />
          </AreaChart>
        </ResponsiveContainer>
      ) : (
        <div
          className={`flex items-center justify-center text-[12px] text-ink3 ${zweispaltig ? "h-[80px]" : "h-[110px]"}`}
        >
          {t("an.noEvalData")}
        </div>
      )}
    </div>
  );

  /** Die Engine der gewöhnlichen Fassung · `dicht` neben dem Brett, siehe `zweispaltig`. */
  const engineKarte = (dicht: boolean) => (
    <LiveEngine
      fen={fen}
      demoLines={scratch || loadingGame ? [] : featuredGame.pvLines}
      onEval={(cp, mate) => setLiveEval({ cp, mate })}
      onBestMove={setLiveBestUci}
      verdeckt={retryVerdeckt}
      onMove={(uci) => playBoardMove(uci.slice(0, 2), uci.slice(2, 4), uci[4] ?? "q")}
      dicht={dicht}
    />
  );

  /**
   * Genauigkeit nach Phasen. `dicht` setzt sie als Tabelle · eine Spalte je
   * Phase, eine Zeile je Spieler. Die vier Kacheln brauchten neben dem Brett
   * doppelt so viel Höhe, wie die Zugliste darüber hergeben kann.
   */
  const phasenKarte = (dicht: boolean) => {
    if (!live) return null;
    if (!dicht) return (
<Card title={t("an.phaseAccuracy")}>
              <div className="grid grid-cols-2 gap-2">
                {accuracyCells.map(({ key, label, mine, opponent }) => (
                  <div key={key} role="group" aria-label={label} className="min-w-0 rounded-lg bg-panel2 px-2 py-2">
                    <div className="mb-1.5 text-center text-[10.5px] font-medium text-ink3">{label}</div>
                    <div className="space-y-1 text-[11.5px]">
                      <div className="flex min-w-0 items-center justify-between gap-2">
                        <span className="truncate text-ink3" title={ownPlayerName}>{ownPlayerName}</span>
                        <span className="shrink-0 font-semibold tabular-nums text-ink2">
                          {mine == null ? "—" : `${de(mine)} %`}
                        </span>
                      </div>
                      <div className="flex min-w-0 items-center justify-between gap-2">
                        <span className="truncate text-ink3" title={game.opponent}>{game.opponent}</span>
                        <span className="shrink-0 font-semibold tabular-nums text-ink2">
                          {opponent == null ? "—" : `${de(opponent)} %`}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {accuracyCells.slice(1).every(({ mine, opponent }) => mine == null && opponent == null) && (
                <p className="mt-2 text-[11.5px] leading-relaxed text-ink3">{t("an.phaseAccuracyMissing")}</p>
              )}
            </Card>
    );
    const zeilen = [
      { name: ownPlayerName, wert: (c: (typeof accuracyCells)[number]) => c.mine },
      { name: game.opponent, wert: (c: (typeof accuracyCells)[number]) => c.opponent },
    ];
    return (
      <Card title={t("an.phaseAccuracy")} pad={false}>
        <table className="w-full table-fixed text-[11.5px]">
          <thead>
            <tr className="text-[10.5px] text-ink3">
              <th className="w-[34%]" />
              {accuracyCells.map(({ key, label }) => (
                <th key={key} scope="col" className="truncate px-1 pb-1 pt-2 text-right font-medium" title={label}>
                  {label}
                </th>
              ))}
              <th className="w-3" />
            </tr>
          </thead>
          <tbody>
            {zeilen.map(({ name, wert }) => (
              <tr key={name} className="border-t border-line">
                <th scope="row" className="truncate py-1.5 pl-4 text-left font-normal text-ink3" title={name}>
                  {name}
                </th>
                {accuracyCells.map((cell) => {
                  const v = wert(cell);
                  return (
                    <td key={cell.key} className="px-1 py-1.5 text-right font-semibold tabular-nums text-ink2">
                      {v == null ? "—" : `${de(v)} %`}
                    </td>
                  );
                })}
                <td />
              </tr>
            ))}
          </tbody>
        </table>
        {accuracyCells.slice(1).every(({ mine, opponent }) => mine == null && opponent == null) && (
          <p className="px-4 pb-2.5 text-[11.5px] leading-relaxed text-ink3">{t("an.phaseAccuracyMissing")}</p>
        )}
      </Card>
    );
  };

  return (
    <div className={`mx-auto max-w-[1560px] px-4 py-6 sm:px-6 ${laufleiste && !mobile ? "board-mit-laufleiste" : ""}`}>
      {/* Kopf der Seite.
          Auf dem Desktop steht der Seitentitel links, die Partie als eine
          Zeile darunter, Herkunftslink und Ergebnis rechts an der Kante.

          Mobil verschwindet der Seitentitel (die App-Bar zeigt ihn schon),
          und die Partiezeile ist für die Breite eines Telefons zu lang: sie
          brach auf drei Zeilen um, während Link und Ergebnis an deren
          Unterkante klebten. Deshalb ist die geladene Partie dort eine eigene
          kleine Karte · oben das Ergebnis und die Paarung, darunter Modus,
          Eröffnung, Datum und der Weg zum Original. */}
      {mobile && live ? (
        <header className="mb-3 rounded-xl border border-line bg-panel px-3 py-2.5">
          <div className="flex items-center gap-2">
            <ResultBadge result={game.result} />
            <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink">
              {gamePlayers}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] leading-snug text-ink3">
            {gameMeta.map((part, i) => (
              <span key={i} className="flex items-center gap-1.5">
                {i > 0 && <span aria-hidden="true">·</span>}
                {part}
              </span>
            ))}
            {/* Trennzeichen und Link stehen im selben Kasten · sonst bliebe
                das Zeichen beim Umbruch allein am Zeilenende zurück. */}
            {originUrl && (
              <span className="flex items-center gap-1.5">
                {gameMeta.length > 0 && <span aria-hidden="true">·</span>}
                <ExtLink
                  href={originUrl}
                  label={t("an.original")}
                  title={t("an.originalTitle", { p: game.source })}
                />
              </span>
            )}
          </div>
        </header>
      ) : (
        <header className="mb-4 flex items-end justify-between">
          <div>
            <h1 className="page-title text-[21px] font-semibold tracking-tight">{t("an.title")}</h1>
            <p className="mt-0.5 text-[13px] text-ink3">{headerSub}</p>
          </div>
          {live && (
            <div className="flex shrink-0 items-center gap-3">
              {originUrl && (
                <ExtLink
                  href={originUrl}
                  label={t("an.original")}
                  title={t("an.originalTitle", { p: game.source })}
                />
              )}
              <ResultBadge result={game.result} />
            </div>
          )}
        </header>
      )}

      {laufleiste}

      {meldung}

      <div className="grid min-w-0 grid-cols-1 gap-4 min-[1100px]:grid-cols-[minmax(0,var(--board-col))_minmax(320px,1fr)] min-[1660px]:grid-cols-[minmax(0,var(--board-col))_minmax(360px,1fr)_340px]">
        {/* Brett + Eval-Bar. Die Spalte ist so breit wie Brett plus Balken ·
            das ist `--board-col`. */}
        <div className="min-w-0 max-w-[var(--board-col)]">
          {playerLine(true)}
          {boardRow("analysis")}
          {playerLine(false)}
          {variationHint}
          {boardControls(false)}
          {stellungsZeichen.length > 0 && (
            <div className="ml-[calc(var(--board-gutter)-var(--board-bleed))] mt-3 border-t border-line pt-3">
              <Suspense fallback={null}>
                <Zeichenschluessel zeichen={stellungsZeichen} satz="dashboard" />
              </Suspense>
            </div>
          )}
        </div>

        {/* Zugliste + Eval-Graph.

            Wie hoch diese Spalte ist, sagt das Brett links · nicht die Länge
            der Partie. Deshalb steht der Stapel ab zwei Spalten ausgehängt
            (`absolute`) in seinem Rahmen: Er trägt dann nichts zur Zeilenhöhe
            bei, sondern nimmt sie an. Stapelte er mit, wüchse die Gitterzeile
            mit jeder langen Partie, und neben dem Brett stünde ein Meter
            Notation. Einspaltig fällt er in den normalen Fluss zurück. */}
        <div className="relative min-w-0">
        {/* Zweispaltig endet der Stapel an den Zugtasten, nicht am
            Zeichenschlüssel darunter · sonst rutschten Verlauf und Phasen
            unter die Kante. 150 px sind die beiden Spielerzeilen und die
            Leiste mit den Zugtasten. */}
        <div
          className="flex min-w-0 flex-col gap-4 min-[1100px]:absolute min-[1100px]:inset-0"
          style={zweispaltig ? { maxHeight: "calc(var(--board-edge) + 150px)" } : undefined}
        >
          {zweispaltig && engineKarte(true)}
          {/* Die Karte füllt die Spalte, und die Zugliste füllt die Karte.
              Vorher deckelte die Liste sich selbst auf 290 px · daneben stand
              dann eine halbe Kartenhöhe leer, während die Züge in einem
              handbreiten Fenster scrollten. Wie hoch die Spalte ist, sagt das
              Brett links; die Höhe wird hier nur durchgereicht. */}
          <Card
            title={scratch ? t("an.freeBoard") : t("an.game")}
            pad={false}
            className={`flex flex-1 flex-col ${zweispaltig ? "min-h-[140px]" : "min-h-0"}`}
            bodyClass="flex min-h-0 flex-1 flex-col"
          >
            {/* Die Züge aus dem Link · sie stehen vor der eigenen Zugliste,
                weil die Stellung genau dort herkommt. Nicht anklickbar: Die
                Stellungen davor reisen nicht mit, nur ihre Notation. */}
            {opened?.history && (
              <p className="notation border-b border-line px-3 py-2 font-mono text-[12.5px] leading-relaxed text-ink3">
                {opened.history}
              </p>
            )}
            {durchgangLeiste()}
            {/* Einspaltig gibt es keine Spaltenhöhe, an der die Liste sich
                ausrichten könnte · dort bleibt der alte Deckel, sonst schiebt
                eine lange Partie alles Weitere um Bildschirmlängen nach unten. */}
            <div className="max-h-[290px] flex-1 overflow-y-auto p-3 min-[1100px]:max-h-none">
              <div className="flex flex-wrap gap-x-1 gap-y-1.5 text-[13.5px] leading-relaxed">
                {viewMoves.map((m, i) => (
                  <span key={i} className="inline-flex items-center">
                    {(moveOffset + i) % 2 === 0 && (
                      <span className="mr-1 text-[12px] text-ink3">
                        {(moveOffset + i) / 2 + 1}.
                      </span>
                    )}
                    <button
                      onClick={() => goToPly(i + 1)}
                      title={m.judgment ? judgmentLabel(t, m.judgment) : undefined}
                      className={`rounded px-1 py-0.5 font-medium transition-colors ${
                        !variation && ply === i + 1 ? "bg-accent-soft text-accent" : "hover:bg-panel2"
                      }`}
                    >
                      {m.san}
                      {m.nag && m.judgment && zeigtUrteil(i + 1) && MARKED_IN_LIST.includes(m.judgment) && (
                        <span className="ml-0.5" style={{ color: JUDGMENT_COLOR[m.judgment] }}>{m.nag}</span>
                      )}
                    </button>
                  </span>
                ))}
              </div>
              {live && !analyzedRows && (
                <div className="mt-3 rounded-lg border border-dashed border-line2 px-3 py-2 text-[12px] text-ink3">
                  {t("an.notAnalyzed")}
                </div>
              )}
              {/* Der Kasten steht auch während einer Variante · sonst wäre
                  die Zeile mit dem ersten Klick verschwunden, und nachspielen
                  hieße: einen Zug ansehen. Was darin steht, gehört dann zu
                  dem Zug, von dem die Variante abzweigt. */}
              {nochmalTeil() && <div className="mt-3">{nochmalTeil()}</div>}
              {!retryVerdeckt && (currentComment || varianten.length > 0) && (
                <div className="mt-3 rounded-lg border-l-2 bg-panel2 px-3 py-2 text-[12.5px] leading-relaxed text-ink2"
                  style={{ borderColor: ankerMove?.judgment ? JUDGMENT_COLOR[ankerMove.judgment] : "var(--color-accent)" }}>
                  <span className="font-medium" style={{ color: ankerMove?.judgment ? JUDGMENT_COLOR[ankerMove.judgment] : "var(--color-accent)" }}>
                    {Math.ceil(ankerPly / 2)}.{ankerPly % 2 === 0 ? ".." : ""} {ankerMove?.san}{ankerMove?.nag}
                  </span>{" "}
                  {currentComment}
                  {variantenZeilen(false)}
                </div>
              )}
            </div>
            {/* Zweispaltig steht der Verlauf als Fußleiste in der Karte ·
                eine eigene Karte kostete neben dem Brett Kopf und Abstand. */}
            {zweispaltig && !scratch && (
              <div className="shrink-0 border-t border-line" aria-label={t("an.evalChart")}>
                {verlauf}
              </div>
            )}
          </Card>

          {/* Der Verlauf gehört zu einer gerechneten Partie. Am freien Brett
              gibt es keinen, und die Karte stand dort seit jeher leer unter
              der Zugliste — ein Kasten, der nur sagt, dass er nichts sagt.
              Ohne sie füllt die Zugliste die Spalte, die das Brett vorgibt. */}
          {!scratch && !zweispaltig && (
          <Card title={t("an.evalChart")} pad={false}>
            {verlauf}
          </Card>
          )}
          {zweispaltig && phasenKarte(true)}
        </div>
        </div>

        {/* Engine-Panel + Annotationen + Positionssuche */}
        <div className="flex min-w-0 flex-col gap-4 min-[1100px]:contents">
          {!zweispaltig && engineKarte(false)}

          {/* Dieselbe Begründung wie beim Verlauf: Ohne Partie gibt es keine
              Urteile, und eine Bilanz aus neun Nullen ist keine Auskunft. */}
          {!scratch && (
          <Card title={live ? t("an.myMoves") : t("an.autoAnnotation")}>
            {/* Nur was vorkommt, wie im Blatt · eine Zeile „Großartig 0"
                sagt nichts über die Partie. */}
            <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-[12.5px]">
              {(["brilliant", "great", "best", "excellent", "good", "book", "miss", "inaccuracy", "mistake", "blunder"] as MoveJudgment[])
                .filter((quality) => summary[quality] > 0)
                .map((quality) => (
                <li key={quality} className="flex min-w-0 justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1 truncate" style={{ color: JUDGMENT_COLOR[quality] }}>
                    {judgmentMark(quality, 13)} <span className="truncate">{judgmentLabel(t, quality)}</span>
                  </span>
                  <span className="font-medium">{summary[quality]}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 border-t border-line pt-3 text-[12px] text-ink3">
              {t("an.acpl")}{" "}
              <span className="text-ink2">{t("common.white")} {desktop ? summary.acpl.white : featuredGame.summary.acplWhite}</span> ·{" "}
              <span className="text-ink2">{t("common.black")} {desktop ? summary.acpl.black : featuredGame.summary.acplBlack}</span>
            </div>
          </Card>
          )}

          {!zweispaltig && phasenKarte(false)}

          {live && (
            <Card title={t("an.notesAndTags")}>{notizenFormular}</Card>
          )}

          {desktop && bookTabs.length > 0 && (
            <Card title={t("an.book")}>
              {/* Vier Quellen, vier Fragen · siehe BookTab oben. Die Reiter
                  stehen auch dann da, wenn eine Quelle gesperrt ist: Was es
                  gibt, soll man sehen können, bevor man es kauft. */}
              <div className="mb-2.5 flex flex-wrap gap-1.5">
                {bookTabs.map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setBookSource(tab.id)}
                    aria-pressed={bookSource === tab.id}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] transition-colors ${
                      bookSource === tab.id
                        ? "border-accent-dim bg-accent-soft text-accent"
                        : "border-line bg-panel2 text-ink2 hover:border-line2 hover:text-ink"
                    }`}
                  >
                    {tab.label}
                    {tab.locked && <Sparkles size={11} className="text-accent" aria-hidden="true" />}
                  </button>
                ))}
              </div>
              {/* Welche der fünf Auskunftslagen gilt, steht in `bookView` und
                  nicht hier · dieselbe Rechnung trägt das Blatt. */}
              {bookView.kind === "note" ? (
                <div className="text-[12px] leading-relaxed text-ink3">{bookView.text}</div>
              ) : bookView.kind === "engine" ? (
                <div className="flex flex-col gap-1.5">
                  {bookView.moves.map((m) => (
                    <button
                      key={m.uci}
                      onClick={() => playBookMove(m.san || m.uci)}
                      className="flex items-center justify-between rounded-md px-1 py-0.5 text-left text-[12.5px] transition-colors hover:bg-panel2"
                    >
                      <span className="w-14 font-medium">{m.san || m.uci}</span>
                      <span className="tabular-nums text-ink2">
                        {m.score != null
                          ? `${m.score >= 0 ? "+" : "−"}${de(Math.abs(m.score) / 100, 2)}`
                          : "—"}
                      </span>
                      <span className="w-16 text-right text-[11.5px] text-ink3">
                        {m.winrate != null ? `${m.winrate} %` : ""}
                      </span>
                    </button>
                  ))}
                  {bookView.cached && (
                    <div className="mt-1 border-t border-line pt-1.5 text-[11px] text-ink3">
                      {t("an.bookCached")}
                    </div>
                  )}
                </div>
              ) : bookView.locked ? (
                <PlusLock feature={bookView.locked}>{statsRows(bookView.data)}</PlusLock>
              ) : (
                statsRows(bookView.data)
              )}
            </Card>
          )}

          {desktop && (
            <Card title={t("an.posInGames")}>
              {posSearch && posSearch.total_games > 0 ? (
                <>
                  <div className="text-[12.5px] text-ink2">
                    <Search size={13} className="mr-1.5 inline text-accent" />
                    {t(posSearch.total_games === 1 ? "an.reachedIn.one" : "an.reachedIn.many", {
                      n: posSearch.total_games,
                    })}
                  </div>
                  <div className="mt-2.5 flex flex-col gap-1.5">
                    {/* Ein Zug hier ist derselbe Zug wie im Buch oder in der
                        Engine-Linie · ein Klick legt ihn aufs Brett. */}
                    {posSearch.next_moves.slice(0, 4).map((m) => (
                      <button
                        key={m.san}
                        onClick={() => playBookMove(m.san)}
                        title={t("an.bookPlay", { san: m.san })}
                        className="flex items-center gap-2 rounded-md px-1 py-0.5 text-left text-[12.5px] transition-colors hover:bg-panel2"
                      >
                        <span className="w-14 shrink-0 font-medium">{m.san}</span>
                        <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-panel3">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${m.score_pct}%`,
                              background: m.score_pct >= 50 ? "var(--color-win)" : "var(--color-loss)",
                            }}
                          />
                        </div>
                        <span className="w-20 shrink-0 text-right tabular-nums text-ink3">
                          {m.games}× · {Math.round(m.score_pct)} %
                        </span>
                      </button>
                    ))}
                  </div>
                  {posSearch.sample.filter((h) => h.game_id !== selectedId).length > 0 && (
                    <div className="mt-3 border-t border-line pt-2.5">
                      {posSearch.sample
                        .filter((h) => h.game_id !== selectedId)
                        .slice(0, 4)
                        .map((h) => (
                          <button
                            key={`${h.game_id}-${h.ply}`}
                            onClick={() => {
                              setSelectedId(h.game_id);
                              setTimeout(() => setPly(h.ply), 0);
                            }}
                            className="flex w-full items-center justify-between rounded-md px-1.5 py-1 text-[12px] text-ink2 transition-colors hover:bg-panel2"
                          >
                            <span className="truncate">{formatDay(h.played_at)} · {h.opponent}</span>
                            <span
                              className="ml-2 shrink-0"
                              style={{
                                color:
                                  h.result === "win"
                                    ? "var(--color-win)"
                                    : h.result === "loss"
                                      ? "var(--color-loss)"
                                      : "var(--color-draw)",
                              }}
                            >
                              {h.result === "win" ? "1–0" : h.result === "loss" ? "0–1" : "½"}
                            </span>
                          </button>
                        ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="text-[12px] leading-relaxed text-ink3">
                  {t("an.posNotFound")}
                </div>
              )}
            </Card>
          )}

          {!desktop && !storeCapture && (
            <div className="rounded-xl border border-dashed border-line2 px-4 py-3 text-[12px] leading-relaxed text-ink3">
              <Cpu size={13} className="mr-1.5 inline" />
              {t("an.demoNote")}
            </div>
          )}
        </div>
      </div>

      <FocusBoard
        open={focused}
        onClose={() => setFocused(false)}
        title={t("an.title")}
        subtitle={headerSub}
        frameWidth="var(--board-col)"
        above={playerLine(true)}
        below={
          <>
            {playerLine(false)}
            {variationHint}
            {boardControls(true)}
          </>
        }
      >
        {boardRow("analysis-focus")}
      </FocusBoard>

      {sharing && <ShareDialog subject={sharing} onClose={() => setSharing(null)} />}
      {editing && (
        <Suspense fallback={null}>
          <PositionEditor
            initialFen={fen}
            onClose={() => setEditing(false)}
            onAnalyze={({ fen: next }) => openPosition(next)}
            onPlay={onPlay ? ({ fen: next, chess960 }) => onPlay(next, chess960) : undefined}
          />
        </Suspense>
      )}
    </div>
  );
}
