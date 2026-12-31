// The X at the top right of a window or of a panel with a heading, and at the end of a message that stays. keys: whether Escape does the same.
import { CrossIcon } from "../icons";
import { Button } from "./Button";

export const Shut = ({ close, keys = true }: { close: () => void; keys?: boolean }) => <Button kind="icon" size="round" className="shut" aria-label="Close" data-tip="Close" data-keys={keys ? "Esc" : undefined} onClick={close}><CrossIcon /></Button>;
