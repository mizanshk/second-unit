// A colour of the shot: its row in the side panel, with the picker that opens under it.
import type { ReactNode } from "react";
import { beginGesture, edit, isChanged, origin, read, reset, settle, useStore, type Path } from "../store";
import { OpenRow } from "../ui/OpenRow";
import { Picker } from "./Picker";

export function ColourRow({ path, ...row }: { label: string; tip?: string; path: Path; more?: ReactNode }) {
  const value = useStore((s) => read(s, path)) as string, before = useStore((s) => origin(s, path)) as string, changed = useStore((s) => isChanged(s, path));
  return <OpenRow {...row} value={value} swatch={value} changed={changed}><Picker label={row.label} value={value} before={before} use={(hex) => edit(path, hex)} back={() => reset(path)} hold={() => beginGesture("held")} rest={settle} /></OpenRow>;
}
