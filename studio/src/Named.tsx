// The elements of the page as boxes of their own over the picture, each with its name. There is nothing to see of them, and
// a press goes on to the picture. They are for pointing: an app with an agent in it lets one point at a part of a page, and
// what it hands on is that part. A picture alone would tell the agent nothing.
import { useEffect, useState, type CSSProperties } from "react";
import type { Point } from "../../engine/film.js";
import { elements, middleOf, outlineOf } from "./elements";
import { scenesOf } from "../../engine/scenes.js";
import { getState, momentNow, useStore } from "./store";

const REST = 150, LEAST = 6;   // ms the picture has to be still; px
type Box = { name: string; about: string; style: CSSProperties };

function boxes(): Box[] {
  const s = getState(), [w, h] = s.view, many = scenesOf(s.whole).length > 1, size = ({ w, h }: { w: number; h: number }) => w * h;
  return elements().filter((e) => !e.group).sort((a, b) => size(b) - size(a)).flatMap((e) => {   // the smallest in front, as in picking
    const shape = outlineOf(e), side = (k: 0 | 1, most: number) => { const all = shape.map((p) => p[k]); return [Math.max(0, Math.min(...all)), Math.min(most, Math.max(...all))]; };
    const [left, right] = side(0, w), [top, bottom] = side(1, h);
    if (!shape.length || right - left < LEAST || bottom - top < LEAST) return [];
    const at = ([x, y]: Point) => `${(x - left).toFixed(1)}px ${(y - top).toFixed(1)}px`, name = (e.full ?? e.name).slice(0, 200);
    return [{ name, about: JSON.stringify({ element: (e.mark ?? e.name).slice(0, 200), html: e.html, component: e.component, middle: middleOf(e).join(", "), ...(many && { scene: s.scene + 1 }), seconds: Number(s.time.toFixed(2)) }), style: { left, top, width: right - left, height: bottom - top, clipPath: `polygon(${shape.map(at).join()})` } }];
  });
}

export function Named() {
  const playing = useStore((s) => s.playing), now = useStore((s) => (s.playing ? 0 : momentNow(s))), shot = useStore((s) => s.shot), view = useStore((s) => s.view), [all, setAll] = useState<Box[]>([]);
  useEffect(() => {
    if (playing) return setAll([]);
    const rest = setTimeout(() => setAll(boxes()), REST);
    return () => clearTimeout(rest);
  }, [playing, now, shot, view]);
  // the oai- attributes are how that app tells which boxes are parts and what each is
  return <div className="overlay named" oai-annotation-container="">{all.map(({ name, about, style }, i) => <div key={i} role="img" aria-label={name} data-element={about} oai-annotatable={name} oai-annotation-metadata={about} style={style} />)}</div>;
}
