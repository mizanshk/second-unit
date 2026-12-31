import type { ClickSound } from "./film.js";
export const CLICK_SOUNDS: ClickSound[], CLICK_VOLUME: number;
export function clickSound(sound: ClickSound, rate: number, take?: number): Float32Array;
export function addClicks(sides: Float32Array[], times: number[], clicks: { sound: ClickSound; volume: number }, rate: number, from?: number): void;
