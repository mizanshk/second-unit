// The prop of a film that isn't here: a reel rolls out once, with nothing on its film. Whoever asks for less motion, or changes between dark and light later, sees where it came to rest.
import { useRef } from "react";
import { useTheme } from "./appearance";
import dark from "./assets/props/reel-dark.mp4";
import light from "./assets/props/reel-light.mp4";

const REST = 2.6;   // s, when it lies still
const calm = matchMedia("(prefers-reduced-motion: reduce)");

export function Reel() {
  const src = useTheme() === "light" ? light : dark, first = useRef(src), rolls = src === first.current && !calm.matches;
  return <video key={src} className="prop" data-of="reel" muted playsInline autoPlay={rolls} preload="auto" src={rolls ? src : `${src}#t=${REST}`} aria-hidden="true" />;
}
