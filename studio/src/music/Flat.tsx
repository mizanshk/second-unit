// The place of a song that isn't there yet: its bars, still flat, with room for the words. While a song is dragged over the
// window they rise around the pointer and as far on the other side of the words, as they would with a song in them.
import { useLayoutEffect, useRef } from "react";
import { useTheme } from "../appearance";
import { useView } from "../timeline/view";

const BAR = 2.5, STEP = 6, HEIGHT = 46, TALL = 34, AROUND = 0.13;   // px; how far around the pointer they rise, of the part in view
const SOFT = 90, GAP = 14;   // ms they take to follow; px between the bars and the words
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const loud = (i: number) => (i % 11 === 0 ? 1 : i % 11 < 3 ? 0.62 : 0.18 + 0.3 * Math.abs(Math.sin(i * 1.7)));   // a beat, and what lies between two

export function Flat({ rises }: { rises: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), theme = useTheme(), seen = useView((v) => v.seen), slot = useView((v) => v.slot), now = useRef({ up: 0, at: 0.5 });
  useLayoutEffect(() => {
    const el = canvas.current!, row = el.parentElement!, c = el.getContext("2d")!, dpr = devicePixelRatio, wide = el.offsetWidth, ink = getComputedStyle(el).getPropertyValue("--ink"), { left } = el.getBoundingClientRect(), is = now.current;
    let to = is.at, frame = 0, was = 0;
    el.width = Math.round(wide * dpr); el.height = HEIGHT * dpr;
    const draw = () => {
      const words = [...row.querySelectorAll(".song-says > *")].map((e) => e.getBoundingClientRect()).filter((r) => r.width), from = Math.min(...words.map((r) => r.left)) - left - GAP, until = Math.max(...words.map((r) => r.right)) - left + GAP;
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, wide, HEIGHT);
      for (let i = 0, x = STEP; x < wide - STEP; i++, x += STEP) {
        if (x + BAR > from && x < until) continue;
        const off = Math.min(Math.abs(x / wide - is.at), Math.abs(x / wide - (1 - is.at))), near = is.up * Math.exp(-((off / AROUND) ** 2)), tall = BAR + near * loud(i) * TALL;
        c.fillStyle = `rgb(${ink} / ${0.2 + near * 0.44})`;
        c.beginPath(); c.roundRect(x, (HEIGHT - tall) / 2, BAR, tall, BAR / 2); c.fill();
      }
    };
    const go = (t: number) => {
      const k = calm.matches ? 1 : 1 - Math.exp(-Math.min(50, was ? t - was : 16) / SOFT), goal = Number(rises);
      was = t; is.at += (to - is.at) * k; is.up += (goal - is.up) * k;
      const there = Math.abs(goal - is.up) < 0.005 && Math.abs(to - is.at) < 0.001;
      if (there) { is.up = goal; is.at = to; }
      draw();
      frame = there ? 0 : requestAnimationFrame(go);
    };
    const start = () => { if (!frame) { was = 0; frame = requestAnimationFrame(go); } };
    const over = (e: DragEvent) => {
      to = (e.clientX - left) / wide;
      if (!is.up) is.at = to;   // they rise where it comes in
      start();
    };
    if (rises) window.addEventListener("dragover", over);
    draw(); if (is.up !== Number(rises)) start();
    const words = () => { if (!frame) draw(); };   // another font has come, and they take another width
    document.fonts.addEventListener("loadingdone", words);
    return () => { cancelAnimationFrame(frame); document.fonts.removeEventListener("loadingdone", words); window.removeEventListener("dragover", over); };
  }, [rises, theme, seen, slot]);
  return <canvas ref={canvas} className="flat" aria-hidden="true" />;
}
