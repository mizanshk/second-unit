// The music's places outside the timeline: its rows in the panel, the mute button and what the render sheet says of it.
import { SoundIcon } from "../icons";
import { SliderRow } from "../SliderRow";
import { edit, lengthOf, set, useStore, type State } from "../store";
import { sounds } from "./sound";
import { Button } from "../ui/Button";

const SLOW = 30, FAST = 300;   // the tempos that can be set

export function MusicRows() {
  const longest = useStore((s) => Math.min(10, lengthOf(s.whole))), bpm = useStore((s) => s.shot.music?.bpm ?? null);
  const times = (k: number, name: string) => <Button kind="plain" disabled={bpm === null || bpm * k < SLOW || bpm * k > FAST} onClick={() => edit(["music", "bpm"], Number((bpm! * k).toFixed(4)))}>{name}</Button>;
  return (
    <div className="rows">
      <SliderRow label="Volume" path={["music", "volume"]} min={0} max={1} step={0.01} places={2} ends={["Silent", "Full volume"]} />
      <SliderRow label="Fade in" path={["music", "fadeIn"]} min={0} max={longest} step={0.1} places={2} unit="s" ends={["Shortest", "Longest"]} />
      <SliderRow label="Fade out" path={["music", "fadeOut"]} min={0} max={longest} step={0.1} places={2} unit="s" ends={["Shortest", "Longest"]} />
      <SliderRow label="Tempo" path={["music", "bpm"]} min={SLOW} max={FAST} step={1} log unit="BPM" ends={["Slowest", "Fastest"]} none={120} />
      <div className="row choice-row tempo-row" role="group" aria-label="Change the tempo to">
        <span className="label">Change tempo to</span>
        {times(0.5, "Half")}{times(2, "Double")}
      </div>
      <SliderRow label="First beat" path={["music", "firstBeat"]} min={0} max={2} step={0.01} places={2} unit="s" ends={["Earliest", "Latest"]} />
    </div>
  );
}

// Only for listening: it changes nothing about a render.
export function MuteButton() {
  const muted = useStore((s) => s.muted), some = useStore(sounds), does = muted ? "Unmute" : "Mute";
  return some && <Button kind="icon" onClick={() => set({ muted: !muted })} aria-label={does} data-tip={does} data-keys="M"><SoundIcon on={!muted} /></Button>;
}

// Why a render can't have the song, if it can't.
export const songTrouble = (s: State) => { const heard = s.shot.music && s.songs[s.shot.music.file]; return heard && "problem" in heard ? (heard.missing ? "File is missing" : "Can’t open file") : null; };
