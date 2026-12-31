// The menu behind the mark: the films of this folder, and what is about the studio itself, each in a window. Before there is
// a film it is behind the whole name.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { APPEARANCES, setAppearance, useAppearance } from "../appearance";
import mark from "../assets/mark.svg";
import { FolderIcon } from "../icons";
import { Command } from "../MissingFilm";
import { Modal } from "../Modal";
import { clears, setClears } from "../notes/noting";
import { Popover } from "../Popover";
import { KINDS } from "../RenderSheet";
import { change, chooseFolder, loadSettings, newer, useSettings } from "../settings";
import { failed } from "../store";
import { Shortcuts } from "./Shortcuts";
import { listFilms, ofFolder, Videos, type Film } from "./Videos";
import { useSubmenu } from "../ui/Beside";
import { Button } from "../ui/Button";
import { Choice } from "../ui/Choice";
import { Menu, MenuRow } from "../ui/MenuRow";
import { Setting, SettingSwitch } from "../ui/Setting";
import { TextBox } from "../ui/TextBox";
import "./start.css";

const WINDOWS = ["Settings", "Report a bug", "Ask for a feature"] as const;

export function MainMenu({ name }: { name?: ReactNode }) {   // name: before there is a film
  const [open, setOpen] = useState(false), [shown, setShown] = useState<(typeof WINDOWS)[number] | null>(null), [keys, setKeys] = useState(false), button = useRef<HTMLButtonElement>(null), close = () => { setShown(null); setKeys(false); }, [films, setFilms] = useState<Film[]>([]), videos = useSubmenu(), leave = () => { videos.close(); setOpen(false); };
  const listed = !!videos.open && films.length > 0, look = () => listFilms().then((all) => setFilms(ofFolder(all, location.pathname)));
  useEffect(() => { if (open && !name) look().catch(() => {}); }, [open]);
  useEffect(() => { if (videos.open && !films.length) look().catch(failed("videos", "Couldn’t list your videos.")); }, [videos.open]);   // it is only said to someone who wants them
  return (
    <>
      <Button kind="icon" size="round" ref={button} className="home" onClick={() => (open ? leave() : setOpen(true))} aria-expanded={open} aria-haspopup="dialog" aria-label="Second Unit menu" data-tip={open ? undefined : "Menu"}>{name ?? <img className="mark" src={mark} alt="" draggable={false} />}</Button>
      {open && <Popover row={button} label="Second Unit menu" close={leave} back={() => listed && videos.back()}>
        <Menu className="main-menu" onPointerMove={videos.onMenu}>
          {!name && <><MenuRow more ref={videos.row} tabIndex={0} aria-expanded={listed} {...videos.onRow}>Open video</MenuRow><hr /></>}
          {WINDOWS.map((title, i) => <MenuRow key={title} tabIndex={name && i === 0 ? 0 : undefined} onClick={() => { button.current!.focus({ preventScroll: true }); leave(); setShown(title); }}>{title}</MenuRow>)}
        </Menu>
        {listed && <Videos films={films} by={videos} done={leave} />}
      </Popover>}
      {shown && <Modal title={shown} close={close} next={shown === "Settings" ? { title: "Keyboard shortcuts", on: keys, back: () => setKeys(false), children: <Shortcuts /> } : undefined}>{shown === "Settings" ? <Settings showKeys={() => setKeys(true)} /> : <Mail about={shown} asks={shown === "Report a bug" ? "What went wrong?" : "What would you like it to do?"} />}</Modal>}
    </>
  );
}

function Settings({ showKeys }: { showKeys: () => void }) {
  const [on, setOn] = useState(clears), [asking, setAsking] = useState(false), look = useAppearance(), { quality, renders, version, installed } = useSettings(), gone = useRef<AbortController>(null), folder = useRef<HTMLButtonElement>(null);
  useEffect(() => { loadSettings(true); const c = gone.current = new AbortController(); return () => c.abort(); }, []);   // the folder window goes with this one
  const quiet = (what: string) => (e: Error) => { if (e.name !== "AbortError" && !gone.current!.signal.aborted) failed("settings", what)(e); };
  const choose = () => { if (asking) return; setAsking(true); chooseFolder(gone.current!.signal).catch(quiet("Couldn’t use that folder.")).finally(() => setAsking(false)); };
  return (
    <>
      <Setting label="Appearance"><Choice name="Appearance" options={APPEARANCES.map((a) => [a, a])} now={look} pick={setAppearance} /></Setting>
      <Setting label="Render quality"><Choice name="Render quality" options={KINDS.map((k) => [k.kind, k.name])} now={quality} pick={(quality) => change({ quality }).catch(quiet("Couldn’t change the quality."))} /></Setting>
      <Setting label="Renders folder"><div className="where">{renders && <Button kind="plain" onClick={() => { folder.current!.focus(); change({ renders: null }).catch(quiet("Couldn’t change the folder.")); }}>Reset</Button>}
        <Button kind="grey" ref={folder} aria-label={`Renders folder: ${renders ?? "each video’s folder"}. Choose another one`} data-tip={renders ?? undefined} aria-disabled={asking} onClick={choose}><FolderIcon /><span>{renders?.split("/").pop() ?? "Each video’s folder"}</span></Button></div></Setting>
      <SettingSwitch label="Clear annotations on copy/send" on={on} set={(on) => { setClears(on); setOn(on); }} />
      <Setting label="Keyboard shortcuts"><Button kind="grey" aria-label="Show keyboard shortcuts" onClick={showKeys}>Show</Button></Setting>
      <Version is={version} installed={installed} quiet={quiet} gone={gone} />
    </>
  );
}

// npm is only asked when the person asks. A package can't replace itself while it runs, so what does it is handed over.
function Version({ is, installed, quiet, gone }: { is: string; installed: boolean; quiet: (what: string) => (e: Error) => void; gone: RefObject<AbortController | null> }) {
  const [says, setSays] = useState("Check for updates"), [next, setNext] = useState<string | null>(null), row = useRef<HTMLDivElement>(null);
  const look = () => { if (says === "Checking…") return; setSays("Checking…"); newer(gone.current!.signal).then((v) => { setNext(v); setSays("Up to date"); }, (e) => { setSays("Check for updates"); quiet("Couldn’t check for updates.")(e); }); };
  useEffect(() => { if (next) row.current!.querySelector("button")!.focus(); }, [next]);
  return <Setting ref={row} quiet={!next} label={<span role="status">{next ? `Version ${next} is out` : `Version ${is}`}</span>}>{next ? <Command>npx second-unit@latest</Command> : installed && <Button kind="plain" className="look" aria-disabled={says === "Checking…"} onClick={look}>{says}</Button>}</Setting>;
}

// It is written here and sent from the person's own mail program. What was written stays, for where there is none.
function Mail({ about, asks }: { about: string; asks: string }) {
  const [text, setText] = useState(() => sessionStorage.getItem(about) ?? ""), write = (text: string) => { setText(text); sessionStorage.setItem(about, text); };
  return (
    <form className="mail" onSubmit={(e) => { e.preventDefault(); location.href = `mailto:secondunit@mizanshaikh.com?subject=${encodeURIComponent(`Second Unit: ${about}`)}&body=${encodeURIComponent(text.trim())}`; }}>
      <TextBox value={text} asks={asks} onChange={(e) => write(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && text.trim()) e.currentTarget.form!.requestSubmit(); }} />
      <footer><Button kind="filled" type="submit" disabled={!text.trim()}>Open in email</Button></footer>
    </form>
  );
}
