// The name of the open take, beside the film's. Behind it lie all the takes, and the ways to a new one and to comparing them.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { keyOf } from "./focus";
import { savedAt } from "./format";
import { ChevronIcon, CompareIcon, NoImageIcon, PencilIcon, PlusIcon, StarIcon, TrashIcon } from "./icons";
import { NameField } from "./NameField";
import { Popover } from "./Popover";
import { thumbnail } from "./stage";
import { besideTake, changeTake, closePanel, deleteTake, FILES, getState, newTake, openCompare, openPanel, openTake, takeNow, useStore, type Take } from "./store";
import { Keycap } from "./Tooltip";
import { Button } from "./ui/Button";
import { Item, Still } from "./ui/Item";
import { linesOf, walk } from "./ui/MenuRow";
import "./takes.css";

export const pictureOf = (take: Take) => `${FILES}takes/${take.n}.jpg?${Date.parse(take.savedAt)}`;
const close = () => { if (getState().panel === "takes") closePanel(); };

export function TakeName() {
  const name = useStore((s) => takeNow(s).name), open = useStore((s) => s.panel === "takes"), button = useRef<HTMLButtonElement>(null);
  const [naming, setNaming] = useState<number | null>(null);
  useEffect(() => setNaming(null), [open]);
  return (
    <div className="take-now">
      <span aria-hidden="true">/</span>
      <Button kind="plain" size="title" bright ref={button} aria-expanded={open} aria-haspopup="dialog" data-tip={open ? undefined : "Takes"} data-keys="T" onClick={() => openPanel("takes")}><span>{name}</span><ChevronIcon /></Button>
      {open && <Popover row={button} label="Takes" close={close} back={() => { setNaming(null); return naming !== null; }}><TakeMenu naming={naming} setNaming={setNaming} /></Popover>}
    </div>
  );
}

type Naming = { naming: number | null; setNaming: (n: number | null) => void };
function TakeMenu({ naming, setNaming }: Naming) {
  const takes = useStore((s) => s.takes), open = useStore((s) => s.take), menu = useRef<HTMLDivElement>(null), on = useRef({ n: open, row: 0 });   // on: the take that has the keyboard, and its row for when that take is gone
  useLayoutEffect(() => {
    const row = takes.findIndex((t) => t.n === on.current.n);
    if (row >= 0) on.current.row = row;
    if (naming === null && !menu.current!.contains(document.activeElement)) linesOf(menu.current!)[Math.min(on.current.row, takes.length - 1)].focus({ preventScroll: true });   // one that comes from an agent takes it from nobody
  }, [takes.map((t) => t.n).join(), naming]);
  useLayoutEffect(() => { menu.current!.querySelector("[data-on='true']")?.scrollIntoView({ block: "nearest" }); }, []);
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    const take = takes[walk(e)], act = (f: () => void) => { e.preventDefault(); e.stopPropagation(); if (!e.repeat) f(); };
    if (!take || e.metaKey || e.ctrlKey || e.altKey) return;
    if (keyOf(e) === "s" && take.shot) act(() => { changeTake(take, { circled: !take.circled }); });
    if (e.key === "Backspace" || e.key === "Delete") act(() => { deleteTake(take); });
  };
  return (
    <div className="take-menu" ref={menu} onKeyDown={keys}>
      <ul className="items long takes">{takes.map((t) => <Row key={t.n} take={t} open={t.n === open} naming={naming === t.n} setNaming={setNaming} focused={() => { on.current.n = t.n; }} />)}</ul>
      <div className="take-foot">
        <Button kind="grey" size="large" onClick={() => { close(); newTake(); }} data-tip="Copies what’s on screen"><PlusIcon />New take<Keycap>⇧T</Keycap></Button>
        {takes.filter((t) => t.shot).length > 1 && <Button kind="grey" size="large" onClick={openCompare}><CompareIcon />Compare</Button>}
      </div>
    </div>
  );
}

function Row({ take, open, naming, setNaming, focused }: { take: Take; open: boolean; naming: boolean; setNaming: Naming["setNaming"]; focused: () => void }) {
  const [now] = useState(() => (take.loose ? `data:image/jpeg;base64,${thumbnail()}` : null));   // it has no picture of its own yet
  const last = useStore((s) => open && !besideTake(s, take.n));
  const remove = !last && <Button kind="icon" className="more" aria-label={`Delete ${take.name}`} data-tip="Delete" onClick={() => deleteTake(take)}><TrashIcon /></Button>;
  if (take.problem) return <Item name={take.name} says="Can’t open take" picture={<Still><NoImageIcon /></Still>} aria-disabled onFocus={focused}>{remove}</Item>;
  const about = { says: !take.loose && savedAt(take.savedAt), picture: <Still src={now ?? pictureOf(take)} /> };
  if (naming) return <Item {...about} name={<NameField label="Name of the take" name={take.name} done={(name) => { if (name) changeTake(take, { name }); setNaming(null); }} />} />;
  return (
    <Item {...about} name={take.name} on={open} onFocus={focused} onClick={() => { close(); openTake(take.n); }}>
      <Button kind="icon" className="more" aria-label={`Rename ${take.name}`} data-tip="Rename" onClick={() => setNaming(take.n)}><PencilIcon /></Button>
      {remove}
      <Button kind="icon" aria-pressed={take.circled} aria-label={`Favourite ${take.name}`} data-tip={take.circled ? "Unfavourite" : "Favourite"} data-keys="S" onClick={() => changeTake(take, { circled: !take.circled })}><StarIcon on={take.circled} /></Button>
    </Item>
  );
}
