/**
 * Puzzles im Diagramm-Modus · der Tagesbogen.
 *
 * Aus dem Fortschrittsbalken wird ein Bogen mit einem Kästchen je Aufgabe:
 * gelöste sind ausgefüllt, die laufende trägt ihre Nummer und steht auf dem
 * Brett. Ein Balken sagt „62 Prozent"; ein Bogen sagt „noch acht". Für ein
 * Tagesziel ist das Zweite die richtige Auskunft.
 *
 * Das Motiv bleibt verdeckt, wenn die Einstellung das will — im Formularsatz
 * wird daraus ein geschwärztes Feld, die Stelle, die man erst freirubbelt.
 *
 * Hier wird gezogen, also ist das Brett ein Brett und kommt fertig von der
 * Seite herein.
 *
 * Der Fokus gehört diesem Blatt, wie die Buchstellung dem Repertoire: Er zeigt
 * dieselben Zeilen um das Brett, die hier daneben stehen, und nicht die
 * Kästen der gewöhnlichen Fassung.
 */
import type { ReactNode } from "react";
import { Check, Lightbulb, Sparkles } from "lucide-react";
import FocusBoard from "../../components/FocusBoard";
import {
  Aufdeckfeld,
  Balken,
  Blatttabelle,
  Ergebniskasten,
  Farbfeld,
  Feldname,
  Formularkopf,
  Fussnote,
  Kolumnentitel,
  Punkt,
  Rubrik,
  Schalterreihe,
  Zugfolge,
  type Feld,
} from "../../components/blatt/Satz";
import { useI18n } from "../../lib/i18n";
import { dateLocale, deInt } from "../../lib/format";
import { themeLabel, type AttemptRow } from "../../lib/puzzles";
import { motifRateColor } from "../../lib/puzzleView";

/** Der Ratingverlauf als Haarlinie · so viele Messpunkte wie vorliegen. */
function Verlauf({ werte, breite = 240, hoehe = 34 }: { werte: number[]; breite?: number; hoehe?: number }) {
  if (werte.length < 2) return null;
  const min = Math.min(...werte);
  const max = Math.max(...werte);
  const spanne = max - min || 1;
  const x = (i: number) => (i / (werte.length - 1)) * breite;
  const y = (v: number) => hoehe - ((v - min) / spanne) * (hoehe - 4) - 2;
  const punkte = werte.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${breite} ${hoehe}`} width="100%" height={hoehe} className="block" aria-hidden="true">
      <polyline points={punkte} fill="none" stroke="var(--color-ink)" strokeWidth="1.25" strokeLinejoin="round" />
    </svg>
  );
}

/** Woran die Meldung unter dem Brett ihre Farbe nimmt · wie im Trainer. */
export type Tonart = "offen" | "richtig" | "hilfe" | "falsch";

/**
 * „hilfe" ist gelöst, aber nicht aus eigener Kraft (Tipp, Lösung oder ein
 * Fehlversuch davor) · Gold wie in der gewöhnlichen Fassung, nicht das Grün
 * eines sauberen Treffers.
 */
const TON: Record<Tonart, string> = {
  offen: "var(--color-line2)",
  richtig: "var(--color-accent)",
  hilfe: "var(--color-gold)",
  falsch: "var(--color-loss)",
};

const TONFARBE: Record<Tonart, string> = {
  offen: "var(--color-ink2)",
  richtig: "var(--color-accent)",
  hilfe: "var(--color-gold)",
  falsch: "var(--color-loss)",
};

export interface MotivZeile {
  name: string;
  quote: number;
}

/** Ein Wort der Auswahl · gewählt steht es kräftig und unterstrichen. */
export interface Auswahlwort {
  label: string;
  aktiv: boolean;
  /** Gehört zu Plus und ist nicht freigeschaltet · das Wort bleibt wählbar. */
  plus?: boolean;
  onClick: () => void;
}

export interface PuzzlesBlattProps {
  mobile: boolean;
  kopfRechts: ReactNode;
  felder: Feld[];
  /** Tagesziel im Kasten rechts · „12 / 20". */
  tagesziel: string;
  /** Wer am Zug ist · über dem Brett steht die Gegenseite. */
  amZug: "white" | "black";
  amZugText: string;
  /**
   * Was die Aufgabe gerade sagt · die Aufforderung, der Tipp, „Leider falsch"
   * oder das Urteil. Ein Satz an einem Strich in seiner Farbe, kein Kasten.
   */
  aufforderung: ReactNode;
  ton: Tonart;
  brett: ReactNode;
  schalter: { label: ReactNode; onClick?: () => void; betont?: boolean }[];
  /** Der Stellungsverlauf · vier Griffe zum Zurückblättern. */
  verlaufSchalter: { label: ReactNode; onClick?: () => void; titel?: string }[];
  /**
   * Teilen und der Fokus · sie stehen am Ende der Verlaufsreihe, weil sie in
   * der gewöhnlichen Fassung genau dort stehen. Fertig von der Seite herein.
   */
  griffe?: ReactNode;
  /** „3 / 5" · die Zählung neben den Griffen. */
  verlaufZaehler: string;
  verlaufNote: string;
  /**
   * Das Fokus-Brett · offen oder zu, mit eigenem Brett (eigene Kennung, siehe
   * die Seite) und den Nebengriffen ohne den Griff zum Fokus.
   */
  fokus: {
    offen: boolean;
    onSchliessen: () => void;
    titel: string;
    untertitel?: string;
    brett: ReactNode;
    griffe?: ReactNode;
  };
  /** Versuche heute, Ziel, und die Nummer der laufenden Aufgabe. */
  heute: number;
  /** Davon heute gelöst · „bearbeitet" und „gelöst" sind zwei Zahlen. */
  geloestHeute: number;
  ziel: number;
  motive: MotivZeile[];
  rating: number;
  ratingDelta: number | null;
  history: number[];
  geloest: number;
  /**
   * Die Lösung in Worten · erst, wenn die Aufgabe vorbei ist.
   *
   * `zeile` ist die ganze Folge, `saetze` nur die Züge des Lösers, zu denen es
   * etwas zu sagen gibt (siehe lib/loesung.ts). Fehlt sie, steht keine Rubrik
   * da · eine leere Rubrik ist kein Abschnitt.
   */
  loesung?: { zeile: string; saetze: { zug: string; satz: string }[] };
  /** Die Theorie zum Motiv · verdeckt, bis sie verlangt wird. */
  motiv?: { titel: string; text: string; offen: boolean; onUmschalten: () => void };
  /**
   * Woraus die nächste Aufgabe kommt · Herkunft, Motiv und das Band aus dem
   * Plan. Gewählt wird auf der Seite, hier steht es als Wörter auf Linien.
   */
  auswahl: {
    quellen: Auswahlwort[];
    motive: Auswahlwort[];
    band?: { lo: number; hi: number; onAufheben: () => void };
  };
  /** Die letzten 25 Versuche · `rows` ist null, solange sie laden. */
  versuche: { open: boolean; onToggle: () => void; rows: AttemptRow[] | null };
}

export default function PuzzlesBlatt({
  mobile,
  kopfRechts,
  felder,
  tagesziel,
  amZug,
  amZugText,
  aufforderung,
  ton,
  brett,
  schalter,
  verlaufSchalter,
  griffe,
  verlaufZaehler,
  verlaufNote,
  fokus,
  heute,
  geloestHeute,
  ziel,
  motive,
  rating,
  ratingDelta,
  history,
  geloest,
  loesung,
  motiv,
  auswahl,
  versuche,
}: PuzzlesBlattProps) {
  const { locale, t } = useI18n();

  // Das Brett ist so groß wie in der gewöhnlichen Fassung · `--board-edge`
  // ist dasselbe Maß, das dort die Spalte deckelt. Ein eigenes, kleineres
  // Maß hätte den Modus zu einer Ansicht gemacht, in der man schlechter
  // sieht.
  // Die Zeilen um das Brett · einmal gebaut, zweimal gesetzt: neben dem
  // Tagesbogen und im Fokus. Dort fehlt nur die Anmerkung zum Verlauf, die
  // Höhe gehört im Fokus dem Brett.
  const obenZeile = (
    <div className="flex items-center gap-[9px]">
      <Farbfeld farbe={amZug === "white" ? "black" : "white"} kante={11} />
      <span className="text-[14px] text-ink">
        {amZug === "white" ? t("common.black") : t("common.white")}
      </span>
    </div>
  );

  const untenZeilen = (imFokus: boolean) => (
    <>
      <div className={`flex items-center gap-[9px] ${imFokus ? "" : "pt-[9px]"}`}>
        <Farbfeld farbe={amZug} kante={11} />
        <span className="text-[14px] text-ink">{amZugText}</span>
      </div>
      {/* Feste Mindesthöhe für zwei Zeilen · der Tipp ist länger als die
          Aufforderung, und im Fokus rechnet das Brett mit dieser Höhe. */}
      <div
        className="buch mt-2 flex min-h-[46px] items-center border-s-2 ps-3 text-[14px] italic leading-[1.4]"
        style={{ borderColor: TON[ton], color: TONFARBE[ton] }}
        data-ton={ton}
      >
        {/* Ein Zeichen vor dem Urteil · Haken nur für den sauberen Treffer. */}
        {ton === "richtig" && <Check size={15} aria-hidden className="me-2 shrink-0" />}
        {ton === "hilfe" && <Lightbulb size={15} aria-hidden className="me-2 shrink-0" />}
        <span className="min-w-0">{aufforderung}</span>
      </div>
      <div className="mt-3">
        <Schalterreihe eintraege={schalter} />
      </div>
    </>
  );

  const verlauf = (imFokus: boolean) => (
    <div className={imFokus ? "" : "mt-3 border-t border-line pt-3"}>
      <div className="flex items-baseline justify-between gap-3">
        <Feldname>{t("pz.positionHistory")}</Feldname>
        <span className="blatt-zahl text-[11px] text-ink3">{verlaufZaehler}</span>
      </div>
      <div className="mt-2">
        <Schalterreihe eintraege={verlaufSchalter} griffe={imFokus ? fokus.griffe : griffe} />
      </div>
      {!imFokus && <p className="mt-2 text-[11px] leading-[1.55] text-ink3">{verlaufNote}</p>}
    </div>
  );

  // Das Brett ist so groß wie in der gewöhnlichen Fassung · `--board-edge`
  // ist dasselbe Maß, das dort die Spalte deckelt. Ein eigenes, kleineres
  // Maß hätte den Modus zu einer Ansicht gemacht, in der man schlechter
  // sieht.
  const brettSpalte = (
    <div className={mobile ? "flex flex-col" : "flex w-[var(--board-edge)] max-w-full flex-none flex-col"}>
      <div className="pb-[9px]">{obenZeile}</div>
      {brett}
      {untenZeilen(false)}
      <div className="flex-1" />
      {verlauf(false)}
    </div>
  );

  const fokusBogen = (
    <FocusBoard
      open={fokus.offen}
      onClose={fokus.onSchliessen}
      title={fokus.titel}
      subtitle={fokus.untertitel}
      above={obenZeile}
      below={
        <>
          <div>{untenZeilen(true)}</div>
          {verlauf(true)}
        </>
      }
    >
      {fokus.brett}
    </FocusBoard>
  );

  const bogen = (
    <div>
      <Rubrik>{t("blatt.dailySheet")}</Rubrik>
      <div className="mt-3 flex flex-wrap gap-[7px]">
        {Array.from({ length: Math.max(ziel, heute + 1) }, (_, index) => {
          const fertig = index < heute;
          const jetzt = index === heute;
          return (
            <span
              key={index}
              aria-hidden
              className={`flex h-[30px] w-[30px] items-center justify-center border ${
                jetzt ? "border-ink" : "border-line2"
              }`}
              style={{ background: fertig ? "var(--color-ink)" : "transparent" }}
            >
              {jetzt && <span className="blatt-zahl text-[11px] text-ink">{deInt(index + 1)}</span>}
            </span>
          );
        })}
      </div>
      <div className="mt-2 text-[11px] text-ink3">
        {t("blatt.sheetNote", {
          done: deInt(heute),
          solved: deInt(geloestHeute),
          left: deInt(Math.max(0, ziel - heute)),
        })}
      </div>
    </div>
  );

  const motivBlock = motive.length > 0 && (
    <div>
      <Rubrik>{t("blatt.hitRateByTheme")}</Rubrik>
      <div className="mt-1.5">
        {motive.map((motiv) => (
          <div
            key={motiv.name}
            className="flex h-[30px] items-center gap-2.5 border-b border-line text-[12.5px]"
          >
            <span className="w-24 flex-none truncate text-ink2">{motiv.name}</span>
            <span className="min-w-0 flex-1">
              <Balken anteil={motiv.quote} farbe={motifRateColor(motiv.quote)} />
            </span>
            <span className="blatt-zahl w-[34px] flex-none text-end text-ink">
              {deInt(Math.round(motiv.quote))} %
            </span>
          </div>
        ))}
      </div>
    </div>
  );

  const ratingBlock = (
    <div>
      <Rubrik>{t("pz.yourRatingTitle")}</Rubrik>
      <div className="mt-2.5 flex items-end gap-4">
        <span className="blatt-zahl text-[26px] font-medium leading-none text-ink">
          {deInt(rating)}
        </span>
        {ratingDelta != null && ratingDelta !== 0 && (
          <span
            className="blatt-zahl pb-[3px] text-[12.5px]"
            style={{ color: ratingDelta > 0 ? "var(--color-win)" : "var(--color-loss)" }}
          >
            {ratingDelta > 0 ? "+" : "−"}
            {deInt(Math.abs(ratingDelta))}
          </span>
        )}
        <span className="min-w-0 flex-1 border-y border-line py-1.5">
          <Verlauf werte={history} hoehe={mobile ? 26 : 34} />
        </span>
      </div>
      <div className="mt-2 text-[11px] text-ink3">
        {t("blatt.ratingNote", { points: deInt(history.length), solved: deInt(geloest) })}
      </div>
    </div>
  );

  const loesungBlock = loesung && (
    <div>
      <Rubrik>{t("pz.solutionTitle")}</Rubrik>
      <div className="mt-2">
        <Zugfolge gross={15}>{loesung.zeile}</Zugfolge>
      </div>
      {/* Die Sätze ohne eigene Beschriftung · jeder nennt seinen Zug selbst,
          und ein Etikett „21.Rxc1" über „Rxc1 schlägt die Dame" sagte ihn
          zweimal. Die Zugfolge darüber sagt, wo er steht. */}
      {loesung.saetze.length > 0 && (
        <div className="buch mt-2.5 flex flex-col gap-1 border-s-2 border-line2 ps-[11px] text-[14px] leading-[1.5] text-ink2">
          {loesung.saetze.map((eintrag) => (
            <p key={eintrag.zug}>{eintrag.satz}</p>
          ))}
        </div>
      )}
    </div>
  );

  // Das Motiv steht im Satz der Seite wie der Hinweis im Endspiel: verdeckt
  // hinter seiner Rubrik, bis man es aufdeckt. Heißt die Rubrik das Motiv beim
  // Namen, ist es schon aufgedeckt · sonst trägt sie nur „Das Motiv".
  const motivTheorieBlock = motiv && (
    <Aufdeckfeld
      titel={motiv.titel}
      offen={motiv.offen}
      onUmschalten={motiv.onUmschalten}
      wegAuf={t("theory.show")}
      wegZu={t("theory.hide")}
      verdeckt={t("pz.theoryCovered")}
    >
      <div className="buch text-[14px] leading-[1.55] text-ink2">{motiv.text}</div>
    </Aufdeckfeld>
  );

  /** Eine Zeile Wörter · wie das Schlagwortregister, das gewählte kräftig. */
  const wortzeile = (woerter: Auswahlwort[]) => (
    <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 border-b border-line pb-[3px] text-[12.5px]">
      {woerter.map((wort) => (
        <button
          key={wort.label}
          type="button"
          onClick={wort.onClick}
          aria-pressed={wort.aktiv}
          className={`inline-flex min-h-11 items-center gap-1 ${
            wort.aktiv
              ? "text-ink underline"
              : "text-ink3 hover:text-ink"
          }`}
        >
          {wort.label}
          {wort.plus && <Sparkles size={10} className="shrink-0 text-accent" />}
        </button>
      ))}
    </div>
  );

  const auswahlBlock = (
    <div>
      <Rubrik
        weg={auswahl.band ? t("pz.bandClear") : undefined}
        onWeg={auswahl.band?.onAufheben}
      >
        {t("pz.filter")}
      </Rubrik>
      {wortzeile(auswahl.quellen)}
      {wortzeile(auswahl.motive)}
      {auswahl.band && (
        <div className="mt-2 border-s-2 border-accent ps-3 text-[12.5px] text-accent">
          {t("pz.bandActive", { lo: deInt(auswahl.band.lo), hi: deInt(auswahl.band.hi) })}
        </div>
      )}
      <Fussnote>{t("pz.bandInfo")}</Fussnote>
    </div>
  );

  // Der Verlauf liegt zu wie in der gewöhnlichen Fassung · geladen wird er
  // erst, wenn jemand ihn aufschlägt. Aufgeschlagen ist er eine Tabelle im
  // Turnierbuchsatz: Punkt, Motiv, Zeitpunkt, Schwierigkeit, Wertung.
  const versuchBlock = (
    <Aufdeckfeld
      titel={t("pz.history")}
      offen={versuche.open}
      onUmschalten={versuche.onToggle}
      wegAuf={t("pz.historyShow")}
      wegZu={t("pz.historyHide")}
      verdeckt={t("pz.historyHint")}
    >
      {versuche.rows == null ? (
        <div className="text-[12.5px] text-ink3">{t("common.loading")}</div>
      ) : versuche.rows.length === 0 ? (
        <div className="text-[12.5px] text-ink3">{t("pz.noAttempts")}</div>
      ) : (
        <div className="max-h-[340px] overflow-y-auto">
          <Blatttabelle
            spalten={[
              { label: "", breite: 14 },
              { label: t("blatt.motif") },
              { label: t("games.colDate"), breite: 92, zahl: true, blass: true },
              { label: t("blatt.difficulty"), breite: mobile ? 44 : 84, zahl: true, rechts: true },
              { label: "±", breite: 36, zahl: true, rechts: true },
            ]}
            zeilen={versuche.rows.map((row) => {
              const delta = row.rating_after - row.rating_before;
              return [
                <Punkt key="p" ergebnis={row.solved ? "win" : "loss"} />,
                row.themes
                  .slice(0, 2)
                  .map((theme) => themeLabel(theme, locale))
                  .join(" · ") || row.puzzle_id,
                new Date(row.ts * 1000).toLocaleString(dateLocale(), {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                }),
                row.puzzle_rating > 0 ? deInt(row.puzzle_rating) : "—",
                <span
                  key="d"
                  style={{ color: delta >= 0 ? "var(--color-win)" : "var(--color-loss)" }}
                >
                  {delta >= 0 ? "+" : "−"}
                  {deInt(Math.abs(delta))}
                </span>,
              ];
            })}
          />
        </div>
      )}
    </Aufdeckfeld>
  );

  const kopf = (
    <>
      <Kolumnentitel links={t("blatt.puzzlesTitle")} rechts={kopfRechts} />
      <div className="mt-4 flex items-end">
        <div className="min-w-0 flex-1">
          <Formularkopf
            felder={mobile ? felder.slice(0, 2) : felder}
            spalten={mobile ? "1fr 1fr" : "1fr 1.2fr 1.4fr 1.2fr"}
          />
        </div>
        <div className={`flex-none border-s border-line ${mobile ? "w-[70px] ps-2.5" : "w-[120px] ps-3.5"}`}>
          <Feldname>{t("dash.puzzleGoal")}</Feldname>
          <div className="mt-1.5">
            <Ergebniskasten hoehe={mobile ? 27 : 32} gross={mobile ? 13 : 15}>
              {tagesziel}
            </Ergebniskasten>
          </div>
        </div>
      </div>
    </>
  );

  if (mobile) {
    return (
      <div className="flex flex-col px-3.5 pb-6 pt-3">
        {kopf}
        <div className="mt-3.5">{brettSpalte}</div>
        {loesungBlock && <div className="mt-4">{loesungBlock}</div>}
        {motivTheorieBlock && <div className="mt-4">{motivTheorieBlock}</div>}
        <div className="mt-4">{bogen}</div>
        {motivBlock && <div className="mt-4">{motivBlock}</div>}
        <div className="mt-4">{ratingBlock}</div>
        <div className="mt-4">{auswahlBlock}</div>
        <div className="mt-4">{versuchBlock}</div>
        {fokusBogen}
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-full max-w-[1240px] flex-col px-10 pb-[22px] pt-6">
      {kopf}
      <div className="flex min-h-0 flex-1 gap-9 pt-5">
        {brettSpalte}
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-6">
          {bogen}
          {loesungBlock}
          {motivTheorieBlock}
          {motivBlock}
          {ratingBlock}
          {auswahlBlock}
          {versuchBlock}
        </div>
      </div>
      {fokusBogen}
    </div>
  );
}
