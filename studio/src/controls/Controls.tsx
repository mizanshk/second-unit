// The section an agent has added to the side panel. Its words are only ever shown as text.
import { angleOf } from "../../../engine/angle.js";
import type { Control } from "../../../engine/film.js";
import { ColourRow } from "../colour/ColourRow";
import { SliderRow } from "../SliderRow";
import { edit, isChanged, pageNow, rangeOf, read, reset, useStore, type Path, type State } from "../store";
import "./again";
import { ChoiceRow } from "../ui/Choice";
import { ListRow } from "../ui/ListRow";
import { SwitchRow } from "../ui/Switch";
import { TextRow } from "../ui/TextRow";
import "./controls.css";

const pathOf = ({ path }: Control): Path => (path.startsWith("page.") ? ["page", path.slice(5)] : path.split(".").map((name) => (/^\d+$/.test(name) ? Number(name) : name)));
// A key's range changes with the page angle.
function rangeIn({ shot }: State, c: Control & { kind: "slider" }): [number, number] {
  const [first, name] = pathOf(c), [low, high] = first === "key" && rangeOf(angleOf(shot))[name as "yaw"] || [c.min, c.max];
  return [Math.max(low, c.min), Math.min(high, c.max)];
}
// Whether there is something at the end of its path: no song may be there, or no way to film the page again.
function reaches(s: State, c: Control) {
  const path = pathOf(c), [first] = path;
  if (first === "page") return !!pageNow(s).site;
  if (first === "key") return c.kind !== "slider" || rangeIn(s, c)[0] < rangeIn(s, c)[1];
  return typeof read(s, path.slice(0, -1)) === "object";
}
export function useControls() {
  const controls = useStore((s) => s.shot.controls), there = useStore((s) => (s.shot.controls?.rows ?? []).map((c) => Number(reaches(s, c))).join(""));
  return controls && there.includes("1") ? { ...controls, rows: controls.rows.filter((_, i) => there[i] === "1") } : null;
}

export const ControlRows = ({ rows }: { rows: Control[] }) => <div className="rows control-rows">{rows.map((c) => <Row key={`${c.path} ${c.kind}`} c={c} />)}</div>;

// Fifty steps or so from end to end, each a round number. With Shift there are ten in each.
const stepIn = (span: number) => { const rough = span / 40, ten = 10 ** Math.floor(Math.log10(rough)); return ten * ([5, 2].find((n) => rough / ten >= n) ?? 1); };
const CUT = 24, MOST = 120, WIDE = 41;   // letters that fit in any row, and in a text: as many as server/controls.mjs lets through; and from where on a label and its choices, three more for each, are a list

function Row({ c }: { c: Control }) {
  const path = pathOf(c), [first, name] = path, tip = c.label.length > CUT ? c.label : undefined;
  const filming = useStore((s) => { const waits = first === "page" ? s.waiting[s.shot.plate.dir] : undefined; return !!waits?.past && !!waits.values && name in waits.values; });
  const low = useStore((s) => (c.kind === "slider" ? rangeIn(s, c)[0] : 0)), high = useStore((s) => (c.kind === "slider" ? rangeIn(s, c)[1] : 0));
  const more = filming && <small className="filming-row" role="status">Recording</small>, about = { label: c.label, tip, path, more };
  if (c.kind === "colour") return <ColourRow {...about} />;
  if (c.kind === "switch") return <OnOff {...about} off={c.off} on={c.on} />;
  if (c.kind === "text") return <Words {...about} />;
  if (c.kind !== "slider") return <Options {...about} options={c.options} many={c.kind === "list"} />;
  const step = c.step ?? stepIn(high - low);
  return <SliderRow {...about} min={low} max={high} step={step} places={Math.max(0, -Math.floor(Math.log10(step) + 1e-9))} unit={c.unit} />;
}

function OnOff({ path, off, on, ...about }: { label: string; tip?: string; path: Path; more: React.ReactNode; off: string | number; on: string | number }) {
  const now = useStore((s) => String(read(s, path)) === String(on)), changed = useStore((s) => isChanged(s, path));
  return <SwitchRow {...about} on={now} changed={changed} set={(is) => edit(path, is ? on : off)} />;
}

function Words({ path, ...about }: { label: string; tip?: string; path: Path; more: React.ReactNode }) {
  const now = useStore((s) => read(s, path)) as string, changed = useStore((s) => isChanged(s, path));
  return <TextRow {...about} value={now} most={MOST} set={(words) => edit(path, words)} changed={changed} back={() => reset(path)} />;
}

function Options({ label, tip, path, more, options, many }: { label: string; tip?: string; path: Path; more: React.ReactNode; options: { label: string; value: string | number }[]; many: boolean }) {
  const now = useStore((s) => String(read(s, path))), changed = useStore((s) => isChanged(s, path));
  const about = { label, tip, more, changed, now: options.find((o) => String(o.value) === now)?.value ?? now, pick: (value: string | number) => edit(path, value) };
  if (many || options.reduce((n, o) => n + o.label.length + 3, label.length) > WIDE) return <ListRow {...about} options={options.map(({ label, value }) => [value, label])} />;
  return <ChoiceRow {...about} name={label} back={() => reset(path)} options={options.map(({ label, value }) => [value, label, label.length > CUT / 2 ? label : undefined])} />;
}
