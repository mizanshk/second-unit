// A part of the side panel under a heading that opens and closes it. The sections below glide to where they belong.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronIcon } from "../icons";
import "./ui.css";

export const slide = (open: boolean) => ({ duration: open ? 280 : 200, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });   // as long as the arrow in the head takes
const SOLID = "var(--panel-solid)";   // a moving section hides the rows it passes over

export type Tops = Map<Element, number>;
export function topsBelow(section: Element): Tops {
  const tops: Tops = new Map();
  for (let n = section.nextElementSibling; n; n = n.nextElementSibling) tops.set(n, n.getBoundingClientRect().top);
  return tops;
}
// The layout has changed at once. The sections below travel there from where they were, even if they were still moving.
export function glide(tops: Tops, open: boolean) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (const [n, top] of tops) {
    for (const a of n.getAnimations()) a.cancel();
    if (!still) n.animate({ transform: [`translateY(${top - n.getBoundingClientRect().top}px)`, "none"], backgroundColor: [SOLID, SOLID] }, slide(open));
  }
}

export function Section({ title, header, children }: { title: ReactNode; header?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const section = useRef<HTMLElement>(null), body = useRef<HTMLDivElement>(null), tops = useRef<Tops | null>(null);
  const toggle = () => { tops.current = "keyed" in document.documentElement.dataset ? null : topsBelow(section.current!); setOpen(!open); };   // what a key does happens at once
  useLayoutEffect(() => {
    if (!tops.current) return;
    glide(tops.current, open); tops.current = null;
    if (open) body.current!.animate({ opacity: [0, 1] }, slide(true));
    else body.current!.animate({ display: ["block", "block"], position: ["absolute", "absolute"], insetInline: ["0px", "0px"], opacity: [1, 0] }, 80);   // the rows are still seen as they go
  }, [open]);
  return (
    <section className="section" ref={section}>
      <h2><button className="section-head" data-header={header} aria-expanded={open} onClick={toggle}><span>{title}</span><ChevronIcon /></button></h2>
      <div ref={body} hidden={!open}>{children}</div>
    </section>
  );
}
