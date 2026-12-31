// The mouse cursor. A page is filmed with a real mouse that nobody sees: events.json says when it reached what, and between
// those stops it glides as capture.mjs moves it. So a cursor drawn on that way stands on the button in the very frame that
// shows the press, and passes over what lights up under it. A person can put it elsewhere for any of its stops (cursorKeys).
//
// Times here are seconds of what was filmed, and places are px of the page. So all of it stays with the page when a scene
// is trimmed or cut.
export const CURSOR = 32, CURSORS = [16, 128];   // px of the page it is tall by itself, which is a little more than a real one, as it is seen in a video; and how small and large it goes
export const cursorSize = (shot) => shot.cursor?.size ?? CURSOR;
const REACHES = ["hover", "click", "type", "drag", "move", "leave"], BELOW = 40;   // what the mouse goes somewhere for; how far under the page it waits before the first one

// What events.json says about the mouse of a page: its stops. joins: it only waits there for the click that comes next, so the two are one place.
export function mouseOf({ events, scale, lead = 0.55, size }) {
  const at = (p) => [p.x / scale, p.y / scale];
  const stops = events.filter((e) => REACHES.includes(e.do) && e.pointer).flatMap((e) => [{ t: e.at, at: at(e.pointer), does: e.do, held: e.do === "click" ? e.hold ?? 0.12 : e.do === "drag" ? e.dur : 0 },
    ...(e.do === "drag" ? [{ t: e.at + e.dur, at: at(e.to), does: "drop", held: 0, glide: e.dur }] : [])]);
  return { lead, below: (size?.h ?? Infinity) / scale + BELOW, stops: stops.map((s, i) => { const next = stops[i + 1]; return ["hover", "move"].includes(s.does) && next && Math.hypot(next.at[0] - s.at[0], next.at[1] - s.at[1]) < 3 ? { ...s, joins: true } : s; }) };
}

export const isAt = (a, b, fps) => Math.abs(a - b) < 0.5 / fps;
const placeOf = (stops, i) => (stops[i].joins ? placeOf(stops, i + 1) : i);
const setsOff = ({ stops, lead }, i) => Math.max(stops[i - 1]?.t ?? -Infinity, stops[i].t - (stops[i].glide ?? lead));

// Which stop is meant at a second of what was filmed: the one it stands at, or on its way the nearer of the two. A key
// belongs to the stop of its second. part: how far it goes along itself when that stop is moved, across and down.
export function stopAt(mouse, t) {
  const { stops } = mouse, i = Math.max(0, stops.findLastIndex((_, i) => setsOff(mouse, i) <= t + 1e-6)), from = setsOff(mouse, i), long = stops[i].t - from, gone = long > 0 ? glide(Math.min(1, Math.max(0, (t - from) / long))) : 1;
  const one = i > 0 && placeOf(stops, i) === placeOf(stops, i - 1), its = !i || one || (gone >= 0.5 && stops[i].does !== "leave"), part = one ? 1 : its ? gone : 1 - gone;
  return { n: placeOf(stops, its ? i : i - 1), part: [i ? part : 1, part] };   // the first time it comes from right below
}

// A page filmed again with its steps at other times has the same stops, so each key goes along with its own.
export const movedWith = (keys, was, is) => keys.map((k) => ({ ...k, filmed: is.stops[stopAt(was, k.filmed).n]?.t ?? k.filmed }));
// A film whose scenes show another page from now on in the place of this one.
export function turned(film, from, { plate, mouse }, was) {
  const turn = (s) => (s.plate.dir === from ? { ...s, plate: { ...s.plate, dir: plate }, ...(s.cursorKeys && was && mouse && { cursorKeys: movedWith(s.cursorKeys, was, mouse) }) } : s);
  return film.scenes ? { ...film, scenes: film.scenes.map(turn) } : turn(film);
}

// The way of the cursor over a page, as moves from one stop to the next, or null where no mouse was.
export function wayOf(mouse, keys = []) {
  if (!mouse?.stops.length) return null;
  const { stops, below } = mouse, own = new Map(keys.map((k) => [stopAt(mouse, k.filmed).n, k.at])), at = stops.map((s, i) => own.get(placeOf(stops, i)) ?? s.at);
  return { moves: stops.map((stop, i) => ({ from: setsOff(mouse, i), to: stop.t, a: at[i - 1] ?? (below < Infinity ? [at[i][0], below] : at[i]), b: at[i] })), presses: stops.filter((s) => s.held).map(({ t, held }) => [t, t + held]) };
}
const glide = (u) => (u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2);   // the same as in capture.mjs
const smooth = (u) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };
const DOWN = 0.07, UP = 0.16;   // seconds: it goes down just before the click, so that it is down when the page answers

// Where its tip is and how far it is pressed, 0 to 1, or null before it comes.
export function cursorAt(way, t) {
  const move = way.moves.findLast((m) => m.from <= t);
  if (!move) return null;
  const { from, to, a, b } = move, u = to > from ? glide(Math.min(1, (t - from) / (to - from))) : 1, at = [0, 1].map((k) => a[k] + (b[k] - a[k]) * u);
  return { at, press: Math.max(0, ...way.presses.map(([down, up]) => Math.min(smooth((t - down + DOWN) / DOWN), 1 - smooth((t - up) / UP)))) };
}

// ---------- how it looks ----------
const SHAPE = "M0 0L4.6 20.6L9.4 13.2L17.8 11.6Z", LINE = 4.4, TALL = 20.6 + LINE, SQUARE = 48, TIP = [14, 12];   // the square it is drawn in, with its tip there. Most of that is empty, so that the page around it stays as it is when the picture is made small
export const SHAPE_BOX = [17.8 / TALL, 20.6 / TALL], SQUARE_BY = SQUARE / TALL;   // for a cursor 1 px tall: how far it goes from its tip, and how wide the square is
// A square picture of shares, not of colours: red is all of it, green its dark inside, blue its shadow. The shader mixes them
// with the page in linear light, so its edge is clean on any page.
export function cursorMask(side = 1024) {
  const canvas = Object.assign(document.createElement("canvas"), { width: side, height: side }), c = canvas.getContext("2d"), k = side / SQUARE, shape = new Path2D(SHAPE);
  c.fillStyle = "#000"; c.fillRect(0, 0, side, side);
  c.globalCompositeOperation = "lighter"; c.lineJoin = "round";
  const draw = (colour, width, left = 0) => { c.setTransform(k, 0, 0, k, TIP[0] * k - left, TIP[1] * k); c.fillStyle = c.strokeStyle = colour; c.lineWidth = width; c.fill(shape); c.stroke(shape); };
  draw("#f00", LINE); draw("#0f0", 1.6);
  Object.assign(c, { shadowColor: "#00f", shadowBlur: 3.2 * k, shadowOffsetX: 2 * side, shadowOffsetY: 1.6 * k });   // drawn beside the picture, so that only the shadow falls on it
  draw("#000", 3, 2 * side);
  return canvas;
}

// For the shader of the page. uCursor: where the tip is on the page and how many px of it the square covers, 0 for none.
export const cursor = /* glsl */ `
  uniform sampler2D uMask;
  uniform vec3 uCursor;
  vec3 withCursor(vec3 page, vec2 pg, float foot) {
    vec2 at = (pg - uCursor.xy) / uCursor.z + vec2(${TIP.map((v) => (v / SQUARE).toFixed(6)).join(", ")}), dx = dFdx(at) * foot, dy = dFdy(at) * foot;
    if (any(greaterThan(abs(at - 0.5), vec2(0.5)))) return page;
    float most = 0.25 / max(max(length(dx), length(dy)), 1e-6);   // no smaller than 4 by 4, where its edge is still empty
    vec3 share = textureGrad(uMask, at, dx * min(1.0, most), dy * min(1.0, most)).rgb;
    return mix(mix(page * (1.0 - 0.3 * share.b * (1.0 - share.r)), vec3(1.0), share.r), vec3(0.006), share.g);
  }`;
