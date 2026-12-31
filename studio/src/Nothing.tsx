// What a page shows that has nothing else on it: a prop from the set, what is the matter, and how to go on. And the words
// for the chat of the person's agent, wherever they are handed out.
import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { toast } from "./Toasts";
import { Button } from "./ui/Button";
import "./nothing.css";

export const FIRST = "Make a video of this project with Second Unit";

export function Nothing({ prop, title, children }: { prop: "capped" | "plug" | ReactElement; title: string; children: ReactNode }) {
  return <main className="missing panel"><div className="nothing">{typeof prop === "string" ? <i className="prop" data-of={prop} aria-hidden="true" /> : prop}<h1>{title}</h1>{children}</div></main>;
}

export function CopyWords({ words }: { words: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(words).then(() => setCopied(true), () => toast({ id: "words", text: "Couldn’t copy the text. Click the page, then try again.", error: true }));
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 1500); return () => clearTimeout(t); }, [copied]);
  return <Button kind="filled" onClick={copy}>{copied ? "Copied" : "Copy"}</Button>;
}
export const Say = ({ words, children = words }: { words: string; children?: ReactNode }) => <div className="to-say"><span>{children}</span><CopyWords words={words} /></div>;
