// A film is one scene after another. A scene is one page, one move of the camera over it and its own length; the rest of
// the shot (frame rate, size, lens, field, look, music, clicks) is shared. With one scene the shot holds its values itself.
// From the second on they stand in a list: "scenes": [{ name, plate, duration, keys, pageAngle?, light?, cut?, cursorKeys? }].
//
// Everywhere else a scene is a shot of its own, so whoever can deal with a shot can deal with any scene. A moment is
// { scene, time }: which scene, from 0, and the seconds within it, as its keys count them. A number alone is a moment of the
// first scene. The key at the end of a scene and the one at the start of the next are two moments, though the film goes
// from one to the other in no time. Only whole frames are counted through the film, and there every frame has one scene.
export const OWN = ["name", "plate", "duration", "pageAngle", "light", "keys", "cut", "cursorKeys"];   // what belongs to a scene

// A shot as it was read from a file. In an older one "floor" says that the page lies on the ground, and there the
// pitch counts from straight above. Whoever reads a shot calls this, so that nothing else has to know.
export function broughtOver(shot) {
  if (Array.isArray(shot?.controls?.rows)) {
    const floors = (Array.isArray(shot.scenes) ? shot.scenes : [shot]).map((s) => s?.floor === true);
    shot = { ...shot, controls: { ...shot.controls, rows: shot.controls.rows.map((row) => (row?.path === "key.pitch" ? pitchRow(row, floors) : row)) } };
  }
  if (Array.isArray(shot?.scenes)) return { ...shot, scenes: shot.scenes.map(broughtOver) };
  if (typeof shot?.floor !== "boolean") return shot;
  const { floor, ...rest } = shot, up = (keys) => keys.map((k) => (typeof k?.pitch === "number" ? { ...k, pitch: Number((k.pitch + 90).toFixed(9)) } : k));
  return !floor ? rest : { ...rest, pageAngle: 0, ...Object.fromEntries(["keys", "cut"].filter((name) => Array.isArray(rest[name])).map((name) => [name, up(rest[name])])) };
}

// An agent's control for the pitch is one for all scenes. Where only some of them lay on the ground, a slider goes over
// what it reached in either, and of the other values those that no upright page could have are the ones that move.
function pitchRow(row, floors) {
  const all = floors.every(Boolean), into = (v, by) => (typeof v === "number" ? Math.min(90, Math.max(-45, by ? v + 90 : v)) : v), one = (v) => into(v, all || v < -45), next = { ...row };
  if (row.kind === "slider") {
    next.min = into(row.min, all); next.max = into(row.max, floors.includes(true));
    if (next.min >= next.max && row.min < row.max) Object.assign(next, { min: -45, max: 90 });
  }
  for (const name of ["off", "on"]) if (name in row) next[name] = one(row[name]);
  if (Array.isArray(row.options)) next.options = row.options.map((o) => ({ ...o, value: one(o?.value) }));
  return next;
}

const lists = new WeakMap();   // the same shot always gives the same list, so that a scene can be told by being the same object
export function scenesOf(shot) {
  if (!Array.isArray(shot?.scenes)) return [shot];
  if (!lists.has(shot)) {
    const { scenes, ...shared } = shot;
    lists.set(shot, scenes.map((scene) => ({ ...shared, ...scene })));
  }
  return lists.get(shot);
}

// The way back: a shot with these scenes. What is shared comes from `shot`, which can be one of them. A scene on its own
// needs no name but keeps the one it has, and its shot has no list.
export function withScenes(shot, scenes) {
  const shared = Object.fromEntries(Object.entries(shot).filter(([name]) => name !== "scenes" && !OWN.includes(name)));
  const [first, ...others] = scenes.map((scene) => Object.fromEntries([...OWN, ...Object.keys(scene)].filter((name) => scene[name] !== undefined && !(name in shared)).map((name) => [name, scene[name]])));
  if (others.length) return { ...shared, scenes: [first, ...others] };
  return { fps: shared.fps, duration: first.duration, ...shared, ...first };
}

const framesIn = ({ fps, duration }) => Math.round(fps * duration);
// Whether a time falls on one of a scene's own frames. Times are rounded when they are written, so comparing them with the
// scene's ends could give what happens right at a cut to both sides, or to neither.
export const isWithin = (scene, time) => { const n = Math.floor(time * scene.fps + 0.01); return n >= 0 && n < framesIn(scene); };
export const framesOf = (shot) => scenesOf(shot).reduce((sum, scene) => sum + framesIn(scene), 0);
// The film's frame at a moment, and the moment a frame of the film begins.
export function frameOf(shot, moment) {
  const { scene = 0, time } = typeof moment === "number" ? { time: moment } : moment, all = scenesOf(shot), start = all.slice(0, scene).reduce((sum, s) => sum + framesIn(s), 0);
  return start + Math.min(Math.max(Math.floor(time * shot.fps + 1e-6), 0), framesIn(all[scene]) - 1);
}
export function momentOf(shot, frame) {
  const all = scenesOf(shot);
  let scene = 0, left = Math.min(Math.max(frame, 0), framesOf(shot) - 1);
  while (left >= framesIn(all[scene])) left -= framesIn(all[scene++]);
  return { scene, time: left / shot.fps };
}

// Where a note is by now, as the number of its scene from 0 and a time in it. A note stays with its moment in what was
// filmed of the page: when its scene has been cut there, it is in the other part.
export function whereNoted(note, scenes) {
  const named = scenes.findIndex((s) => s.name !== undefined && s.name === note.sceneName), own = named < 0 ? Math.min(note.scene, scenes.length) - 1 : named;
  const fromOf = (i) => scenes[i].plate.from ?? 0, into = (i) => (note.filmed ?? note.time) - fromOf(i), has = (i) => into(i) >= -1e-3 && into(i) < scenes[i].duration;
  const other = has(own) ? -1 : scenes.findIndex((s, i) => s.plate.dir === scenes[own].plate.dir && fromOf(i) !== fromOf(own) && has(i)), scene = other < 0 ? own : other;
  return { scene, time: Math.max(0, Math.min(into(scene), scenes[scene].duration)) };
}
