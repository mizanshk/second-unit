import { useLayoutEffect, useRef } from "react";
import { follow } from "./drag";

// The gap between the side panel and the picture, dragged to make the panel wider or narrower. Pushed on past its narrowest the
// panel leaves over the window's edge, against more and more resistance, until it gives way: let go there it closes, and
// a flick closes it too. Anything less and it comes back. How wide and how far out it is stand on the desk as numbers,
// and the styles do the rest, so nothing here is rendered again during a drag.
const NARROWEST = 272, WIDEST = 480;   // px, as in the styles
const GIVES = 80, HOLDS = 64, LURCH = 48;   // px past the narrowest: where it gives way, where it holds again, and how far it jumps between them
const FLICK = 0.4, STILL = 90, BACK = 10;   // px per ms; ms at rest or px on the way back, and it was no flick
const resisted = (px: number) => (1 - 1 / (px * 0.4 / NARROWEST + 1)) * NARROWEST;

export function PanelEdge({ close }: { close: () => void }) {
  const edge = useRef<HTMLDivElement>(null), easing = useRef(0), kept = "second-unit.side-width";
  const desk = () => edge.current!.parentElement!, widthNow = () => desk().querySelector<HTMLElement>(".inspector")!.offsetWidth;
  const setWidth = (px: number) => desk().style.setProperty("--side-set", `${Math.max(NARROWEST, Math.min(WIDEST, px))}px`);
  const push = (px: number) => desk().style.setProperty("--side-push", String(px));
  const easeFor = (ms: number) => {   // the pointer's own moves are followed at once
    clearTimeout(easing.current); desk().style.setProperty("--push-time", `${ms}ms`);
    if (ms) easing.current = window.setTimeout(easeFor, ms, 0);
  };
  const tell = () => edge.current!.setAttribute("aria-valuenow", String(widthNow()));
  const keep = () => { tell(); localStorage.setItem(kept, String(widthNow())); };
  useLayoutEffect(() => { const px = Number(localStorage.getItem(kept)); if (px) setWidth(px); }, []);

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const before = desk().style.getPropertyValue("--side-set"), from = widthNow();
    let past = 0, furthest = 0, since = 0, moved = 0, gone = false;
    follow(e, {
      slop: 2, edits: false,
      start: () => { easeFor(0); document.documentElement.dataset.resizing = ""; },
      move: (m) => {
        const to = from + e.clientX - m.clientX, was = past;
        setWidth(to);
        past = Math.max(0, NARROWEST - to); furthest = past && Math.max(furthest, past); moved = m.timeStamp;
        if (past && !was) since = m.timeStamp;
        if (gone !== (gone = past >= (gone ? HOLDS : GIVES))) easeFor(240);
        if (past || was) push(resisted(past) + (gone ? LURCH : 0));
      },
      end: (escaped) => {
        delete document.documentElement.dataset.resizing;
        const back = () => { if (before) desk().style.setProperty("--side-set", before); else desk().style.removeProperty("--side-set"); };
        const flicked = past / Math.max(1, moved - since) >= FLICK && performance.now() - moved < STILL && furthest - past < BACK;
        if (!escaped && past && (gone || flicked)) { close(); return void setTimeout(() => { push(0); back(); }, 200); }   // gone by then; it opens again as wide as it was
        easeFor(300); push(0);
        if (escaped) back(); else keep();
      },
    });
  };
  const key = (e: React.KeyboardEvent) => {
    const to = { ArrowRight: widthNow() - 16, ArrowLeft: widthNow() + 16, Home: NARROWEST, End: WIDEST }[e.key];
    if (to === undefined) return;
    e.preventDefault(); e.stopPropagation();   // here the arrows don't move the playhead
    setWidth(to); keep();
  };
  return <div className="edge edge-side" ref={edge} role="separator" aria-orientation="vertical" aria-label="Resize the side panel" aria-valuemin={NARROWEST} aria-valuemax={WIDEST} tabIndex={0} onFocus={tell} onPointerDown={down} onKeyDown={key} />;
}
