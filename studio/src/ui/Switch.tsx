// On or off. The whole line is the switch, so there is nothing small to aim at.
import type { ReactNode } from "react";
import "./ui.css";

type Props = { label: string; tip?: string; on: boolean; set: (on: boolean) => void; changed?: boolean; more?: ReactNode };   // more: stands after the name
export const SwitchRow = ({ label, tip, on, set, changed, more }: Props) => (
  <button type="button" className="row switch-row" role="switch" aria-label={label} aria-checked={on} onClick={() => set(!on)}>
    {changed && <b className="dot" />}
    <span className="label" data-tip={tip}>{label}</span>{more}<i className="switch" />
  </button>
);
