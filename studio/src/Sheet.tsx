// The Render button in the top bar with the panel that opens under it.
import { useEffect, useRef, type ReactNode } from "react";
import { giveBack } from "./focus";
import { closePanel, openPanel, useStore } from "./store";
import { Button } from "./ui/Button";

export function Sheet({ label, tip, shortcut, pill, bright, children }: { label: string; tip: string; shortcut: string; pill: ReactNode; bright: boolean; children: ReactNode }) {
  const open = useStore((s) => s.panel === "render");
  const anchor = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!(e.target as Element).closest(".anchor, .beside, .toasts")) closePanel(); };   // the button answers for itself
    window.addEventListener("pointerdown", outside, true);
    const root = anchor.current!, back = button.current!;
    // The keyboard goes back to the pill if Tab brought it there. Otherwise it is free for the page's shortcuts.
    return () => { window.removeEventListener("pointerdown", outside, true); if (document.activeElement !== document.body && !root.contains(document.activeElement)) return; if (!giveBack(back)) (document.activeElement as HTMLElement).blur(); };
  }, [open]);
  return (
    <div className="anchor" ref={anchor}>
      <Button kind={bright ? "filled" : "grey"} on={open && !bright} ref={button} aria-expanded={open} aria-haspopup="dialog" aria-label={bright ? undefined : tip} data-tip={open ? undefined : tip} data-keys={shortcut} onClick={() => openPanel("render")}>{pill}</Button>
      {open && <Panel label={label}>{children}</Panel>}
    </div>
  );
}

function Panel({ label, children }: { label: string; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!el.current!.contains(document.activeElement)) (el.current!.querySelector<HTMLElement>(".go .filled") ?? el.current!).focus({ preventScroll: true }); }, []);
  return <div className="sheet float" ref={el} role="dialog" aria-label={label} tabIndex={-1}>{children}</div>;
}
