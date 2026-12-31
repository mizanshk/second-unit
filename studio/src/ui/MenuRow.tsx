// A menu and one line of it. With more, the line opens another menu beside it. The arrow keys go from line to line.
import type { ComponentProps, KeyboardEvent } from "react";
import { ChevronIcon } from "../icons";
import "./ui.css";

// From a button at the end of a line they go on from that line. Gives back the line it was on, counted from 0.
const LINES = ".menu-row:not(:disabled), .item-main, .take-foot button";
export const linesOf = (menu: Element) => [...menu.querySelectorAll<HTMLElement>(LINES)];
export function walk(e: KeyboardEvent<HTMLElement>) {
  const now = document.activeElement, all = linesOf(e.currentTarget), i = all.indexOf((now?.closest(".item")?.querySelector(".item-main") ?? now) as HTMLElement), step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (step) { e.preventDefault(); all.at((i + step) % all.length)!.focus(); }
  return i;
}

export const Menu = ({ className = "", ...rest }: ComponentProps<"div">) => <div onKeyDown={walk} {...rest} className={`menu ${className}`.trim()} />;
export const MenuRow = ({ more, children, ...rest }: ComponentProps<"button"> & { more?: boolean }) => (
  <button type="button" {...rest} className={more ? "menu-row more" : "menu-row"} aria-haspopup={more || undefined}>{children}{more && <ChevronIcon />}</button>
);
