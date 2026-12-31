// Every key that works in a film (keys.ts), by what it is for.

const KEYS: [string, [string, ...string[]][]][] = [
  ["Playback", [["Play or pause", "Space"], ["Loop", "L"], ["Mute", "M"], ["Move 1 frame", "←", "→"], ["Move 10 frames", "⇧←", "⇧→"], ["Previous or next keyframe", "[", "]"], ["Skip to start or end", "Home", "End"]]],
  ["Keyframes", [["Add keyframe", "K"], ["Delete keyframe", "⌫"], ["Move keyframe 1 frame", "⌥←", "⌥→"], ["Move keyframe 10 frames", "⌥⇧←", "⌥⇧→"], ["Target", "A"], ["Focus", "F"]]],
  ["Scenes", [["Split scene", "S"], ["Duplicate scene", "D"], ["Delete scene", "⇧⌫"]]],
  ["View", [["Camera or 3D", "V"], ["Zoom to fit in 3D", "."], ["Zoom the timeline", "−", "+"], ["Zoom to fit", "⇧Z"], ["Show or hide markers", "O"], ["Dim what’s out of focus", "P"]]],
  ["Video", [["Annotate", "N"], ["Takes", "T"], ["New take", "⇧T"], ["Save take", "⌘S"], ["Render", "R"], ["Undo", "⌘Z"], ["Redo", "⇧⌘Z"]]],
];
export const Shortcuts = () => (
  <div className="shortcuts" tabIndex={0} role="group" aria-label="Keyboard shortcuts"><div>
    {KEYS.map(([group, rows]) => (
      <section key={group}><h3>{group}</h3>
        <dl>{rows.map(([does, ...keys]) => <div key={does}><dt>{does}</dt><dd>{keys.map((k) => <kbd key={k} data-key={k}>{k}</kbd>)}</dd></div>)}</dl>
      </section>
    ))}
  </div></div>
);
