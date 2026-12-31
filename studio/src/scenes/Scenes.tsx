// The scenes in the Scenes row. Each is a block as long as the scene, with its name; a press on it brings it on screen,
// because the playhead goes there. The only scene of a film can't be moved or deleted.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { giveBack } from "../focus";
import { ChevronIcon } from "../icons";
import { NameField } from "../NameField";
import { Popover } from "../Popover";
import { useStore } from "../store";
import type { Lane } from "../Timeline";
import { duplicate, move, remove, rename } from "./list";
import { Menu, MenuRow } from "../ui/MenuRow";
import "./scenes.css";

export const ROOM = 56;   // px: a block narrower than this has no room for a name, nor for its handles

export function Scenes({ lanes, length, width, naming, setNaming }: { lanes: Lane[]; length: number; width: number; naming: number | null; setNaming: (i: number | null) => void }) {
  const on = useStore((s) => s.scene);
  useEffect(() => { if (naming !== null) return () => { const by = document.querySelector<HTMLElement>(`.scene[data-id="${naming}"] .scene-options`); if (by) giveBack(by); }; }, [naming]);
  return (
    <div className="scenes" data-only={lanes.length < 2}>
      {lanes.map(({ id, name, from, to }, i) => { const narrow = (to - from) / length * width < ROOM; return (
        <div key={id} className="scene" data-id={id} data-scene={i} data-on={i === on} data-narrow={narrow} data-tip={narrow && naming !== id ? name : undefined} style={{ "--from": from / length, "--to": to / length } as CSSProperties}>
          <div className="scene-label">
            {naming === id ? <NameField label="Name of the scene" name={name} done={(typed) => { if (typed) rename(i, typed); setNaming(null); }} />
              : <><span className="scene-name" dir="auto" data-scene={i} onPointerEnter={({ currentTarget: el }) => { el.dataset.tip = el.scrollWidth > el.clientWidth ? name : "Double-click to rename"; }}>{name}</span><Options i={i} name={name} last={i === lanes.length - 1} rename={() => setNaming(id)} /></>}
          </div>
        </div>
      ); })}
    </div>
  );
}

function Options({ i, name, last, rename }: { i: number; name: string; last: boolean; rename: () => void }) {
  const [open, setOpen] = useState(false), button = useRef<HTMLButtonElement>(null);
  const does = (what: string, run: () => void, off = false) => <MenuRow key={what} tabIndex={0} disabled={off} onClick={() => { flushSync(() => setOpen(false)); run(); }}>{what}</MenuRow>;   // the keyboard is back where it was by then
  return (
    <>
      <button ref={button} className="scene-options" aria-expanded={open} aria-haspopup="dialog" aria-label={`Options for ${name}`} data-tip={open ? undefined : "Options"} onPointerDown={(e) => e.stopPropagation()} onClick={() => setOpen(!open)}><ChevronIcon /></button>
      {open && <Popover row={button} label={`Options for ${name}`} close={() => setOpen(false)}>
        <Menu className="scene-menu">{does("Rename", rename)}{does("Duplicate", () => duplicate(i))}{i > 0 && does("Move earlier", () => move(i, i - 1))}{!last && does("Move later", () => move(i, i + 1))}{does("Delete", () => remove(i), last && !i)}</Menu>
      </Popover>}
    </>
  );
}
