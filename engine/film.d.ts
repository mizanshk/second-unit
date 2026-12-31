export type Point = [number, number];
export type Ref = string | Point;
export type Box = { x: number; y: number; w: number; h: number };
// How the camera leaves a key: "smootherstep", "smoothstep", "linear", "pass", or a curve with two handles as in CSS,
// [x1, y1, x2, y2], x within 0 and 1. A key without one lets the values flow through it.
export type Curve = [number, number, number, number];
export type Ease = string | Curve;
// What a key can hold. It need not hold everything: a value runs through the keys that have it.
export type Held = { at: Ref; width: number; yaw: number; pitch: number; focus: Ref; fstop: number };
// roll: degrees; a key that says all about the camera but this means 0.
export type Key = { t: number; ease?: Ease; roll?: number } & Partial<Held>;
// The song under the shot. Times are in seconds of the song; bpm is null when it has no steady beat.
// start: seconds into the song. at: seconds into the film at which it comes in.
export type Music = { file: string; start: number; volume: number; fadeOut: number; fadeIn?: number; at?: number; bpm: number | null; firstBeat: number };
export type ClickSound = "soft" | "crisp";
// What is behind the page: two colours or, with an image, a picture from the film's background/ folder. distance: mm
// behind the page; brightness: 1 as it is; fit: the whole picture, with the edge colour around it, instead of one that
// fills the view; zoom and offset: which part of it fills the view, offset in shares of the picture from its middle.
export type Field = { center: string; edge: string; image?: string; distance?: number; brightness?: number; fit?: "whole"; zoom?: number; offset?: Point };
// What all scenes of a film share. falloff: 0 to 1, how soon the light is gone with the distance from where it stands.
export type Shared = {
  fps: number; size: Point; interp?: "spline" | "segments";
  lens: { focal: number; shutter: number; samples: number; apodize?: number; mipBias?: number; prefilter?: number };
  field: Field;
  look: { vignette: number; grain: number; falloff?: number };
  music?: Music;
  clicks?: { sound: ClickSound; volume: number };   // what the clicks on the filmed pages sound like. Without it they are silent
  cursor?: { size?: number; hidden?: true };   // the mouse cursor on the filmed pages: how many px of the page it is tall
  controls?: Controls;
};
// A section an agent has added to the studio's side panel. A path leads to a value of the shot ("look.grain"), of the key at
// the playhead ("key.width"), or to a CSS custom property of the filmed page ("page.--accent"). Those have a `value`: what
// the page has by itself. The renderer has no use for any of this.
export type Controls = { name: string; rows: Control[] };
export type Control = { label: string; path: string; value?: string | number } & (
  { kind: "slider"; min: number; max: number; step?: number; unit?: string } | { kind: "colour" } |
  { kind: "switch"; off: string | number; on: string | number } | { kind: "choice" | "list"; options: { label: string; value: string | number }[] } | { kind: "text"; value: string });
// What each has of its own. pageAngle: 90 upright, as it is without it, down to 0 flat on the ground (angle.js). from: the
// second of what was filmed that the scene starts at. cut: the keys outside a scene that was cut, whose times lie before 0
// or after its end. light: the point of the page it stands over, which is the one in focus without it, and how far across it
// is, in px of the page (surface.js).
export type Scene = {
  name?: string; duration: number; pageAngle?: number; light?: { at?: Point; size?: number };
  plate: { dir: string; from?: number; page: Point; scale: number; widthMm: number; cornerPx: number;
    shadow: { zMm: number; offsetPx: Point; sigmaPx: number; opacity: number; color: string } };
  keys: Key[]; cut?: Key[]; cursorKeys?: CursorKey[];
};
// Where a person has put the cursor for one of its stops, such as a click. filmed: the second of that stop in what was filmed (cursor.js).
export type CursorKey = { filmed: number; at: Point };
// A shot with one scene, or any one scene as a shot of its own; and one with several. See scenes.js.
export type Shot = Shared & Scene;
export type AnyShot = Shot | Shared & { scenes: Scene[] };
// Seconds within a scene, and which one, from 0. A number alone is in the first.
export type Moment = number | { scene?: number; time: number };
export type Pose = { scene?: number; at: Point; focus: Point; width: number; yaw: number; pitch: number; roll?: number; fstop: number; light?: { at: Point; size: number } };
export type Vec = [number, number, number];
export type Rig = { pose: Pose; eye: Vec; right: Vec; up: Vec; back: Vec; half: Point; focusDist: number; blur: number; corners: Vec[] };
export type PlateKind = "full" | "proxy" | "still";

export interface Film {
  load(shot: AnyShot, options?: { baseUrl?: string; plates?: PlateKind; size?: Point }): Promise<void>;
  setShot(shot: AnyShot): Promise<void> | void;   // at once, unless it has a page that is new
  learn(dirs: string[]): Promise<void>;   // about pages, by their plate folders, before a shot has them
  setSize(w: number, h: number): void;
  draw(frame: number): Promise<void>;   // counted through the film
  begin(moment: Moment, few?: number): PlateKind | "other";   // few: so many samples and no more, for a picture that others follow at once
  step(n: number): number;
  present(options?: { sharp?: boolean }): void;
  still(moment: Moment, w: number, h: number, samples: number): Promise<Uint8Array>;   // a small picture beside the one on the canvas, its lowest row first
  pending(): number;
  prepare(moment: Moment, kind?: PlateKind): Promise<unknown>;
  project(page: Point, moment?: Moment): Point | null;
  unproject(canvas: Point, moment?: Moment, beyond?: boolean): Point | null;
  stateAt(moment: Moment): Pose;
  pointerAt(moment: Moment): { at: Point; press: number } | null;   // the cursor: its tip on the page, and how far it is pressed
  rig(when: Moment | Pose): Rig;
  sourceAt(moment: Moment): number;
  lookAgain(): Promise<void>;   // at the background's file, which may have been changed
  loading(): number;   // how many plates are on their way
  lost(): boolean;   // the browser has taken the graphics away: nothing can be drawn with this one any more
  dispose(): void;   // before another one is made on the same canvas
  info(): { renderer: string; size: Point; frames: number; uploads: number; liveTextures: number };
  readonly canvas: HTMLCanvasElement;
}
export function createFilm(canvas: HTMLCanvasElement, options?: { onPlate?: (source: number, kind: PlateKind) => void; onBackground?: (problem: string | null, shown?: string) => void }): Film;
