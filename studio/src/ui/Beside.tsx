// A list beside the menu or panel its row is in. It opens under a pointer that rests on the row, by a click or the right arrow.
import { Children, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { walk } from "./MenuRow";
import "./ui.css";

const REST = 100, GRACE = 300, GAP = 4, EDGE = 6;   // ms on the row before it opens; ms on the way to the list; px

export type Submenu = ReturnType<typeof useSubmenu>;
export function useSubmenu() {
  const [open, setOpen] = useState<false | "pointer" | "keys">(false), row = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null), timer = useRef(0), from = useRef([0, 0]);
  const later = (f: () => void, ms: number) => { clearTimeout(timer.current); timer.current = window.setTimeout(f, ms); }, hold = () => clearTimeout(timer.current), close = () => { hold(); setOpen(false); };
  useEffect(() => hold, []);
  // From the row to the list, on either side, the pointer may cross other rows. As long as it heads for the list, that isn't leaving.
  const heads = (x: number, y: number) => {
    const to = list.current?.getBoundingClientRect(), [x0, y0] = from.current, side = !to ? x0 : to.left > x0 ? to.left : to.right;
    if (!to || (x - x0) * (side - x0) <= 0 || (to.left <= x0 && to.right >= x0)) return false;
    const u = (x - x0) / (side - x0);
    return y >= y0 + (to.top - y0) * u - 4 && y <= y0 + (to.bottom - y0) * u + 4;
  };
  const back = () => { if (open) { close(); row.current?.focus({ preventScroll: true }); } return !!open; };
  return {
    open, row, list, hold, back, close,
    onRow: {
      onClick: (e: MouseEvent) => { hold(); setOpen(e.detail ? "pointer" : "keys"); },
      onKeyDown: (e: KeyboardEvent) => { if (e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); setOpen("keys"); } },
      onPointerEnter: (e: PointerEvent) => { if (e.pointerType === "mouse") later(() => setOpen((is) => is || "pointer"), REST); },
      onPointerMove: (e: PointerEvent) => { from.current = [e.clientX, e.clientY]; },   // the last place on the row
      onPointerLeave: hold,
    },
    onMenu: (e: PointerEvent) => {
      if (!open || e.pointerType !== "mouse" || row.current!.contains(e.target as Node)) return;
      if (heads(e.clientX, e.clientY)) later(close, GRACE); else close();
    },
  };
}

// Beside the menu, on the side with room and level with its row, or right under the row where the window is too narrow for that.
export function Beside({ by: { list, row, open, hold, back }, label, children }: { by: Submenu; label: string; children: ReactNode }) {
  useLayoutEffect(() => {
    const place = () => {
      const { style, offsetWidth: w, scrollHeight: high } = list.current!, menu = row.current!.closest(".popover, .sheet")!.getBoundingClientRect(), r = row.current!.getBoundingClientRect(), room = parseFloat(getComputedStyle(list.current!).paddingTop);
      const side = [menu.right + GAP, menu.left - GAP - w].find((x) => x >= EDGE && x + w <= innerWidth - EDGE), top = side === undefined ? r.bottom : Math.max(EDGE, Math.min(r.top - room, innerHeight - EDGE - high));
      style.left = `${side ?? Math.max(EDGE, Math.min(menu.left, innerWidth - w - EDGE))}px`; style.top = `${top}px`; style.maxHeight = `${innerHeight - top - EDGE}px`;
      style.transformOrigin = side === undefined ? "50% 0" : `${side > menu.left ? 0 : "100%"} ${r.top + r.height / 2 - top}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [Children.count(children)]);
  useEffect(() => { if (open === "keys") list.current!.querySelector<HTMLElement>("a, button")?.focus({ preventScroll: true }); }, [open]);
  const keyDown = (e: KeyboardEvent<HTMLElement>) => { walk(e); if (e.key === "ArrowLeft" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); back(); } };
  return createPortal(<div className="popover beside float" ref={list} role="group" aria-label={label} onPointerEnter={hold} onKeyDown={keyDown}><ul className="items">{children}</ul></div>, document.querySelector(".app")!);
}
