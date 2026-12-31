// The whole design system on one page, from the studio's own styles and parts. The words come from DESIGN.md, and every number
// shown is read from what is drawn.
import { useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import design from "../../../DESIGN.md?raw";
import "../styles.css"; import "../takes.css"; import "../start/start.css"; import "../scenes/scenes.css"; import "../background/background.css"; import "../ease/ease.css"; import "../colour/colour.css"; import "../notes/notes.css"; import "./system.css";
import capped from "../assets/props/capped-dark.webp"; import plug from "../assets/props/plug.webp";
import { Picker } from "../colour/Picker";
import * as icons from "../icons";
import { Nothing, Say } from "../Nothing";
import { Reel } from "../Reel";
import { AddButton } from "../ui/AddButton";
import { Button } from "../ui/Button";
import { Choice, ChoiceRow } from "../ui/Choice";
import { Item, Still } from "../ui/Item";
import { ListRow } from "../ui/ListRow";
import { Menu, MenuRow } from "../ui/MenuRow";
import { OpenRow } from "../ui/OpenRow";
import { PointRow } from "../ui/PointRow";
import { Section } from "../ui/Section";
import { Setting, SettingSwitch } from "../ui/Setting";
import { SwitchRow } from "../ui/Switch";
import { TextBox } from "../ui/TextBox";
import { TextRow } from "../ui/TextRow";

// One list of DESIGN.md, under its heading: "- **Name** `code`: what it is for. Not for: what it isn't for."
const part = (heading: string) => design.split(/^(?=##+ )/m).find((p) => p.startsWith(`${heading}\n`))!;
const list = (heading: string) => [...part(heading).matchAll(/^- (?:\*\*(.+?)\*\* )?`(.+?)`: (.+?)(?: Not for: (.+))?$/gm)].map(([, name = "", code, use, not]) => ({ name, code, use: use.replaceAll("`", ""), not }));
const Rules = ({ of }: { of: string }) => <ol>{[...part(of).matchAll(/^(?:\d+\.|-) \*\*(.+?)\*\* (.+)$/gm)].map(([, rule, here]) => <li key={rule}>{rule}<small>{here}</small></li>)}</ol>;
const Listed = ({ of, live }: { of: string; live: Record<string, ReactNode> }) => <div className="wide"><table><tbody>{list(of).map(({ name, use }) => <tr key={name}><td>{name}<small>{use}</small></td><td>{live[name]}</td></tr>)}</tbody></table></div>;

// What the browser says about the thing inside.
function Read({ children, say, of = "*" }: { children: ReactNode; say: (c: CSSStyleDeclaration, b: DOMRect) => string; of?: string }) {
  const el = useRef<HTMLSpanElement>(null), [text, setText] = useState("");
  useLayoutEffect(() => { const e = el.current!.querySelector(of)!; setText(say(getComputedStyle(e), e.getBoundingClientRect())); }, []);
  return <span className="line" ref={el}>{children}<small>{text}</small></span>;
}
const each = (el: Element) => [...new Set([...el.querySelectorAll("button")].map((b) => `${Math.round(b.getBoundingClientRect().width)} × ${Math.round(b.getBoundingClientRect().height)}`))].join(", ");
function Sizes({ children }: { children: ReactNode }) {
  const el = useRef<HTMLSpanElement>(null), [text, setText] = useState("");
  useLayoutEffect(() => setText(each(el.current!)), []);
  return <span className="line" ref={el}>{children}<small>{text}</small></span>;
}
const size = (_: CSSStyleDeclaration, b: DOMRect) => `${Math.round(b.height)} px high`;

const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
const light = (stack: string[]) => { for (const c of stack) { paint.fillStyle = c; paint.fillRect(0, 0, 1, 1); } const [r, g, b] = [...paint.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ON: [string, string[]][] = [["window", ["--bg"]], ["panel", ["--bg", "--panel"]], ["row", ["--bg", "--panel", "--row"]], ["row, filled part", ["--bg", "--panel", "--row", "--on"]]];
const TEXT: [string, string][] = [["--text", "Values and names"], ["--text-2", "Labels and icons"], ["--text-3", "Headings and times"], ["--text-key", "Units and keys"], ["--text-off", "Disabled"]];
function Contrast() {
  const s = getComputedStyle(document.documentElement), v = (n: string) => s.getPropertyValue(n);
  return (
    <div className="cells">{ON.map(([name, stack]) => { const back = light(stack.map(v)); return (
      <div key={name} className="cell" style={{ background: stack.slice().reverse().map((n) => `linear-gradient(${v(n)}, ${v(n)})`).join(","), borderRadius: "var(--of-row)" }}>
        <small>On the {name}</small>
        {TEXT.map(([t, job]) => { const front = light([...stack, t].map(v)), ratio = (Math.max(back, front) + 0.05) / (Math.min(back, front) + 0.05); return <span key={t} className="line" style={{ color: v(t) }}>{job}<small style={{ color: "inherit" }}>{(Math.floor(ratio * 10) / 10).toFixed(1)}{ratio < 4.5 ? " low" : ""}</small></span>; })}
      </div>); })}
    </div>
  );
}

const pill = { width: 56, borderRadius: "var(--of-pill)" };
const LOOKS: [string, (color: string, code: string) => ReactNode][] = [
  ["### Text and icons", (color, code) => code === "on-solid" ? <span className="shape" style={{ ...pill, width: "auto", display: "inline-block", padding: "4px 10px", background: "var(--solid)", color }}>Page corners</span> : <span style={{ color }}>Page corners</span>],
  ["### Fills", (background) => <span className="shape" style={{ ...pill, background, boxShadow: "var(--edge)" }} />],
  ["### Edges and shadows", (boxShadow) => <span className="shape" style={{ ...pill, background: "none", boxShadow }} />],
  ["### On a picture", (background) => <span className="on-a-picture" style={{ display: "inline-block", padding: 8 }}><span className="shape" style={{ ...pill, display: "block", width: 40, height: 16, background }} /></span>],
];
const Names = () => (
  <div className="wide"><table className="broad"><thead><tr><th style={{ width: "16%" }}>Name in the code</th><th style={{ width: "16%" }}>Looks like</th><th style={{ width: "38%" }}>Use it for</th><th>Not for</th></tr></thead><tbody>
    {LOOKS.flatMap(([of, look]) => list(of).map(({ code, use, not }) => <tr key={code}><td>{code}</td><td>{look(`var(--${code})`, code)}</td><td>{use}</td><td>{not}</td></tr>))}
  </tbody></table></div>
);

function Loupe() {
  const at = (n: number) => 6 + n * 5.5;   // the drawing's own scale: 5.5 times, 6 px from its corner
  return (
    <div className="loupe" inert>
      <div className="panel"><SwitchRow label="Badge" on set={() => {}} /></div>
      <svg><path d={`M${at(0)} ${at(26)}H${at(10)}M${at(26)} ${at(0)}V${at(10)}`} /></svg>
    </div>
  );
}

function Pick({ of, label, row }: { of: string[]; label: string; row?: boolean }) {
  const [on, setOn] = useState(of[0]), all = { name: label, options: of.map((t): [string, string] => [t, t]), now: on, pick: setOn };
  return row ? <ChoiceRow label={label} {...all} /> : <Choice {...all} />;
}

const { CopyIcon, CrossIcon, FolderIcon, PlayIcon, PointIcon, SplitIcon, UndoIcon } = icons;
const BUTTONS: Record<string, ReactNode> = {
  Filled: <><Read say={size}><Button kind="filled">Render</Button></Read><Read say={size}><Button kind="filled" size="large">Render Take 2</Button></Read><Read say={() => "disabled"}><Button kind="filled" disabled>Add</Button></Read></>,
  Grey: <><Read say={size}><Button kind="grey">Show</Button></Read><Read say={size}><Button kind="grey" size="large">Compare</Button></Read></>,
  Plain: <Read say={size}><Button kind="plain"><CopyIcon /><span>Copy all annotations</span></Button></Read>,
  Icon: <><Sizes><Button kind="icon" aria-label="Undo"><UndoIcon /></Button><Button kind="icon" aria-label="Split"><SplitIcon /></Button><Button kind="icon" size="round" aria-label="Close"><CrossIcon /></Button></Sizes><Read say={() => "switched on"}><Button kind="icon" on aria-label="Annotate"><PointIcon /></Button></Read></>,
  Choice: <Pick label="View" of={["Camera", "3D"]} />,
  Add: <span className="line"><AddButton label="Add an image" tip="Add image" style={{ width: 52 }} /></span>,
};

// The one drawing on this page: a real slider moves the camera of a film.
const still = (label: string, value: ReactNode, fill = 0) => <div className="row slider-row">{!!fill && <span className="fill"><i style={{ transform: `translateX(${fill - 100}%)` }} /></span>}<span className="label" style={{ paddingInlineStart: 14 }}>{label}</span><span className="value" style={{ marginInline: "auto 14px" }}>{value}</span></div>;
function OnOff() { const [on, set] = useState(true); return <SwitchRow label="Badge" on={on} set={set} />; }
function Colour() { const [now, set] = useState("#2a6f97"); return <OpenRow label="Inner colour" value={now} swatch={now}><Picker label="Inner colour" value={now} before="#2a6f97" use={set} back={() => set("#2a6f97")} /></OpenRow>; }
function List() { const [now, set] = useState("Serif"); return <ListRow label="Typeface" options={["Sans", "Serif", "Rounded", "Slab", "Mono", "Handwritten"].map((t) => [t, t])} now={now} pick={set} />; }
function Words() { const [now, set] = useState("Ship faster"); return <TextRow label="Headline" value={now} most={120} set={set} />; }
const Shadow = () => <OpenRow label="Shadow" value="0.55"><div className="rows">{still("Opacity", "0.55", 55)}{still("Softness", <>40<i> px</i></>, 33)}{still("Offset", <>18<i> px</i></>, 30)}</div></OpenRow>;
const Focus = () => <PointRow label="Focus" value="Total balance" tip="Choose what to focus on" shortcut="F" of="focus" />;
const CONTROLS: Record<string, ReactNode> = {
  "A number": still("Orbit", <>−22.0<i>°</i></>, 32),
  "One of two to four options": <Pick row label="Easing" of={["Linear", "Smooth", "Ease", "Custom"]} />,
  "One of five or more options": <List />,
  "On or off": <OnOff />,
  Text: <Words />,
  "A colour": <Colour />,
  "A point on the page": <Focus />,
  "Several values that belong together": <Shadow />,
};

// How far the words and the pictures in something that opens are from its left edge.
function Opens({ name, children }: { name: string; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null), [text, setText] = useState("");
  useLayoutEffect(() => {
    const box = el.current!.firstElementChild!, { left } = box.getBoundingClientRect(), from = (x: number) => `${Math.round(x - left)} px`, picture = box.querySelector(".still"), field = box.querySelector("textarea"), words = document.createRange();
    words.selectNodeContents(box.querySelector(".menu-row, .setting > span, .still + span") ?? box);
    setText(picture ? `pictures at ${from(picture.getBoundingClientRect().left)}` : `text at ${from(field ? field.getBoundingClientRect().left + parseFloat(getComputedStyle(field).paddingLeft) : words.getBoundingClientRect().left)}`);
  }, []);
  return <div className="opens" ref={el}><div className="float">{children}</div><small>{name}, {text}</small></div>;
}
function Lines() { const [on, set] = useState(true); return <><Setting label="Quality"><Pick label="Quality" of={["Low", "Medium", "High"]} /></Setting><Setting label="Size"><span>1920 × 1080</span></Setting><SettingSwitch label="Score" on={on} set={set} /></>; }

const TIMES: [string, string, string][] = [["80ms", "Hover", "ease-out"], ["160ms", "Appear, press", "var(--ease)"], ["200ms", "Slide, close", "cubic-bezier(0.4, 0, 0.1, 1)"], ["280ms", "Windows, sections", "var(--ease)"]];
function Time({ time, name, ease }: { time: string; name: string; ease: string }) {
  const [there, setThere] = useState(false);
  return <button className="cell panel" style={{ textAlign: "start" }} onClick={() => setThere(!there)}><span className="line">{name}<small>{time}</small></span><span className="run-of"><i style={{ transform: there ? "translateX(calc(100cqw - 28px))" : "none", transition: `transform ${time} ${ease}` }} /></span></button>;
}

const word = (n: string) => n.replace("Icon", "").replace(/([a-z])([A-Z])/g, "$1 $2");
const Sign = ({ name }: { name: string }) => { const I = icons[name as keyof typeof icons] as ComponentType<{ on: boolean }>; return <I on />; };

const ORDER: [string, string][] = [["The keyframe you’re on", "Keyframe"], ["Controls your agent added", "Only in this video"], ["The scene you’re in", "Page, Light"], ["The entire video", "Lens, Background, Effects"], ["The cursor and what is heard", "Cursor, Score"]];
const HEIGHTS: Record<string, number> = { "of-panel": 56, "of-row": 32, "of-field": 24, "of-label": 16, "of-pill": 24 }, CORNERS = list("## Corners and spacing").filter(({ code }) => code in HEIGHTS);
const WORDS = [["20px", 500, "This video isn’t here"], ["13px", 450, "Page corners, 20 px, 00:04.25"], ["var(--small)", 450, "Drag to move, Option-drag to orbit, pinch to zoom"], ["var(--small)", 500, "Render"]] as const;

function Page() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme!), dress = (t: string) => { document.documentElement.dataset.theme = t; setTheme(t); };   // here only: the studio keeps its own
  return (
    <div className="system inspector"><div className="all">
      <header className="top"><h1>Second Unit design system</h1><Choice name="Look" options={[["dark", "Dark"], ["light", "Light"]]} now={theme} pick={dress} /></header>
      <section><h2>The rules</h2><Rules of="## Rules" /></section>
      {["Copy", "Layout", "Interaction"].map((name) => <section key={name}><h2>{name}</h2><Rules of={`## ${name}`} /></section>)}

      <section><h2>Corners and spacing</h2>
        <p>Buttons are pills. Panels, rows and pictures are rectangles with rounded corners. Every panel has 10 px of space inside its edge.</p>
        <Loupe />
        <div className="cells" style={{ "--least": "160px" } as CSSProperties}>{CORNERS.map(({ name, code: of }) => <div key={of} className="cell panel"><Read say={(c) => parseFloat(c.borderRadius) > 100 ? "pill" : `${parseFloat(c.borderRadius)} px`}><span style={{ display: "block", width: 72, height: HEIGHTS[of], borderRadius: `var(--${of})`, background: "var(--press)" }} /></Read><small>{name}</small></div>)}</div>
      </section>

      <section><h2>Buttons</h2>
        <Listed of="## Buttons" live={Object.fromEntries(Object.entries(BUTTONS).map(([name, now]) => [name, <div className="line">{now}</div>]))} />
      </section>

      <section><h2>Which control to use</h2>
        <Listed of="## Controls" live={Object.fromEntries(Object.entries(CONTROLS).map(([name, now]) => [name, <div className="rows">{now}</div>]))} />
      </section>

      <section><h2>Menus, windows and boxes</h2>
        <p>They all have the same space inside. Buttons and rows are 10 px from the edge, pictures are 14 px from it, and text is 24 px from it. The numbers below are measured on this page.</p>
        <div className="cells" style={{ "--least": "400px", gap: 24 } as CSSProperties}>
          <Opens name="A menu"><Menu><MenuRow more>Open video</MenuRow><MenuRow>Settings</MenuRow><MenuRow>Report a bug</MenuRow><MenuRow disabled>Delete</MenuRow></Menu></Opens>
          <Opens name="A list of takes, videos or files"><ul className="items">
            <Item name="Take 8" says="Today, 4:24 PM" picture={<Still src={capped} />} on><Button kind="icon" aria-label="Favourite"><icons.StarIcon on /></Button></Item>
            <Item name="Take 7, with a name too long for its line" says="Today, 3:58 PM" picture={<Still src={plug} />} on={false}><Button kind="icon" aria-label="Favourite"><icons.StarIcon on={false} /></Button></Item>
            <Item name="Take 6" says="Can’t open take" picture={<Still><icons.NoImageIcon /></Still>} aria-disabled />
            <Item name="take-8-1080p.mp4" says="Today, 4:26 PM · 18 MB" picture={<Still><PlayIcon /></Still>}><Button kind="icon" aria-label="Copy path"><CopyIcon /></Button><Button kind="icon" aria-label="Show in Finder"><FolderIcon /></Button></Item>
          </ul></Opens>
          <Opens name="Settings"><Lines /></Opens>
          <Opens name="A text box"><TextBox asks="What should change?" /><div className="line" style={{ justifyContent: "flex-end", gap: 4, marginTop: 8 }}><Button kind="plain">Cancel</Button><Button kind="filled">Add</Button></div></Opens>
        </div>
      </section>

      <section><h2>When there’s nothing to show</h2>
        <p>The page shows a picture, says what happened, and tells you what to do next.</p>
        <Nothing prop={<Reel />} title="This video isn’t here"><p>It may have been renamed or deleted.</p><Say words="Make a video of this project with Second Unit" /></Nothing>
      </section>

      <section><h2>Icons</h2>
        <div className="cell panel"><div className="icons">{Object.keys(icons).filter((n) => /Icon$/.test(n)).map((n) => <span key={n}><Sign name={n} /><small>{word(n)}</small></span>)}</div></div>
      </section>

      <section><h2>Text</h2><p>The font is Switzer. If it can’t load, you see Geist.</p>
        <div className="cell panel">{WORDS.map(([s, w, t]) => <Read key={t} say={(c) => `${parseFloat(c.fontSize)} px, ${c.fontWeight}`}><span style={{ fontSize: s, fontWeight: w }}>{t}</span></Read>)}</div>
      </section>

      <section key={theme}><h2>Colours</h2><p>The number is how well the text stands out from what’s behind it. It has to be at least 4.5, except on something that’s disabled.</p><Contrast /><Names /></section>

      <section><h2>Motion</h2><Rules of="## Motion" /><p>Click one to see it. If you use the keyboard, things change without moving.</p>
        <div className="cells" style={{ "--least": "200px" } as CSSProperties}>{TIMES.map(([time, name, ease]) => <Time key={time} {...{ time, name, ease }} />)}</div>
      </section>

      <section><h2>Order of the side panel</h2>
        <div className="cell panel"><ol>{ORDER.map(([n, of]) => <li key={n}>{n} <small>{of}</small></li>)}</ol></div>
      </section>

      <section><h2>All together</h2>
        <div className="nest"><div className="panel">
          <Section title="Light"><div className="rows">{still("Size", <>360<i> px</i></>, 45)}<Pick row label="Position" of={["Follow focus", "Fixed"]} /><Focus /></div></Section>
          <Section title="Card"><div className="rows"><Words /><List /><Colour /><OnOff /></div></Section>
          <div className="go"><Button kind="filled" size="large">Render Take 2</Button></div>
        </div></div>
      </section>
    </div></div>
  );
}
createRoot(document.getElementById("root")!).render(<><Page /><div className="app" /></>);   // app: where what opens is put
