// The takes side by side over the picture, all at the playhead's moment: every one, to choose from, or the ones that are chosen.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AnyShot } from "../../engine/film.js";
import { byTab, giveBack, keyOf } from "./focus";
import { CheckIcon, ChevronIcon, StarIcon } from "./icons";
import { onSwitch } from "./set/open";
import { film, isSwapping } from "./stage";
import { changeTake, closeCompare, fits, getState, momentNow, openTake, set, standIn, subscribe, useStore, type Here, type Take } from "./store";
import { pictureOf } from "./Takes";
import { Keycap } from "./Tooltip";
import { Button } from "./ui/Button";

const PAD = 4, GAP = 10, NAME = 30, SMALLEST = 120;   // px: around them all, as in the styles, between two pictures, a take's name under its picture, and a picture from where on the rest scrolls
const ROUGH = 6, FINE = 48, REST = 150;      // samples in a picture while things move and at rest; ms without a change that count as rest

// How wide the pictures can be when n of them share a place: the number in a row that makes them largest.
function widthOf(n: number, w: number, h: number, ratio: number) {
  const across = (many: number) => Math.floor((w - GAP * (many - 1)) / many);
  let best = 0;
  for (let many = 1; many <= n; many++) { const rows = Math.ceil(n / many); best = Math.max(best, Math.min(across(many), Math.floor(((h - GAP * (rows - 1)) / rows - NAME) * ratio))); }
  return best < SMALLEST ? across(Math.max(1, Math.floor((w + GAP) / (SMALLEST + GAP)))) : best;
}

const star = (t: Take) => changeTake(t, { circled: !t.circled });

export const Compare = () => (useStore((s) => s.compare) ? <Takes /> : null);

function Takes() {
  const chosen = useStore((s) => s.compare === "chosen"), marks = useStore((s) => s.chosen), all = useStore((s) => s.takes), open = useStore((s) => s.take), [sw, sh] = useStore((s) => s.whole.size);
  const can = all.filter((t) => t.shot), picked = can.filter((t) => marks.includes(t.n)), shown = chosen ? picked : can, few = can.length < 3;
  const grid = useRef<HTMLDivElement>(null), [[w, h], setRoom] = useState([0, 0]);
  useLayoutEffect(() => {
    const el = grid.current!, measure = () => setRoom([el.clientWidth - 2 * PAD, el.clientHeight - 2 * PAD]), watch = new ResizeObserver(measure);
    watch.observe(el); measure();
    return () => watch.disconnect();
  }, []);
  useEffect(() => onSwitch(() => set({ compare: null })), []);
  useEffect(() => follow(grid.current!), []);
  useEffect(() => () => { const by = document.querySelector<HTMLElement>(".take-now button"); if (by) giveBack(by); }, []);
  useEffect(() => { const el = grid.current!; (el.querySelector<HTMLElement>(`[data-n="${open}"]`) ?? el.querySelector("button"))?.focus(); }, [chosen]);
  useEffect(() => { if (chosen && picked.length < 2) closeCompare(); }, [chosen, picked.length]);   // one of them was deleted somewhere else
  useEffect(() => {   // S is for the one that Tab has reached, or else the one under the pointer
    const key = (e: KeyboardEvent) => {
      if (keyOf(e) !== "s" || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const on = document.activeElement!, card = (byTab(on) ? on.closest(".card") : null) ?? grid.current!.querySelector(".card:hover") ?? on.closest(".card"), n = Number(card?.querySelector<HTMLElement>(".card-main")!.dataset.n), take = getState().takes.find((t) => t.n === n);
      if (take) star(take);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const mark = (n: number) => set({ chosen: marks.includes(n) ? marks.filter((m) => m !== n) : [...marks, n] });
  return (
    <section className="compare" aria-label="Compare takes">
      <header>
        {chosen && !few ? <Button kind="grey" onClick={closeCompare}><ChevronIcon />All takes<Keycap>Esc</Keycap></Button>
          : <p>{few ? "Click a take to open it" : picked.length === 1 ? "Select one more to compare" : "Click a take to open it, or select takes to compare"}</p>}
        {!chosen && !few && <Button kind="filled" disabled={picked.length < 2} onClick={() => set({ compare: "chosen" })}>Compare{picked.length > 1 && ` ${picked.length}`}</Button>}
        <Button kind="grey" onClick={() => set({ compare: null })}>Close{(!chosen || few) && <Keycap>Esc</Keycap>}</Button>
      </header>
      <div className="compare-grid" ref={grid} style={{ "--card": `${widthOf(shown.length, w, h, sw / sh)}px`, "--shape": sw / sh } as React.CSSProperties}>
        {shown.map((t) => (
          <div className="card" key={t.n} data-on={t.n === open} data-chosen={!chosen && marks.includes(t.n)}>
            <button className="card-main" data-n={t.n} aria-current={t.n === open || undefined} onClick={() => openTake(t.n)}>
              {fits(t.shot!) ? <canvas data-take={t.n} width="0" height="0" /> : <img src={pictureOf(t)} alt="" draggable={false} />}
              <span><b>{t.name}</b>{t.n === open && <small>Open</small>}</span>
            </button>
            <Button kind="icon" className="card-star" aria-pressed={t.circled} aria-label={`Favourite ${t.name}`} data-tip={t.circled ? "Unfavourite" : "Favourite"} data-keys="S" onClick={() => star(t)}><StarIcon on={t.circled} /></Button>
            {!chosen && !few && <button className="card-check" role="checkbox" aria-checked={marks.includes(t.n)} aria-label={`Compare ${t.name}`} onClick={() => mark(t.n)}><i><CheckIcon /></i></button>}
          </div>
        ))}
      </div>
    </section>
  );
}

// ---------- the pictures ----------
// Drawn by the engine of the picture they lie over, which rests meanwhile. After a change all that can be seen are drawn
// roughly and shown together, so that they can be compared while the film plays. At rest each one is drawn once more, finely.
type Drawn = { whole: AnyShot; from: AnyShot; at: Here; pages: unknown; width: number; fine: boolean };

function follow(grid: HTMLElement) {
  const drawn = new WeakMap<HTMLCanvasElement, Drawn>(), missed = new WeakMap<HTMLCanvasElement, number>(), wait = (ms: number) => new Promise<void>((ok) => { const timer = setTimeout(ok, ms); tell = () => { clearTimeout(timer); ok(); }; });
  let over = false, tell = () => {}, changed = 0;
  const wake = () => tell(), off = subscribe(wake), room = new ResizeObserver(wake), cards = new MutationObserver(wake);
  room.observe(grid); cards.observe(grid, { childList: true, attributeFilter: ["style"] }); grid.addEventListener("scroll", wake);

  const inSight = () => { const { top, bottom } = grid.getBoundingClientRect(); return [...grid.querySelectorAll("canvas")].filter((c) => { const r = c.getBoundingClientRect(); return r.width && r.bottom > top && r.top < bottom; }); };
  const wanted = (canvas: HTMLCanvasElement): Drawn | null => {
    const s = getState(), n = Number(canvas.dataset.take), whole = n === s.take ? s.whole : s.takes.find((t: Take) => t.n === n)?.shot;
    return whole ? { whole, from: s.whole, at: momentNow(s), pages: s.data!.pages, width: canvas.clientWidth, fine: false } : null;
  };
  const isThere = (a: Drawn | undefined, b: Drawn) => !!a && a.whole === b.whole && a.at === b.at && a.from === b.from && a.pages === b.pages && a.width === b.width;
  // Its bytes are on their way when this returns; what it returns puts them on the page. They come upside down, and the styles turn them.
  async function draw(canvas: HTMLCanvasElement, want: Drawn, fine: boolean) {
    const { whole, from, at, width } = want, moment = standIn(whole, from, at), scale = fine ? devicePixelRatio : 1, w = Math.round(width * scale), h = Math.round(w * whole.size[1] / whole.size[0]);
    const inIts = <T,>(f: () => T) => { film!.setShot(whole); const made = f(); film!.setShot(getState().whole); return made; };
    await inIts(() => film!.prepare(moment, "still"));
    const reading = inIts(() => film!.still(moment, w, h, fine ? FINE : ROUGH));
    return async () => {
      const picture = new ImageData(new Uint8ClampedArray((await reading).buffer as ArrayBuffer), w, h);
      return () => { if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } canvas.getContext("2d", { alpha: false })!.putImageData(picture, 0, 0); canvas.dataset.drawn = ""; drawn.set(canvas, { ...want, fine }); };
    };
  }
  (async () => {
    while (!over) {
      if (isSwapping()) { await wait(REST); continue; }
      const seen = inSight().map((canvas) => ({ canvas, want: wanted(canvas) })).filter((c) => c.want) as { canvas: HTMLCanvasElement; want: Drawn }[];
      const behind = seen.filter(({ canvas, want }) => !isThere(drawn.get(canvas), want)), stale = behind.filter(({ canvas }) => (missed.get(canvas) ?? 0) < performance.now());   // one that couldn't be drawn waits a moment and is tried again, while the others show
      try {
        if (stale.length) {
          changed = performance.now();
          const reading = [];
          for (const { canvas, want } of stale) {
            const miss = () => () => { missed.set(canvas, performance.now() + 1000); };
            reading.push(await draw(canvas, want, false).then((f) => () => f().catch(miss), () => miss));
          }
          const put = await Promise.all(reading.map((f) => f()));
          if (!over) put.forEach((f) => f());
          await new Promise(requestAnimationFrame);
        } else {
          const left = REST - (performance.now() - changed), rough = seen.find((c) => !behind.includes(c) && !drawn.get(c.canvas)!.fine);
          if (!rough || getState().playing) await wait(behind.length ? 1000 : 1e9); else if (left > 0) await wait(left);
          else { const put = await (await draw(rough.canvas, rough.want, true))(); if (!over && isThere(drawn.get(rough.canvas), wanted(rough.canvas)!)) put(); }
        }
      } catch { await wait(1000); }   // a page is out of reach: with the server back it goes on
    }
  })();
  return () => { over = true; off(); room.disconnect(); cards.disconnect(); wake(); };
}
