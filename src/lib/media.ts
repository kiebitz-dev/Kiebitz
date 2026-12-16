import { useSyncExternalStore } from "react";

/**
 * Ob eine Media-Query gerade zutrifft · für die seltenen Fälle, in denen ein
 * Breakpoint nicht nur die Gestalt, sondern den Ort eines Bauteils ändert.
 * Ein Bauteil zweimal einzuhängen und eins per CSS zu verstecken, ginge bei
 * der Engine nicht: Jede Instanz startet ihre eigene Suche.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === "undefined" || !window.matchMedia) return () => {};
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(query).matches,
    () => false
  );
}
