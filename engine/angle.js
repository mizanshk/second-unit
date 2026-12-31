// How the page lies in the room: at an angle from 90, upright like a picture on a wall, to 0, flat on the ground. The
// camera has nothing to do with it. Its yaw goes round the room's upright axis, its pitch is how high it stands over the
// horizon, and the page leans under it.
const rad = Math.PI / 180, LEAST = 5;   // degrees between the camera and the page's plane, or the page would be seen edge on or from behind

export const angleOf = ({ pageAngle = 90 }) => pageAngle;   // a scene that says nothing about it has its page upright

// What the camera's angles can be set to. The further the page lies back, the further it can go round and over it, and
// from half way on all the way.
export function rangesAt(angle) {
  const lean = Math.round(90 - angle), round = Math.min(180, Math.round(60 + lean * 8 / 3));
  return { yaw: [-round, round], pitch: [Math.round(lean * 5 / 9) - 45, Math.min(90, 45 + lean)] };
}

// The pitch, or the nearest one from which a camera that is this far round still sees the front of the page. At both ends
// the ranges alone see to that.
export function seen(angle, yaw, pitch) {
  if (angle <= 0 || angle >= 90) return pitch;
  const up = Math.cos(angle * rad), out = Math.cos(yaw * rad) * Math.sin(angle * rad), least = Math.asin(Math.min(1, Math.sin(LEAST * rad) / Math.hypot(up, out))) / rad, level = Math.atan2(out, up) / rad;
  const [low, high] = [least - level, 180 - least - level].map((v) => Number(v.toFixed(4)));   // as a key holds them
  return Math.min(high, Math.max(low, pitch));
}
