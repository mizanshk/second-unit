import { useEffect, useRef, useState } from "react";
import { TEXT } from "./focus";
import { fileSize, savedAt, seconds } from "./format";
import { CopyIcon, FolderIcon, ImageIcon, PlayIcon } from "./icons";
import { songTrouble } from "./music/MusicPanel";
import { change, useSettings } from "./settings";
import { Sheet } from "./Sheet";
import { cancelRender, copyPath, failed, frameOf, loadRendered, momentNow, play, reveal, startRender, takeNow, useStore, type Kind, type Render, type State } from "./store";
import { Beside, useSubmenu, type Submenu } from "./ui/Beside";
import { MenuRow } from "./ui/MenuRow";
import { Choice } from "./ui/Choice";
import { Button } from "./ui/Button";
import { Item, Still } from "./ui/Item";
import { Setting, SettingSwitch } from "./ui/Setting";

// short: the shorter side of the picture, as server/render.mjs makes it.
export const KINDS: { kind: Kind; name: string; short: number }[] = [
  { kind: "low", name: "Low", short: 540 },
  { kind: "medium", name: "Medium", short: 1080 },
  { kind: "high", name: "High", short: 2160 },
];
const amount = ({ done, total }: Render) => (done ? `${done} / ${total}` : "Starting");
const Grow = ({ done, total }: Render) => <span className="grow"><i style={{ transform: `translateX(${(done / total - 1) * 100}%)` }} /></span>;

export function RenderPill() {
  const render = useStore((s) => s.render);
  return (
    <Sheet label="Render" tip={render ? "Show render" : "Render"} shortcut="R" bright={!render} pill={render ? <><Grow {...render} /><span className="count">{Math.floor(render.done / (render.total || 1) * 100)}%</span></> : "Render"}>
      <Settings render={render} />
    </Sheet>
  );
}

function Settings({ render }: { render: Render | null }) {
  const { quality, tag } = useSettings(), [picked, setKind] = useState<Kind | null>(null), kind = picked ?? quality, [whole, setWhole] = useState(true), [scored, setScored] = useState(true), [asked, setAsked] = useState(false), files = useSubmenu(), form = useRef<HTMLFormElement>(null);
  const frame = useStore((s) => frameOf(s.whole, momentNow(s))), [w, h] = useStore((s) => s.shot.size), song = useStore((s) => !!s.shot.music), trouble = useStore(songTrouble);
  const take = useStore((s) => takeNow(s).name), { short } = KINDS.find((k) => k.kind === (render?.kind ?? kind))!;
  const done = useStore((s) => s.finished?.file), rendered = useStore((s) => s.rendered), older = rendered.filter((f) => f.file !== done);
  useEffect(() => { for (const f of older) new Image().src = pictureOf(f); }, [rendered]);   // so that they are there when the list opens
  useEffect(() => { loadRendered(); }, []);
  useEffect(() => {   // the button that had the keyboard goes as a render starts or ends. Then the panel has it, or the next button. From anywhere else it isn't taken
    const sheet = form.current!.closest<HTMLElement>(".sheet")!, on = document.activeElement;
    if (on === document.body || on === sheet) (sheet.querySelector<HTMLElement>(".go .filled") ?? sheet).focus({ preventScroll: true });
  }, [!!render]);
  const listed = !!files.open && !!older.length;
  useEffect(() => {   // Escape closes the list first, wherever the keyboard is by then
    if (!listed) return;
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.isComposing && !(e.target as Element).matches(TEXT)) { e.preventDefault(); e.stopPropagation(); files.back(); } };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [listed]);
  const side = (v: number) => 2 * Math.round(v * short / Math.min(w, h) / 2);
  const go = async () => { if (render || asked) return; setAsked(true); await startRender(kind, whole ? null : frame, scored && !trouble, tag); setAsked(false); };
  return (
    <>
    <form ref={form} onSubmit={(e) => { e.preventDefault(); go(); }} onPointerMove={files.onMenu}>
      <div className="asked">
        <Choice name="What to render" options={[[true, "Entire video"], [false, "This frame"]]} now={whole} pick={setWhole} inert={!!render} />
        <Setting label="Quality"><Choice name="Quality" options={KINDS.map((k) => [k.kind, k.name])} now={render?.kind ?? kind} pick={setKind} inert={!!render} /></Setting>
        <Setting label="Size"><span>{side(w)} × {side(h)}</span></Setting>
        {song && (trouble ? <Setting label="Score" data-off={!whole}><span>{trouble}</span></Setting>
          : <SettingSwitch label="Score" on={scored && whole} set={setScored} inert={!whole || !!render} data-off={!whole} />)}
        <SettingSwitch label="Made with Second Unit" data-tip="Adds a small tag in the corner for the last 1.5 seconds" on={tag && whole} set={(tag) => change({ tag }).catch(failed("render", "Couldn’t save the setting."))} inert={!whole || !!render} data-off={!whole} />
      </div>
      <div className="go">
        {render ? (
          <>
            <div className="bar" role="progressbar" aria-label="Render" aria-valuemin={0} aria-valuemax={render.total} aria-valuenow={render.done}>
              <Grow {...render} /><span className="now">{amount(render)}</span>{render.done === render.total && <span className="left">Finishing</span>}
            </div>
            <Button kind="grey" size="large" onClick={cancelRender}>Cancel</Button>
          </>
        ) : <Button kind="filled" size="large" type="submit"><span>Render {whole ? take : "this frame"}</span></Button>}
      </div>
      {!render && <Finished />}
      {!!older.length && <MenuRow more ref={files.row} aria-expanded={listed} {...files.onRow}>Recent files</MenuRow>}
    </form>
    {listed && <Recent files={older} by={files} />}
    </>
  );
}

function Finished() {
  const done = useStore((s) => s.finished);
  if (!done) return null;
  return (
    <section className="group finished" role="status">
      <h2>Ready</h2>
      <p><b>{done.file}</b><span>{done.width} × {done.height}{done.seconds !== null && ` · ${seconds(done.seconds)}`} · {fileSize(done.bytes)}</span></p>
      <div>
        <Button kind="grey" onClick={() => play(done.file)}>Play</Button>
        <Button kind="grey" onClick={() => reveal(done.file)}>Show in Finder</Button>
        <Button kind="grey" onClick={() => copyPath(done.path)}>Copy path</Button>
      </div>
    </section>
  );
}

const pictureOf = ({ file, at }: Pick<State["rendered"][number], "file" | "at">) => `api/renders/picture?${new URLSearchParams({ file, at })}`;
const Recent = ({ files, by }: { files: State["rendered"]; by: Submenu }) => (
  <Beside by={by} label="Recent files">{files.map(({ file, path, at, bytes }) => (
    <Item key={file} name={file} says={`${savedAt(at)} · ${fileSize(bytes)}`} picture={<Still src={pictureOf({ file, at })}>{file.endsWith(".png") ? <ImageIcon /> : <PlayIcon />}</Still>} aria-label={`${file.endsWith(".png") ? "Open" : "Play"} ${file}`} onClick={() => play(file)}>
      <Button kind="icon" aria-label={`Copy the path of ${file}`} data-tip="Copy path" onClick={() => copyPath(path)}><CopyIcon /></Button>
      <Button kind="icon" aria-label={`Show ${file} in Finder`} data-tip="Show in Finder" onClick={() => reveal(file)}><FolderIcon /></Button>
    </Item>
  ))}</Beside>
);
