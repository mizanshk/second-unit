// The steps an agent gives for a page, as engine/capture/capture.mjs takes them, or what is wrong with them. Each says which
// one it is, so that whoever wrote it can be told what became of it.
import { fault } from "./film.mjs";
import { goodTarget, KEY, tokenish } from "./recipe.mjs";

const named = (v) => isText(v) && v.length <= 200 && !/^(role|text|css|xpath|id|internal:[\w-]+)=/.test(v) && !/ >> /.test(v);   // what the page or its code calls a thing: which one that is shows when it is there
const MOST = 40, LONGEST = 500, FURTHEST = 20000, PAUSE = 20;   // steps; letters typed in one; px; seconds
const NEEDS = { click: ["target"], hover: ["target"], type: ["target", "text"], set: ["target", "value"], press: ["key"], scroll: ["by"], wait: ["seconds"] };
const isText = (v) => typeof v === "string" && v.length > 0 && v.length <= LONGEST && !/[\0-\x08\x0b-\x1f]/.test(v), number = (v, least, most) => typeof v === "number" && v >= least && v <= most;

// length: of the scene, in seconds, for steps that happen in it. Without one they come before it.
export function goodSteps(list = [], length) {
  const live = length !== undefined;
  if (!Array.isArray(list) || list.length > MOST) throw fault(422, `"${live ? "during" : "steps"}" is a list of ${MOST} steps at most`);
  return list.map((s, i) => {
    const is = `step ${i + 1}${live ? ` of "during"` : ""}`, need = (ok, why) => { if (!ok) throw fault(422, `${is}: ${why}`); };
    need(Object.hasOwn(NEEDS, s?.do), `"do" is one of ${Object.keys(NEEDS).join(", ")}`);
    need(NEEDS[s.do].every((name) => s[name] !== undefined), `${s.do} needs "${NEEDS[s.do].join('" and "')}"`);
    need(!live || number(s.at, 0, length - 0.05), `"at" says when it happens, in seconds from the start of the scene and before its end at ${length}`);
    need(!live || s.do !== "wait", `nothing has to wait there: give the next step a later "at"`);
    const { target } = s;
    need(target === undefined || goodTarget(target) || named(target), `"target" is the words on a thing, such as Save, or a target that look_at_page gives, such as role=button[name="Save"]`);
    const made = { is, ...(live && { at: s.at }), do: s.do, ...(target && { target }) };
    switch (s.do) {
      case "type": need(isText(s.text), `"text" has 1 to ${LONGEST} letters`); need(!tokenish(s.text), "that text looks like a key or a secret, and nothing like that goes into a video"); return { ...made, text: s.text };
      case "set": need(isText(s.value), `"value" is the choice as the page words it`); return { ...made, value: s.value };
      case "press": need(KEY.test(s.key), `"key" is one like Enter, Escape, Tab, ArrowDown or Meta+KeyK`); need(!/(Control|Meta)\+(.*\+)?(KeyV|v)$/.test(s.key), "nothing is pasted, because what was copied on this computer is the person’s own. Use type"); return { ...made, key: s.key };
      case "scroll": need(number(s.by, -FURTHEST, FURTHEST), `"by" is a number of px, below 0 to go up`); need(s.seconds === undefined || number(s.seconds, 0.1, 10), `"seconds" goes from 0.1 to 10`); return { ...made, by: s.by, ...(live && { dur: s.seconds ?? 1 }) };
      case "wait": need(number(s.seconds, 0.1, PAUSE), `"seconds" goes from 0.1 to ${PAUSE}`); return { do: "wait", is, ms: Math.round(s.seconds * 1000) };
      default: return made;
    }
  });
}
