// One of a few. A chip lies under what is chosen and slides to the next. In a row of the side panel it stands after the row's name,
// and what is chosen there is the bright word with a line under it, which slides as the chip does.
import type { ComponentProps, ReactNode, Ref } from "react";
import "./ui.css";

type Props<T> = { name: string; options: [value: T, words: string, tip?: string, more?: ComponentProps<"button">][]; now: unknown; pick: (value: T) => void; shortcut?: string; inert?: boolean };
export const Choice = <T,>({ name, options, now, pick, shortcut, inert }: Props<T>) => (
  <div className="choice" role="group" aria-label={name} inert={inert}>
    {options.map(([value, words, tip, more], i) => <button type="button" key={i} {...more} aria-pressed={value === now} data-tip={tip} data-keys={shortcut} onClick={() => pick(value)}><span>{words}</span></button>)}
  </div>
);

// back: a double click on the row puts the value back. more: stands after the name.
type Row<T> = Props<T> & { label: string; tip?: string; changed?: boolean; back?: () => void; more?: ReactNode; row?: Ref<HTMLDivElement> };
export const ChoiceRow = <T,>({ label, tip, changed, back, more, row, name, options, now, pick, ...rest }: Row<T>) => (
  <div className="row choice-row" ref={row} onDoubleClick={(e) => { if (!(e.target as Element).closest("button")) back?.(); }} {...rest}>
    {changed && <b className="dot" />}
    <span className="label" data-tip={tip}>{label}</span>{more}
    <Choice {...{ name, options, now, pick }} />
  </div>
);
