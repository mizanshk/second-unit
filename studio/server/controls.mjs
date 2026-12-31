// The section an agent can add to the studio's side panel: what its rows may reach, and with which values. Nothing but values
// of the shot that a change could set as well, within their ranges, and custom properties of the filmed page.
import { colour, KEY, SCENE, SHARED } from "./change.mjs";   // that file reads shots with film.mjs, which asks this one: nothing here may run while they load

const MOST = 12, SIDE_BY_SIDE = 4, LISTED = 20, LETTERS = 40, TEXT = 120, OWN = { slider: ["min", "max", "step", "unit"], colour: [], switch: ["off", "on"], choice: ["options"], list: ["options"], text: [] };
const UNITS = ["", "px", "rem", "em", "%", "deg", "s", "ms", "vw", "vh", "ch", "fr"];
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v), number = (v) => typeof v === "number" && Number.isFinite(v), isColour = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const words = (v, most = LETTERS) => typeof v === "string" && !!v.trim() && v.length <= most && !/[\0-\x1f\x7f]/.test(v);

// ---------- values of the page ----------
// Plain words, numbers and colours, and only functions that work something out. So none can end its property, swallow what
// comes after it, or load anything.
const NAME = /^--[\w-]{1,60}$/, FUNCTIONS = new Set("rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix calc min max clamp var cubic-bezier steps".split(" "));
function goodCss(v) {
  if (number(v)) return true;
  if (typeof v !== "string" || !v.trim() || v.length > 120 || !/^[\w .,%#()+*/-]+$/.test(v) || v.includes("/*")) return false;
  let deep = 0;
  for (const c of v) { if (c === "(") deep++; if (c === ")" && --deep < 0) return false; }
  return deep === 0 && [...v.matchAll(/([\w-]*)\(/g)].every(([, name]) => !name || FUNCTIONS.has(name.toLowerCase()));
}
// Words are one string from its first to its last letter: a quote or a backslash in it has a backslash before it.
const isString = (v) => v.length <= 2 * TEXT + 2 && /^"(?:[^"\\\0-\x1f\x7f]|\\["\\])*"$/.test(v);
export const goodVars = (vars) => isObject(vars) && Object.keys(vars).length <= 40 && Object.entries(vars).every(([name, value]) => NAME.test(name) && typeof value === "string" && (goodCss(value) || isString(value)));

// ---------- the section ----------
// What a change may set at a path: a range, a colour, or null for nothing. A key's range is that of all page angles
// together; the panel keeps to the one that counts.
function ruleOf(path) {
  const [first, ...rest] = path.split(".");
  if (first === "key") return rest.length === 1 && Object.hasOwn(KEY, rest[0]) && Array.isArray(KEY[rest[0]]) ? KEY[rest[0]] : null;
  if (/^plate\.shadow\.offsetPx\.[01]$/.test(path)) return [-60, 60];
  if (path === "plate.from") return null;   // where a scene was cut, which goes with its keys
  let rule = { ...SHARED, ...SCENE };
  for (const name of [first, ...rest]) { if (!isObject(rule) || !Object.hasOwn(rule, name)) return null; rule = rule[name]; }
  return Array.isArray(rule) || rule === colour ? rule : null;
}

// What is wrong with it, or null.
export function controlsProblem(controls) {
  if (controls === undefined) return null;
  if (!isObject(controls) || !words(controls.name) || Object.keys(controls).length > 2) return `"controls" holds a "name" of 1 to ${LETTERS} characters and "rows"`;
  const { rows } = controls;
  if (!Array.isArray(rows) || !rows.length || rows.length > MOST) return `"controls" has 1 to ${MOST} rows`;
  for (const [i, row] of rows.entries()) {
    const bad = rowProblem(row) ?? (rows.findIndex((r) => r.path === row.path) < i ? `"${row.path}" has a row already` : null);
    if (bad) return `in row ${i + 1} of "controls", ${bad}`;
  }
  return null;
}
function rowProblem(row) {
  if (!isObject(row) || !Object.hasOwn(OWN, row.kind)) return `"kind" is slider, colour, switch, choice, list or text`;
  const { label, kind, path, value, min, max, step, unit, options } = row, other = Object.keys(row).find((name) => !["label", "kind", "path", "value", ...OWN[kind]].includes(name));
  if (other) return `a ${kind} has no "${other}"`;
  if (!words(label)) return `"label" has 1 to ${LETTERS} characters`;
  const page = typeof path === "string" && path.startsWith("page."), rule = typeof path !== "string" ? null : page ? NAME.test(path.slice(5)) : ruleOf(path), range = Array.isArray(rule);
  if (!rule) return `"path" is a number or a colour that a change can hold, such as "look.grain" or "plate.shadow.color", or "key.width" for the keyframe at the playhead, or "page.--name" for a custom property of the page`;
  if (!page && (kind === "slider" && !range || kind === "colour" && range || kind === "text")) return `"${path}" is ${range ? "a number" : "a colour"}, which a ${kind} can’t set`;
  const good = page ? goodCss : range ? (v) => number(v) && v >= rule[0] && v <= rule[1] : isColour, may = page ? "a plain CSS value: no quotes, no semicolon, and of functions only colours and sums" : range ? `a number from ${rule[0]} to ${rule[1]}` : "a colour as #rrggbb";
  if (kind === "slider") {
    if (!number(min) || !number(max) || min >= max) return `"min" and "max" are numbers, the first the lower one`;
    if (!good(min) || !good(max)) return `"${path}" goes from ${rule[0]} to ${rule[1]}`;
    if (step !== undefined && !(number(step) && step > 0 && step <= max - min)) return `"step" is a number above 0 and within the range`;
    if (unit !== undefined && !(page ? UNITS.includes(unit) : words(unit, 4))) return page ? `"unit" is one of ${UNITS.filter(Boolean).join(", ")}, or left out` : `"unit" has 1 to 4 characters`;
  }
  if (kind === "choice" || kind === "list") {
    const [least, most] = kind === "list" ? [SIDE_BY_SIDE + 1, LISTED] : [2, SIDE_BY_SIDE];
    if (!Array.isArray(options) || !options.every((o) => isObject(o) && words(o.label) && Object.keys(o).length === 2) || options.length < least || options.length > most) return `"options" is a list of ${least} to ${most}, each with a "label" of 1 to ${LETTERS} characters and a "value". ${kind === "list" ? `For 2 to ${SIDE_BY_SIDE} the kind is "choice"` : `For more the kind is "list"`}`;
  }
  if (kind === "choice" && options.length === 2 && options.every((o) => /^(on|off)$/i.test(o.label.trim()))) return `on or off is a "switch", with "off" and "on"`;
  const values = kind === "switch" ? [row.off, row.on] : options ? options.map((o) => o.value) : [], bad = values.findIndex((v) => !good(v));
  if (bad >= 0) return `${JSON.stringify(values[bad]) ?? `"${bad ? "on" : "off"}"`} is not ${may}`;
  if (new Set(values.map(String)).size < values.length) return "two of its values are the same";
  if (kind === "text") return value === "" || words(value, TEXT) ? null : `"value" is the words the page has now, up to ${TEXT} characters on one line`;
  if (!page) return value === undefined ? null : `"value" is only for custom properties of the page. What the shot has, the row shows by itself`;
  if (kind === "slider" ? !number(value) || value < min || value > max : kind === "colour" ? !isColour(value) : !good(value)) return `"value" is what the page has now: ${kind === "slider" ? "a number in the range" : kind === "colour" ? "a colour as #rrggbb" : may}`;
  return null;
}
