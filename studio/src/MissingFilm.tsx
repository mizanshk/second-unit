import { useEffect, useState } from "react";
import { savedAt } from "./format";
import { CheckIcon, CopyIcon } from "./icons";
import { FIRST, Nothing, Say } from "./Nothing";
import { Reel } from "./Reel";
import { listFilms, type Film } from "./start/Videos";
import { useStore } from "./store";
import { toast } from "./Toasts";
import { Button } from "./ui/Button";
import { Still } from "./ui/Item";

export function MissingFilm() {
  const missing = useStore((s) => s.missing);
  if (!missing) return null;
  const { kind, title, detail, commands, film } = missing;
  if (kind === "gone") return <Gone title={title} detail={detail} />;
  if (kind === "unready") return <Nothing prop="capped" title={title}><p>Paste this in your agent’s chat to get it ready.</p><Say words={`Get my video “${film}” ready in Second Unit`}>Get my video <b>{film}</b> ready in Second Unit</Say></Nothing>;
  if (kind === "unfilmed") return <Nothing prop="capped" title={title}><p>Your camera moves and cuts are still here. Paste this in your agent’s chat to record your page again.</p><Say words={`Record the missing footage for “${film}” with Second Unit`}>Record the missing footage for <b>{film}</b> with Second Unit</Say></Nothing>;
  if (kind === "stopped") return <Nothing prop="plug" title={title}><p>{detail}</p>{commands.map((c) => <Command key={c}>{c}</Command>)}</Nothing>;
  return <Nothing prop="plug" title={title}><p>{detail}</p></Nothing>;
}

const MOST = 3;
// The film has left, and the person's others are right there. Nothing shows before they are known, so nothing moves.
function Gone({ title, detail }: { title: string; detail: string }) {
  const [films, setFilms] = useState<Film[] | null>(null);
  useEffect(() => { listFilms().then((all) => setFilms(all.filter((f) => f.address !== location.pathname).slice(0, MOST)), () => setFilms([])); }, []);
  if (!films) return <main className="missing panel" />;
  return (
    <Nothing prop={<Reel />} title={title}>
      <p>{detail}</p>
      {films.length ? <nav className="others" aria-label="Your other videos">{films.map((f) => { const at = new Date(f.changed).toISOString(); return (
        <a key={f.address} href={f.address} draggable={false}><Still src={f.still} large /><span className="item-name">{f.name}</span><time dateTime={at}>{savedAt(at)}</time></a>); })}</nav>
        : <><p>Paste this in your agent’s chat to make one.</p><Say words={FIRST} /></>}
    </Nothing>
  );
}

export function Command({ children, tip = "Copy" }: { children: string; tip?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(children).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => toast({ id: "words", text: "Couldn’t copy the command. Click the page, then try again.", error: true }));
  return (
    <div className="command">
      <code>{children}</code>
      <Button kind="icon" onClick={copy} aria-label={copied ? "Copied" : `Copy: ${children}`} data-tip={tip}>{copied ? <CheckIcon /> : <CopyIcon />}</Button>
    </div>
  );
}
