// Moving the picture by hand, through the lens: the point of the page that is taken hold of stays under the pointer.
import type { Point, Ref } from "../../engine/film.js";
import { follow, setWidth, wheel, zoom } from "./drag";
import { spaceDown } from "./focus";
import { clamp, rad } from "./set/space";
import { film } from "./stage";
import { edit, getState, isDragging, momentNow, poseNow, rangeFrom } from "./store";

const TURN = 0.2;   // degrees for each px

// A place on the canvas, and the point of the page's plane there: past the page's edges too, but not over its horizon.
export const spotOf = (e: { clientX: number; clientY: number }): Point => { const r = film!.canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
export const under = (spot: Point) => film!.unproject(spot, momentNow(getState()), true);
export const away = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const round = (v: number, places: number) => Number(v.toFixed(places));

// Aim so that a point of the page comes to lie at a place on the canvas. The aim itself stays on the page. Twice, because
// the camera can be moving while the shutter is open, and another aim also changes how fast it goes. Back where it was,
// it is what it was, by name if that was a name.
let room: [Point, Point] = [[0, 0], [0, 0]], home: { at: Point; ref: Ref } = { at: [0, 0], ref: [0, 0] };
const stay = () => { const { page } = getState().shot.plate, { at } = film!.stateAt(momentNow(getState())); room = [0, 1].map((k) => [Math.min(0, at[k]), Math.max(page[k], at[k])]) as [Point, Point]; home = { at, ref: poseNow(getState()).at }; };
function bring(point: Point | null, to: Point) {
  for (let i = 0; i < 2; i++) {
    const here = under(to), { at } = film!.stateAt(momentNow(getState()));
    if (!point || !here) return;
    const next = at.map((v, k) => round(clamp(v + point[k] - here[k], ...room[k]), 1)) as Point;
    edit(["key", "at"], away(next, home.at) < 0.2 ? home.ref : next);
  }
}

// ---------- one finger or the mouse moves, Option turns, two fingers also pinch ----------
const fingers = new Map<number, Point>();
let held: { point: Point | null; width: number; apart: number } = { point: null, width: 0, apart: 0 };
const middle = (): Point => { const all = [...fingers.values()]; return [0, 1].map((k) => all.reduce((sum, p) => sum + p[k], 0) / all.length) as Point; };
const apart = () => { const [a, b] = fingers.values(); return b ? away(a, b) : 0; };
const take = () => { held = { point: under(middle()), width: poseNow(getState()).width, apart: apart() }; };

export function press(e: React.PointerEvent) {
  if (e.button !== 0 || spaceDown()) return;   // Space plays the shot, so held down it moves nothing
  const stage = e.currentTarget as HTMLElement, id = e.pointerId, start = spotOf(e), own = { ...poseNow(getState()) }, turns = e.altKey;
  // While turning, a camera that is rolled takes the hand's way as if both were level, so the page still goes along with it.
  const roll = turns ? own.roll * rad : 0, upright = ([x, y]: Point): Point => { const dx = x - start[0], dy = y - start[1]; return [start[0] + dx * Math.cos(roll) - dy * Math.sin(roll), start[1] + dx * Math.sin(roll) + dy * Math.cos(roll)]; };
  // With Shift only the way it has gone furthest counts.
  const along = (e: PointerEvent): Point => { const [x, y] = upright(spotOf(e)), level = Math.abs(x - start[0]) > Math.abs(y - start[1]); return !e.shiftKey ? [x, y] : level ? [x, start[1]] : [start[0], y]; };
  const zero = [...start];   // where the angles were the ones it began with; at the end of their range it comes along, so turning back works at once
  const angle = (name: "yaw" | "pitch", k: 0 | 1, to: Point, by: number) => {
    const want = own[name] + (to[k] - zero[k]) * by, v = clamp(want, ...rangeFrom(name, own[name]));
    if (v !== want) zero[k] = to[k] - (v - own[name]) / by;
    edit(["key", name], Math.abs(v - own[name]) < 1e-6 ? own[name] : round(v, 1));
  };
  if (e.isPrimary) fingers.clear();
  fingers.set(id, start);   // one that rests while the other moves counts too
  if (isDragging()) take();
  follow(e, {
    start: () => { stage.dataset.held = ""; Object.assign(own, poseNow(getState())); if (!turns) { stay(); take(); } },
    move: (e) => {
      const to = along(e);
      if (turns) { angle("yaw", 0, to, -TURN); return angle("pitch", 1, to, TURN); }
      fingers.set(id, to);
      if (fingers.size > 1) setWidth(clamp(held.width * held.apart / Math.max(apart(), 1), ...rangeFrom("width", held.width)), held.width);
      bring(held.point, middle());
    },
    end: (escaped) => { fingers.delete(id); delete stage.dataset.held; if (!escaped) learned(); },
    click: () => { fingers.delete(id); if (isDragging()) take(); },
  });
}

// ---------- two fingers on a trackpad ----------
// A scroll moves the picture, a pinch or Cmd+scroll changes its width around the pointer.
let run = { point: null as Point | null, to: [0, 0] as Point, on: [0, 0] as Point, wider: false };
export function scroll(e: WheelEvent) {
  const turn = wheel(e), on = spotOf(e);
  if (!turn) return;
  if (turn.first) stay();
  if (turn.first || turn.wider !== run.wider || away(on, run.on) > 0) run = { point: under(on), to: on, on, wider: turn.wider };
  if (turn.wider) zoom(turn, e); else run.to = [run.to[0] - turn.x, run.to[1] - turn.y];
  bring(run.point, run.to);
  const there = run.point && film!.project(run.point, momentNow(getState()));
  if (there && away(there, run.to) > 1) run.to = there;   // it can go no further: the way back starts here
}

// ---------- the line that says so ----------
const KNOWN = "second-unit.hands";
export const isLearned = () => !!localStorage.getItem(KNOWN);
function learned() {
  if (isLearned()) return;
  localStorage.setItem(KNOWN, "1");
  document.querySelector(".hands-line")?.setAttribute("data-gone", "");   // its place stays until the next time, so that the picture keeps its size
}
