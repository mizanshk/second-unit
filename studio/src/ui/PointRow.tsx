// A row of the side panel that holds a point of the page: what lies there, and the button that chooses another one.
import type { Ref } from "react";
import { TargetIcon } from "../icons";
import { Keycap } from "../Tooltip";
import { useCut } from "../useCut";
import { Button } from "./Button";
import "./ui.css";

type Props = { label: string; value: string; tip: string; shortcut: string; of?: "at" | "focus"; on?: boolean; loose?: boolean; changed?: boolean; pick?: () => void; back?: () => void };   // on: it is being chosen; loose: set by no key at the playhead
export function PointRow({ label, value, tip, shortcut, of, on = false, loose, changed, pick, back }: Props) {
  const [text, cut] = useCut(value);
  return (
    <div className="row pick-row" data-pick={of} data-loose={loose} onDoubleClick={(e) => { if (!(e.target as Element).closest("button")) back?.(); }}>
      {changed && <b className="dot" />}
      <span className="label">{label}</span>
      <span ref={text as Ref<HTMLSpanElement>} className="pick-value" data-tip={cut ? value : undefined}>{value}</span>
      <Button kind="icon" on={on} aria-pressed={on} aria-label={tip} data-tip="Pick on the page" data-keys={shortcut} onClick={pick}><TargetIcon /><Keycap>{shortcut}</Keycap></Button>
    </div>
  );
}
