// Picks a colour. It knows nothing of the shot: what is picked goes to whoever asked for it.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { follow } from "../drag";
import { DropperIcon } from "../icons";
import { clamp } from "../set/space";
import { Button } from "../ui/Button";
import { readColour, toHex, toHsv, type Hsv } from "./colour";
import "./colour.css";

declare global { interface Window { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } } }

// Most videos stand on dark backgrounds, so the dark half of the brightness gets 70 % of the height.
const toDown = (v: number) => 1 - Math.sqrt(v), fromDown = (y: number) => (1 - y) ** 2;
const PAD = 10;   // px, in colour.css too: how far the ends of a strip are from its edge, so a handle never leaves it
const at = (share: number) => `calc(${PAD}px + (100% - ${2 * PAD}px) * ${share})`;
const SHADE = `linear-gradient(${Array.from({ length: 13 }, (_, i) => `rgb(0 0 0 / ${(1 - fromDown(i / 12)).toFixed(3)}) ${at(i / 12)}`).join(", ")})`;
const HUES = `linear-gradient(90deg, ${Array.from({ length: 13 }, (_, i) => `${toHex([(i * 30) % 360, 0.62, 0.9])} ${at(i / 12)}`).join(", ")})`;

type Props = { label: string; value: string; before: string; use: (hex: string) => void; back: () => void; hold?: () => void; rest?: () => void };   // before: the colour that back puts back; hold, rest: an arrow key is down, and the keyboard is elsewhere again. Without them the colour is not one of the shot
export function Picker({ label, value, before, use: pick, back, hold, rest }: Props) {
  const [held, setHeld] = useState(() => toHsv(value));
  const now = toHex(held) === value ? held : toHsv(value, held), [h, s, v] = now;   // an undo can change it too
  const use = (next: Hsv) => { setHeld(next); pick(toHex(next)); };
  const drop = () => new window.EyeDropper!().open().then(({ sRGBHex }) => { const hex = readColour(sRGBHex); if (hex) pick(hex); }, () => {});   // Escape while choosing
  return (
    <>
      <Strip {...{ hold, rest }} className="shades" label={`${label}, shade`} says={`Saturation ${Math.round(s * 100)}%, brightness ${Math.round(v * 100)}%`} now={s * 100} max={100}
        style={{ background: `${SHADE}, linear-gradient(90deg, #fff ${PAD}px, ${toHex([h, 1, 1])} calc(100% - ${PAD}px))` }}
        put={(x, y) => use([h, x, fromDown(y)])} step={(x, y) => use([h, clamp(s + x / 100, 0, 1), clamp(v + y / 100, 0, 1)])}>
        <b className="mark-ring" style={{ left: at(s), top: at(toDown(v)), background: value }} />
      </Strip>
      <Strip {...{ hold, rest }} className="hues" label={`${label}, hue`} says={`${Math.round(h)}°`} now={h} max={360} style={{ background: HUES }}
        put={(x) => use([x * 359.99, s, v])} step={(x, y) => use([clamp(h + x + y, 0, 359.99), s, v])}>
        <b className="here" style={{ left: at(h / 360) }} />
      </Strip>
      <div className="row">
        <Typed label={label} value={value} use={pick} />
        {before !== value && <Button kind="icon" aria-label={`Back to ${before}`} data-tip={`Back to ${before}`} onClick={back}><i className="swatch" style={{ background: before }} /></Button>}
        {window.EyeDropper && <Button kind="icon" aria-label="Pick a colour from the screen" data-tip="Pick from screen" onClick={drop}><DropperIcon /></Button>}
      </div>
    </>
  );
}

// Something to drag over. put: the place under the pointer, 0 to 1 across and down. step: arrow keys, 1 or 10 with Shift.
function Strip({ label, says, now, max, put, step, hold, rest, ...more }: { hold?: () => void; rest?: () => void; className: string; style: React.CSSProperties; label: string; says: string; now: number; max: number; put: (x: number, y: number) => void; step: (x: number, y: number) => void; children: React.ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const move = (e: { clientX: number; clientY: number }) => {
      const box = el.current!.getBoundingClientRect(), share = (from: number, size: number) => clamp((from - PAD) / (size - 2 * PAD), 0, 1);
      put(share(e.clientX - box.left, box.width), share(e.clientY - box.top, box.height));
    };
    follow(e, { slop: 0, edits: !!hold, move, click: move });
  };
  const keyDown = (e: KeyboardEvent) => {
    const by = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key], n = e.shiftKey ? 10 : 1;
    if (!by || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault(); e.stopPropagation();
    hold?.();   // a held key is one step to undo
    step(by[0] * n, by[1] * n);
  };
  return <div ref={el} role="slider" tabIndex={0} aria-label={label} aria-valuetext={says} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(now)} onPointerDown={down} onKeyDown={keyDown} onBlur={rest} {...more} />;
}

function Typed({ label, value, use }: { label: string; value: string; use: (hex: string) => void }) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { field.current!.value = value; }, [value]);
  const done = () => { const hex = readColour(field.current!.value); field.current!.value = hex ?? value; if (hex) use(hex); };
  return (
    <input ref={field} className="hex" aria-label={`${label}, type a colour`} defaultValue={value} maxLength={9} spellCheck={false} autoComplete="off" data-1p-ignore data-lpignore="true"
      onFocus={(e) => e.currentTarget.select()} onBlur={done}
      onKeyDown={(e) => { if (e.key === "Escape" && !e.nativeEvent.isComposing) { e.stopPropagation(); e.currentTarget.value = value; e.currentTarget.blur(); } if (e.key === "Enter" || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s")) done(); }} />
  );
}
