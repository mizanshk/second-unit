// The curve of the move to the next key, large in a panel under the Easing row, with two handles.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import type { Curve } from "../../../engine/film.js";
import { follow } from "../drag";
import { seconds } from "../format";
import { Popover } from "../Popover";
import { clamp } from "../set/space";
import { tryOut } from "../stage";
import { beginGesture, edit, keyNow, same, settle, startNow, useStore } from "../store";
import { astray, drawingOf, LEVELS, moveAt, pathOf, STARTS, type Drawing } from "./curves";
import { ChoiceRow } from "../ui/Choice";
import { Shut } from "../ui/Shut";
import "./ease.css";

const LOW = -0.5, HIGH = 1.5;   // how far the curve may go past either end
const CATCH = 5;   // px: how close a handle comes to the start's or the end's level before it goes there
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const across = (x: number) => `${x * 100}%`, down = (y: number) => `${(HIGH - y) / (HIGH - LOW) * 100}%`;

const useMove = () => { const shot = useStore((s) => s.shot), i = useStore(keyNow), move = moveAt(shot, i); return { shot, move, drawing: drawingOf(shot, move) }; };

export const EasePanel = ({ row, close }: { row: RefObject<HTMLElement | null>; close: () => void }) => <Popover row={row} label="Easing curve" close={close}><Panel close={close} /></Popover>;

function Panel({ close }: { close: () => void }) {
  const { shot, move, drawing } = useMove(), loose = astray(shot, move, drawing.line), { keys } = shot, [a, b] = [keys[move.from].t, keys[move.to].t], start = useStore(startNow);
  const dot = useRef<HTMLElement>(null), line = useRef(drawing.line);
  const away = useStore((s) => !!(s.pick || s.panel || s.compare)), [held, setHeld] = useState(false);
  line.current = drawing.line;

  // The picture runs through the move for as long as the panel is open, and a dot runs along the curve with it. With
  // reduced motion nothing runs: while a handle is held, the picture shows the middle of the move.
  useEffect(() => {
    if (away) return close();
    if (still()) { if (held) tryOut({ from: (a + b) / 2, to: (a + b) / 2 }); else tryOut(null); }
    else tryOut({ from: a, to: b, at: (u) => { if (dot.current) dot.current.style.transform = `translate(${u * 100}%, ${-line.current(u) / (HIGH - LOW) * 100}%)`; } });
  }, [a, b, held, away]);
  useEffect(() => () => tryOut(null), []);

  const own = keys[move.from].ease, use = (curve: Curve) => edit(["key", "ease"], curve);
  return (
    <div className="ease-panel">
      <header><b>{seconds(start + a)} to {seconds(start + b)}</b>{loose.length > 0 && <small data-tip={loose.length > 1 ? loose.join(", ") : undefined}>Except {loose.length > 1 ? `${loose.length} values` : loose[0]}</small>}<Shut close={close} /></header>
      <Plot drawing={drawing} dot={dot} use={use} hold={setHeld} />
      <div className="rows">
        {STARTS.map(([name, does, curves]) => <ChoiceRow key={name} label={name} name={name} options={curves.map((curve, i) => [curve, LEVELS[i], does])} now={curves.find((curve) => same(own, curve))} pick={use} />)}
      </div>
    </div>
  );
}

function Plot({ drawing: { handles, line }, dot, use, hold }: { drawing: Drawing; dot: RefObject<HTMLElement | null>; use: (curve: Curve) => void; hold: (held: boolean) => void }) {
  const plot = useRef<HTMLDivElement>(null), [x1, y1, x2, y2] = handles;
  const move = (n: 0 | 1, x: number, y: number) => {
    const next = [...handles] as Curve, two = (v: number) => Number(v.toFixed(2)) || 0;
    next[2 * n] = two(clamp(x, 0, 1)); next[2 * n + 1] = two(clamp(y, LOW, HIGH));
    use(next);
  };
  // A handle is held by where it was grabbed. Close to the level of the start or the end it goes there, so that the
  // move really rests; with Shift it moves finely and nothing catches it.
  const grab = (e: PointerEvent, n: 0 | 1) => {
    if (e.button !== 0) return;
    const { width, height } = plot.current!.getBoundingClientRect();
    let { clientX, clientY } = e, x = handles[2 * n], y = handles[2 * n + 1];
    follow(e, {
      slop: 1,
      start: () => hold(true),
      move: (e) => {
        const by = e.shiftKey ? 0.1 : 1, tall = height / (HIGH - LOW);
        x += (e.clientX - clientX) / width * by; y -= (e.clientY - clientY) / tall * by;
        clientX = e.clientX; clientY = e.clientY;
        const level = [0, 1].find((l) => !e.shiftKey && Math.abs(y - l) * tall < CATCH);
        move(n, x, level ?? y);
      },
      end: () => hold(false),
    });
  };
  const press = (e: KeyboardEvent, n: 0 | 1) => {
    const by = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key], step = e.shiftKey ? 0.1 : 0.01;
    if (!by || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault(); e.stopPropagation();
    beginGesture("held");   // a held key is one step to undo
    move(n, handles[2 * n] + by[0] * step, handles[2 * n + 1] + by[1] * step);
  };
  const handle = (n: 0 | 1, x: number, y: number) => (
    <i className="handle" role="slider" tabIndex={0} aria-label={n ? "Handle at the end" : "Handle at the start"} aria-valuemin={0} aria-valuemax={1} aria-valuenow={x} aria-valuetext={`${x} across, ${y} up`}
      style={{ left: across(x), top: down(y) }} onPointerDown={(e) => grab(e, n)} onKeyDown={(e) => press(e, n)} onBlur={settle} />
  );
  return (
    <div className="ease-plot">
      <div ref={plot}>
        <svg viewBox={`0 ${1 - HIGH} 1 ${HIGH - LOW}`} preserveAspectRatio="none" aria-hidden="true">
          <rect x="0" y="0" width="1" height="1" />
          <path className="arm" d={`M0 1L${x1} ${1 - y1}M1 0L${x2} ${1 - y2}`} />
          <path className="line" d={pathOf(line)} />
        </svg>
        <span className="run" ref={dot as RefObject<HTMLSpanElement>}><b /></span>
        {handle(0, x1, y1)}{handle(1, x2, y2)}
      </div>
    </div>
  );
}
