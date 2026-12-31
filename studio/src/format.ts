import type { SyntheticEvent } from "react";
import type { Ref } from "../../engine/film.js";

// For a small picture of a film in a wide box: one much narrower than 16:9 is shown whole, not cut to the box.
export const uncrop = ({ currentTarget: i }: SyntheticEvent<HTMLImageElement>) => {
  const narrow = i.naturalWidth < i.naturalHeight * 1.5;   // laid over its box, or it would be as tall as it likes
  Object.assign(i.style, narrow ? { objectFit: "contain", position: "absolute", inset: "0" } : { objectFit: "", position: "", inset: "" });
};

// Down to the hundredth, never up, so every place that says a moment says the same number.
const hundredths = (t: number) => Math.floor(t * 100 + 1e-6);
export const seconds = (t: number) => `${(hundredths(t) / 100).toFixed(2)} s`;
export const timecode = (t: number) => {
  const cs = hundredths(t), two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(cs / 6000))}:${two(Math.floor(cs / 100) % 60)}.${two(cs % 100)}`;
};
export const frameName = (frame: number, frames: number) => `f${String(frame).padStart(String(frames).length, "0")}`;
export const refName = (ref: Ref) => (typeof ref === "string" ? ref : `x ${Math.round(ref[0])} · y ${Math.round(ref[1])}`);
export const fileSize = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`);
// Always the exact time. The day by its name while that is quicker to read, the year only when it is another one.
export const savedAt = (iso: string) => {
  const d = new Date(iso), now = new Date(), ago = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).toDateString() === d.toDateString();
  const day = ago(0) ? "Today" : ago(1) ? "Yesterday" : d.toLocaleDateString([], { day: "numeric", month: "short", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
  return `${day}, ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
};
export const trim = (v: number, places = 4) => String(Number(v.toFixed(places)));

// A number as people type it into a row: with or without the row's own unit, a comma for the decimals or between the
// thousands, a leading minus. Null when it is anything else.
const UNITS: Record<string, string> = { px: "px", mm: "mm", "°": "°|deg|degrees?", s: "s|sec|seconds?", BPM: "bpm" };
export function readNumber(text: string, unit = "", prefix = ""): number | null {
  const number = String.raw`[1-9]\d{0,2}(?:[, ]\d{3})+(?:\.\d+)?|\d+(?:[.,]\d*)?|[.,]\d+`;
  const [, sign, digits] = new RegExp(`^${prefix && String.raw`(?:f\s*/?\s*)?`}([-+]?)\\s*(${number})\\s*(?:${UNITS[unit] ?? ""})?$`).exec(text.trim().toLowerCase().replace(/[−–]/g, "-")) ?? [];
  if (digits === undefined) return null;
  const plain = /^[1-9]\d{0,2}([, ]\d{3})+(\.|$)/.test(digits) ? digits.replace(/[, ]/g, "") : digits.replace(",", ".");
  return Number(`${sign}${plain}`);
}
