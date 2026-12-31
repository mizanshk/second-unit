import { useRef } from "react";
import { isSave } from "./focus";

// A name being changed where it stands. Enter or a press elsewhere keeps the new one, Escape the old one.
export function NameField({ label, name, done }: { label: string; name: string; done: (name?: string) => void }) {
  const skip = useRef(false);
  return <input aria-label={label} defaultValue={name} maxLength={80} autoFocus spellCheck={false} autoComplete="off" onFocus={(e) => e.currentTarget.select()}
    onBlur={(e) => { const typed = e.currentTarget.value.trim(); done(skip.current || !typed || typed === name ? undefined : typed); }}
    onKeyDown={(e) => { if (isSave(e)) return e.currentTarget.blur();   // then the page saves
      e.stopPropagation(); if (e.nativeEvent.isComposing) return; if (e.key === "Escape") skip.current = true; if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.currentTarget.blur(); } }} />;
}
