// Finds the outline of a song and its beat, in plain arithmetic. Feed it mono sound at RATE samples a second, piece by
// piece, then call end(). The beat is a steady grid: a tempo and the time of the first beat.
export const RATE = 24000, PEAKS = 200;   // peaks: how many a second the outline has
const HOP = RATE / PEAKS, WINDOW = 1024, MS = RATE / 1000;
const LONGEST = 600 * PEAKS;              // the beat is looked for in the first ten minutes
const SLOWEST = 70, FASTEST = 180, LOW = 4;   // tempos; and how many of the bands are the drum and the bass

// The bands loudness is measured in: evenly spaced to the ear, from 45 Hz to 10 kHz.
const EDGES = [...new Set(Array.from({ length: 29 }, (_, i) => Math.round(45 * (10000 / 45) ** (i / 28) / (RATE / WINDOW))))];
const BANDS = EDGES.length - 1;

// An in-place FFT of WINDOW points, four at a time: half the work of two at a time.
const COS = Float64Array.from({ length: WINDOW }, (_, i) => Math.cos(2 * Math.PI * i / WINDOW)), SIN = Float64Array.from({ length: WINDOW }, (_, i) => -Math.sin(2 * Math.PI * i / WINDOW));
const MIRROR = Uint16Array.from({ length: WINDOW }, (_, i) => { let r = 0; for (let n = WINDOW; n > 1; n >>= 2, i >>= 2) r = (r << 2) | (i & 3); return r; });
const HANN = Float64Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / WINDOW));
function fft(re, im) {
  for (let i = 0; i < WINDOW; i++) { const j = MIRROR[i]; if (j > i) { const x = re[i], y = im[i]; re[i] = re[j]; im[i] = im[j]; re[j] = x; im[j] = y; } }
  for (let part = 1; part < WINDOW; part *= 4) for (let k = 0; k < part; k++) {
    const turn = k * WINDOW / 4 / part, c1 = COS[turn], s1 = SIN[turn], c2 = COS[2 * turn], s2 = SIN[2 * turn], c3 = COS[3 * turn], s3 = SIN[3 * turn];
    for (let a = k; a < WINDOW; a += 4 * part) {
      const b = a + part, c = b + part, d = c + part;
      const x1 = re[b] * c1 - im[b] * s1, y1 = re[b] * s1 + im[b] * c1, x2 = re[c] * c2 - im[c] * s2, y2 = re[c] * s2 + im[c] * c2, x3 = re[d] * c3 - im[d] * s3, y3 = re[d] * s3 + im[d] * c3;
      const p = re[a] + x2, q = im[a] + y2, r = re[a] - x2, s = im[a] - y2, t = x1 + x3, u = y1 + y3, v = y1 - y3, w = x3 - x1;
      re[a] = p + t; im[a] = q + u; re[b] = r + v; im[b] = s + w; re[c] = p - t; im[c] = q - u; re[d] = r - v; im[d] = s - w;
    }
  }
}

export function listener() {
  const kept = new Float32Array(WINDOW + 2 * HOP), peaks = [], bands = [], energy = [];
  let have = WINDOW / 2, total = 0, peak = 0, sum = 0;   // the first window is centred on the first sample
  const re = new Float64Array(WINDOW), im = new Float64Array(WINDOW);

  // Two windows in one FFT, as the real and the imaginary part.
  function look() {
    for (let i = 0; i < WINDOW; i++) { re[i] = kept[i] * HANN[i]; im[i] = kept[i + HOP] * HANN[i]; }
    fft(re, im);
    const a = new Float32Array(BANDS), b = new Float32Array(BANDS);
    for (let n = 0; n < BANDS; n++) for (let k = EDGES[n]; k < EDGES[n + 1]; k++) {   // not Math.hypot, which takes many times as long
      const p = re[k], q = im[k], r = re[WINDOW - k], s = im[WINDOW - k];
      a[n] += Math.sqrt((p + r) ** 2 + (q - s) ** 2); b[n] += Math.sqrt((q + s) ** 2 + (r - p) ** 2);
    }
    bands.push(a, b);
  }
  function hear(samples) {
    let top = peak, power = sum;   // held here while it goes round, millions of times
    for (let i = 0; i < samples.length; i++) {
      const v = samples[i], size = Math.abs(v);
      if (size > top) top = size;
      power += v * v;
      total++;
      if (total % HOP === 0) { peaks.push(top); top = 0; }
      if (peaks.length >= LONGEST) continue;
      if (total % MS === 0) { energy.push(power); power = 0; }
      kept[have++] = v;
      if (have === kept.length) { look(); kept.copyWithin(0, 2 * HOP); have = WINDOW; }
    }
    peak = top; sum = power;
  }
  function end() {
    if (total % HOP) peaks.push(peak);
    const loudest = peaks.reduce((a, b) => Math.max(a, b), 0) || 1;
    return { duration: total / RATE, rate: PEAKS, peaks: Buffer.from(peaks.map((p) => Math.round(p / loudest * 255))).toString("base64"), ...(findBeat(bands, energy) ?? { bpm: null, firstBeat: 0 }) };
  }
  return { hear, end };
}

// How suddenly the sound gets louder at each moment, over the bands from `from` to `to`.
function onsets(bands, from, to) {
  const n = bands.length, out = new Float32Array(n), STEP = 3, means = new Float64Array(BANDS);
  for (const frame of bands) for (let b = 0; b < BANDS; b++) means[b] += frame[b] / n;
  const floor = Math.max(...means) / 300;   // a band with next to nothing in it has only hiss to say
  if (!floor) return out;
  for (let b = from; b < to; b++) {
    const mean = Math.max(means[b], floor), level = new Float32Array(n);
    for (let i = 0; i < n; i++) level[i] = Math.log1p(5 * bands[i][b] / mean);
    for (let i = STEP; i < n; i++) out[i] += Math.max(0, level[i] - level[i - STEP]);
  }
  // Only what stands out from the half second around it counts.
  const sums = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) sums[i + 1] = sums[i] + out[i];
  const near = PEAKS / 4;
  return out.map((v, i) => { const a = Math.max(0, i - near), b = Math.min(n, i + near + 1); return Math.max(0, v - (sums[b] - sums[a]) / (b - a)); });
}

const between = (list, x) => { const i = Math.floor(x), u = x - i; return i < 0 || i + 1 >= list.length ? 0 : list[i] * (1 - u) + list[i + 1] * u; };

function findBeat(bands, energy) {
  const n = bands.length;
  if (n < 4 * PEAKS) return null;   // under four seconds there is no telling
  const all = onsets(bands, 0, BANDS), low = onsets(bands, 0, LOW);
  const scale = (list) => { let s = 0; for (const v of list) s += v * v; return Math.sqrt(s / n) || 1; };
  const sa = scale(all), sl = scale(low);
  if (sa < 0.5) return null;   // a sound that only hums along has no beat
  const pulse = all.map((v, i) => v / sa + low[i] / sl);
  let mean = 0;
  for (const v of pulse) mean += v / n;
  const flat = new Float32Array(n), BLUR = [0.06, 0.24, 0.4, 0.24, 0.06];
  for (let i = 0; i < n; i++) for (let k = -2; k <= 2; k++) flat[i] += BLUR[k + 2] * ((pulse[i + k] ?? mean) - mean);
  let power = 0;
  for (const v of flat) power += v * v / n;

  // How alike the song is to itself `lag` steps later: 1 is the same, 0 is unrelated.
  const known = new Map();
  const alike = (lag) => {
    if (known.has(lag)) return known.get(lag);
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += flat[i] * flat[i + lag];
    const r = lag < n ? s / (n - lag) / power : 0;
    known.set(lag, r);
    return r;
  };
  // The lag close to `centre` at which it is most alike, between two steps where it falls there, and how alike it is.
  const peakNear = (centre, reach) => {
    let at = Math.round(centre);
    for (let lag = Math.round(centre - reach); lag <= centre + reach; lag++) if (alike(lag) > alike(at)) at = lag;
    const a = alike(at - 1), b = alike(at), c = alike(at + 1), bend = a - 2 * b + c;
    return { lag: at + (bend < 0 ? Math.min(0.5, Math.max(-0.5, 0.5 * (a - c) / bend)) : 0), value: b };
  };
  // The tempo whose beat, and the beats after it, fit best, with a slight preference for the middle of the range.
  const shortest = Math.floor(60 * PEAKS / FASTEST), longest = 60 * PEAKS / SLOWEST + 1;
  let beat = null, best = -Infinity;
  for (let lag = shortest; lag <= longest; lag++) {
    if (alike(lag) < alike(lag - 1) || alike(lag) < alike(lag + 1)) continue;
    const fit = alike(lag) + 0.6 * peakNear(2 * lag, 1).value + 0.4 * peakNear(4 * lag, 2).value;
    const score = fit * Math.exp(-0.5 * (Math.log2(60 * PEAKS / lag / 120) / 1.6) ** 2);
    if (score > best) { best = score; beat = peakNear(lag, 1); }
  }
  if (!beat) return null;
  // Laid over each other `every` steps, the hits pile up at one place. This is that place.
  const pileUp = (every) => {
    const fold = Array.from({ length: Math.ceil(every) }, (_, at) => { let s = 0; for (let i = at; i < n; i += every) s += between(pulse, i); return s; });
    const soft = fold.map((_, i) => { let s = 0; for (let k = -3; k <= 3; k++) s += fold[(i + k + fold.length) % fold.length] * (4 - Math.abs(k)); return s; });
    return soft.indexOf(Math.max(...soft));
  };
  // How much softer every other hit is, in decibels. The middle third of them speaks, not a stray one or a gap.
  const softer = (every) => {
    const hits = [[], []];
    for (let i = pileUp(every), k = 0; i < n; i += every, k++) {
      const at = Math.round(i * 1000 / PEAKS);
      hits[k % 2].push(10 * Math.log10(energy.slice(Math.max(0, at - 10), at + 60).reduce((a, b) => a + b, 1e-9)));
    }
    const [a, b] = hits.map((all) => { const middle = all.sort((x, y) => x - y).slice(all.length / 3, Math.ceil(all.length * 2 / 3)); return middle.reduce((x, y) => x + y, 0) / middle.length; });
    return Math.abs(a - b);
  };
  // A tempo fits about as well as its double. The faster one is right if what falls between the slower one's beats is
  // much like them and not much softer: a snare between two kicks is a beat of its own, a hat is not.
  const half = peakNear(beat.lag / 2, 1), twice = peakNear(2 * beat.lag, 1);
  const [fast, slow] = half.lag >= shortest ? [half, beat] : twice.lag <= longest ? [beat, twice] : [beat, beat];
  beat = fast.value > 0.5 * slow.value && softer(fast.lag) < 15.5 ? fast : slow;
  // Chance alone gives some likeness, and more of it in a short piece.
  if (beat.value < 0.1 + 2.2 / Math.sqrt(n / PEAKS * 20)) return null;

  // Twice as many beats apart, the same error in one beat shows twice as large: that is how the tempo gets exact.
  let period = beat.lag, beats = 1;
  for (let m = 2; m * period < n / 2; m *= 2) {
    const { lag, value } = peakNear(m * period, 2.5);
    if (value < 0.35 * beat.value) break;
    period = lag / m; beats = m;
  }

  // A tempo people would write down, if the song can't be told apart from it.
  const count = n / period, exact = 60 * PEAKS / period;
  const slip = (bpm) => Math.abs(60 / bpm - 60 / exact) * count;   // seconds, by the end
  const blur = Math.max(0.012, 0.004 * count / beats);             // how well the end is known at all
  const bpm = [Math.round(exact), Math.round(exact * 2) / 2, Math.round(exact * 10) / 10, Math.round(exact * 100) / 100].find((v) => slip(v) < blur) ?? Math.round(exact * 1000) / 1000;
  period = 60 * PEAKS / bpm;

  const about = pileUp(period) / PEAKS, every = 60 / bpm;

  // There, to the millisecond, the moment the sound rises is where the beat is.
  let loud = 0;
  for (const e of energy) loud += e / energy.length;
  const REACH = 50, rise = new Float64Array(2 * REACH + 1);
  for (let t = about; t * 1000 < energy.length; t += every) for (let k = -REACH; k <= REACH; k++) rise[k + REACH] += Math.log(between(energy, t * 1000 + k) / loud + 0.01);
  let at = 0, steepest = -Infinity;
  for (let k = 3; k < rise.length - 3; k++) { const slope = rise[k + 1] + rise[k + 2] + rise[k + 3] - rise[k - 1] - rise[k - 2] - rise[k - 3]; if (slope > steepest) { steepest = slope; at = k - REACH; } }
  const first = ((about + at / 1000) % every + every) % every;
  return { bpm, firstBeat: every - first < 0.004 ? 0 : Math.round(first * 1000) / 1000 };
}
