import type { Point } from "./film.js";
export function angleOf(scene: { pageAngle?: number }): number;
export function rangesAt(angle: number): { yaw: Point; pitch: Point };
export function seen(angle: number, yaw: number, pitch: number): number;
