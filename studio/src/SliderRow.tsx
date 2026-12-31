// A row that is its own slider: drag it anywhere, click its value to type one.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { follow } from "./drag";
import { readNumber, trim } from "./format";
import { beginGesture, edit, getState, isChanged, isHeld, origin, read, reset, settle, short, stillFor, useStore, type Path } from "./store";

export type SliderSpec = {
  label: string; path: Path; min: number; max: number; step: number;
  tip?: string;                // what it does, for a label that can't say it alone
  fine?: number;               // with Shift; a tenth of step unless given
  log?: boolean;               // equal distances multiply
  root?: boolean;              // the first part of the row is finer
  places?: number;             // decimals always shown; finer values show more
  prefix?: string; unit?: string;
  ends?: [string, string];     // what the two limits are called
  none?: number;               // where a drag begins while there is no value
  more?: ReactNode;            // after the label
  since?: number;              // for a time within a scene: when in the film that begins. The row, min and max count from the film's start
};

const GIVE = 6;   // px a row can be pulled past its end: less than the space beside it
const CATCH = 4;   // px: how close to an old value a drag comes before it goes back to it

export function SliderRow({ label, tip, path, min, max, step, fine = step / 10, log, root, places = 0, prefix = "", unit = "", ends = ["Lowest", "Highest"], none = min, more, since = 0 }: SliderSpec) {
  const here = (v: unknown) => (typeof v === "number" ? v + since : v) as number | null | undefined, put = (v: number) => edit(path, since ? short(v - since) : v);
  const now = () => here(read(getState(), path)) ?? none;
  const value = useStore((s) => here(read(s, path)) ?? min), absent = useStore((s) => read(s, path) === null);
  const changed = useStore((s) => isChanged(s, path));
  const loose = useStore((s) => !isHeld(s, path));   // the value here comes from the keys around it
  const [typing, setTyping] = useState<{ time: number; byKey: boolean } | null>(null), [note, setNote] = useState<{ text: string } | null>(null);
  const row = useRef<HTMLDivElement>(null), slider = useRef<HTMLDivElement>(null), number = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false), [taken, setTaken] = useState<number | null>(null);   // taken: the value when the row was taken hold of
  const was = useStore((s) => here(origin(s, path)));

  const toPlace = (v: number) => Math.min(1, Math.max(0, log ? Math.log(v / min) / Math.log(max / min) : ((v - min) / (max - min || 1)) ** (root ? 0.5 : 1)));
  const fromPlace = (p: number) => (log ? min * (max / min) ** p : min + p ** (root ? 2 : 1) * (max - min));
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const round = (v: number, to: number) => clamp(Number((Math.round(v / to) * to).toFixed(6)));
  const tail = unit && (unit === "°" ? unit : `\u00a0${unit}`), whole = (v: number | string) => (absent && v === shown ? shown : `${prefix}${String(v).replace("-", "−")}${tail}`);
  // One decimal more than usual is one the hand put there. Anything longer was worked out, and is shown short. A moment
  // is cut, not rounded, as it is everywhere else.
  const shown = absent ? "None" : (Number(value.toFixed(places + 1)) === value && Number(value.toFixed(places)) !== value ? trim(value) : (unit === "s" ? Math.floor(value * 100 + 1e-6) / 100 : value).toFixed(places))
    .replace(/^-0(\.0+)?$/, "0$1").replace("-", "−");

  // The values it can go back to: the one it had when taken hold of, and the saved one.
  const olds = (from: number | null) => [...new Set([from, was])].filter((v) => typeof v === "number" && clamp(v) === v) as number[];

  // Past either end the row gives a little, then springs back when it is let go.
  const pull = (over: number, width: number) => {
    const s = row.current!.style, by = Math.abs(over) / (1.5 + Math.abs(over) / GIVE);
    s.transformOrigin = over < 0 ? "right" : "left";
    s.transform = over ? `scale(${1 + by / width}, ${1 - 0.02 * by})` : "";
  };
  const type = (byKey: boolean) => { stillFor(path); setNote(null); setTyping({ time: getState().time, byKey }); };
  const onNumber = (e: { clientX: number }) => e.clientX >= number.current!.getBoundingClientRect().left - 8;
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const width = slider.current!.offsetWidth;
    let x = e.clientX, at = 0, home = 0, from = 0, back: { value: number; place: number; left: boolean }[] = [];
    follow(e, {
      slop: 2, path,
      start: () => { from = now(); at = home = toPlace(from); back = olds(from).map((value) => ({ value, place: toPlace(value), left: false })); setTaken(from); setNote(null); },
      move: (e) => {
        at += (e.clientX - x) / width * (e.shiftKey ? 0.1 : 1); x = e.clientX;
        const inside = Math.min(1, Math.max(0, at));
        pull((at - inside) * width, width);
        // An old value catches the drag once it has left it, so small changes are not held up. With Shift nothing catches,
        // but back where it was taken hold of is still the value it had, not the step nearest to it.
        for (const old of back) if (Math.abs(at - old.place) * width > 2 * CATCH) old.left = true;
        const caught = !e.shiftKey && back.find((old) => old.left && Math.abs(at - old.place) * width < CATCH);
        put(caught ? caught.value : Math.abs(at - home) * width < 0.5 ? from : round(fromPlace(inside), e.shiftKey ? fine : step));
      },
      end: () => { pull(0, width); setTaken(null); },
      click: (e) => { if (onNumber(e)) type(false); },
    });
  };
  const keyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || getState().pick) return;
    if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); return type(true); }
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key], end = { Home: min, End: max }[e.key];
    if (!by && end === undefined) return;
    e.preventDefault(); e.stopPropagation();
    beginGesture("held", path);   // a held key is one step to undo
    put(end ?? round(now() + by! * step * (e.shiftKey ? 10 : 1), fine));
  };
  const finishTyping = (text: string | null) => {
    if (text !== null && (path[0] !== "key" || getState().time === typing!.time)) {
      const typed = readNumber(text, unit, prefix);
      if (typed === null) setNote({ text: `${text.trim() ? `“${text.trim().slice(0, 16)}” isn’t a number` : "No number typed"}. Still ${whole(shown)}` });
      else {
        put(fine >= 1 ? round(typed, fine) : clamp(typed));
        if (typed < min) setNote({ text: `${ends[0]} is ${whole(trim(min))}` });
        if (typed > max) setNote({ text: `${ends[1]} is ${whole(trim(max))}` });
      }
    }
    setTyping(null);
  };

  const place = toPlace(value), marks = taken !== null ? olds(taken) : near ? olds(null).filter((v) => v !== value) : [];
  return (
    <div className="row slider-row" data-loose={loose} ref={row} onPointerEnter={() => setNear(true)} onPointerLeave={() => setNear(false)}>
      <span className="fill"><i style={{ transform: `translateX(${(place - 1) * 100}%)` }} />{marks.map((v) => <u key={v} style={{ left: `clamp(2px, ${toPlace(v) * 100}%, calc(100% - 2px))` }} />)}</span>
      {changed && <b className="dot" />}
      <div ref={slider} className="slider" role="slider" tabIndex={0} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={whole(shown)} aria-description={tip}
        onPointerDown={down} onKeyDown={keyDown} onBlur={settle}
        onDoubleClick={(e) => { if (!onNumber(e)) reset(path); }}>
        <span className="label" data-tip={tip}>{label}</span>{more}
        <span className="ticks" />
        <span className="value" ref={number} data-typing={!!typing}>{prefix}{shown}{unit && !absent && <i>{tail}</i>}</span>
      </div>
      {typing && <NumberField label={label} value={absent ? "" : trim(value)} done={finishTyping} back={() => { if (typing.byKey) slider.current?.focus(); }} />}
      {note && <Note key={note.text} by={row} text={note.text} gone={() => setNote(null)} />}
    </div>
  );
}

// back: the keyboard returns to the row, if that is where it came from.
function NumberField({ label, value, done, back }: { label: string; value: string; done: (text: string | null) => void; back: () => void }) {
  const field = useRef<HTMLInputElement>(null), closed = useRef(false);
  const close = (keep: boolean, refocus: boolean) => {
    if (closed.current) return;
    closed.current = true;
    const text = field.current!.value;
    done(keep && text !== value ? text : null);
    if (refocus) back();
  };
  return (
    <input ref={field} className="number" aria-label={`${label}, type a value`} defaultValue={value} inputMode="decimal" spellCheck={false} autoComplete="off" data-1p-ignore data-lpignore="true" autoFocus
      onFocus={(e) => e.currentTarget.select()} onBlur={() => close(true, false)}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") return close(true, true);   // then the page saves
        e.stopPropagation();
        if (e.key === "Escape") close(false, true);
        if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); close(true, true); }   // it may stand in a form
      }} />
  );
}

// A few words beside a row about the value just typed. They stay long enough to be read, or until something else is done.
function Note({ by, text, gone }: { by: RefObject<HTMLElement | null>; text: string; gone: () => void }) {
  const el = useRef<HTMLParagraphElement>(null), end = useRef(gone);
  end.current = gone;
  useLayoutEffect(() => {
    const row = by.current!.getBoundingClientRect(), { style, offsetWidth, offsetHeight } = el.current!, beside = row.left >= offsetWidth + 20;   // else above it
    style.left = `${beside ? row.left - 12 - offsetWidth : row.left}px`; style.top = `${beside ? row.top + (row.height - offsetHeight) / 2 : row.top - offsetHeight - 8}px`;
  }, []);
  useEffect(() => {
    const close = () => end.current(), timer = setTimeout(close, 5000), list = by.current!.closest(".inspector");
    window.addEventListener("pointerdown", close, true); list?.addEventListener("scroll", close);
    return () => { clearTimeout(timer); window.removeEventListener("pointerdown", close, true); list?.removeEventListener("scroll", close); };
  }, []);
  return createPortal(<p ref={el} className="tooltip" data-instant="false" role="alert">{text}</p>, document.body);
}
