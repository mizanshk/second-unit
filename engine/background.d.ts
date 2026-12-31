import type { Field, Point, Shot } from "./film.js";
export const PLACED: { distance: number; brightness: number; zoom: number };
export function lies(shot: Shot, shape: number): { mm: Point; middle: Point; whole: boolean; behind: number; bright: number };
export function cropOf(field: Pick<Field, "zoom" | "offset">, view: number, picture: number): { part: Point; middle: Point };
