// The set view on the page: its canvases, the axis widget and the button for the whole path.
import { useEffect, useRef, type ReactNode } from "react";
import { useStore } from "../store";
import { ask, useSetOpen, type Side } from "./open";
import { createScene } from "./scene";
import { Button } from "../ui/Button";
import "./set.css";

export function SetView({ children }: { children: ReactNode }) {
  const open = useSetOpen(), pick = useStore((s) => s.pick), root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const scene = createScene(root.current!);
    (window as any).studio.set = scene;   // read by the checks
    return scene.stop;
  }, []);
  return (
    <div className="set" ref={root} data-open={open} data-pick={pick ?? undefined} inert={!open}>
      <canvas className="set-page" role="img" aria-label="The page in 3D, with the camera, its path and what it sees" />
      <canvas className="set-lines" aria-hidden="true" />
      <div className="set-label mark-name" aria-hidden="true"><span /><b /><span /><b /></div>
      {children}
      <Axis />
      <Button kind="grey" className="set-fit" data-tip="Zoom to fit" data-keys="." onClick={() => ask.fit()}>Zoom to fit</Button>
    </div>
  );
}

const SIDES: [Side, string, string?][] = [["side", "From the side", "X"], ["top", "From the top", "Y"], ["front", "From the front", "Z"], ["home", "Default view"]];
const Axis = () => (
  <div className="axis" role="group" aria-label="Look from">
    <svg width="72" height="72" aria-hidden="true"><path className="axis-page" />{SIDES.slice(0, 3).map(([side]) => <path key={side} data-line={side} />)}</svg>
    {SIDES.map(([side, name, letter]) => <button key={side} data-side={side} aria-label={name} data-tip={name} onClick={() => ask.from(side)}><i>{letter}</i></button>)}
  </div>
);
