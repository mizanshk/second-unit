// A small panel that belongs to a row of the side panel. It opens right under its row, over it where there is no room
// below, or beside it. A press anywhere else closes it, and so do Escape, a second press on the row, and scrolling or folding the row away.
// One that belongs to a button in the top bar starts at its left end, right under the bar, where the panels start as well,
// so their corners lie on each other. It is as wide as what is in it. One that belongs to the timeline stands over its button.
import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { byTab, giveBack } from "./focus";
import { clamp } from "./set/space";
import { isDragging, settle, useStore } from "./store";

const GAP = 6;

// back: closes what is open on top of it, and says whether there was something. Escape does one at a time.
export function Popover({ row, label, close, back, children }: { row: RefObject<HTMLElement | null>; label: string; close: () => void; back?: () => boolean; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null), end = useRef(close), before = useRef(back);
  end.current = close; before.current = back;
  const elsewhere = useStore((s) => s.pick ?? s.panel), first = useRef(elsewhere);
  useEffect(() => { if (elsewhere && elsewhere !== first.current) end.current(); first.current = elsewhere; }, [elsewhere]);

  useLayoutEffect(() => {
    const list = row.current!.closest(".inspector"), bar = row.current!.closest(".topbar"), { style } = el.current!;
    const place = () => {
      const r = row.current!.getBoundingClientRect();
      if (!r.width) return end.current();   // its section or the whole side panel was closed, by keyboard
      if (bar) {
        const from = row.current!.offsetLeft, left = clamp(from, GAP, innerWidth - el.current!.offsetWidth - GAP);
        style.left = `${left}px`; style.top = `${bar.getBoundingClientRect().bottom}px`; style.transformOrigin = `${from - left}px 0`;
        return;
      }
      if (!list) {
        const w = el.current!.offsetWidth, left = clamp(r.left, GAP, innerWidth - w - GAP);
        style.left = `${left}px`; style.bottom = `${innerHeight - r.top + GAP}px`; style.maxHeight = `${r.top - 2 * GAP}px`;
        style.transformOrigin = `${r.left + r.width / 2 - left}px 100%`;
        return;
      }
      const box = list.getBoundingClientRect();
      if (r.bottom < box.top || r.top > box.bottom) return end.current();
      style.width = `${clamp(r.width, 280, 320)}px`;
      const { offsetWidth: w, offsetHeight: h } = el.current!, under = r.bottom + GAP + h <= innerHeight - GAP, over = r.top - GAP - h >= GAP;
      const beside = !under && !over && r.left - 2 * GAP - w >= GAP;
      style.left = `${beside ? r.left - 2 * GAP - w : r.right - w}px`;
      style.top = `${under ? r.bottom + GAP : over ? r.top - GAP - h : clamp(r.top, GAP, innerHeight - h - GAP)}px`;
      style.transformOrigin = `100% ${under ? 0 : over ? "100%" : "50%"}`;
    };
    place();
    const seen = new ResizeObserver(place);
    seen.observe(row.current!);
    window.addEventListener("resize", place); list?.addEventListener("scroll", place);
    return () => { seen.disconnect(); window.removeEventListener("resize", place); list?.removeEventListener("scroll", place); };
  }, []);

  useEffect(() => {
    const by = row.current!, own = el.current!, opener = by.contains(document.activeElement) ? document.activeElement as HTMLElement : by;
    if (byTab(opener)) own.querySelector<HTMLElement>("[tabindex='0']")?.focus({ preventScroll: true });
    const outside = (e: Event) => { const on = e.target as Element; if (!own.contains(on) && !by.contains(on) && !on.closest(".toasts, .beside")) end.current(); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape" && !isDragging() && !e.isComposing && !(e.target as Element).matches(".number, .hex")) { e.preventDefault(); e.stopPropagation(); if (!before.current?.()) end.current(); } };
    window.addEventListener("pointerdown", outside, true); window.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("pointerdown", outside, true); window.removeEventListener("keydown", escape, true);
      settle();
      giveBack(opener);
    };
  }, []);

  return createPortal(<div className="popover float" ref={el} role="dialog" aria-label={label}>{children}</div>, document.querySelector(".app")!);
}
