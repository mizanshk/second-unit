// Colours as #rrggbb, and as the hue (0 to 360), saturation and brightness (0 to 1) that the picker moves.
export type Hsv = [number, number, number];

export function toHex([h, s, v]: Hsv) {
  const part = (n: number) => { const k = (n + h / 60) % 6; return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, "0"); };
  return `#${part(5)}${part(3)}${part(1)}`;
}

// A grey has no hue and black has no saturation either: those stay what they were.
export function toHsv(hex: string, [oldH, oldS]: Hsv = [0, 0, 0]): Hsv {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), v = Math.max(r, g, b), d = v - Math.min(r, g, b);
  if (!d) return [oldH, v ? 0 : oldS, v];
  const h = v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return [(h * 60 + 360) % 360, d / v, v];
}

// #0a0a0a, 0A0A0A, #abc. Null when it is anything else.
export function readColour(text: string) {
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim())?.[1].toLowerCase();
  return hex ? `#${hex.length === 3 ? hex.replace(/./g, "$&$&") : hex}` : null;
}
