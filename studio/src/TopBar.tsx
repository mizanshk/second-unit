import { useEffect, useRef, useState } from "react";
import { NameField } from "./NameField";
import { RenderPill } from "./RenderSheet";
import { TakeName } from "./Takes";
import { RedoIcon, Ring, SidePanelIcon, UndoIcon } from "./icons";
import { MainMenu } from "./start/MainMenu";
import { isEdited, redo, renameFilm, save, set, undo, useStore } from "./store";
import { Button } from "./ui/Button";

// The page's own movement is on its way. Nothing waits for it.
function Filming() {
  const filming = useStore((s) => s.filming);
  if (!filming) return null;
  return <span className="filming" role="status" aria-label="Recording the page’s animations" data-tip="You can keep working"><Ring value={filming.done / filming.total} /><span>Recording the page’s animations</span></span>;
}

function FilmName({ film }: { film: string }) {
  const [naming, setNaming] = useState(false), byKey = useRef(false);   // the keyboard comes back to where it was
  useEffect(() => { document.title = `${film} · Second Unit`; }, [film]);
  return (
    <h1 className="film-title">
      {naming ? <NameField label="Name of the video" name={film} done={(name) => { if (name) renameFilm(name); setNaming(false); }} />
        : <Button kind="plain" size="title" bright autoFocus={byKey.current} data-tip="Rename" onClick={(e) => { byKey.current = !e.detail; setNaming(true); }}><span>{film}</span></Button>}
    </h1>
  );
}

function SidePanelButton() {
  const shown = useStore((s) => s.side);
  return <Button kind="icon" className="side-button" aria-label="Side panel" aria-pressed={shown} data-tip={shown ? "Hide panel" : "Show panel"} onClick={() => set({ side: !shown })}><SidePanelIcon /></Button>;
}

export function TopBar() {
  const film = useStore((s) => s.data?.film);
  const open = useStore((s) => s.status === "ready");
  const edited = useStore((s) => s.status === "ready" && isEdited(s));
  const saving = useStore((s) => s.saving);
  const canUndo = useStore((s) => s.past.length > 0), canRedo = useStore((s) => s.future.length > 0);
  return (
    <header className="topbar">
      <MainMenu />
      {film && <FilmName film={film} />}
      {open && <TakeName />}
      <Filming />
      {open && (
        <div className="topbar-end">
          {/* Both states share one cell at the open end of the bar, so nothing moves when they trade places. */}
          <div className="save-area" data-edited={edited}>
            <span className="saved" aria-hidden={edited}>Saved</span>
            <span className="unsaved" inert={!edited}>
              <b className="dot" /><span>Edited</span>
              <Button kind="plain" bright onClick={() => save()} disabled={saving} data-tip="Save take" data-keys="⌘S">Save</Button>
            </span>
          </div>
          <div className="history">
            <Button kind="icon" onClick={undo} disabled={!canUndo} aria-label="Undo" data-tip="Undo" data-keys="⌘Z"><UndoIcon /></Button>
            <Button kind="icon" onClick={redo} disabled={!canRedo} aria-label="Redo" data-tip="Redo" data-keys="⇧⌘Z"><RedoIcon /></Button>
          </div>
          <RenderPill />
          <SidePanelButton />
        </div>
      )}
    </header>
  );
}
