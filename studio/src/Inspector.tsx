import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { angleOf } from "../../engine/angle.js";
import type { Ref } from "../../engine/film.js";
import { SIZES } from "../../engine/surface.js";
import { Background } from "./background/Background";
import { hasCursor } from "./clicks/cursor";
import { CursorRows } from "./clicks/CursorRows";
import { ColourRow } from "./colour/ColourRow";
import { ControlRows, useControls } from "./controls/Controls";
import { EasePanel } from "./ease/EasePanel";
import { callItWhole, tenth } from "./elements";
import { seconds } from "./format";
import { MusicRows } from "./music/MusicPanel";
import { SliderRow } from "./SliderRow";
import { film } from "./stage";
import { edit, getState, isChanged, isDragging, isHeld, keyNow, momentNow, moveNow, rangeOf, read, reset, startNow, startPick, timeRoom, useStore, type Path, type Pick } from "./store";
import { ChoiceRow } from "./ui/Choice";
import { OpenRow } from "./ui/OpenRow";
import { PointRow } from "./ui/PointRow";
import { glide, Section, slide, topsBelow, type Tops } from "./ui/Section";

export function Inspector() {
  const ready = useStore((s) => s.status === "ready");
  return <aside className="inspector panel" aria-label="Side panel">{ready ? <Sections /> : <Bones />}</aside>;
}

const Bones = () => [9, 3, 3, 3, 3, 2].map((rows, i) => (
  <div className="section" key={i}><div className="section-head" /><div className="rows">{Array.from({ length: rows }, (_, k) => <div className="row bone" key={k} />)}</div></div>
));

function Sections() {
  const music = useStore((s) => !!s.shot.music), cursor = useStore(hasCursor), { width, yaw, pitch, roll } = rangeOf(useStore((s) => angleOf(s.shot)));
  const controls = useControls();
  const top = useStore((s) => Math.max(pitch[1], ...s.shot.keys.map((k) => k.pitch ?? pitch[1])));   // pulled past straight above, the camera is beyond them
  return (
    <>
      <Section header title={<Moment />}>
        <div className="rows">
          <PickRow label="Target" tip="Choose where the camera points" pick="at" shortcut="A" />
          <PickRow label="Focus" tip="Choose what to focus on" pick="focus" shortcut="F" />
          <SliderRow label="Visible width" path={["key", "width"]} min={width[0]} max={width[1]} step={5} log unit="px" ends={["Narrowest", "Widest"]} />
          <SliderRow label="Orbit" tip="Moves the camera left or right around the page" path={["key", "yaw"]} min={yaw[0]} max={yaw[1]} step={0.5} places={1} unit="°" />
          <SliderRow label="Tilt" tip="Moves the camera up or down around the page" path={["key", "pitch"]} min={pitch[0]} max={top} step={0.5} places={1} unit="°" />
          <SliderRow label="Roll" tip="Leans the camera to the left or right" path={["key", "roll"]} min={roll[0]} max={roll[1]} step={0.5} places={1} unit="°" />
          <SliderRow label="Aperture" tip="Lower values blur more around the focus" path={["key", "fstop"]} min={1.2} max={16} step={0.1} log places={1} prefix="f/" />
          <KeyOnly />
        </div>
      </Section>
      {controls && <Section title={controls.name}><ControlRows rows={controls.rows} /></Section>}
      <Section title="Page">
        <div className="rows">
          <SliderRow label="Page angle" path={["pageAngle"]} min={0} max={90} step={1} unit="°" ends={["Flat", "Upright"]} />
          <SliderRow label="Page corners" path={["plate", "cornerPx"]} min={0} max={48} step={1} unit="px" />
          <ShadowRow />
        </div>
      </Section>
      <Section title="Light">
        <div className="rows">
          <SliderRow label="Spotlight" tip="Darkens the page around the light" path={["look", "falloff"]} min={0} max={1} step={0.01} places={2} />
          <SliderRow label="Size" path={["light", "size"]} min={SIZES[0]} max={SIZES[1]} step={5} log unit="px" />
          <PlaceRow />
        </div>
      </Section>
      <Section title="Lens">
        <div className="rows">
          <SliderRow label="Focal length" tip="Higher values make the page look flatter" path={["lens", "focal"]} min={24} max={200} step={1} unit="mm" />
          <SliderRow label="Blur softness" path={["lens", "apodize"]} min={0} max={1} step={0.01} places={2} />
          <SliderRow label="Motion blur" tip="180° is the standard for film" path={["lens", "shutter"]} min={0} max={360} step={5} unit="°" />
        </div>
      </Section>
      <Section title="Background">
        <Background colours={<><ColourRow label="Inner colour" path={["field", "center"]} /><ColourRow label="Outer colour" path={["field", "edge"]} /></>} />
      </Section>
      <Section title="Effects">
        <div className="rows">
          <SliderRow label="Vignette" path={["look", "vignette"]} min={0} max={0.5} step={0.01} places={2} />
          <SliderRow label="Grain" path={["look", "grain"]} min={0} max={0.05} step={0.001} places={3} />
        </div>
      </Section>
      {cursor && <Section title="Cursor"><CursorRows /></Section>}
      {music && <Section title="Score"><MusicRows /></Section>}
    </>
  );
}

const REST = 120;   // ms

// What only a key has. Between keys there is nothing here. While the playhead runs over keys or a value is pulled, it keeps its height
// and nothing below moves. Once they rest, the sections below glide to where they belong.
function KeyOnly() {
  const i = useStore(keyNow), last = useStore((s) => s.shot.keys.length - 1), from = useStore((s) => timeRoom(s)[0]), to = useStore((s) => timeRoom(s)[1]), start = useStore(startNow);
  const at = useStore((s) => (s.playing ? -1 : s.time)), due = i < 0 ? 0 : i < last ? 2 : 1, [rows, setRows] = useState(due), shown = Math.min(due, rows);
  const el = useRef<HTMLDivElement>(null), height = useRef(0), tops = useRef<Tops | null>(null);
  useEffect(() => {
    if (due === rows) return;
    const settle = () => {
      if (isDragging()) return void (wait = setTimeout(settle, REST));
      tops.current = topsBelow(el.current!.closest(".section")!); setRows(due);
    };
    let wait = setTimeout(settle, REST);
    return () => clearTimeout(wait);
  }, [due, rows, at]);
  useLayoutEffect(() => {
    if (due === rows) height.current = el.current!.getBoundingClientRect().height;
    if (!tops.current) return;
    if (rows) el.current!.animate({ opacity: [0, 1] }, slide(true));
    glide(tops.current, !!rows); tops.current = null;
  });
  return (
    <div ref={el} className="rows" style={!rows ? { display: "none" } : due === rows ? undefined : { height: height.current, alignContent: "start" }}>
      {shown > 0 && (
        <>
          <SliderRow label="Time" path={["key", "t"]} min={start + from} max={start + to} since={start} step={0.01} places={2} unit="s" ends={[i ? "Earliest here" : "Earliest", i < last ? "Latest here" : "Latest"]} />
          {shown > 1 && <MoveRow />}
        </>
      )}
    </div>
  );
}

// Which key the rows are about or, between keys, which moment.
function Moment() {
  const i = useStore(keyNow), keys = useStore((s) => s.shot.keys), time = useStore((s) => s.time), start = useStore(startNow);
  if (i >= 0) return <><b>Keyframe</b> {seconds(start + keys[i].t)}</>;
  const next = keys.findIndex((k) => k.t > time);
  return <><b data-between>{seconds(start + time)}</b> {next === 0 ? "before the first keyframe" : next < 0 ? "after the last keyframe" : "between keyframes"}</>;
}

const MOVES: [ease: string | undefined, name: string, tip: string][] = [
  ["linear", "Linear", "Constant speed"],
  [undefined, "Smooth", "Changes speed gradually, without stopping at keyframes"],
  ["smootherstep", "Ease", "Ease in-out: starts and stops slowly"],
];
// Custom opens the curve. The move stays as it is until the curve is changed there.
function MoveRow() {
  const path: Path = ["key", "ease"], ease = useStore(moveNow), changed = useStore((s) => isChanged(s, path)), [open, setOpen] = useState(false), row = useRef<HTMLDivElement>(null);
  const own: (typeof MOVES[number] | [string, string, string?, object?])[] = [...MOVES, ["custom", "Custom", open ? undefined : "Edit curve", { "aria-expanded": open, "aria-haspopup": "dialog" }]];
  return (
    <>
      <ChoiceRow label="Easing" tip="Applies from this keyframe to the next one" name="Easing to the next keyframe" row={row} options={own} now={open || Array.isArray(ease) ? "custom" : ease === "smoothstep" ? "smootherstep" : ease} pick={(ease) => { setOpen(ease === "custom" && !open); if (ease !== "custom") edit(path, ease); }} changed={changed} back={() => reset(path)} />
      {open && <EasePanel row={row} close={() => setOpen(false)} />}
    </>
  );
}

// Where the light stands. It stops where the focus is by now, and from there it can be moved in the 3D view.
function PlaceRow() {
  const path: Path = ["light", "at"], fixed = useStore((s) => !!read(s, path)), changed = useStore((s) => isChanged(s, path));
  const place = (stays: boolean) => { if (!stays) edit(path, undefined); else if (!fixed) edit(path, film!.stateAt(momentNow(getState())).focus.map(tenth)); };
  return <ChoiceRow label="Position" name="Position of the light" options={[[false, "Follow focus"], [true, "Fixed", "Drag the light in 3D to move it"]]} now={fixed} pick={place} changed={changed} back={() => reset(path)} />;
}

// The shadow under the page: how dark it is, and the rest where that opens.
function ShadowRow() {
  const path: Path = ["plate", "shadow"], opacity = useStore((s) => read(s, [...path, "opacity"])) as number, changed = useStore((s) => isChanged(s, path));
  return (
    <OpenRow label="Shadow" value={opacity.toFixed(2)} changed={changed}>
      <div className="rows">
        <SliderRow label="Opacity" path={[...path, "opacity"]} min={0} max={1} step={0.01} places={2} />
        <SliderRow label="Softness" path={[...path, "sigmaPx"]} min={0} max={120} step={1} unit="px" />
        <SliderRow label="Offset" tip="Moves the shadow down" path={[...path, "offsetPx", 1]} min={0} max={60} step={1} unit="px" />
      </div>
    </OpenRow>
  );
}

function PickRow({ pick, ...row }: { label: string; tip: string; pick: Pick; shortcut: string }) {
  const path: Path = ["key", pick], name = useStore((s) => callItWhole(read(s, path) as Ref)), changed = useStore((s) => isChanged(s, path)), loose = useStore((s) => !isHeld(s, path)), active = useStore((s) => s.pick === pick);
  return <PointRow {...row} value={name} of={pick} on={active} loose={loose} changed={changed} pick={() => startPick(pick)} back={() => reset(path)} />;
}
