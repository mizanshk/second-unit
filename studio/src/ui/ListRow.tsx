// One of more than four. The row says which it is, and opens a menu with all of them.
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { CheckIcon } from "../icons";
import { Menu, MenuRow } from "./MenuRow";
import { OpenRow } from "./OpenRow";

type List<T> = { options: [value: T, words: string][]; now: unknown; pick: (value: T) => void };
type Props<T> = List<T> & { label: string; tip?: string; changed?: boolean; more?: ReactNode };
export const ListRow = <T,>({ options, now, pick, ...row }: Props<T>) => (
  <OpenRow {...row} value={options.find(([value]) => value === now)?.[1] ?? String(now ?? "")}>
    {(close) => <Lines options={options} now={now} pick={(value) => { flushSync(close); pick(value); }} />}
  </OpenRow>
);

function Lines<T>({ options, now, pick }: List<T>) {
  const menu = useRef<HTMLDivElement>(null), on = options.findIndex(([value]) => value === now);
  useLayoutEffect(() => { const all = menu.current!, line = all.children[on] as HTMLElement | undefined; if (line) all.scrollTop = line.offsetTop - all.offsetTop - (all.clientHeight - line.offsetHeight) / 2; }, []);   // what is chosen is in view
  return <Menu ref={menu} className="long">{options.map(([value, words], i) => <MenuRow key={i} tabIndex={i === Math.max(0, on) ? 0 : undefined} aria-current={i === on || undefined} onClick={() => pick(value)}>{words}{i === on && <CheckIcon />}</MenuRow>)}</Menu>;
}
