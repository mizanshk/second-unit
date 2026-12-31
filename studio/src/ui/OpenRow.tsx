// A row of the side panel that opens something under it: its name, what is set there now, and the panel with the rest.
import { useRef, useState, type ReactNode } from "react";
import { Popover } from "../Popover";
import { useCut } from "../useCut";
import "./ui.css";

type Props = { label: string; tip?: string; value: string; swatch?: string; changed?: boolean; more?: ReactNode; children: ReactNode | ((close: () => void) => ReactNode) };   // swatch: a colour to show before the value; more: stands after the name
export function OpenRow({ label, tip, value, swatch, changed, more, children }: Props) {
  const [open, setOpen] = useState(false), row = useRef<HTMLButtonElement>(null), close = () => setOpen(false), [text, cut] = useCut(value);
  return (
    <>
      <button type="button" ref={row} className="row open-row" aria-haspopup="dialog" aria-expanded={open} aria-label={`${label}, ${value}`} onClick={() => setOpen(!open)}>
        {changed && <b className="dot" />}
        <span className="label" data-tip={tip}>{label}</span>{more}
        {swatch && <i className="swatch" style={{ background: swatch }} />}
        <span ref={text} className="value" data-tip={cut ? value : undefined}>{value}</span>
      </button>
      {open && <Popover row={row} label={label} close={close}>{typeof children === "function" ? children(close) : children}</Popover>}
    </>
  );
}
