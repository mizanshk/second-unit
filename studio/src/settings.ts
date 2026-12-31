// What is chosen in the settings for every film, and kept by the studio, so that an agent's renders go by it too.
import { useSyncExternalStore } from "react";
import type { Kind } from "./store";

export type Settings = { quality: Kind; renders: string | null; tag: boolean; version: string; installed: boolean };   // renders: a folder, or null for each film's own. installed: as a package, which can be updated
let now: Settings = { quality: "medium", renders: null, tag: true, version: "", installed: false };
const told = new Set<() => void>(), listen = (f: () => void) => { told.add(f); return () => told.delete(f); };
async function ask(path: string, how?: RequestInit) {
  const res = await fetch(`/api/settings${path}`, how).catch(() => { throw new Error("The studio has stopped"); }), said = await res.json();
  if (!res.ok) throw new Error(said.error);
  now = said;
  for (const f of [...told]) f();
}
export const loadSettings = (open = false) => ask(open ? "?open" : "").catch(() => {});   // open: they are looked at, so the folder window gets ready
export const change = (what: Partial<Settings>) => ask("", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(what) });
export const chooseFolder = (signal: AbortSignal) => ask("/folder", { method: "POST", signal });
export const newer = async (signal: AbortSignal): Promise<string | null> => { const res = await fetch("/api/settings/newer", { signal }), said = await res.json(); if (!res.ok) throw new Error(said.error); return said.newer; };
export const useSettings = () => useSyncExternalStore(listen, () => now);
loadSettings();
