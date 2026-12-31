// Short messages at the bottom. They stack, fan out under the pointer and can be swiped away, and their time stands still
// while they are read or the window is out of sight. How they look is ours, in styles.css.
import { useEffect, type ReactNode } from "react";
import { toast as show, Toaster } from "sonner";
import { Button } from "./ui/Button";
import { Shut } from "./ui/Shut";

export type Toast = { id: string; text: string; error?: boolean; actions?: { label: string; run: () => void }[]; undo?: () => void; ms?: number };

const shown = new Map<string, string | number>();   // what a message is about -> the toast that says it now
export function dismiss(id: string) {
  if (shown.has(id)) show.dismiss(shown.get(id));
  shown.delete(id);
}
// A new message takes the place of the last one about the same thing. One that needs an answer has no time limit, and only
// that one has an X: the others leave by themselves, one with an Undo a little later.
export function toast({ id, text, error, actions, undo, ms = undo ? 6000 : actions || error ? Infinity : 4000 }: Toast) {
  say(id, <>
    <span>{text}</span>
    {actions?.map((a) => <Button key={a.label} kind="grey" onClick={a.run}>{a.label}</Button>)}
    {undo && <Button kind="grey" onClick={() => { dismiss(id); undo(); }}>Undo</Button>}
    {ms === Infinity && <Shut close={() => dismiss(id)} keys={false} />}
  </>, { duration: ms });
}
export function say(id: string, what: ReactNode, how: { duration?: number; dismissible?: boolean; className?: string }) {
  dismiss(id);
  shown.set(id, show.custom((t) => <Said about={id} by={t}>{what}</Said>, { ...how, className: `toast ${how.className ?? ""}` }));
}
// One that was over before it had come on screen missed that, and leaves now.
function Said({ about, by, children }: { about: string; by: string | number; children: ReactNode }) {
  useEffect(() => { if (shown.get(about) !== by) show.dismiss(by); }, []);
  return children;
}

export const Toasts = () => <Toaster className="toasts" position="bottom-center" gap={8} />;
