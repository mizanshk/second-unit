// A window in front of everything, for one thing at a time. Escape, a press beside it and the X close it, and the keyboard goes
// back to where it was. It can have a second page: that one pushes the first out to the left while the window takes its size, and
// the arrow or Escape pushes it back. By keyboard it is there at once.
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { isSave } from "./focus";
import { BackIcon } from "./icons";
import { Button } from "./ui/Button";
import { Shut } from "./ui/Shut";

export function Modal({ title: first, close, next, children }: { title: string; close: () => void; next?: { title: string; on: boolean; back: () => void; children: ReactNode }; children: ReactNode }) {
  const el = useRef<HTMLElement>(null), left = useRef<HTMLElement>(null), leaving = useRef(false), giveBack = useRef(() => {});
  // Closed with the mouse, the page behind comes back softly. By keyboard it is there at once. Its keys and clicks are its own
  // again either way: only the window itself, while it can be seen, still takes the second press of a double click.
  const leave = () => {
    if (leaving.current) return;
    if ("keyed" in document.documentElement.dataset) return close();
    leaving.current = true;
    const own = el.current!, back = own.parentElement!;
    own.ariaModal = "false"; own.style.pointerEvents = "auto"; back.style.pointerEvents = "none";
    giveBack.current();
    back.animate({ opacity: [1, 0] }, { duration: 160, easing: "ease-out", fill: "forwards" }).finished.then(() => { if (el.current) close(); });
  };
  const back = next?.on ? next.back : undefined, title = back ? next!.title : first;
  useLayoutEffect(() => {   // how tall each page is. The rest of the way from one to the other is in the styles
    const pages = [...el.current!.querySelectorAll<HTMLElement>(".page")], tell = () => pages.forEach((p, i) => el.current!.style.setProperty(i ? "--high-next" : "--high", `${p.offsetHeight}px`)), seen = new ResizeObserver(tell);
    tell();
    for (const p of pages) seen.observe(p);
    return () => seen.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (back) { left.current = document.activeElement as HTMLElement; el.current!.focus({ preventScroll: true }); } else left.current?.focus({ preventScroll: true });
  }, [title]);
  useEffect(() => {
    const own = el.current!, from = document.activeElement as HTMLElement | null, behind = [...document.querySelectorAll<HTMLElement>(".topbar, .desk, .start, .missing")];
    (own.querySelector<HTMLElement>("textarea") ?? own).focus();
    for (const e of behind) e.inert = true;
    return giveBack.current = () => {
      for (const e of behind) e.inert = false;
      const on = document.activeElement as HTMLElement;
      if (on === document.body || own.contains(on)) { on.blur(); from?.focus({ preventScroll: true }); }   // it may be somewhere on the page already
    };
  }, []);
  const shut = <Shut close={leave} keys={!back} />;
  return createPortal(
    <div className="modal-back" onPointerDown={(e) => { if (e.target === e.currentTarget) leave(); }} onKeyDown={(e) => { if (!isSave(e)) e.stopPropagation(); if (e.key === "Escape" && !e.nativeEvent.isComposing) (back ?? close)(); }}>
      <section className="modal float" ref={el} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        {next ? <>
          <div className="page" inert={next.on}><header><h2>{first}</h2></header>{children}</div>
          <div className="page next" inert={!next.on}><header><Button kind="icon" size="round" className="back" aria-label="Back" data-tip="Back" data-keys="Esc" onClick={next.back}><BackIcon /></Button><h2>{next.title}</h2></header>{next.children}</div>
          {shut}
        </> : <><header><h2>{title}</h2>{shut}</header>{children}</>}
      </section>
    </div>, document.querySelector(".app")!);
}
