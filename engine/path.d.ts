import type { Box, Held, Key, Point, Pose, Ref, Shot } from "./film.js";
export type Track = { t: number[]; v: number[] };
export function allKeys(shot: Shot): Key[];
export function tracksOf(shot: Shot, point: (ref: Ref) => Point): [string, Track][];
export function poseOn(tracks: [string, Track][], t: number, angle: number): Pose;
export function heldAt(shot: Shot, time: number, pose: Pose): Held & { roll?: number };
export function tipped(shot: Shot, angle: number): Shot;
