/**
 * Insights im Diagramm-Modus · das Profil.
 *
 * Die eine Stelle, an der der Entwurf die Form der App bewusst ändert: Aus dem
 * Netzdiagramm der Spieler-DNA werden sechs gestapelte Skalen. Sechs benannte
 * Achsen mit je einem Vergleichswert liest man auf Bahnen zuverlässig ab und
 * im Netz nur ungefähr; jede Zeile ist direkt beschriftet, deshalb braucht es
 * keine Legende. Der violette Strich ist dasselbe Maß für das Gegnerfeld — er
 * steht nur dort, wo er sich berechnen lässt.
 *
 * Genauigkeit und Patzerquote bekommen zwei getrennte Kurven. Zwei Größen mit
 * verschiedenen Skalen in ein Bild mit zwei Achsen zu legen ist der häufigste
 * Diagrammfehler überhaupt; zwei kleine Bilder untereinander kosten nichts und
 * lügen nicht.
 *
 * Die Reiterleiste wird zum Register mit Marke an der Kante. Diese Datei setzt
 * die Übersicht; die fünf Tiefenreiter stehen in `blatt/insights/` und bringen
 * ihren eigenen Formularkopf mit — Kolumnentitel und Register sind Hülle und
 * bleiben hier.
 *
 * Zwei Dinge der gewöhnlichen Übersicht haben hier lange gefehlt und stehen
 * jetzt am Fuß der linken Spalte:
 *
 * · Der Kurzbericht — zwei Sätze über die ganze Historie und die drei Zahlen,
 *   auf denen sie stehen. Im Buchsatz ist das der Vorspann des Kapitels und
 *   keine Karte.
 * · Der Schlüsselmoment — die eine Stelle, an der eine Partie gekippt ist,
 *   mit dem Weg dorthin. Er ist der einzige Griff auf diesem Blatt, der aus
 *   den Insights hinausführt, und deshalb steht er als Weg und nicht als
 *   Knopf.
 */
import type { ReactNode } from "react";
import { Sparkles } from "lucide-react";
import {
  Ergebniskasten,
  Feldname,
  Figur,
  Formularkopf,
  Kennzahlen,
  Kolumnentitel,
  Kurve,
  Rubrik,
  Weg,
  type Feld,
} from "../../components/blatt/Satz";
import { useI18n } from "../../lib/i18n";
import { de } from "../../lib/format";
import WertungsverlaufBlatt, { type WertungsverlaufProps } from "./insights/WertungsverlaufBlatt";
import "../../components/blatt/blatt.css";

export interface DnaZeile {
  name: string;
  wert: number;
  /** Dasselbe Maß für das Gegnerfeld · null, wo es sich nicht rechnen lässt. */
  feld: number | null;
  /** Zu wenig Daten · die Zeile steht blass, mit Sternchen und Legende. */
  gedaempft?: boolean;
}

export interface Kennzahl {
  name: string;
  wert: string;
  /** Woraus die Zahl kommt · fehlt, wo die Beschriftung schon alles sagt. */
  neben?: string;
}

export interface InsightsReiter {
  id: string;
  name: string;
  /** Trägt das Plus-Zeichen · gesperrte Tiefenreiter. */
  plus: boolean;
}

export interface InsightsBlattProps {
  mobile: boolean;
  kopfRechts: ReactNode;
  reiter: InsightsReiter[];
  aktiv: string;
  onReiter: (id: string) => void;
  felder: Feld[];
  /** Die schwächste Achse · der Kasten rechts. */
  schwaechste: string;
  dna: DnaZeile[];
  dnaNote: string;
  /** Woraus das gerechnet ist · vier Kennzahlen nebeneinander. */
  grundlage: Kennzahl[];
  /**
   * Der Kurzbericht · zwei Sätze über die ganze Historie, darunter die drei
   * Zahlen, auf denen sie stehen. `fokus` fehlt, solange keine Achse als
   * schwächste feststeht.
   */
  bericht: { text: string; fokus: string | null; deckung: Kennzahl[] };
  /**
   * Der Schlüsselmoment · ohne ihn steht die Rubrik nicht da. Eine leere
   * Rubrik ist kein Abschnitt.
   */
  schluesselmoment?: { text: string; weg: string; onWeg: () => void };
  /** Genauigkeit nach Phase · drei Kennzahlen. */
  phasen: Kennzahl[];
  /** Die Befunde · als fertige Blöcke von der Seite. */
  befunde: ReactNode;
  /** Woraus die Befunde gerechnet sind · „aus den letzten N Tagen, M Partien". */
  befundeZeitraum?: ReactNode;
  genauigkeit: number[];
  patzer: number[];
  kurvenNote: string;
  monateNote: string;
  /** Der Ratingverlauf · auf der Übersicht über die volle Breite, unter den Spalten. */
  wertungsverlauf?: WertungsverlaufProps;
  /** Auf einem Tiefenreiter steht hier dessen Blatt · siehe blatt/insights/. */
  kinder?: ReactNode;
}

/** Eine Monatskurve mit ihren beiden Randwerten · zweimal auf diesem Blatt. */
function Monatsfigur({
  titel,
  werte,
  einheit,
  farbe,
  unten,
}: {
  titel: string;
  werte: number[];
  einheit: string;
  farbe: string;
  unten: string;
}) {
  if (werte.length < 2) return null;
  return (
    <Figur
      titel={titel}
      rechts={`${de(werte[werte.length - 1])}${einheit}`}
      links={`${de(werte[0])}${einheit}`}
      unten={unten}
    >
      <Kurve werte={werte} farbe={farbe} />
    </Figur>
  );
}

export default function InsightsBlatt({
  mobile,
  kopfRechts,
  reiter,
  aktiv,
  onReiter,
  felder,
  schwaechste,
  dna,
  dnaNote,
  grundlage,
  bericht,
  schluesselmoment,
  phasen,
  befunde,
  befundeZeitraum,
  genauigkeit,
  patzer,
  kurvenNote,
  monateNote,
  kinder,
  wertungsverlauf,
}: InsightsBlattProps) {
  const { t } = useI18n();

  const register = (
    <div className="mt-3.5 flex border-b border-line">
      {reiter.map((r) => {
        const an = r.id === aktiv;
        return (
          <button
            key={r.id}
            type="button"
            onClick={() => onReiter(r.id)}
            aria-current={an ? "page" : undefined}
            className={`relative flex min-h-11 flex-1 items-center justify-center gap-1.5 text-[12.5px] ${
              an ? "font-semibold text-ink" : "text-ink3 hover:text-ink2"
            }`}
          >
            {/* Marke an der Kante, wie im Register der Hülle. */}
            {an && <span aria-hidden className="absolute inset-x-2.5 -bottom-px h-[2px] bg-ink" />}
            <span className="truncate">{r.name}</span>
            {!an && r.plus && <Sparkles size={11} className="shrink-0 text-accent" />}
          </button>
        );
      })}
    </div>
  );

  const dnaBlock = (
    <div>
      <Rubrik>{t("dna.title")}</Rubrik>
      <div className="flex items-baseline gap-[11px] border-b border-line pb-[5px] pt-2">
        <span className="blatt-feld w-[86px] flex-none text-ink3">{t("blatt.axis")}</span>
        <span className="blatt-feld flex-1 text-ink3">0 – 100</span>
        <span className="blatt-feld w-[26px] text-end text-ink3">{t("dna.you")}</span>
        <span
          className="blatt-feld w-[34px] truncate text-end"
          style={{ color: "var(--color-violet)" }}
        >
          {t("dna.field")}
        </span>
      </div>
      {dna.map((zeile, index) => (
        <div
          key={zeile.name}
          className={`flex h-[38px] items-center gap-[11px] text-[12.5px] ${
            index === dna.length - 1 ? "" : "border-b border-line"
          }`}
        >
          <span
            className={`w-[86px] flex-none truncate ${zeile.gedaempft ? "italic text-ink3" : "text-ink2"}`}
            title={zeile.gedaempft ? t("dna.damped") : undefined}
            data-damped={zeile.gedaempft ? "" : undefined}
          >
            {zeile.name}
            {zeile.gedaempft && " *"}
          </span>
          <span className="relative h-[11px] min-w-0 flex-1 border-b border-line2">
            <span
              className={`absolute bottom-0 start-0 h-[9px] ${zeile.gedaempft ? "bg-ink3 opacity-40" : "bg-ink"}`}
              style={{ width: `${Math.max(0, Math.min(100, zeile.wert))}%` }}
            />
            {zeile.feld != null && (
              <span
                className="absolute -bottom-[3px] h-[17px] w-[2px]"
                style={{
                  insetInlineStart: `${Math.max(0, Math.min(100, zeile.feld))}%`,
                  background: "var(--color-violet)",
                }}
              />
            )}
          </span>
          <span
            className={`blatt-zahl w-[26px] flex-none text-end text-[13.5px] ${
              zeile.gedaempft ? "text-ink3" : "text-ink"
            }`}
          >
            {zeile.wert}
          </span>
          <span
            className="blatt-zahl w-[34px] flex-none text-end text-[11px]"
            style={{ color: zeile.feld != null ? "var(--color-violet)" : "var(--color-ink3)" }}
          >
            {zeile.feld ?? "—"}
          </span>
        </div>
      ))}
      {dna.some((zeile) => zeile.gedaempft) && (
        <div className="mt-2.5 text-[10.5px] italic leading-[1.6] text-ink3" data-testid="dna-damped">
          {t("dna.dampedLegend", {
            axes: dna
              .filter((zeile) => zeile.gedaempft)
              .map((zeile) => zeile.name)
              .join(", "),
          })}
        </div>
      )}
      <div className="mt-2.5 text-[10.5px] leading-[1.6] text-ink3">{dnaNote}</div>
    </div>
  );

  const titelUndRegister = (
    <>
      <Kolumnentitel links={t("blatt.insightsTitle")} rechts={kopfRechts} />
      {register}
    </>
  );

  const kopf = (
    <>
      {titelUndRegister}
      <div className="mt-4 flex items-end">
        <div className="min-w-0 flex-1">
          <Formularkopf
            felder={mobile ? felder.slice(0, 2) : felder}
            spalten={mobile ? "1fr 1fr" : "1fr 1.2fr 1.4fr 1.4fr"}
          />
        </div>
        {/* Die schwächste Achse ist ein Wort · der Kasten misst sich an ihm
            und nicht an einer festen Breite, sonst steht dort „Verwertu…". */}
        <div className={`flex-none border-s border-line ${mobile ? "ps-2.5" : "ps-3.5"}`}>
          <Feldname>{t("blatt.weakest")}</Feldname>
          <div className={`mt-1.5 ${mobile ? "min-w-[78px]" : "min-w-[96px]"}`}>
            <Ergebniskasten
              hoehe={mobile ? 27 : 32}
              gross={mobile ? 12 : 13}
              wort
              maxBreite={mobile ? 124 : 168}
            >
              {schwaechste}
            </Ergebniskasten>
          </div>
        </div>
      </div>
    </>
  );

  // Ein Tiefenreiter bringt seinen eigenen Formularkopf mit · nur er weiß,
  // welche vier Zahlen seine Frage beantworten. Gemeinsam bleiben der
  // Kolumnentitel und das Register: Sie sind die Hülle, nicht die Seite.
  if (kinder) {
    return (
      <div
        className={`mx-auto flex min-h-full max-w-[1280px] flex-col ${
          mobile ? "px-3.5 pb-6 pt-3" : "px-10 pb-[22px] pt-6"
        }`}
      >
        {titelUndRegister}
        <div className="pt-5">{kinder}</div>
      </div>
    );
  }

  const links = (
    <div className={mobile ? "flex flex-col gap-6" : "flex w-[404px] flex-none flex-col justify-between gap-6"}>
      {dnaBlock}
      {grundlage.length > 0 && (
        <div>
          <Rubrik>{t("blatt.basis")}</Rubrik>
          <Kennzahlen zahlen={grundlage} gross={15} />
        </div>
      )}
      {phasen.length > 0 && (
        <div>
          <Rubrik>{t("blatt.accuracyByPhase")}</Rubrik>
          <Kennzahlen zahlen={phasen} gross={17} />
        </div>
      )}
      <div>
        <Rubrik>{t("ins.reportTitle")}</Rubrik>
        <div className="buch mt-2 text-[14px] leading-[1.55] text-ink2">{bericht.text}</div>
        {bericht.fokus && (
          <div className="buch mt-1.5 text-[13.5px] leading-[1.55] text-ink3">{bericht.fokus}</div>
        )}
        {bericht.deckung.length > 0 && <Kennzahlen zahlen={bericht.deckung} gross={15} />}
      </div>
      {schluesselmoment && (
        <div>
          <Rubrik>{t("ins.spotlightTitle")}</Rubrik>
          <div className="mt-2 text-[12.5px] leading-[1.6] text-ink3">
            {schluesselmoment.text}
          </div>
          <Weg onClick={schluesselmoment.onWeg}>{schluesselmoment.weg}</Weg>
        </div>
      )}
    </div>
  );

  const rechts = (
    <div className="flex min-w-0 flex-1 flex-col">
      <Rubrik>{t("blatt.strongestFindings")}</Rubrik>
      <div className="mt-0.5">{befunde}</div>
      {befundeZeitraum}
      <div className="flex-1" />
      <Monatsfigur
        titel={t("blatt.accuracyByMonth")}
        werte={genauigkeit}
        einheit=" %"
        farbe="var(--color-ink)"
        unten={monateNote}
      />
      <Monatsfigur
        titel={t("blatt.blundersPer100")}
        werte={patzer}
        einheit=""
        farbe="var(--color-loss)"
        unten={monateNote}
      />
      <div className="mt-2.5 border-t border-line pt-2 text-[10.5px] leading-[1.6] text-ink3">
        {kurvenNote}
      </div>
    </div>
  );

  if (mobile) {
    return (
      <div className="flex flex-col px-3.5 pb-6 pt-3">
        {kopf}
        <div className="mt-4">{links}</div>
        <div className="mt-6">{rechts}</div>
        {wertungsverlauf && (
          <div className="mt-6">
            <WertungsverlaufBlatt {...wertungsverlauf} mobile />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-full max-w-[1280px] flex-col px-10 pb-[22px] pt-6">
      {kopf}
      <div className="flex min-h-0 flex-1 gap-9 pt-5">
        {links}
        {rechts}
      </div>
      {wertungsverlauf && (
        <div className="pt-6">
          <WertungsverlaufBlatt {...wertungsverlauf} mobile={false} />
        </div>
      )}
    </div>
  );
}
