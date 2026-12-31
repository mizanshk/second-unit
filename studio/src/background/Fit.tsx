// How a picture sits behind the page: it fills the view, it is seen whole, or a part of it is cut out by hand.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cropOf } from "../../../engine/background.js";
import type { Field } from "../../../engine/film.js";
import { ColourRow } from "../colour/ColourRow";
import { follow } from "../drag";
import { Popover } from "../Popover";
import { clamp } from "../set/space";
import { SliderRow } from "../SliderRow";
import { beginGesture, edit, FILES, getState, settle, useStore } from "../store";
import { ChoiceRow } from "../ui/Choice";

const CLOSEST = 4, TALLEST = 220;   // times, and px
const FRAME = 0.6, ROOM = 0.06;   // how much of the panel a small frame fills, and what stays free around it, both as parts of the panel
const OFFSET = ["field", "offset"], ZOOM = ["field", "zoom"];

export function FitRow({ image }: { image: string }) {
  const { fit, zoom = 1, offset } = useStore((s) => s.shot.field), [open, setOpen] = useState(false), row = useRef<HTMLDivElement>(null);
  const file = `${FILES}background/${encodeURIComponent(image)}`, [shape, setShape] = useState<number | null>(null);   // width / height, known before the panel opens, so it opens at its size
  useEffect(() => { const i = new Image(); i.onload = () => setShape(i.naturalWidth / i.naturalHeight); i.src = file; return () => { i.onload = null; setShape(null); }; }, [file]);
  const use = (more: Partial<Field>) => { const { fit, zoom, offset, ...rest } = getState().shot.field; settle(); edit(["field"], { ...rest, ...more }); };
  const cut = !fit && (open || zoom !== 1 || !!offset);
  const take = { Fill: () => { setOpen(false); if (fit || cut) use({}); }, Fit: () => { setOpen(false); if (!fit) use({ fit: "whole" }); }, Crop: () => { if (fit) use({}); setOpen(!open); } };
  return (
    <>
      <ChoiceRow label="Size" name="Size of the picture" options={[["Fill", "Fill"], ["Fit", "Fit"], ["Crop", "Crop"]]} now={cut ? "Crop" : fit ? "Fit" : "Fill"} pick={(way) => take[way as keyof typeof take]()} row={row} />
      {fit && <ColourRow label="Outer colour" path={["field", "edge"]} />}
      {open && shape && <Popover row={row} label="Crop" close={() => setOpen(false)}><Crop file={file} picture={shape} /></Popover>}
    </>
  );
}

function Crop({ file, picture }: { file: string; picture: number }) {
  const field = useStore((s) => s.shot.field), view = useStore((s) => s.shot.size[0] / s.shot.size[1]);
  const pad = useRef<HTMLDivElement>(null), { part, middle } = cropOf(field, view, picture), [x, y] = middle;
  // The smaller the frame, the closer the panel looks. It moves along only when the frame would leave it, so the frame stays under the hand.
  const near = Math.max(1, FRAME / Math.max(...part)), last = useRef(middle.map((at) => ({ at, seen: 0 })));   // where the frame is in the picture, and where in the panel, both from the middle
  last.current = middle.map((at, i) => {
    const free = Math.max(0, 0.5 - ROOM - (part[i] * near) / 2), seen = clamp(last.current[i].seen + (at - last.current[i].at) * near, -free, free), end = (1 - 1 / near) / 2;
    return { at, seen: (at - clamp(at - seen / near, -end, end)) * near };
  });
  const [left, top] = last.current.map(({ at, seen }) => 0.5 + seen - (at + 0.5) * near);
  const move = (x: number, y: number) => edit(OFFSET, cropOf({ ...getState().shot.field, offset: [x, y] }, view, picture).middle.map((v) => Number(v.toFixed(4))));
  const grab = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const { width, height } = pad.current!.getBoundingClientRect(), { clientX, clientY } = e;
    follow(e, { slop: 1, path: OFFSET, move: (e) => move(x + (e.clientX - clientX) / width / near, y + (e.clientY - clientY) / height / near) });
  };
  const press = (e: KeyboardEvent) => {
    const by = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], step = (e.shiftKey ? 0.1 : 0.01) / near;
    if (!by || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault(); e.stopPropagation();
    beginGesture("held", OFFSET);   // a held key is one step to undo
    move(x + by[0] * step, y + by[1] * step);
  };
  useEffect(() => {
    const el = pad.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      beginGesture("held", ZOOM);
      edit(ZOOM, Number(clamp((getState().shot.field.zoom ?? 1) * Math.exp(-e.deltaY / (e.ctrlKey ? 100 : 400)), 1, CLOSEST).toFixed(2)));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  return (
    <>
      <div className="crop"><div ref={pad} style={{ aspectRatio: picture, width: `min(100%, ${TALLEST * picture}px)` }} role="slider" tabIndex={0} aria-label="Part of the picture that shows" aria-valuemin={-50} aria-valuemax={50} aria-valuenow={Math.round(x * 100)}
        aria-valuetext={`${Math.round((x + 0.5) * 100)}% across, ${Math.round((y + 0.5) * 100)}% down`} onPointerDown={grab} onKeyDown={press} onBlur={settle}>
        <img src={file} alt="" draggable={false} style={{ transform: `translate(${left * 100}%, ${top * 100}%) scale(${near})` }} />
        <i style={{ width: `${part[0] * near * 100}%`, height: `${part[1] * near * 100}%`, left: `${(left + (x + 0.5 - part[0] / 2) * near) * 100}%`, top: `${(top + (y + 0.5 - part[1] / 2) * near) * 100}%` }} />
      </div></div>
      <SliderRow label="Zoom" path={ZOOM} min={1} max={CLOSEST} step={0.01} log places={2} unit="×" ends={["Farthest", "Closest"]} />
    </>
  );
}
