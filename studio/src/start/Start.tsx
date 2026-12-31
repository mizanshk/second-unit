// The studio before there is a film: the words for the agent's chat, filmed by the studio itself. Once there is a film, this
// page goes on to it, or to the newest of several. While one is being made it says so. An agent can also open this page
// first, with "?making=" and a name of its own, and then make the film: then it is that one the page waits for, whatever others there are.
import { useEffect, useRef, useState } from "react";
import mark from "../assets/mark.svg";
import first from "../assets/first-words.jpg";
import words from "../assets/first-words.mp4";
import opening from "../assets/opening.mp4";
import wordEnd from "../assets/word-end.svg";
import wordStart from "../assets/word-start.svg";
import { Command } from "../MissingFilm";
import { FIRST, Nothing, Say } from "../Nothing";
import { useSettings } from "../settings";
import { Toasts } from "../Toasts";
import { Tooltip } from "../Tooltip";
import { MainMenu } from "./MainMenu";
import { Rolling } from "./Rolling";
import type { Film } from "./Videos";
import "./start.css";

const OFTEN = 1000, PORT = "7424";   // ms between two looks for the film; the port nobody has to name
const OPENED = "opened", ITS = new URLSearchParams(location.search).get("making"), AWAITED = ITS !== null, calm = matchMedia("(prefers-reduced-motion: reduce)");

export function Start() {
  const { version, installed } = useSettings(), command = version && !installed ? `npm run studio${location.port === PORT ? "" : ` -- --port ${location.port}`}` : "npx second-unit";   // as the server says it on a film's page
  const [empty, setEmpty] = useState(false), [doing, setDoing] = useState<string | null>(null), [gone, setGone] = useState(false);   // gone: the studio. doing: what is being done for a film right now
  const [opens, setOpens] = useState(() => !calm.matches && (!localStorage.getItem(OPENED) || location.search === "?opening")), making = AWAITED || doing !== null, waits = making && !opens;   // ?opening shows it once more. while it waits, the name is on the camera, and above it is the icon the film has there as well
  useEffect(() => {
    const get = (what: string) => fetch(`/api/${what}`).then((r) => (r.ok ? r.json() : null));   // one that says what went wrong still comes from a studio that runs
    const look = async () => {
      const [coming, films]: [{ say: string | null; made: string | null } | null, Film[] | null] = await Promise.all([get(AWAITED ? `coming?for=${encodeURIComponent(ITS)}` : "coming"), AWAITED ? [] : get("films")]);
      const to = AWAITED ? coming?.made : films?.[0]?.address;
      if (to) return location.replace(to);
      setDoing(coming?.say ?? null); setEmpty(true);
    }, again = () => { look().then(() => setGone(false), () => setGone(true)); }, often = setInterval(again, OFTEN);
    again();
    return () => clearInterval(often);
  }, []);
  return (
    <div className="app">
      <header className="topbar"><h1 className={waits ? undefined : "word"}><MainMenu name={waits ? undefined : <><img className="word-start" src={wordStart} alt="" draggable={false} /><img className="mark" src={mark} alt="" draggable={false} /><img className="word-end" src={wordEnd} alt="" draggable={false} /></>} /></h1></header>
      {gone ? <Nothing prop="plug" title="The studio has stopped"><p>Run this in your terminal and this page will reopen.</p><Command>{command}</Command></Nothing>
        : waits ? <Nothing prop={<Rolling runs={doing !== null} />} title={doing ? "Recording your page" : "Ready to record"}><p className="slate" role="status" data-runs={doing !== null}>{doing ? `${doing}…` : "Waiting for your agent"}</p></Nothing>
        : <main className="start">{empty && <Words opens={opens} setOpens={setOpens} making={making} />}</main>}
      <Toasts />
      <Tooltip />
    </div>
  );
}

// The first time, the logo opens and a film is shown, once. Its last picture is the loop's first, so one goes on in the other.
function Words({ opens, setOpens, making }: { opens: boolean; setOpens: (opens: boolean) => void; making: boolean }) {
  const clip = useRef<HTMLVideoElement>(null), opener = useRef<HTMLVideoElement>(null);
  const loop = () => clip.current!.play().catch(() => {}).then(() => setOpens(false));
  useEffect(() => {   // people who ask for less motion see the loop's first picture
    const go = () => {
      const v = clip.current!;
      if (calm.matches) { v.pause(); v.currentTime = 0; setOpens(false); }
      else if (opener.current && document.hidden) document.addEventListener("visibilitychange", go, { once: true });   // not while nobody sees it
      else if (opener.current) opener.current.play().then(() => localStorage.setItem(OPENED, "yes"), loop);
      else v.play().catch(() => {});
    };
    go();
    calm.addEventListener("change", go);
    return () => { calm.removeEventListener("change", go); document.removeEventListener("visibilitychange", go); };
  }, []);
  return (
    <>
      <video ref={clip} src={words} poster={opens ? undefined : first} muted loop playsInline preload="auto" role="img" aria-label="Now film yours" />
      {opens && <video ref={opener} className="opening" src={opening} muted playsInline preload="auto" aria-hidden="true" onEnded={loop} onError={loop} />}
      <div className="start-say">{making ? <p role="status">Your agent is making your video. It’ll open here when it’s ready.</p> : <><p>Paste this in your agent’s chat to start recording.</p><Say words={FIRST} /></>}</div>
    </>
  );
}
