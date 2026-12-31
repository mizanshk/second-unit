// Words in a row of the side panel. They are typed where they stand: Enter or a press elsewhere keeps them, Escape puts the old ones back.
import { useEffect, useRef, type ReactNode } from "react";
import { isSave } from "../focus";
import "./ui.css";

type Props = { label: string; tip?: string; value: string; most: number; set: (words: string) => void; changed?: boolean; back?: () => void; more?: ReactNode };   // most: letters; more: stands after the name
export function TextRow({ label, tip, value, most, set, changed, back, more }: Props) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { field.current!.value = value; }, [value]);   // an undo changes it too
  const done = () => { const words = field.current!.value = field.current!.value.trim(); if (words !== value) set(words); };
  return (
    <label className="row text-row" onDoubleClick={(e) => { if (e.target !== field.current) back?.(); }}>
      {changed && <b className="dot" />}
      <span className="label" data-tip={tip}>{label}</span>{more}
      <input ref={field} defaultValue={value} maxLength={most} placeholder="Empty" spellCheck={false} autoComplete="off" data-1p-ignore data-lpignore="true" onBlur={done}
        onPointerEnter={({ currentTarget: el }) => { if (el.scrollWidth > el.clientWidth) el.dataset.tip = el.value; else delete el.dataset.tip; }}
        onKeyDown={(e) => {
          if (isSave(e)) return done();   // then the page saves
          e.stopPropagation();   // Cmd+Z takes back letters here, and not the last change to the film
          if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
          e.preventDefault();
          if (e.key === "Escape") field.current!.value = value;
          field.current!.blur();
        }} />
    </label>
  );
}
