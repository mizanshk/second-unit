// Light or dark around the film, as chosen in the settings. Dark until something else is chosen.
import { useSyncExternalStore } from "react";

declare function dress(): void;   // in index.html, so that it is there before the first picture of the page
export const APPEARANCES = ["System", "Light", "Dark"] as const;
export type Appearance = (typeof APPEARANCES)[number];
const KEPT = "appearance", root = document.documentElement, told = new Set<() => void>();
const kept = () => APPEARANCES.find((a) => a.toLowerCase() === localStorage.getItem(KEPT)) ?? "Dark";

function change() {
  root.dataset.dressing = "";
  dress();
  for (const f of [...told]) f();
  requestAnimationFrame(() => requestAnimationFrame(() => delete root.dataset.dressing));
}
export function setAppearance(a: Appearance) { localStorage.setItem(KEPT, a.toLowerCase()); change(); }
matchMedia("(prefers-color-scheme: light)").addEventListener("change", change);
addEventListener("storage", (e) => { if (e.key === KEPT) change(); });   // chosen in another tab

const listen = (f: () => void) => { told.add(f); return () => told.delete(f); };
export const useAppearance = () => useSyncExternalStore(listen, kept);
export const useTheme = () => useSyncExternalStore(listen, () => root.dataset.theme);   // for what is drawn by hand
