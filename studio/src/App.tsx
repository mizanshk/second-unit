import { useEffect } from "react";
import { Inspector } from "./Inspector";
import { Command, MissingFilm } from "./MissingFilm";
import { PanelEdge } from "./PanelEdge";
import { isEdited, pause, set, useStore } from "./store";
import { Timeline } from "./Timeline";
import { dismiss, say, Toasts } from "./Toasts";
import { Tooltip } from "./Tooltip";
import { TopBar } from "./TopBar";
import { Viewer } from "./Viewer";

export function App() {
  const status = useStore((s) => s.status), side = useStore((s) => s.side);
  return (
    <div className="app">
      <TopBar />
      {status === "missing" ? <MissingFilm /> : (
        <main className="desk" data-side={side} aria-busy={status !== "ready"}>
          <Viewer />
          <Inspector />
          <Timeline />
          {status === "ready" && <PanelEdge close={() => set({ side: false })} />}
        </main>
      )}
      <p className="told" role="status" />
      <Toasts />
      <Away />
      <Lost />
      <Tooltip />
    </div>
  );
}

// Whether all edits are in the film, or some of them only in this tab.
const Kept = () => useStore(isEdited) ? "Your unsaved edits are kept in this tab." : "Your edits are saved.";

// Stays for as long as the server can't be reached. Nothing on the page is lost meanwhile.
function Away() {
  const away = useStore((s) => s.away), command = useStore((s) => s.data?.command);
  useEffect(() => {
    if (!away || !command) return;
    say("away", <>{away === "stopped" && <i className="plug" aria-hidden="true" />}<span>{away === "stopped" ? "The studio has stopped. Run this to start it again." : "Another video is open in the studio. Run this to come back to this one."} <Kept /></span><Command>{command}</Command></>, { duration: Infinity, dismissible: false, className: "away" });
    return () => dismiss("away");
  }, [away, command]);
  return null;
}

// The browser has stopped drawing. It mostly goes on within a second or two, and then there is nothing to say.
function Lost() {
  const lost = useStore((s) => s.lost);
  useEffect(() => {
    if (!lost) return;
    const late = setTimeout(() => { pause(); say("lost", <span>The preview has stopped. It should come back on its own. If it doesn’t, reload the page. <Kept /></span>, { duration: Infinity, dismissible: false }); }, 3000);
    return () => { clearTimeout(late); dismiss("lost"); };
  }, [lost]);
  return null;
}
