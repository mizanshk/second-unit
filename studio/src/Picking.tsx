// Pointing at the page in the picture: at any element of it, at a box drawn on it, or at a bare point. For choosing what the
// camera aims at or what is in focus, and for leaving notes (notes/Notes.tsx).
import { useEffect, useRef, useState, type HTMLAttributes, type ReactNode } from "react";
import type { Box, Point } from "../../engine/film.js";
import { follow } from "./drag";
import { boxOf, codeOf, elements, isPage, litAt, middleOf, outlineOf, pointAt, refAt, refOf, type Elem } from "./elements";
import { refName } from "./format";
import { away, spotOf, under } from "./hands";
import { clamp } from "./set/space";
import { film } from "./stage";
import { choose, getState, momentNow, useStore, type Pick } from "./store";

export const pathOf = (points: Point[]) => (points.length ? `M${points.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}Z` : "");
const LEAST = 10;   // px the hand has to go for a box to be meant
const onPage = (at: Point) => film!.unproject(at, momentNow(getState()));

// A name beside a shape, over its corner: at the left one or, when that is far to the right, at the right one. Where
// there is no room over it, it is under it, clear of the hint, and in one that fills the picture it is inside.
const EDGE = 8, HINT = 80;   // px a name keeps from the edges, and its top from the lower one, where the hint is
export function Name({ of, children }: { of: Point[]; children: ReactNode }) {
  const [w, h] = useStore((s) => s.view), most = (far: (p: Point) => number) => of.reduce((a, b) => (far(b) > far(a) ? b : a)), a = most(([x, y]) => -x - y), b = most(([x, y]) => x - y), over = Math.min(a[1], a[0] > w / 2 ? b[1] : a[1]) - 34, under = Math.max(...of.map((p) => p[1])) + (of.length > 1 ? 6 : 22);
  const low = Math.max(EDGE, h - HINT), fills = over < EDGE && under > low, top = fills ? Math.max(a[1], 0) + EDGE : over < EDGE ? Math.max(under, EDGE) : Math.min(over, low), aside = fills ? EDGE : 0;
  return <span className="mark-name" style={a[0] > w / 2 ? { right: clamp(w - b[0] + aside, EDGE, w / 2), top } : { left: Math.max(a[0] + aside, EDGE), top }}>{children}</span>;
}
// What an element is called: by its words and, quieter, in the code.
export const Called = ({ of }: { of: Elem }) => <><span>{of.name}</span>{codeOf(of) && <small>{codeOf(of)}</small>}</>;

// What is under the pointer is lit and the picture around it steps back. kept: boxes that stay lit. lit: null where there is nothing; at: null beside the page. bare: what to call a point with nothing on it.
type Pointed = {
  pointer: Point | null; kept?: Box[];
  click: (lit: Elem | null, at: Point | null, e: React.PointerEvent) => void; drew: (box: Box, e: React.PointerEvent) => void;
  bare?: (at: Point) => ReactNode; drawing: (box: Box) => ReactNode; children?: (lit: Box | null) => ReactNode;
};
export function Pointing({ pointer, kept = [], click, drew, bare: nothing, drawing: says, children, className = "", ...rest }: Pointed & Omit<HTMLAttributes<HTMLDivElement>, keyof Pointed>) {
  const hover = useStore((s) => s.hover), dir = useStore((s) => s.shot.plate.dir), [w, h] = useStore((s) => s.view);
  useStore(momentNow); useStore((s) => s.shot);   // the camera moves with them
  const [spot, setSpot] = useState<Point | null>(null), [drawn, setDrawn] = useState<Box | null>(null), drawing = useRef(false), two = useRef(false);
  const look = (at: Point | null) => { if (!drawing.current) { pointAt(at, at && onPage(at)); setSpot(at); } };
  useEffect(() => { look(spot ?? pointer); return () => pointAt(null, null); }, [dir]);   // the pointer may be resting on the picture already

  const press = (down: React.PointerEvent) => {
    if (down.button !== 0) return;
    down.stopPropagation();   // or it would move the picture
    two.current = !down.isPrimary;
    if (two.current) return setDrawn(null);   // a pinch chooses nothing
    const start = spotOf(down), from = under(start), { page } = getState().shot.plate, inside = (at: Point) => at.map((v, k) => clamp(v, 0, page[k])) as Point;
    const take = () => { const { hover } = getState(); if (!two.current) click(hover === null ? null : litAt(hover), onPage(start), down); };
    let box: Box | null = null, short = true;
    look(start);
    follow(down, {
      slop: LEAST,
      edits: false,
      start: () => { drawing.current = true; },
      move: (e) => {
        const at = spotOf(e), to = under(at);
        if (two.current || !from || !to) return;
        short = away(at, start) < LEAST;
        const touches = page.every((v, k) => Math.max(from[k], to[k]) > 0 && Math.min(from[k], to[k]) < v);   // the page; beside it there is nothing to choose
        setDrawn(box = !short && touches ? boxOf(inside(from), inside(to)) : null);
      },
      end: (escaped) => { drawing.current = false; setDrawn(null); if (escaped || two.current) return; if (box) drew(box, down); else if (short) take(); },
      click: take,
    });
  };

  const all = elements(), over = hover === null ? undefined : litAt(hover), lit = drawn ?? over ?? null, shape = lit ? outlineOf(lit) : [], stays = kept.map(outlineOf), around = [...kept, ...(lit ? [lit] : [])].find(isPage), bare = !lit && spot && onPage(spot);
  const told = !drawn && over && kept.length === 1 && (["x", "y", "w", "h"] as const).every((k) => Math.abs(kept[0][k] - over[k]) < 1);   // kept ones are in whole pixels
  return (
    <div className={`overlay picking ${className}`} onPointerMove={(e) => { if (!drawing.current) look(spotOf(e)); }} onPointerLeave={() => look(null)} onPointerDown={press} {...rest}>
      <svg width={w} height={h} aria-hidden="true">
        {/* The picture steps back; what would be picked stays lit. */}
        <mask id="stays-lit" maskUnits="userSpaceOnUse" x="0" y="0" width={w} height={h}><path fill="#fff" d={`M0 0H${w}V${h}H0Z`} />{[shape, ...stays].map((s, i) => <path key={i} d={pathOf(s)} />)}</mask>
        <clipPath id="in-picture"><rect width={w} height={h} rx="10" /></clipPath>
        <g clipPath="url(#in-picture)">
          <path className="scrim" mask="url(#stays-lit)" d={`M0 0H${w}V${h}H0Z`} />
          {all.every((e) => e.mark) && all.filter((e) => e !== lit).map((e) => <path key={e.mark} className="outline" d={pathOf(outlineOf(e))} />)}
          {stays.map((s, i) => <path key={i} className="outline over" d={pathOf(s)} />)}
          {lit && <path className="outline over" d={pathOf(shape)} />}
        </g>
        {around && <path className="outline around" d={pathOf(outlineOf(around))} />}
      </svg>
      {children?.(lit)}
      {/* The box beside it already says what the one thing in it is called. */}
      {lit && shape.length > 0 && !told && <Name of={shape}>{drawn ? says(drawn) : <Called of={over!} />}</Name>}
      {nothing && bare && <Name of={[spot]}>{nothing(bare)}</Name>}
    </div>
  );
}

export function Picking({ pick, pointer }: { pick: Pick; pointer: Point | null }) {
  const now = useStore(momentNow), middle = (lit: Box | null) => lit && film!.project(middleOf(lit), now);
  return (
    <Pointing data-pick={pick} pointer={pointer} click={(lit, at) => { if (lit) choose(refOf(lit)); else if (at) choose(refAt(at)); }} drew={(box) => choose(middleOf(box))}
      bare={refName} drawing={(b) => `${Math.round(b.w)} × ${Math.round(b.h)}`}>
      {(lit) => { const at = middle(lit); return at && <span className={`marker ${pick === "at" ? "aim" : "focus"}`} style={{ transform: `translate(${at[0]}px, ${at[1]}px)` }} />; }}
    </Pointing>
  );
}
