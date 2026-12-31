// What a click sounds like. Made of numbers, so there is no file to load, and the studio and the video have the same.
export const CLICK_SOUNDS = ["soft", "crisp"], CLICK_VOLUME = 0.5;   // how loud they are until somebody says

// A mouse button goes down and comes up again. Each way is a few knocks within milliseconds: the finger meets the button, the
// spring in the switch snaps over, the button lands. A knock sets off the case, which has dozens of tones that don't belong
// together, so none can be made out, and the higher ones are gone first. Around it all is the table and the room.
// mid: Hz where it is loudest; wide: octaves to either side; long: seconds a tone of 1 kHz takes to fade to a third;
// hiss: how much of a knock is noise; body: the case as a whole, [Hz, seconds, how loud]; up: seconds until it comes up.
const MICE = {
  soft: { mid: 1500, wide: 0.95, long: 0.0052, hiss: 0.35, body: [210, 0.011, 0.5], down: [[0, 0.1], [0.005, 1], [0.0078, 0.5]], up: 0.098, back: [[0, 0.32], [0.0026, 0.16]], higher: 1.22 },
  crisp: { mid: 3300, wide: 1.05, long: 0.0042, hiss: 0.55, body: [290, 0.007, 0.28], down: [[0, 0.09], [0.004, 1], [0.0056, 0.55], [0.0091, 0.16]], up: 0.086, back: [[0, 0.5], [0.0019, 0.28]], higher: 1.16 },
};
const TONES = 40, LONG = 0.24, TAKES = 4, PEAK = 0.8;   // seconds of one click; how many different ones there are; its loudest sample at full volume

const made = new Map();
// take: no two clicks of a hand are the same, so there are a few of each.
export function clickSound(sound, rate, take = 0) {
  const name = `${sound} ${rate} ${take %= TAKES}`;
  if (!made.has(name)) made.set(name, make(MICE[sound], rate, take));
  return made.get(name);
}

function make({ mid, wide, long, hiss, body, down, up, back, higher }, rate, take) {
  const out = new Float32Array(Math.round(LONG * rate));
  let seed = 48271 * (take + 3) % 2147483647;
  const any = () => (seed = seed * 16807 % 2147483647) / 2147483647, about = (v, by) => v * (1 + by * (2 * any() - 1));
  const tones = Array.from({ length: TONES }, (_, n) => { const off = ((n + any()) / TONES * 2 - 1) * 2 * wide; return { hz: mid * 2 ** off, is: Math.exp(-0.5 * (off / wide) ** 2) * (0.35 + 0.65 * any()) }; });
  const knock = (from, loud, by) => {
    const all = tones.map(({ hz, is }) => ({ turn: 2 * Math.PI * hz * by / rate, phase: 2 * Math.PI * any(), is: is * about(1, 0.3) / Math.sqrt(TONES / 4), fade: Math.exp(-1 / (rate * long * (1000 / hz) ** 0.7)) })).filter((t) => t.turn < 2.8);
    const [low, stays, much] = body, w = 2 * Math.PI * Math.min(mid * by, rate * 0.4) / rate, r = Math.exp(-w / 1.6), a = 2 * r * Math.cos(w), b = r * r;   // the hiss is loudest where the tones are
    let y1 = 0, y2 = 0;
    for (let i = Math.round(from * rate), n = 0; i < out.length && n < 0.07 * rate; i++, n++) {
      const t = n / rate, comes = Math.min(1, t / 0.00012);
      let v = much * Math.sin(2 * Math.PI * low * by * t) * Math.exp(-t / stays);
      for (const o of all) { v += o.is * Math.sin(o.turn * n + o.phase); o.is *= o.fade; }
      const y = (2 * any() - 1) * Math.exp(-t / (long * 0.32)) + a * y1 - b * y2; y2 = y1; y1 = y;
      out[i] += loud * comes * (v + hiss * (1 - r) * 1.6 * y);
    }
  };
  for (const [at, loud] of down) knock(about(at, 0.08), about(loud, 0.08), 1);
  const comes = about(up, 0.1);
  for (const [at, loud] of back) knock(comes + about(at, 0.08), about(loud, 0.1), higher);
  // The table and the walls: faint, duller and all over the place.
  const dry = out.slice(), walls = Array.from({ length: 28 }, (_, n) => { const t = 0.0015 + 0.04 * ((n + any()) / 28) ** 1.4; return [Math.round(t * rate), (any() < 0.5 ? -1 : 1) * 0.085 * Math.exp(-t / 0.014)]; }), dull = 1 - Math.exp(-2 * Math.PI * 2600 / rate);
  let wet = 0;
  for (let i = 0; i < out.length; i++) { let v = 0; for (const [late, is] of walls) if (i >= late) v += is * dry[i - late]; wet += (v - wet) * dull; out[i] = (dry[i] + wet) * Math.min(1, (out.length - i) / (0.02 * rate)); }
  const most = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return out.map((v) => v / most * PEAK);
}

// Adds a click at each of these times to the sides of a sound that begins at `from`, all in seconds.
export function addClicks(sides, times, { sound, volume }, rate, from = 0) {
  for (const [n, time] of times.entries()) { const click = clickSound(sound, rate, n); for (let i = 0, at = Math.round((time - from) * rate); i < click.length; i++) if (at + i >= 0) for (const side of sides) if (at + i < side.length) side[at + i] += click[i] * volume; }
}
