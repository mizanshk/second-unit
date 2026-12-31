// The Background section of the side panel: two colours, or a picture with its distance and brightness.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SliderRow } from "../SliderRow";
import { FILES, sentence, useStore } from "../store";
import { AddButton } from "../ui/AddButton";
import { addPicture, findOwn, hasBefore, isOurs, KINDS, letGo, OURS, place, takeOurs, toColour, toPicture } from "./picture";
import { FitRow } from "./Fit";
import grain from "../assets/backgrounds/grain.webp";
import silk from "../assets/backgrounds/silk.webp";
import smoke from "../assets/backgrounds/smoke.webp";
import storm from "../assets/backgrounds/storm.webp";
import { ChoiceRow } from "../ui/Choice";
import "./background.css";

const SMALL: Record<string, string> = { storm, smoke, silk, grain };

export function Background({ colours }: { colours: ReactNode }) {
  const image = useStore((s) => s.shot.field.image), over = useStore((s) => s.background.over);
  const [choosing, setChoosing] = useState(false), picture = !!image || choosing, rows = useRef<HTMLDivElement>(null);   // choosing: no picture yet, and here are some
  const pictures = () => {
    if (hasBefore()) toPicture(); else setChoosing(true);
    requestAnimationFrame(() => rows.current?.scrollIntoView({ block: "nearest" }));   // there is more of it now
  };
  return (
    <div className="rows background" ref={rows}>
      <ChoiceRow label="Type" name="Background" options={[[false, "Colour"], [true, "Image"]]} now={picture} pick={(to) => { if (!to) { setChoosing(false); toColour(); } else if (!image) pictures(); }} data-over={over} />
      {picture ? <Pictures image={image} /> : colours}
    </div>
  );
}

function Pictures({ image }: { image?: string }) {
  const { adding, problem, shown, own = [] } = useStore((s) => s.background), input = useRef<HTMLInputElement>(null);
  useEffect(() => { findOwn(); window.addEventListener("focus", findOwn); return () => window.removeEventListener("focus", findOwn); }, []);
  const mine = image && !isOurs(image) && !own.some(({ file }) => file === image) ? [...own, { file: image, changed: 0 }] : own;   // one that is missing keeps its place
  // Busy until the picture can be seen.
  const tile = (name: string, file: string, take: () => void, inside: ReactNode) => <button key={file} className="picture" aria-label={name} data-tip={name} aria-pressed={image === file} aria-busy={image === file && shown !== file && !problem} onClick={() => { letGo(); if (image !== file) take(); }}>{inside}</button>;
  return (
    <>
      <div className="pictures" role="group" aria-label="Image" aria-busy={adding}>
        {OURS.map((name) => tile(name[0].toUpperCase() + name.slice(1), `${name}.webp`, () => takeOurs(name), <img src={SMALL[name]} alt="" draggable={false} />))}
        {mine.map(({ file, changed }) => tile(file, file, () => place(file), <Thumb file={file} changed={changed} />))}
        <AddButton label="Add your own image" tip="Add image" aria-busy={adding} onClick={() => input.current!.click()} />
        <input ref={input} type="file" accept={KINDS.join()} hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) addPicture(file); }} />
      </div>
      {image && problem && <p className="empty" role="status">{sentence(problem)} Put it back or choose another one.</p>}
      {image && !problem && (
        <>
          <FitRow image={image} />
          <SliderRow label="Distance" path={["field", "distance"]} min={0} max={2000} step={5} root unit="mm" ends={["Closest", "Farthest"]} />
          <SliderRow label="Brightness" path={["field", "brightness"]} min={0} max={2} step={0.01} places={2} ends={["Darkest", "Brightest"]} />
        </>
      )}
    </>
  );
}

// A small copy of a picture of one's own, taken again when its file has changed.
function Thumb({ file, changed }: { file: string; changed: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let gone = false;
    fetch(`${FILES}background/${encodeURIComponent(file)}`).then((r) => r.blob()).then((b) => createImageBitmap(b, { resizeWidth: 128, resizeQuality: "medium" })).then((small) => {
      if (!gone && canvas.current) { Object.assign(canvas.current, { width: small.width, height: small.height }); canvas.current.getContext("2d")!.drawImage(small, 0, 0); }
      small.close();
    }).catch(() => {});   // the text under it says what is wrong
    return () => { gone = true; };
  }, [file, changed]);
  return <canvas ref={canvas} width="1" height="1" />;
}

// Over the viewer while a picture is dragged across the window.
export function DropHere() {
  return useStore((s) => s.background.over) && <div className="drop-here"><p className="hint">Drop to use as background</p></div>;
}
