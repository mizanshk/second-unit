import type { Point, Shot } from "./film.js";
export const SIZES: Point;
export function lightSize(shot: Pick<Shot, "light" | "plate">): number;
export function lightOf(shot: Shot): { falloff: number; deep: number };
export const light: string, shadow: string, backdrop: string;
