import type { Ease } from "./film.js";
export function easeOf(ease: Ease): (u: number) => number;
export function endSpeeds(ease: Ease): [number, number];
