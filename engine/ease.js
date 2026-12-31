// How a move gets from one key to the next: how far it has come, 0 to 1, for how much of its time is gone, 0 to 1. An
// ease is one of these names or a curve of its own: [x1, y1, x2, y2], the two handles of a cubic Bezier as in CSS.
const named = { smootherstep: (u) => u * u * u * (u * (u * 6 - 15) + 10), smoothstep: (u) => u * u * (3 - 2 * u), linear: (u) => u };

export function easeOf(ease) {
  if (!Array.isArray(ease) && named[ease]) return named[ease];
  if (!Array.isArray(ease) || ease.length !== 4 || !ease.every(Number.isFinite) || [ease[0], ease[2]].some((x) => x < 0 || x > 1)) throw new Error(`unknown ease ${JSON.stringify(ease)}`);
  const [x1, y1, x2, y2] = ease, along = (a, b, s) => ((1 - 3 * b + 3 * a) * s + 3 * b - 6 * a) * s * s + 3 * a * s;
  return (u) => {
    if (u <= 0 || u >= 1) return u <= 0 ? 0 : 1;
    let low = 0, high = 1;   // x never turns back, so halving always finds the place
    for (let i = 0; i < 40; i++) { const s = (low + high) / 2; if (along(x1, x2, s) < u) low = s; else high = s; }
    return along(y1, y2, (low + high) / 2);
  };
}

// How fast it sets off and arrives, 1 being the speed of a steady move. The names start and end at rest.
export function endSpeeds(ease) {
  if (!Array.isArray(ease)) return [0, 0];
  const [x1, y1, x2, y2] = ease;
  const toward = (...handles) => { const [x, y] = handles.find(([x, y]) => x || y) ?? [1, 1]; return y / Math.max(x, 1e-3); };   // the first handle that is not on the end itself
  return [toward([x1, y1], [x2, y2]), toward([1 - x2, 1 - y2], [1 - x1, 1 - y1])];
}
