// The set itself: what is shown from where, and what the pointer can take hold of. It draws only when something changed.
import { angleOf, seen } from "../../../engine/angle.js";
import { PLACED } from "../../../engine/background.js";
import type { Moment, Point, Pose, Ref, Rig, Vec } from "../../../engine/film.js";
import { frameOf, framesOf, momentOf, scenesOf } from "../../../engine/scenes.js";
import { lightSize, SIZES } from "../../../engine/surface.js";
import { closer, follow } from "../drag";
import { callIt, elementAt, elementOf, elements, middleOf, pointAt, refAt, refOf, tenth } from "../elements";
import { spaceDown } from "../focus";
import { seconds, trim } from "../format";
import { film, picturesSeen } from "../stage";
import { choose, edit, getState, goToKey, isDragging, isSettling, keyNow, momentNow, pageNow, startNow, refilmed, pause, poseNow, rangeFrom, rangeOf, set, subscribe } from "../store";
import { BODY, drawLines, inBody, onRoll, type Light } from "./lines";
import { ask, isSetOpen, lensWidth, onSwitch, setTurning, type Side } from "./open";
import { createPage } from "./page";
import { across, axes, clamp, dot, ease, framing, go, kept, leant, look, mix, onPlane, place, rad, ray, reach, smooth, spot, type Look, type Rect, type View } from "./space";

const SWITCH_MS = 500, LOOK_MS = 400, FOLLOW_MS = 90, AHEAD = 8, SCROLL_MS = 250;   // ms; frames; ms without a scroll that end one
const ABOVE_FLOOR = 20, GAP = 36;   // mm: the lowest viewpoint, and the space under an upright page
const HOME = { az: 24, el: 25 }, LENS_MM = 90;   // the default angle, and a long lens, so the near end of the path does not dwarf the page
const EDGE = 12, SNAP = 5, ROLLS = 42, OVER = 45;   // px: from the lens picture to its corner; how close the framing comes to the middle of an element before it goes there; degrees: half of the arc for the roll, and how far past straight above the camera can be pulled

const ARM = 28, HEART = [26, 56] as const;   // px: the arms of the focus, and the ring by which the light is moved

type Grip = "camera" | "yaw" | "pitch" | "roll" | "width" | "focus" | "aim" | "frame" | "tip" | "light" | "size" | `key ${number}`;
const AIMS = ["focus", "aim", "frame"], ON_CAMERA = ["camera", "yaw", "pitch", "roll", "width"];
const keyOf = (grip: Grip | null) => (grip?.startsWith("key") ? Number(grip.slice(4)) : -1);

export function createScene(root: HTMLElement) {
  const $ = <T extends Element>(name: string) => root.querySelector<T>(name)!;
  const page = $<HTMLCanvasElement>(".set-page"), top = $<HTMLCanvasElement>(".set-lines"), c = top.getContext("2d")!;
  const label = $<HTMLElement>(".set-label"), axis = $<HTMLElement>(".axis");
  const paper = createPage(page, () => wake());
  const accent = getComputedStyle(root).getPropertyValue("--in-focus").trim(), accentRgb = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16) / 255) as Vec;

  let w = 0, h = 0, dpr = 1, raf = 0, drawn = 0, draws = 0, visible = false;
  let view: View = { target: [0, 0, 0], ...HOME, dist: 4000, focal: 1000 }, ready = false;
  let base: View | null = null;   // the last fitted view, until a pan or a zoom leaves it: turning keeps to it
  let whole = false;   // whether a fitted view shows the whole path, or the page and the camera where it is now
  let turn: { from: () => View; to: () => View; began: number; ms: number; lens: "out" | "in" | null } | null = null;
  let pointer: Point | null = null, hot: Grip | null = null, near = false, atEdge = false, drag: { grip: Grip | null } | null = null, scrolled = 0;
  let grips: { eye: Point | null; body: [Point, Point] | null; beads: (Point | null)[]; aim: Point | null; focus: Point | null; arms: Point[]; lamp: Point | null; ring: Point[]; heart: Point[]; handle: Point | null; frame: Point[]; yaw: Point[]; pitch: Point[]; roll: Point[]; edge: Point[]; tip: Point | null; tips: Point[]; hidden: Point[] | null } | null = null;
  let path: { shot: unknown; points: Vec[]; keys: Vec[] } | null = null, lit: Ref | null = null, share = 0.3, taken: Rect[] = [];

  // ---------- what is there ----------
  const mm = () => { const { page, widthMm } = getState().shot.plate; return widthMm / page[0]; };
  const angle = () => angleOf(getState().shot), lay = (p: Vec) => leant(p, 90 - angle()), facing = () => lay([0, 0, 1]);   // what the film has at a place, in the room; and the way the page faces
  const toSpace = ([x, y]: Point): Vec => { const { page } = getState().shot.plate, k = mm(); return lay([(x - page[0] / 2) * k, (page[1] / 2 - y) * k, 0]); };
  const toPage = (p: Vec): Point => { const { page } = getState().shot.plate, k = mm(), [x, y] = leant(p, angle() - 90); return [x / k + page[0] / 2, page[1] / 2 - y / k]; };
  const rigOf = (when: Moment | Pose): Rig => { const rig = film!.rig(when); return { ...rig, eye: lay(rig.eye), right: lay(rig.right), up: lay(rig.up), back: lay(rig.back), corners: rig.corners.map(lay) }; };
  const corners = (x: number, y: number, bw: number, bh: number) => ([[x, y], [x + bw, y], [x + bw, y + bh], [x, y + bh]] as Point[]).map(toSpace);
  const pageCorners = () => { const [pw, ph] = getState().shot.plate.page; return corners(0, 0, pw, ph); };
  const high = () => getState().shot.plate.page[1] * mm() / 2, topAt = (angle: number) => leant([0, high(), 0], 90 - angle);   // half of the page's height; the middle of its far edge
  const backed = () => { const { shot: { field: { image } }, background } = getState(); return image && !background.problem ? `${image} ${picturesSeen()}` : null; };
  const surface = () => { const { field, plate } = getState().shot; return backed() ? -(field.distance ?? PLACED.distance) : plate.shadow.zMm; };   // what is behind the page
  const floor = () => (surface() - 1) * Math.cos(angle() * rad) - (high() + GAP) * Math.sin(angle() * rad);   // the surface comes down to it, and with the page flat it lies on it, by a hair
  const spots = (l: Look, points: Vec[]) => points.map((p) => spot(l, p)).filter((p) => p !== null);
  const pxAt = (l: Look, p: Vec) => Math.max(place(l, p)[2], 1) / l.focal;   // mm that are a px on screen there
  const around = (at: Vec, r: number, turn: number, up = 0) => { const out = facing(), [a, b] = across(out); return go(go(go(at, a, r * Math.cos(turn * rad)), b, r * Math.sin(turn * rad)), out, up); };   // over the page
  const armsAt = (l: Look, at: Vec) => { const long = ARM * pxAt(l, at); return [at, ...[90, 210, 330].map((turn) => around(at, long * 0.87, turn, long * 0.5))]; };
  function lightAt(l: Look, { pose }: Rig): Light | null {   // with a strength of 0 there is none
    const { shot: { look, plate: { widthMm } }, markers } = getState();
    if (!look.falloff || !markers) return null;
    const at = toSpace(pose.light!.at), r = pose.light!.size * mm() / 2, px = pxAt(l, at), lamp = around(at, 0, 0, clamp(r * 2.2, widthMm * 0.18, widthMm * 0.32)), ring = (r: number) => turns(0, 360, 48).map((turn) => around(at, r, turn));
    return { at, lamp, out: facing(), ring: ring(r), heart: ring(Math.min(clamp(r * 0.35, HEART[0] * px, HEART[1] * px), r * 0.7)) };
  }
  function camera() {   // where the camera is over the whole scene, worked out again only when the scene changes
    const { shot, scene } = getState();
    if (path?.shot === shot) return path;
    const count = Math.min(600, Math.round(shot.duration * shot.fps)), eye = (time: number) => rigOf({ scene, time }).eye;
    return path = { shot, points: Array.from({ length: count + 1 }, (_, i) => eye(i / count * shot.duration)), keys: shot.keys.map((k) => eye(k.t)) };
  }

  // ---------- where it is seen from ----------
  const focal = () => LENS_MM / 36 * Math.min(w, h * 1.9);
  function content(): Vec[] {   // what a fitted view shows
    const edge = pageCorners(), { points } = camera(), every = Math.ceil(points.length / 60), path = whole ? [...points.filter((_, i) => i % every === 0), points.at(-1)!] : [];
    return [...edge.flatMap((p, i) => [0, 0.25, 0.5, 0.75].map((k) => mix(p, edge[(i + 1) % 4], k))), rigOf(momentNow(getState())).eye, ...path];
  }
  const room = (): Rect => { const wide = w > 480; return [wide ? 64 : 40, 52, w - (wide ? 88 : 40), h - Math.min(40, h * 0.09)]; };   // with room for the arcs at the left and the buttons at the right
  // All of that, as large as it goes. The lens picture's corner is kept clear.
  function fitted(az: number, el: number): View {
    const points = content(), [sw, sh] = getState().shot.size, small = lensWidth(w, h, sw / sh), x = w - small - EDGE - 20, y = h - small * sh / sw - EDGE - 20;
    const [x0, y0, x1, y1] = room(), fit = (r: Rect) => framing(points, az, el, focal(), r, w, h), full = fit([x0, y0, x1, y1]), l = look(full, w, h);
    if (!points.some((p) => { const at = place(l, p); return at[0] > x && at[1] > y; })) return lifted(full);
    const beside = fit([x0, y0, x, y1]), over = fit([x0, y0, x1, y]);
    return lifted(beside.dist < over.dist ? beside : over);
  }
  // From the side the camera is not on, so the line of sight is seen from beside it.
  const side = () => (camera().points.reduce((sum, p) => sum + p[0], 0) > 0 ? -1 : 1);
  const home = () => fitted(HOME.az * side(), HOME.el);
  // Where the lens itself looks from, as a view of its own.
  function lensView(): View {
    const { shot } = getState(), rig = rigOf(momentNow(getState())), wide = Math.min(w, h * shot.size[0] / shot.size[1]), depth = dot(rig.eye, facing()) / dot(rig.back, facing());
    return { target: go(rig.eye, rig.back, -depth), az: rig.pose.yaw, el: rig.pose.pitch, roll: rig.pose.roll, dist: depth, focal: wide / 2 / rig.half[0] };
  }
  const wrap = (az: number, to: number) => to + ((az - to) % 360 + 540) % 360 - 180;   // the same angle, by the short way round
  const between = (a: View, b: View, k: number): View => ({ target: mix(a.target, b.target, k), az: a.az + (wrap(b.az, a.az) - a.az) * k, el: a.el + (b.el - a.el) * k, roll: (a.roll ?? 0) * (1 - k) + (b.roll ?? 0) * k,
    dist: a.dist * (b.dist / a.dist) ** k, focal: a.focal * (b.focal / a.focal) ** k });
  // Never under the floor: a view that would be is lifted, first by its angle, then as a whole.
  function lifted(v: View): View {
    const low = floor() + ABOVE_FLOOR, height = (el: number) => v.target[1] + Math.sin(el * rad) * v.dist;
    let el = clamp(v.el, 0, 90);
    while (height(el) < low && el < 90) el = Math.min(90, el + 0.5);
    return { ...v, el, target: [v.target[0], v.target[1] + Math.max(0, low - height(el)), v.target[2]] };
  }
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function travel(to: View) {   // to a view that has been fitted
    const from = view;
    view = base = to;
    turn = still() ? null : { from: () => from, to: () => view, began: performance.now(), ms: LOOK_MS, lens: null };
    wake();
  }
  const land = () => { if (turn?.lens === "out") { turn = null; setTurning(false); warm(); } return !turn?.lens; };   // a hand on the set ends the way there
  ask.fit = () => { if (drag || !land()) return; whole = true; travel(fitted(view.az, view.el)); };
  ask.from = (from: Side) => {
    if (drag || !land()) return;
    if (from === "home") { whole = false; return travel(home()); }
    travel(fitted(from === "side" ? 90 * side() : 0, from === "top" ? 90 : 0));
  };
  // Turning goes round the page, which stays where it is on screen. From a fitted view, it also steps back or aside just
  // enough to keep in the window what that view showed, and turning back undoes that.
  const turned = (on: View, az: number, el: number): View => { const arm = axes(on.az, on.el).map((a) => dot(on.target, a)), a = axes(az, el); return { ...on, az, el, target: go(go(go([0, 0, 0], a[0], arm[0]), a[1], arm[1]), a[2], arm[2]) }; };
  const inSight = (v: View) => lifted(kept(content(), v, room(), w, h));
  function orbit(dx: number, dy: number) {
    const on = base ?? view, az = view.az - dx * 0.3;
    let el = clamp(view.el + dy * 0.3, 0, 90), to = turned(on, az, el);
    while (look(to, w, h).eye[1] < floor() + ABOVE_FLOOR && el < 90) to = turned(on, az, el = Math.min(90, el + 0.5));
    view = base ? inSight(to) : to;
  }
  // The same when the camera moves away in the shot: a fitted view goes after it, and comes back with it. Not while
  // the camera is held here, because then it has to stay under the pointer.
  function goAfter(ms: number) {
    if (!base || turn || drag?.grip || isSettling()) return;
    const to = inSight(turned(base, view.az, view.el)), off = go(to.target, view.target, -1);
    if (still() || Math.hypot(...off) / to.dist + Math.abs(Math.log(to.dist / view.dist)) < 5e-4) { view = to; return; }
    view = between(view, to, 1 - Math.exp(-Math.min(ms, 34) / FOLLOW_MS));
    wake();
  }
  // A view that was panned or zoomed stays where it is, until an edit puts the camera out of sight.
  function lost() {
    const p = spot(look(view, w, h), rigOf(momentNow(getState())).eye);
    return !p || p[0] < 0 || p[1] < 0 || p[0] > w || p[1] > h;
  }
  function zoom(at: Point, by: number) {
    const l = look(view, w, h), hit = onPlane(l, at, facing()), [pw] = getState().shot.plate.page, depth = hit ? place(l, hit)[2] : 0;
    const on = hit && Math.abs(toPage(hit)[0] - pw / 2) < pw * 1.5 && depth < view.dist * 3 ? hit : go(l.eye, ray(l, at), view.dist);
    const k = clamp(view.dist * by, 120, 20000) / view.dist;
    view = lifted({ ...view, dist: view.dist * k, target: go(on, go(view.target, on, -1), k) });
  }

  // ---------- switching ----------
  const warm = () => { const { plate, distinct } = pageNow(getState()); paper.warm(plate, distinct, getState().shot.plate.page[0]); };
  const stopSwitch = onSwitch(() => {
    const open = isSetOpen(), cut = still() || !!turn?.lens;   // or toggled again before it had settled
    size();
    if (!ready) { view = base = home(); ready = true; }
    turn = null;
    if (open) visible = true;
    if (!cut) { takeLens(); turn = { from: open ? lensView : () => view, to: open ? () => view : lensView, began: performance.now(), ms: SWITCH_MS, lens: open ? "out" : "in" }; }
    setTurning(!cut);
    if (cut && open) warm();
    if (cut && !open) hide(); else wake();
  });
  let copied = getState();   // what the copy of the lens picture shows
  const takeLens = () => { copied = getState(); paper.takeLens(film!.canvas); };
  function hide() {
    setTurning(false);
    visible = false; pointer = null; hot = null; near = atEdge = false;
    paper.rest();
    delete root.dataset.shown;
  }

  // ---------- drawing ----------
  const wake = () => { if (visible) raf ||= requestAnimationFrame(draw); };
  const drawNow = () => { cancelAnimationFrame(raf); draw(performance.now()); };
  function size() {
    dpr = devicePixelRatio;
    const before = [w, h];
    [w, h] = [root.clientWidth, root.clientHeight];
    for (const canvas of [page, top]) {
      const [cw, ch] = [Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr))];
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    }
    if (ready && base && (before[0] !== w || before[1] !== h)) view = base = fitted(view.az, view.el);
  }

  function draw(at: number) {
    raf = 0;
    if (!visible) return;
    draws++;
    if (devicePixelRatio !== dpr) size();
    const s = getState(), { shot } = s, now = momentNow(s), rig = rigOf(now), [pw] = shot.plate.page, { points, keys } = camera(), key = keyNow(s);
    goAfter(at - drawn);
    drawn = at;

    // How far a change of view has come. `out` is 0 at the lens and 1 on the set; the page, the lines and the lens's own picture each fade in their own time.
    let from = view, out = 1, shown = 1, solid = 1, picture = 0;
    if (turn) {
      const t = clamp((at - turn.began) / turn.ms, 0, 1), k = ease(t);
      from = between(turn.from(), turn.to(), k);
      if (turn.lens) {
        out = turn.lens === "out" ? k : 1 - k;
        solid = turn.lens === "out" ? smooth(0, 0.2, t) : 1 - smooth(0.6, 1, t);
        shown = turn.lens === "out" ? smooth(0, 0.3, t) : 1 - smooth(0.35, 0.9, t);
        picture = turn.lens === "out" ? 1 - smooth(0.02, 0.6, t) : smooth(0.05, 0.6, t);
        if (turn.lens === "in" && (now.time !== copied.time || s.samples !== copied.samples || shot !== copied.shot)) takeLens();   // a copy costs a frame its time, so only of a new picture
      }
      if (t === 1) {
        const { lens } = turn;
        turn = null;
        if (lens === "in") return hide();
        if (lens === "out") { setTurning(false); warm(); }
      } else wake();
    }
    const l = look(from, w, h), reachMm = Math.max(pw * mm() * 2, ...points.map((p) => Math.hypot(p[0], p[2]))) * 1.7;

    if (s.playing) for (let i = AHEAD; i; i--) {   // the furthest first, as in the lens view, and over a cut as well
      const next = momentOf(s.whole, (frameOf(s.whole, now) + i) % framesOf(s.whole)), { plate } = scenesOf(s.whole)[next.scene];
      paper.ahead(plate.dir, film!.sourceAt(next), plate.page[0]);
    }
    paper.draw({ look: l, dpr, shot, rig, frame: film!.sourceAt(now), wantFull: !s.playing && !turn?.lens, accent: accentRgb, up: lay([0, 1, 0]), out: facing(), surface: surface(), picture: backed(),
      floor: floor(), centre: [0, reachMm * 0.22 * Math.sin(angle() * rad)], reach: reachMm, show: solid, lens: picture });

    // Where everything that can be held is on screen, then what the pointer is on.
    const eye = spot(l, rig.eye), inside = inBody(l, rig), ends = BODY.map((z) => spot(l, inside(0, 0, z))), aimAt = toSpace(rig.pose.at), arms = s.markers ? armsAt(l, toSpace(rig.pose.focus)) : null, light = lightAt(l, rig);
    grips = { eye, body: eye && ends[0] && ends[1] ? [ends[0], ends[1]] : null, beads: keys.map((p) => spot(l, p)), aim: s.markers ? spot(l, aimAt) : null, focus: arms && spot(l, arms[0]), arms: arms ? spots(l, arms.slice(1)) : [], lamp: light && spot(l, light.lamp), ring: light ? spots(l, light.ring) : [], heart: light ? spots(l, light.heart) : [],
      handle: null, frame: spots(l, [...rig.corners, rig.corners[0]]), yaw: [], pitch: [], roll: [], edge: spots(l, pageCorners().slice(0, 2)), tip: null, tips: [], hidden: dot(l.eye, facing()) < 0 ? spots(l, pageCorners()) : null };
    let arcs: { yaw: Vec[]; pitch: Vec[]; roll: Vec[] } | null = null;
    near = !turn?.lens && !s.pick && (drag ? ON_CAMERA.includes(drag.grip ?? "") : nearCamera(pointer));
    if (near && eye) {
      if (!drag) share = shareOf(l, rig, eye);
      const { roll } = rig.pose, [least, most] = rangeFrom("roll", roll!);
      const along = (name: "yaw" | "pitch") => arc(l, rig.pose[name], rangeFrom(name, rig.pose[name]), (x) => rigOf({ ...rig.pose, [name]: x }).eye);
      arcs = { yaw: along("yaw"), pitch: along("pitch"), roll: turns(Math.max(least - roll!, -ROLLS), Math.min(most - roll!, ROLLS), 24).map(onRoll(l, rig)) };
      Object.assign(grips, { handle: spot(l, mix(rig.eye, aimAt, share)), yaw: spots(l, arcs.yaw), pitch: spots(l, arcs.pitch), roll: spots(l, arcs.roll) });
    }
    atEdge = !near && !turn?.lens && !s.pick && (drag ? drag.grip === "tip" : nearEdge(pointer));
    const tips = atEdge ? arc(l, angle(), [0, 90], topAt) : null;
    if (tips) Object.assign(grips, { tip: spot(l, topAt(angle())), tips: spots(l, tips) });
    hot = drag ? drag.grip : turn?.lens || s.pick ? null : under(pointer);

    const outline = (at: Ref | null) => { const b = at && elementOf(at); return b ? corners(b.x, b.y, b.w, b.h) : null; }, over = s.pick && s.hover !== null ? elements()[s.hover] : null, picked = over && corners(over.x, over.y, over.w, over.h);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    drawLines(c, { look: l, rig, path: points, page: rounded(), lit: picked ?? outline(lit), floor: floor(), behind: !!grips.hidden, focusing: hot === "focus" || s.pick === "focus", accent,
      beads: keys.map((p, i) => ({ at: grips!.beads[i], low: p[1] < floor(), current: i === key, hot: i === keyOf(hot) })), aim: grips.aim, focus: arms, light, handle: grips.handle, arcs, tip: grips.tip, tips, hot }, shown);
    const named = picked ?? outline(!s.pick && hot && AIMS.includes(hot) ? poseNow(s)[hot === "focus" ? "focus" : "at"] : null);
    showLabel(named ? spots(l, named) : hot === "light" ? grips.heart : []);

    root.style.setProperty("--out", String(turn?.lens ? shown : 1));
    root.style.backgroundColor = `rgb(10 10 10 / ${smooth(0, 0.6, out)})`;
    root.dataset.shown = "";
    root.dataset.cursor = s.pick ? "pick" : hot && [...AIMS, "light"].includes(hot) ? "move" : drag ? "held" : keyOf(hot) >= 0 ? "point" : hot ? "hold" : "";
    showAxis(l);
  }

  const rounded = () => {   // the page's outline with its round corners
    const { page: [pw, ph], cornerPx: r } = getState().shot.plate, points: Point[] = [];
    for (const [x, y, a] of [[pw - r, r, -90], [pw - r, ph - r, 0], [r, ph - r, 90], [r, r, 180]]) for (let i = 0; i <= 6; i++) { const t = (a + i * 15) * rad; points.push([x + r * Math.cos(t), y + r * Math.sin(t)]); }
    return points.map(toSpace);
  };
  const turns = (from: number, to: number, parts: number) => Array.from({ length: parts + 1 }, (_, i) => from + (to - from) * i / parts);
  // The way of something that turns through its angles, around the one it is at, and about as long on screen whatever the distance.
  function arc(l: Look, v: number, [min, max]: Point, at: (v: number) => Vec): Vec[] {
    const a = place(l, at(v - 0.5)), b = place(l, at(v + 0.5));
    const half = clamp(78 / Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), 0.1), 2, 38), low = Math.max(min, v - half), high = Math.min(max, v + half);
    return turns(low, high, 32).map(at);
  }
  // How far along the line of sight its handle sits: a little in front of the camera on screen.
  function shareOf(l: Look, rig: Rig, eye: Point) {
    const aim = toSpace(rig.pose.at), far = (k: number) => { const p = spot(l, mix(rig.eye, aim, k)); return p ? away(p, eye) : Infinity; };
    if (far(0.6) < 58) return 0.6;
    let low = 0, high = 0.6;
    for (let i = 0; i < 14; i++) { const k = (low + high) / 2; if (far(k) < 58) low = k; else high = k; }
    return low;
  }
  const FONT = getComputedStyle(document.documentElement).getPropertyValue("--font");
  function showAxis(l: Look) {
    const ends = { front: [0, 0, 1], side: [side(), 0, 0], top: [0, 1, 0] } as Record<Exclude<Side, "home">, Vec>, turned = (v: Vec): Vec => [dot(v, l.right), -dot(v, l.up), dot(v, l.back)];
    let along = false;
    for (const [name, v] of Object.entries(ends)) {
      const [x, y, z] = turned(v), button = axis.querySelector<HTMLElement>(`[data-side="${name}"]`)!, line = axis.querySelector(`[data-line="${name}"]`)!;
      button.style.transform = `translate(${x * 24}px, ${y * 24}px)`;
      button.style.zIndex = String(2 + Math.round(z));
      button.style.setProperty("--depth", (0.8 + 0.2 * z).toFixed(2));
      along ||= Math.abs(z) > 0.92;
      line.setAttribute("d", `M36 36L${36 + x * 24} ${36 + y * 24}`);
    }
    axis.dataset.along = String(along);
    axis.querySelector(".axis-page")!.setAttribute("d", `M${[[-8, -5], [8, -5], [8, 5], [-8, 5]].map(([x, y]) => { const p = turned(lay([x, y, 0])); return `${36 + p[0]} ${36 + p[1]}`; }).join("L")}Z`);
  }

  // One short label, for what the pointer is on or holds, or for the element that would be picked.
  function showLabel(element: Point[]) {
    const s = getState(), pose = poseNow(s), said = (v: number) => `${trim(v, 2).includes(".") ? trim(v, 2) : v.toFixed(1)}°`.replace("-", "−");
    const words = s.pick ? (s.hover !== null ? ["", elements()[s.hover].name] : null) : !hot ? null : hot === "camera" ? ["Orbit", said(pose.yaw), "Tilt", said(pose.pitch)] : hot === "yaw" ? ["Orbit", said(pose.yaw)] : hot === "pitch" ? ["Tilt", said(pose.pitch)] : hot === "roll" ? ["Roll", said(pose.roll)] : hot === "tip" ? ["Page angle", said(angle())]
      : hot === "width" ? ["Visible width", `${trim(pose.width, 1)} px`] : hot === "focus" ? ["Focus", callIt(pose.focus)] : AIMS.includes(hot) ? ["Target", callIt(pose.at)] : hot === "light" ? ["Light", s.shot.light?.at ? callIt(s.shot.light.at) : "Follow focus"] : hot === "size" ? ["Size", `${Math.round(lightSize(s.shot))} px`] : ["Keyframe", seconds(startNow(s) + s.shot.keys[keyOf(hot)].t)];
    const g = grips!, at = s.pick ? element[0] : hot && (hot === "focus" ? g.focus : AIMS.includes(hot) ? g.aim ?? pointer : hot === "light" || hot === "size" ? pointer : hot === "width" ? g.handle : hot === "tip" ? g.tip : keyOf(hot) >= 0 ? g.beads[keyOf(hot)] : g.eye), on = !!words && !!at;
    if (on !== (label.dataset.on === "true")) {
      label.dataset.on = String(on);
      if (on) taken = [...root.parentElement!.querySelectorAll(".axis, .set-fit, .stage, .hint")].map((e) => { const b = e.getBoundingClientRect(), r = root.getBoundingClientRect(); return [b.left - r.left, b.top - r.top, b.right - r.left, b.bottom - r.top]; });
    }
    if (!on) return;
    [...label.children].forEach((part, i) => { const word = words[i] ?? ""; if (part.textContent !== word) part.textContent = word; });
    c.font = `450 12px ${FONT}`;   // measured here, because reading it off the page would make every frame lay the page out
    const high = 28, wide = 20 + words.reduce((sum, word) => sum + c.measureText(word).width, 0) + 6 * (words.filter(Boolean).length - 1);
    // Clear of what it names: over or under the element or marker, or in one of the corners the arcs leave free.
    const xs = element.map((p) => p[0]), ys = element.map((p) => p[1]), x = clamp((element.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : at[0]) - wide / 2, 8, w - wide - 8);
    const up = Math.min(at[1] - 14, ...ys.map((y) => y - 8)), down = Math.max(at[1] + 14, ...ys.map((y) => y + 8));
    const places: Point[] = hot === "tip" || hot && ON_CAMERA.includes(hot) && hot !== "width" ? [[-14 - wide, -40 - high], [14, -40 - high], [-14 - wide, 40], [14, 40]].map(([x, y]) => [at[0] + x, at[1] + y]) : [[x, up - high], [x, down]];
    const free = ([x, y]: Point) => x >= 8 && y >= 8 && x + wide <= w - 8 && y + high <= h - 8 && !taken.some((r) => x < r[2] && x + wide > r[0] && y < r[3] && y + high > r[1]);
    const [px, py] = places.find(free) ?? places[0];
    label.style.transform = `translate(${Math.round(clamp(px, 8, w - wide - 8))}px, ${Math.round(clamp(py, 8, h - high - 8))}px)`;
  }

  // ---------- what the pointer is on ----------
  const away = (p: Point, q: Point | null) => (q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : Infinity);
  const awayFrom = (p: Point, a: Point, b: Point) => { const dx = b[0] - a[0], dy = b[1] - a[1], k = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); return away(p, [a[0] + dx * k, a[1] + dy * k]); };
  const awayLine = (p: Point, line: Point[]) => line.reduce((least, q, i) => (i ? Math.min(least, awayFrom(p, line[i - 1], q)) : least), Infinity);
  const blocked = (p: Point) => !!grips?.hidden && within(p, grips.hidden);   // behind the page, seen from its back
  function within(p: Point, q: Point[]) {
    if (q.length < 4) return false;
    const signs = q.map((a, i) => { const b = q[(i + 1) % q.length]; return Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])); });
    return signs.every((v) => v === signs[0]);
  }
  const onBody = (p: Point) => !!grips?.body && awayFrom(p, ...grips.body) < 17;
  // The arcs stay while the pointer is anywhere it could be on its way to them.
  const nearCamera = (p: Point | null) => !!p && !!grips && !blocked(p) && (onBody(p) || (near && away(p, grips.eye) < 100));
  // So do those of the page, at its far edge.
  const nearEdge = (p: Point | null) => !!p && grips?.edge.length === 2 && (awayLine(p, grips.edge) < 14 || (atEdge && away(p, grips.tip) < 100));
  function under(p: Point | null): Grip | null {
    if (!p || !grips) return null;
    const g = grips, tip = atEdge && (away(p, g.tip) < 11 || awayLine(p, g.tips) < 9);
    if (blocked(p)) return tip ? "tip" : null;
    if (onBody(p)) return "camera";   // before anything else: what is taken by the camera is always the camera
    const bead = g.beads.reduce((b, q, i) => (away(p, q) < away(p, g.beads[b]) ? i : b), 0);
    // What is blue is the focus, what is white the aim. So where both are in one place, the dot in the middle and the arms that
    // reach out of the ring are the one, and the ring is the other.
    const { focus } = g;
    if (away(p, focus) < 6) return "focus";
    if (away(p, g.aim) < 13) return "aim";
    if (focus && (away(p, focus) < 10 || g.arms.some((end) => awayFrom(p, focus, end) < 7))) return "focus";
    if (away(p, g.aim) < 15) return "aim";
    if (near && away(p, g.handle) < 11) return "width";
    if (away(p, g.beads[bead]) < 10) return `key ${bead}`;
    if (near) { const off = (["yaw", "pitch", "roll"] as const).map((n) => ({ n, by: awayLine(p, g[n]) })).reduce((a, b) => (b.by < a.by ? b : a)); if (off.by < 9) return off.n; }
    if (tip) return "tip";
    if (away(p, g.lamp) < 14 || within(p, g.heart.slice(1))) return "light";
    if (awayLine(p, g.ring) < 6) return "size";
    return awayLine(p, g.frame) < 6 ? "frame" : null;
  }

  // ---------- holding ----------
  const local = (e: MouseEvent): Point => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const onControl = (e: Event) => !!(e.target as Element).closest("button, .hint");
  const pageAt = (p: Point): Point | null => {
    const hit = blocked(p) ? null : onPlane(look(view, w, h), p, facing()), [x, y] = hit ? toPage(hit) : [-1, -1], [pw, ph] = getState().shot.plate.page;
    return x >= 0 && y >= 0 && x <= pw && y <= ph ? [x, y] : null;
  };

  // What dragging a grip does. Each one brings its point as near the pointer as it can go. Back where it was taken hold
  // of, it has the value it had.
  function hold(grip: Grip, start: Point): (to: Point, fine: boolean) => void {
    if (keyOf(grip) >= 0) set({ time: getState().shot.keys[keyOf(grip)].t });
    const s = getState(), own = poseNow(s), pose = film!.stateAt(momentNow(s)), l = look(view, w, h);
    const target = (from: Point, to: Point): Point => [from[0] + to[0] - start[0], from[1] + to[1] - start[1]], back = (to: Point) => away(to, start) < 0.5;
    const [pw, ph] = s.shot.plate.page, caught = (at: Point): Point | null => { const i = elementAt(at), middle = i === null ? null : middleOf(elements()[i]); return middle && away(spot(l, toSpace(at))!, spot(l, toSpace(middle))) < SNAP ? middle : null; };   // the middle of an element that is close
    if (grip === "light") {
      const light = lightAt(l, rigOf(momentNow(s)))!, up = away(start, grips!.lamp) < 14 ? dot(go(light.lamp, light.at, -1), light.out) : 0, from = spot(l, around(light.at, 0, 0, up))!;   // up: how high over the page it was taken hold of
      return (to) => {
        const hit = onPlane({ ...l, eye: go(l.eye, light.out, -up) }, target(from, to), light.out);
        if (!hit) return;
        const [x, y] = toPage(hit), put: Point = [clamp(x, -pw / 2, pw * 1.5), clamp(y, -ph / 2, ph * 1.5)];   // it may stand beside the page too
        edit(["light", "at"], back(to) ? s.shot.light?.at : caught(put) ?? put.map(tenth));
      };
    }
    if (grip === "size") {
      const { at, size } = pose.light!, wide = (p: Point) => { const hit = onPlane(l, p, facing()); return hit && Math.hypot(...go(hit, toSpace(at), -1)) * 2 / mm(); }, from = wide(start);
      return (to, fine) => {
        const now = wide(to), step = fine ? 1 : 5;
        if (now !== null && from !== null) edit(["light", "size"], back(to) ? size : clamp(Math.round((size + now - from) / step) * step, ...SIZES));
      };
    }
    if (grip === "aim" || grip === "frame" || grip === "focus") {
      const name = grip === "focus" ? "focus" : "at", from = spot(l, toSpace(pose[name]))!;
      return (to) => {
        const hit = onPlane(l, target(from, to), facing());
        if (!hit) return;
        const [x, y] = toPage(hit), at: Point = [clamp(x, 0, pw), clamp(y, 0, ph)], ref = back(to) ? own[name] : grip === "frame" && !caught(at) ? at.map(tenth) as Point : refAt(at);   // the markers are for choosing an element, the frame goes where it is put
        lit = ref;
        edit(["key", name], ref);
      };
    }
    if (grip === "tip") {
      const own = angle(), from = spot(l, topAt(own))!;
      let v = own;
      return (to, fine) => {
        // To where the far edge comes closest to the pointer. Seen from in between, two angles have it in nearly the same
        // place, so it goes only part of the way at a time, to the nearer of the two, and never jumps across. Each angle in
        // that part is tried: from straight above a page that lies flat, a small one alone brings the edge no closer.
        const at = target(from, to), off = (x: number) => away(at, spot(l, topAt(x))) + 0.1 * Math.abs(x - v);
        if (back(to)) v = own; else for (let i = 0; i < 3; i++) v = turns(Math.max(0, v - 30), Math.min(90, v + 30), 600).reduce((a, b) => (off(b) < off(a) ? b : a), v);
        edit(["pageAngle"], v === own ? own : fine ? Number(v.toFixed(1)) : Math.round(v * 2) / 2);
      };
    }
    const names = (grip === "yaw" || grip === "pitch" || grip === "roll" || grip === "width" ? [grip] : ["yaw", "pitch"]) as ("yaw" | "pitch" | "roll" | "width")[], log = grip === "width";   // equal distances multiply the width
    const read = (v: number) => (log ? Math.log(v) : v), wrote = (v: number) => (log ? Math.exp(v) : v), aim = toSpace(pose.at), along = log ? share : 0;
    const rigAt = (v: number[]) => rigOf({ ...pose, ...Object.fromEntries(names.map((n, i) => [n, wrote(v[i])])) }), eyeAt = (v: number[]) => rigAt(v).eye;
    const arc = onRoll(l, rigOf(pose)), taken = turns(-ROLLS, ROLLS, 60).reduce((a, b) => (away(start, spot(l, arc(b))) < away(start, spot(l, arc(a))) ? b : a));   // where on its arc the roll was taken hold of
    const put = (v: number[]) => (grip === "roll" ? spot(l, onRoll(l, rigAt(v))(taken)) : spot(l, mix(eyeAt(v), aim, along)));
    const first = names.map((n) => read(pose[n]!)), limits = names.map((n) => rangeFrom(n, pose[n]!).map(read) as Point), from = put(first)!, eye = eyeAt(first);
    const coarse = grip === "roll" || l.focal / Math.max(place(l, eye)[2], 1) * Math.hypot(...go(eye, aim, -1)) * 0.1 * rad <= 1.5;   // px on screen for a tenth of a degree: finer steps when that would show
    let v = first;
    const nearest = grip === "camera" ? swing(aim, eye, l, pose) : (to: Point) => reach(v, limits, log ? 0.3 : 6, put, to);
    return (to, fine) => {
      v = back(to) ? first : nearest(target(from, to), v);
      const places = log ? (fine ? 1 : 0) : fine || !coarse ? 2 : 1;
      names.forEach((n, i) => edit(["key", n], v === first ? own[n] : Number(wrote(v[i]).toFixed(places))));
    };
  }

  // The camera goes to where the pointer is on the sphere it swings on. Steps from where it is would not get there: straight
  // above what it aims at, going round moves nothing. Past the top it can go on without turning about.
  function swing(aim: Vec, eye: Vec, l: Look, pose: Pose) {
    const arm = go(eye, aim, -1), far = Math.hypot(...arm), from = go(l.eye, aim, -1), leans = angle(), [low, high] = rangeOf(leans).pitch, least = Math.min(low, pose.pitch), most = Math.max(high < 90 ? high : 90 + OVER, pose.pitch), sides = rangeFrom("yaw", pose.yaw);
    let last = arm;
    return (to: Point, [yaw]: number[]): number[] => {
      const r = ray(l, to), long = Math.hypot(...r), way: Vec = [r[0] / long, r[1] / long, r[2] / long], b = dot(from, way), root = Math.sqrt(Math.max(0, b * b - dot(from, from) + far * far));
      const [x, y, z] = last = [-b - root, -b + root].map((k) => go(from, way, k)).sort((p, q) => Math.hypot(...go(p, last, -1)) - Math.hypot(...go(q, last, -1)))[0];
      const up = Math.asin(clamp(y / Math.hypot(x, y, z), -1, 1)) / rad, round = Math.atan2(x, z) / rad, [here, there] = [wrap(round, yaw), wrap(round + 180, yaw)];
      const past = 180 - up <= most && Math.abs(there - yaw) < Math.abs(here - yaw), v = clamp(wrap(past ? there : here, 0), ...sides);
      return [v, seen(leans, v, clamp(past ? 180 - up : up, least, most))];
    };
  }

  // The view follows the pointer: what is at the target's distance stays under it.
  function pan(dx: number, dy: number) {
    const l = look(view, w, h), k = view.dist / view.focal;
    turn = null; base = null;
    view = lifted({ ...view, target: go(go(view.target, l.right, -dx * k), l.up, dy * k) });
  }

  // The wheel, pressed and pulled, pans, also from on top of the camera or the page.
  function shove(e: PointerEvent) {
    if (!isSetOpen() || onControl(e) || !land()) return;
    const from = view, was = base;
    let last = local(e);
    follow(e, {
      edits: false,
      start: () => { drag = { grip: null }; },
      move: (e) => { if (turn?.lens) return; const to = local(e); pan(to[0] - last[0], to[1] - last[1]); pointer = last = to; wake(); },
      end: (escaped) => { drag = null; if (escaped) { view = from; base = was; } wake(); },
    });
  }
  function press(e: PointerEvent) {
    if (e.button === 1) return shove(e);
    if (e.button !== 0 || !isSetOpen() || onControl(e) || spaceDown() || !land()) return;
    turn = null;
    pointer = local(e);
    if (raf) drawNow();   // this same press may have ended a number being typed and moved the camera: take hold of what is there now
    const start = pointer, from = view, grip = getState().pick ? null : under(start);
    let at = start, last = start, move: ReturnType<typeof hold> | null = null;
    if (grip) pause();   // so that it stands still under the pointer
    follow(e, {
      edits: !!grip,
      start: () => { drag = { grip }; if (grip) move = hold(grip, start); },
      move: (e) => {
        if (turn?.lens) return;
        const by = e.shiftKey ? 0.1 : 1, to = local(e), dx = (to[0] - last[0]) * by, dy = (to[1] - last[1]) * by;
        last = to; at = [at[0] + dx, at[1] + dy];
        if (move) move(at, e.shiftKey); else orbit(dx, dy);
        pointer = to;
        wake();
      },
      end: (escaped) => { drag = null; lit = null; if (escaped && !grip) view = from; wake(); },
      click: () => {
        const at = getState().pick && pageAt(start);
        if (at) choose(getState().hover === null ? refAt(at) : refOf(elements()[getState().hover!])); else if (keyOf(grip) >= 0) goToKey(keyOf(grip));
      },
    });
  }
  function hover(e: PointerEvent) {
    if (drag) return;
    if (onControl(e)) return leave();
    pointer = local(e);
    if (getState().pick) return light();
    const before = near, edge = atEdge;
    if (nearCamera(pointer) !== before || nearEdge(pointer) !== edge || under(pointer) !== hot) wake();
  }
  // While picking for the inspector, the element under the pointer is lit.
  const light = () => pointAt(pointer, pointer && pageAt(pointer));
  function leave() { if (drag || !pointer) return; pointer = null; if (getState().pick) light(); wake(); }

  // Two fingers pan, a pinch or Cmd+scroll zooms. On the camera, Cmd+scroll brings it closer to the page.
  function scroll(e: WheelEvent) {
    e.preventDefault();
    if (!isSetOpen() || isDragging() || !land()) return;
    const at = local(e), going = e.timeStamp - scrolled < SCROLL_MS;
    if (e.metaKey && !getState().pick && (isSettling() || (!going && ON_CAMERA.includes(under(at) ?? "")))) return closer(e);
    scrolled = e.timeStamp;
    turn = null; base = null;
    if (e.ctrlKey || e.metaKey) zoom(at, Math.exp((e.deltaY || e.deltaX) * (e.ctrlKey ? 0.01 : 0.002)));
    else pan(-e.deltaX, -e.deltaY);
    wake();
  }

  const over = new AbortController(), on = <K extends keyof HTMLElementEventMap>(name: K, f: (e: HTMLElementEventMap[K]) => void, passive = true) => root.addEventListener(name, f, { signal: over.signal, passive });
  on("pointerdown", press); on("pointermove", hover); on("pointerleave", leave); on("wheel", scroll, false);
  on("mousedown", (e) => { if (e.button === 1) e.preventDefault(); }, false);   // or the browser may start a scrolling of its own
  on("dblclick", (e) => { if (!getState().pick && !onControl(e) && !under(local(e))) ask.fit(); });

  // Drawn here, not on the next frame, so a new size never shows an empty canvas.
  const watch = new ResizeObserver(() => { if (visible) { size(); drawNow(); } });
  watch.observe(root);
  const stopFollowing = subscribe((s, b) => {
    const again = refilmed(s, b);
    if (again) paper.forget();
    if (visible && !s.playing && (again || s.shot.plate.dir !== b.shot.plate.dir)) { warm(); wake(); }
    if (!visible) return;
    if (s.pick && !b.pick && pointer) light();
    if (s.shot !== b.shot && !base && !drag && !isSettling() && lost()) base = view;
    if ((["shot", "time", "markers", "pick", "hover", "playing", "past"] as const).some((k) => s[k] !== b[k])) wake();
  });
  size();

  return {
    stop() { over.abort(); setTurning(false); stopSwitch(); stopFollowing(); watch.disconnect(); cancelAnimationFrame(raf); },
    get state() { return { view, hot, visible, draws, held: paper.held(), grips, turning: !!turn, size: [w, h] }; },
  };
}
