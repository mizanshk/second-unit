// The "+" at the end of the Scenes row. The person's agent films the new scene, so this hands them the words for its chat.
import { useEffect, useRef, useState } from "react";
import { Popover } from "../Popover";
import { useStore } from "../store";
import { toast } from "../Toasts";
import { AddButton } from "../ui/AddButton";
import { Button } from "../ui/Button";
import "./scenes.css";

export function AddScene() {
  const [open, setOpen] = useState(false), button = useRef<HTMLButtonElement>(null), close = () => setOpen(false);
  return (
    <>
      <AddButton ref={button} className="add-here" label="Add a scene" tip="Add scene" aria-expanded={open} aria-haspopup="dialog" onPointerDown={(e) => e.stopPropagation()} onClick={() => setOpen(!open)} />
      {open && <Popover row={button} label="Add a scene" close={close}><Words close={close} /></Popover>}
    </>
  );
}

function Words({ close }: { close: () => void }) {
  const last = useStore((s) => ("scenes" in s.whole ? s.whole.scenes.at(-1)!.name : null)), [copied, setCopied] = useState(false);
  const words = `Add a scene to the video${last ? ` after ${last}` : ""}:`;
  const copy = () => navigator.clipboard.writeText(`${words} `).then(() => setCopied(true), () => toast({ id: "words", text: "Couldn’t copy the text. Click the page, then try again.", error: true }));
  useEffect(() => {   // off to the chat with it: nothing stays open here
    if (!copied) return;
    window.addEventListener("blur", close);
    return () => window.removeEventListener("blur", close);
  }, [copied]);
  return (
    <div className="add-scene">
      <p role="status">{copied ? "Paste it in the chat and describe the scene" : "Tell your agent what comes next"}</p>
      <div className="command"><span>{words}</span><Button kind="filled" tabIndex={0} onClick={copy}>{copied ? "Copied" : "Copy"}</Button></div>
    </div>
  );
}
