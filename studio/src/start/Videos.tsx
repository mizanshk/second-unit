// The films of this folder, beside the menu.
import type { MouseEvent } from "react";
import { savedAt } from "../format";
import { leaveFor } from "../stage";
import { Beside, type Submenu } from "../ui/Beside";
import { Item, Still } from "../ui/Item";

export type Film = { name: string; address: string; project: string | null; changed: number; still: string | null };

// All of them, newest first. When the studio answers that something went wrong, that is an error here, and never the list.
export async function listFilms(): Promise<Film[]> {
  const res = await fetch("/api/films").catch(() => { throw new Error("The studio has stopped"); });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `The studio answered ${res.status}`);
  return res.json();
}

// The films made in the same folder as the one at this address. A site may lie in a folder of the project. Without such a film: all.
export function ofFolder(films: Film[], address: string) {
  const film = films.find((f) => f.address === address), holds = (a: string, b: string) => a === b || b.startsWith(`${a}/`);
  return film ? films.filter(({ project: p }) => p === film.project || (!!p && !!film.project && (holds(p, film.project) || holds(film.project, p)))) : films;
}

export function Videos({ films, by, done }: { films: Film[]; by: Submenu; done: () => void }) {
  // A plain press only: with Cmd held it opens another tab, and nothing is left behind here.
  const leave = (e: MouseEvent<HTMLAnchorElement>, here: boolean) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); if (here) done(); else leaveFor(e.currentTarget.href); };
  return (
    <Beside by={by} label="Videos in this folder">{films.map((f) => { const here = f.address === location.pathname, at = new Date(f.changed).toISOString(); return (
      <Item key={f.address} name={f.name} says={<time dateTime={at}>{savedAt(at)}</time>} picture={<Still src={f.still} />} on={here} href={f.address} draggable={false} onClick={(e) => leave(e, here)} />); })}</Beside>
  );
}
