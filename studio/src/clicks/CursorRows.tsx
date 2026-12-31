// The cursor and the sound of its clicks, in the side panel. One for the whole film: it is the same mouse in every scene.
import { CLICK_VOLUME } from "../../../engine/clicks.js";
import { CURSORS } from "../../../engine/cursor.js";
import type { ClickSound } from "../../../engine/film.js";
import { hearClick } from "../music/sound";
import { SliderRow } from "../SliderRow";
import { edit, isChanged, reset, useStore } from "../store";
import { ChoiceRow } from "../ui/Choice";
import { SwitchRow } from "../ui/Switch";
import { hasClicks } from "./times";

const SOUNDS: [ClickSound | undefined, string][] = [[undefined, "None"], ["soft", "Soft"], ["crisp", "Crisp"]];

export function CursorRows() {
  const shown = useStore((s) => !s.shot.cursor?.hidden), clicks = useStore((s) => s.shot.clicks), clicked = useStore(hasClicks);
  const hidden = useStore((s) => isChanged(s, ["cursor", "hidden"])), changed = useStore((s) => isChanged(s, ["clicks", "sound"]));
  const choose = (sound?: ClickSound) => { const volume = clicks?.volume ?? CLICK_VOLUME; edit(["clicks"], sound && { sound, volume }); if (sound) hearClick(sound, volume); };
  return (
    <div className="rows">
      <SwitchRow label="Show cursor" on={shown} set={(on) => edit(["cursor", "hidden"], on ? undefined : true)} changed={hidden} />
      {shown && <SliderRow label="Cursor size" path={["cursor", "size"]} min={CURSORS[0]} max={CURSORS[1]} step={1} log unit="px" />}
      {clicked && <ChoiceRow label="Click sound" name="Sound of the clicks" options={SOUNDS} now={clicks?.sound} pick={choose} changed={changed} back={() => reset(["clicks"])} />}
      {clicked && clicks && <SliderRow label="Click volume" path={["clicks", "volume"]} min={0} max={1} step={0.01} places={2} ends={["Silent", "Full volume"]} />}
    </div>
  );
}
