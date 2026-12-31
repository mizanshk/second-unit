import type { AnyShot, CursorKey, Point, Shot } from "./film.js";
// Where the mouse went on a page. n, below, is which of its stops.
export type Mouse = { lead: number; stops: { t: number; at: Point; does: "hover" | "move" | "click" | "type" | "drag" | "drop" | "leave"; held: number; joins?: true }[] };
export const CURSOR: number, CURSORS: Point, SHAPE_BOX: Point;
export function cursorSize(shot: Pick<Shot, "cursor">): number;
export function isAt(a: number, b: number, fps: number): boolean;
export function stopAt(mouse: Mouse, filmed: number): { n: number; part: Point };
export function movedWith(keys: CursorKey[], was: Mouse, is: Mouse): CursorKey[];
export function turned(film: AnyShot, from: string, to: { plate: string; mouse?: Mouse | null }, was?: Mouse | null): AnyShot;
