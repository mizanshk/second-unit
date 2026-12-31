// The way of the camera through the keys of a scene. Plain arithmetic: the engine draws from it, and whoever cuts a scene
// (cut.js) finds out from it where the camera is at the cut.
import { angleOf, rangesAt, seen } from "./angle.js";
import { easeOf, endSpeeds } from "./ease.js";

// A scene that was cut keeps the keys that lie outside it now, under "cut": before 0, or after its end. They still shape
// the move that goes over the cut, so a cut changes nothing in what is left, and come back when it is made longer again.
// Only while a key stands at the cut: without one, whatever lies beyond would move the camera with nothing to be seen for it.
const beyond = ({ keys, cut = [], fps, duration }) => { const from = keys[0].t * fps < 1 - 1e-6, to = keys.at(-1).t > duration - 0.5 / fps; return cut.filter((k) => (k.t < keys[0].t ? from : k.t > keys.at(-1).t && to)); };
export const allKeys = (shot, without) => (shot.cut ? [...shot.keys, ...beyond(shot)].filter((k) => k !== without).sort((a, b) => a.t - b.t) : shot.keys);   // without: one that is left out, to see what the others do

// Every property as a scalar track over time; sizes that scale (width, f-stop) move in log space. A track runs through
// the keys that hold its value and passes over the others, so a key for the focus alone leaves the camera's path as it is.
const TRACKS = { ax: ["at", (v) => v[0]], ay: ["at", (v) => v[1]], fx: ["focus", (v) => v[0]], fy: ["focus", (v) => v[1]],
  width: ["width", Math.log], fstop: ["fstop", Math.log], yaw: ["yaw", (v) => v], pitch: ["pitch", (v) => v],
  roll: ["roll", (v = 0) => v] };
const CAMERA = ["at", "width", "yaw", "pitch"];
// A curve that overshoots never turns the camera onto the page's edge or behind it: from which angle, in degrees, and how
// far to either side. Where the camera can go all the way round, it can go on as far as it likes.
const limitsAt = (angle) => { const [, round] = rangesAt(angle).yaw; return { yaw: [0, round < 180 ? Math.max(85, round) : Infinity], pitch: [90 - angle, 85] }; };
// A key that says all about the camera but its roll means that it is level. One that leaves more out leaves the roll out too.
const has = (key, value) => key[value] !== undefined || (value === "roll" && CAMERA.every((v) => key[v] !== undefined));

// Monotone cubic (Fritsch-Carlson) slopes: zero where a track turns or rests, else the weighted harmonic mean of
// the two secants, so it never overshoots a key. The ends take their own secant, so the camera is moving there.
function slopes(t, v) {
  const n = t.length;
  if (n < 2) return [0];
  const h = [], d = [];
  for (let i = 0; i < n - 1; i++) { h.push(t[i + 1] - t[i]); d.push((v[i + 1] - v[i]) / h[i]); }
  return t.map((_, i) => {
    if (i === 0) return d[0];
    if (i === n - 1) return d[n - 2];
    if (d[i - 1] * d[i] <= 0) return 0;
    const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1];
    return (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
  });
}

// "pass" marks a key added on the way. It bends the path only where the path would otherwise miss it, so a key added
// where the camera already is changes nothing. near: how close counts as there. One that the path through the others meets
// says nothing new, so it is left out first: else it would bend that path together with the ones that do.
function track(keys, read, near, limits, edges) {   // edges: the keys where a scene was cut, which are on the way even when this value has none beyond them
  for (const k of keys.filter((k) => k.ease === "pass" && !edges.includes(k))) {
    const others = keys.filter((o) => o !== k);
    if (others.length && Math.abs(valueAt(bent(others, read, near, limits, edges), k.t) - read(k)) <= near) keys = others;
  }
  return bent(keys, read, near, limits, edges);
}
function bent(keys, read, near, limits, edges) {
  let on = keys.filter((k, i) => k.ease !== "pass" || (!edges.includes(k) && (!i || i === keys.length - 1)));
  if (!on.length) on = keys.slice(0, 1);
  const off = (path, k) => Math.abs(valueAt(path, k.t) - read(k)), along = (more) => keys.filter((k) => on.includes(k) || more.includes(k));
  for (;;) {
    const path = through(on, read, limits), missed = keys.filter((k) => !on.includes(k) && off(path, k) > near), own = missed.filter((k) => !edges.includes(k));
    if (!missed.length) return path;
    // An edge was set where the path of all the others goes, so they come first, and of two edges the one that explains the other.
    const left = (k) => { const next = through(along([k]), read, limits); return Math.max(...missed.map((o) => off(next, o))); };
    const [one] = own.length || missed.length < 2 ? [] : missed.map((k) => ({ k, left: left(k) })).filter((m) => m.left <= near).sort((a, b) => a.left - b.left);
    on = along(own.length ? own : one ? [one.k] : missed);
  }
}
// A key without an ease lets the values flow through it. An eased move starts and ends at rest, and whatever runs on
// from there picks up gently. A curve of its own that is moving at an end hands over that speed instead. An eased move
// lasts until the next key that is not on the way.
function through(keys, read, limits = [0, Infinity]) {
  const t = keys.map((k) => k.t), v = keys.map((k) => read(k)), m = slopes(t, v), ease = keys.map((k) => k.ease);
  const rate = (a, b) => (v[b] - v[a]) / (t[b] - t[a]);
  // The speed at key i, if both moves that meet there go that way, and never so fast that one would swing past its key.
  const hand = (speed, i) => {
    const room = Math.min(...[i - 1, i].filter((k) => k >= 0 && k < v.length - 1).map((k) => 3 * rate(k, k + 1) / speed));
    return room > 0 ? speed * Math.min(1, room) : 0;
  };
  for (let i = 0, eased = -1; i < keys.length - 1; i++) {
    const kind = ease[i];
    if (!kind || kind === "pass") { ease[i] = null; continue; }
    ease[i] = easeOf(kind);
    if (kind === "linear") continue;
    let end = i + 1;
    while (end < keys.length - 1 && ease[end] === "pass") end++;
    const [off, on] = endSpeeds(kind);
    if (i !== eased || !off) m[i] = hand(off * rate(i, end), i);
    m[end] = hand(on * rate(i, end), end);
    if (end > i + 1) ease[i] = null;
    eased = end;
  }
  return { t, v, m, ease, limits };
}
function valueAt({ t, v, m, ease, limits: [middle, most] }, time) {
  const i = t.findIndex((k) => k > time) - 1;
  if (i === -1) return v[0];
  if (i === -2) return v.at(-1);
  const h = t[i + 1] - t[i], u = (time - t[i]) / h, p = v[i], q = v[i + 1];
  if (ease[i]) {
    const far = Math.max(most, Math.abs(p - middle), Math.abs(q - middle));
    return Math.min(middle + far, Math.max(middle - far, p + (q - p) * ease[i](u)));
  }
  const u2 = u * u, u3 = u2 * u;
  return p + (q - p) * (3 * u2 - 2 * u3) + h * (m[i] * (u3 - 2 * u2 + u) + m[i + 1] * (u3 - u2));
}

// Every property of a scene as a track. point: from a name or a place on the page to the place.
export function tracksOf(shot, point, without) {
  const { interp, duration } = shot, cut = shot.cut ? beyond(shot) : [], limits = limitsAt(angleOf(shot));
  const edges = shot.keys.filter(({ t, ease }) => ease === "pass" && cut.some((k) => (t < 1e-6 && k.t < t) || (t > duration - 2e-5 && k.t > t)));
  const keys = allKeys(shot, without).map((k) => (k.ease || interp !== "segments" ? k : { ...k, ease: "smootherstep" }));
  return Object.entries(TRACKS).map(([name, [held, read]]) => {
    const onPage = held === "at" || held === "focus";
    return [name, track(keys.filter((k) => has(k, held)), (k) => read(onPage ? point(k[held]) : k[held]), onPage ? 1e-3 : 1e-4, limits[held], edges)];
  });
}
// angle: the page's. On its way round a page that leans, the camera is held high enough to see it.
export function poseOn(tracks, t, angle) {
  const s = Object.fromEntries(tracks.map(([name, track]) => [name, valueAt(track, t)]));
  return { at: [s.ax, s.ay], focus: [s.fx, s.fy], width: Math.exp(s.width), fstop: Math.exp(s.fstop), yaw: s.yaw, pitch: seen(angle, s.yaw, s.pitch), roll: s.roll ?? 0 };
}

// A pose as a key would hold it. An aim or focus that stays on one element keeps its name.
export function heldAt(shot, time, pose, without) {
  const round = (v, places) => Number(v.toFixed(places)), keys = allKeys(shot, without);
  const ref = (name) => {
    const own = keys.filter((k) => k[name] !== undefined), i = own.findIndex((k) => k.t > time), a = own.at(i < 0 ? -1 : Math.max(i - 1, 0))[name];
    return typeof a === "string" && (i < 1 || own[i][name] === a) ? a : [round(pose[name][0], 3), round(pose[name][1], 3)];
  };
  return { at: ref("at"), focus: ref("focus"), width: round(pose.width, 3), yaw: round(pose.yaw, 4), pitch: round(pose.pitch, 4), fstop: round(pose.fstop, 4), ...(pose.roll && { roll: round(pose.roll, 4) }) };
}

// A scene with its page at another angle. The camera stays where it is in the room. Where it would see the page edge on or
// from behind, it comes to where it can see.
export function tipped(shot, angle) {
  const was = angleOf(shot), range = rangesAt(angle), into = (v, [low, high]) => Math.min(high, Math.max(low, v));
  if (angle === was) return shot;
  const tracks = tracksOf(shot, () => [0, 0]);
  const bring = (k) => {
    const yaw = into(k.yaw ?? poseOn(tracks, k.t, was).yaw, range.yaw);
    return { ...k, ...(k.yaw !== undefined && { yaw }), ...(k.pitch !== undefined && { pitch: seen(angle, yaw, into(k.pitch, range.pitch)) }) };
  };
  const { pageAngle: _, ...rest } = shot;
  return { ...rest, ...(angle < 90 && { pageAngle: angle }), keys: shot.keys.map(bring), ...(shot.cut && { cut: shot.cut.map(bring) }) };
}
