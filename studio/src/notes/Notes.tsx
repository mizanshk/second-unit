// Notes on the page: selecting in the picture, the box one writes in, the pins and the dots on the ruler.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Point } from "../../../engine/film.js";
import { scenesOf } from "../../../engine/scenes.js";
import { codeOf, outlineOf } from "../elements";
import { byTab, giveBack, isSave } from "../focus";
import { timecode } from "../format";
import { BubbleIcon, CheckIcon, CopyIcon, PencilIcon, PlusIcon, PointIcon, Spinner, TrashIcon } from "../icons";
import { Pointing } from "../Picking";
import { clamp } from "../set/space";
import { film } from "../stage";
import { lengthOf, momentNow, startNow, useStore } from "../store";
import { useView } from "../timeline/view";
import { Keycap } from "../Tooltip";
import { areaOf, asText, back, cantCopy, choose, clear, clears, close, keep, openNote, placeFor, placeOf, remove, send, sendAndCopy, thingOf, turn, typed, useNotes, type About, type Note } from "./noting";
import { Button } from "../ui/Button";
import { TextBox } from "../ui/TextBox";
import "./notes.css";

// ---------- in the bar under the picture ----------
export function NoteButton() {
  const { on } = useNotes();
  return <Button kind="icon" className="note-button" on={on} aria-pressed={on} onClick={() => turn(!on)} aria-label="Select an element to annotate" data-tip={on ? "Stop annotating" : "Annotate"} data-keys="N"><PointIcon /></Button>;
}
// What becomes of the notes, in front of the button: an agent that is listening gets them by itself. Else the person takes
// them to their agent's chat.
export function ForAgent() {
  const { list, listening } = useNotes(), here = useStore((s) => !s.away) && listening;
  return <><span className="for-agent" role="status">{here ? "Agent is listening" : ""}</span>{!here && list.some((n) => n.state === "waiting") && <CopyNotes />}</>;
}
function useCopy(list: Note[], shows: number) {
  const [copied, setCopied] = useState(false);
  return [copied, () => navigator.clipboard.writeText(asText(list)).then(() => { if (clears()) return clear(list.map((n) => n.id)); setCopied(true); setTimeout(() => setCopied(false), shows); }, () => cantCopy(list.length > 1))] as const;
}
function CopyNotes() {
  const { list } = useNotes(), all = list.filter((n) => n.state !== "done" && n.state !== "declined"), [copied, copy] = useCopy(all, 4000), several = all.length > 1;
  const says = copied ? `Now paste ${several ? "them" : "it"} in the chat` : several ? "Copy all annotations" : "Copy annotation";
  return <Button kind="plain" className="copy-notes" onClick={copy} aria-label={says}>{copied ? <CheckIcon /> : <CopyIcon />}<span>{says}</span></Button>;
}

// ---------- over the picture ----------
export function NoteLayer({ pointer }: { pointer: Point | null }) {
  const { on, open, list } = useNotes(), playing = useStore((s) => s.playing);
  if (playing) return null;
  const about = typeof open === "number" ? list.find((n) => n.id === open) : open, time = about && !about.things.length;   // a note on a time is about all of the picture
  return (
    <>
      {on && <Pointing className={time ? "noting whole" : "noting"} pointer={pointer} kept={about?.things ?? []} drawing={(b) => <span>{areaOf(b).words}</span>}
        click={(lit, _, e) => (lit ? choose(thingOf(lit), e.shiftKey) : close())} drew={(b, e) => choose(areaOf(b), e.shiftKey)} />}
      {on && !about && !list.length && <p className="hint" role="status"><span>Click anything to annotate it</span><Keycap>Esc</Keycap></p>}
      <Pins about={typeof open === "object" ? open : null} />
      {about && <NoteBox key={typeof open === "number" ? open : "new"} about={about} note={typeof open === "number" ? about as Note : null} />}
    </>
  );
}

const NEAR = 0.5, APART = 33, LEFT = 10, RIGHT = 22, UP = 28, DOWN = 4;   // s from its moment before a pin steps back; px between two pins, and from the tip of one to each edge of the picture
const tipAt = ([x, y]: Point, w: number, h: number): Point => [clamp(x, LEFT, w - RIGHT), clamp(y, UP, h - DOWN)];
const distance = (n: About, whole: Parameters<typeof placeOf>[1], t: number) => { const { at, until } = placeOf(n, whole); return Math.max(at - t, t - until, 0); };

// about: what a new note will be on. It has its pin already, with a plus.
function Pins({ about }: { about: About | null }) {
  const { list, open } = useNotes(), [w, h] = useStore((s) => s.view), now = useStore(momentNow), whole = useStore((s) => s.whole), t = useStore((s) => startNow(s) + s.time), dir = useStore((s) => s.shot.plate.dir);
  const placed: Point[] = [];
  const spotOf = (n: About): Point | null => {
    const thing = n.things[0], shape = thing && scenesOf(whole)[placeOf(n, whole).scene].plate.dir === dir ? outlineOf(thing) : [], xs = shape.map((p) => p[0]), ys = shape.map((p) => p[1]);
    if (!shape.length || Math.max(...xs) < 0 || Math.min(...xs) > w || Math.max(...ys) < 0 || Math.min(...ys) > h) return null;   // out of the picture
    const [x, y] = film!.project([thing.x + thing.w, thing.y], now) ?? shape[0], at = tipAt([x, y], w, h), first = at[0];
    while (placed.some((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) < APART - 1)) { at[0] -= APART; if (at[0] < LEFT) { at[0] = first; at[1] += APART; } }   // several on one thing stand in a row
    placed.push(at);
    return at;
  };
  const pins = list.map((n) => ({ n, at: spotOf(n) })), fresh = about && spotOf(about);
  return (
    <div className="overlay pins">
      {pins.map(({ n, at }) => at && (n.state === "done" ? <span key={n.id} className="pin" data-state="done" role="status" aria-label={`Annotation ${n.id} is done`} style={{ left: at[0], top: at[1] }}>{n.id}</span>
        : <button key={n.id} className="pin" data-state={n.state} data-open={open === n.id || undefined} data-away={(!asked(n) && distance(n, whole, t) > NEAR) || undefined} style={{ left: at[0], top: at[1] }} aria-label={`Annotation ${n.id}, ${SAYS[n.state]}: ${n.words}`} {...(open !== n.id && peek(n))} onPointerDown={(e) => e.stopPropagation()} onClick={() => openNote(n.id)}><Mark note={n} />{!asked(n) && <PencilIcon />}</button>))}
      {fresh && <span className="pin" data-state="new" aria-hidden="true" style={{ left: fresh[0], top: fresh[1] }}><PlusIcon /></span>}
    </div>
  );
}
const SAYS = { waiting: "waiting", seen: "seen", working: "in progress", declined: "declined", question: "has a question" };
const Mark = ({ note: { id, state } }: { note: Note }) => <span>{state === "declined" ? "!" : state === "working" ? <Spinner /> : state === "question" ? "?" : id}</span>;
const asked = ({ state }: Note) => state === "question" || state === "declined";   // the agent has said something, and what the person writes is the answer
const whenOf = (n: About) => (n.until === undefined ? `At ${timecode(n.at)}` : `${timecode(n.at)} to ${timecode(n.until)}`), listOf = (n: About) => n.things.map((t) => t.words).join(", ");
const nameOf = (n: About) => (n.things.length > 1 ? `${n.things.length} things: ${listOf(n)}` : n.things[0]?.words ?? whenOf(n));
const lastOf = (n: Note) => n.answers.findLast((a) => a.by === "agent")?.text;
const peek = (n: Note) => ({ "data-tip-of": nameOf(n), "data-tip": (asked(n) && lastOf(n)) || n.words });

// ---------- the box ----------
// At its pin, under what is selected or over it, so what stands in a row with it can still be clicked. Where there is room for neither
// it lies on the selection itself, and on a tall one it stays close to the pin. Under a picture smaller than itself it stands over
// what is below, as wide as anywhere.
const ends = (note: Note | null, answers: boolean) => (!note ? "Add" : answers ? "Answer" : "Save");
const GAP = 10, PIN = 34, EDGE = 8, LEAST = 150, CLOSE = 64;   // px; PIN over a pin; so much of a long one has to show; so far from the pin it may be
function NoteBox({ about, note }: { about: About; note: Note | null }) {
  const own = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null), id = placeFor(note?.id ?? about), { why } = about, [w, h] = useStore((s) => s.view), now = useStore(momentNow), shot = useStore((s) => s.shot);
  // Once something is written the box stays what it was, an answer or the note's own words, whatever the agent does meanwhile.
  const asking = !!note && asked(note), [draft, setDraft] = useState(() => { const text = typed(id, asking); return text ? { text, answers: asking } : null; });
  const answers = !!note && (draft?.answers ?? asking), was = note && !answers ? note.words : "", text = draft?.text ?? was, { things } = about, [copied, copy] = useCopy(note ? [note] : [], 1600), fresh = !note || !!draft, gone = copied && !fresh, copies = fresh ? `${ends(note, answers)} and copy` : gone ? "Copied" : "Copy annotation";
  useEffect(() => {
    const from = document.activeElement as HTMLElement;
    const { length } = field.current!.value;
    field.current!.focus({ preventScroll: true }); field.current!.setSelectionRange(length, length);
    return () => { if (byTab(from)) return from.focus({ preventScroll: true }); const by = document.querySelector<HTMLElement>(".note-button"); if (by) giveBack(by); };   // back to the pin or the dot that Tab had reached, else to the button
  }, [note ? id : about]);
  useEffect(() => { const el = own.current!, stay = (e: WheelEvent) => { e.stopPropagation(); if (e.ctrlKey) e.preventDefault(); }; el.addEventListener("wheel", stay, { passive: false }); return () => el.removeEventListener("wheel", stay); }, []);

  useLayoutEffect(() => {
    const el = own.current!, { style } = el, all = things.flatMap(outlineOf), side = (k: 0 | 1, most: number) => all.length ? [clamp(Math.min(...all.map((p) => p[k])), 0, most), clamp(Math.max(...all.map((p) => p[k])), 0, most)] : k ? [0, most] : [most / 2, most / 2];
    const small = h < LEAST + 2 * EDGE;
    style.maxHeight = ""; el.toggleAttribute("data-under", small);
    const thing = things[0], spot = thing && film!.project([thing.x + thing.w, thing.y], now), pin = spot && tipAt(spot, w, h), [left, right] = side(0, w), middle = pin ? pin[0] : (left + right) / 2, above = pin ? PIN : GAP, [top, lowest] = side(1, h), bottom = pin && things.length === 1 ? Math.min(lowest, pin[1] + CLOSE) : lowest, { offsetWidth: W, offsetHeight: H } = el, under = h - EDGE - bottom - GAP, over = top - above - EDGE, least = Math.min(H, LEAST);
    const at = under >= H ? "under" : over >= H ? "over" : Math.max(under, over) < least ? "on" : under > over ? "under" : "over", low = at === "over" ? h - top + above : clamp(h - bottom + GAP, EDGE, Math.max(EDGE, h - EDGE - H));
    if (small) {
      const { left, top } = el.offsetParent!.getBoundingClientRect();
      style.left = `${clamp(middle - W / 2, EDGE - left, innerWidth - EDGE - W - left)}px`; style.top = `${h + GAP}px`; style.bottom = "auto";
      style.maxHeight = `${innerHeight - EDGE - top - h - GAP}px`; style.transformOrigin = "50% 0";
      return;
    }
    style.left = `${clamp(middle - W / 2, EDGE, Math.max(EDGE, w - W - EDGE))}px`;
    style.top = at === "under" ? `${bottom + GAP}px` : "auto"; style.bottom = at === "under" ? "auto" : `${low}px`;
    style.maxHeight = `${at === "under" ? under : h - low - EDGE}px`; style.transformOrigin = at === "under" ? "50% 0" : "50% 100%";
  }, [things, note, now, shot, w, h]);

  const write = (text: string) => { setDraft(text === was ? null : { text, answers }); keep(id, text === was ? "" : text, answers); }, can = !!text.trim(), done = () => (text.trim() === was ? close() : send(text.trim(), answers));
  const keyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return e.stopPropagation();   // Enter and Escape are the input method's own there
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return back(); }
    const here = e.target === field.current, command = e.metaKey || e.ctrlKey;
    if (command && (!here || isSave(e))) return;
    e.stopPropagation();   // what is undone here is what was typed, and no letter is a shortcut
    if (here && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (can) done(); }
    if (!here && e.key.length === 1 && e.key !== " ") field.current!.focus();   // the letter is written there
  };
  const bare = (e: { target: EventTarget }) => !(e.target as Element).closest("textarea, button, .note-said");   // a press beside the words leaves the keyboard with them
  const code = things.length === 1 && codeOf(things[0]), asks = answers ? "Answer" : "What should change?";
  return (
    <div className="note-box float" ref={own} role="dialog" aria-label={note ? `Annotation ${note.id}` : "New annotation"} aria-describedby={why && "note-why"} onPointerDown={(e) => { e.stopPropagation(); if (bare(e)) field.current!.focus(); }} onMouseDown={(e) => { if (bare(e)) e.preventDefault(); }} onKeyDown={keyDown}>
      <header><b data-tip={things.length > 1 ? listOf(about).slice(0, 90) : undefined}>{nameOf(about)}</b>{code && <small>{code}</small>}<Button kind="icon" className="copy-note" disabled={!can} onClick={() => (fresh ? sendAndCopy(text.trim(), answers) : copy())} aria-label={copies} data-tip={copies}>{gone ? <CheckIcon /> : <CopyIcon />}</Button></header>
      {answers && <div className="note-said"><p>{note.words}</p>{lastOf(note) && <p data-by="agent">{lastOf(note)}</p>}</div>}
      {why && <div className="note-said"><p id="note-why">{why}</p></div>}
      <TextBox ref={field} value={text} asks={asks} onChange={(e) => write(e.target.value)} />
      <footer>
        {note && <Button kind="icon" className="delete-note" onClick={() => remove([note.id])} aria-label="Delete annotation" data-tip="Delete annotation"><TrashIcon /></Button>}
        <Button kind="plain" onClick={() => { keep(id, "", answers); close(); }}>Cancel</Button>
        <Button kind="filled" disabled={!can} onClick={done}>{ends(note, answers)}</Button>
      </footer>
    </div>
  );
}

// ---------- on the ruler ----------
// Those too close to be told apart are one dot, and each press on it opens the next.
export function NoteDots({ width }: { width: number }) {
  const { list, open, range } = useNotes(), live = useStore((s) => s.whole), whole = useView((v) => v.trimming?.whole) ?? live, length = lengthOf(whole), share = (t: number) => `${t / length * 100}%`;
  const all = list.filter((n) => n.state !== "done").map((n) => ({ n, ...placeOf(n, whole) })).sort((a, b) => a.at - b.at || a.n.id - b.n.id), dots: (typeof all)[] = [];
  for (const one of all) { const last = dots.at(-1); if (last && (one.at - last[0].at) / length * width < 16) last.push(one); else dots.push([one]); }
  const next = (dot: typeof all) => { const ids = dot.map(({ n }) => n).sort((a, b) => Number(b.state === "question") - Number(a.state === "question")).map((n) => n.id); openNote(ids[(ids.indexOf(open as number) + 1) % ids.length]); };   // what is asked comes first
  const drawn = range?.map((f) => f / whole.fps) ?? (typeof open === "object" && open?.until !== undefined ? [open.at, open.until] : null);
  return (
    <>
      {all.filter((d) => d.until > d.at).map((d) => <i key={d.n.id} className="note-stretch" style={{ left: share(d.at), width: share(d.until - d.at) }} />)}
      {drawn && <i className="note-stretch" data-drawn="" style={{ left: share(drawn[0]), width: share(drawn[1] - drawn[0]) }} />}
      {dots.map((dot) => {
        const states = dot.map((d) => d.n.state), state = (["question", "declined", "working", "seen", "waiting"] as const).find((s) => states.includes(s)) ?? "waiting";
        return <button key={dot[0].n.id} className="note-dot" data-state={state} data-open={dot.some(({ n }) => n.id === open) || undefined} style={{ left: share(dot[0].at) }} aria-label={dot.length > 1 ? `${dot.length} annotations at ${timecode(dot[0].at)}` : `Annotation ${dot[0].n.id}: ${dot[0].n.words}`} {...(dot.length > 1 ? { "data-tip": `${dot.length} annotations` } : peek(dot[0].n))} onPointerDown={(e) => e.stopPropagation()} onClick={() => next(dot)}><BubbleIcon /></button>;
      })}
    </>
  );
}
