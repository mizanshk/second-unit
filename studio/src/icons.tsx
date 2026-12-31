// Lines that touch belong in one path: the icons are partly see-through, and two that cross would be darker there.
const Icon = ({ children }: { children: React.ReactNode }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const PlayIcon = () => <Icon><path d="M4.25 3.2L4.25 12.8A0.75 0.75 0 0 0 5.4 13.43L13 8.63A0.75 0.75 0 0 0 13 7.37L5.4 2.57A0.75 0.75 0 0 0 4.25 3.2z" fill="currentColor" stroke="none" /></Icon>;
export const PauseIcon = () => <Icon><path d="M5.5 3.5v9M10.5 3.5v9" strokeWidth="2.5" /></Icon>;
export const UndoIcon = () => <Icon><path d="M5.5 3 2.5 6l3 3M2.5 6h7a3.5 3.5 0 0 1 0 7H7" /></Icon>;
export const RedoIcon = () => <Icon><path d="m10.5 3 3 3-3 3M13.5 6h-7a3.5 3.5 0 0 0 0 7H9" /></Icon>;
export const TargetIcon = () => <Icon><path d="M3.75 8a4.25 4.25 0 1 0 8.5 0a4.25 4.25 0 1 0 -8.5 0zM8 1.75v3M8 11.25v3M1.75 8h3M11.25 8h3" /></Icon>;
export const PrevKeyIcon = () => <Icon><path d="m6.5 5-3 3 3 3" /><path d="m11 5.5 2.5 2.5-2.5 2.5L8.5 8z" fill="currentColor" stroke="none" /></Icon>;
export const NextKeyIcon = () => <Icon><path d="m9.5 5 3 3-3 3" /><path d="M5 5.5 7.5 8 5 10.5 2.5 8z" fill="currentColor" stroke="none" /></Icon>;
export const SidePanelIcon = () => <Icon><path d="M4 3h8a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM10 3v10" /></Icon>;
export const PointIcon = () => <Icon><path d="M13.5 6V4.75a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v4.5a2 2 0 0 0 2 2h.75v2.25L7 11.9M8.75 7.75l5.5 2.2-2.35.95-.95 2.35z" /></Icon>;
export const BubbleIcon = () => <Icon><path d="M4.5 2.75h7a2 2 0 0 1 2 2v4.5a2 2 0 0 1-2 2H8L5.25 13.5v-2.25H4.5a2 2 0 0 1-2-2v-4.5a2 2 0 0 1 2-2z" /></Icon>;
export const ClickIcon = ({ ring = true }) => <Icon>{ring && <path d="M9.9 5.1A4 4 0 1 0 5.1 9.9" strokeWidth="1.25" opacity="0.7" />}<path d="M6 6 13.5 8.75 10.25 10.25 8.75 13.5z" strokeWidth="1.25" /></Icon>;
export const BackIcon = () => <Icon><path d="M13 8H3M7 4 3 8l4 4" /></Icon>;
export const PlusIcon = () => <Icon><path d="M8 3.5v9M3.5 8h9" /></Icon>;
export const MinusIcon = () => <Icon><path d="M3.5 8h9" /></Icon>;
export const CrossIcon = () => <Icon><path d="m4.5 4.5 7 7M11.5 4.5l-7 7" /></Icon>;
export const SplitIcon = () => <Icon><path d="M8 2v12M5.25 4.75h-1.5a1.5 1.5 0 0 0-1.5 1.5v3.5a1.5 1.5 0 0 0 1.5 1.5h1.5M10.75 4.75h1.5a1.5 1.5 0 0 1 1.5 1.5v3.5a1.5 1.5 0 0 1-1.5 1.5h-1.5" /></Icon>;
export const ZoomInIcon = () => <Icon><path d="M2.75 7a4.25 4.25 0 1 0 8.5 0a4.25 4.25 0 1 0 -8.5 0zM10.25 10.25l3 3M5.25 7h3.5M7 5.25v3.5" /></Icon>;
export const ZoomOutIcon = () => <Icon><path d="M2.75 7a4.25 4.25 0 1 0 8.5 0a4.25 4.25 0 1 0 -8.5 0zM10.25 10.25l3 3M5.25 7h3.5" /></Icon>;
export const LoopIcon = () => <Icon><path d="M11 2.25 13.25 4.5 11 6.75M13.25 4.5h-7.5A3 3 0 0 0 2.75 7.5v.25M5 13.75 2.75 11.5 5 9.25M2.75 11.5h7.5a3 3 0 0 0 3-3v-.25" /></Icon>;
export const ToStartIcon = () => <Icon><path d="M4 4v8" /><path d="M12.75 4.2L12.75 11.8A0.75 0.75 0 0 1 11.59 12.43L5.84 8.63A0.75 0.75 0 0 1 5.84 7.37L11.59 3.57A0.75 0.75 0 0 1 12.75 4.2z" fill="currentColor" stroke="none" /></Icon>;
export const ToEndIcon = () => <Icon><path d="M12 4v8" /><path d="M3.25 4.2L3.25 11.8A0.75 0.75 0 0 0 4.41 12.43L10.16 8.63A0.75 0.75 0 0 0 10.16 7.37L4.41 3.57A0.75 0.75 0 0 0 3.25 4.2z" fill="currentColor" stroke="none" /></Icon>;
export const TrashIcon = () => <Icon><path d="M2.75 4.25h10.5M6.25 4.25v-1a1 1 0 0 1 1-1h1.5a1 1 0 0 1 1 1v1M4 4.25l.55 8.05a1.25 1.25 0 0 0 1.25 1.2h4.4a1.25 1.25 0 0 0 1.25-1.2L12 4.25" /></Icon>;
export const StarIcon = ({ on }: { on: boolean }) => <Icon><path d="M8.00 2.30L9.62 6.18L13.80 6.51L10.62 9.25L11.59 13.34L8.00 11.15L4.41 13.34L5.38 9.25L2.20 6.51L6.38 6.18z" fill={on ? "currentColor" : "none"} /></Icon>;
export const PencilIcon = () => <Icon><path d="m9.75 3.75 2.5 2.5M3 13l.6-2.9 7-7a1.4 1.4 0 0 1 2 0l.3.3a1.4 1.4 0 0 1 0 2l-7 7z" /></Icon>;
export const CompareIcon = () => <Icon><rect x="1.75" y="4" width="5.25" height="8" rx="1.25" /><rect x="9" y="4" width="5.25" height="8" rx="1.25" /></Icon>;
export const CheckIcon = () => <Icon><path d="m3.5 8.5 3 3 6-7" /></Icon>;
export const FitIcon = () => <Icon><path d="M3 6V4a1 1 0 0 1 1-1h2M10 3h2a1 1 0 0 1 1 1v2M13 10v2a1 1 0 0 1-1 1h-2M6 13H4a1 1 0 0 1-1-1v-2" /></Icon>;
export const ChevronIcon = () => <Icon><path d="m4.5 6.5 3.5 3.5 3.5-3.5" /></Icon>;
export const ImageIcon = () => <Icon><path d="M4.5 3h7a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM2.75 11.25l3-3 4.5 4.5M9 11.5l1.75-1.75 2.5 2.5" /></Icon>;
export const NoImageIcon = () => <Icon><path d="M6 3h5.5a2 2 0 0 1 2 2v5.25M10.25 13H4.5a2 2 0 0 1-2-2V5.75M2.75 11.25 5 9l4 4M2 2l12 12" /></Icon>;
export const FolderIcon = () => <Icon><path d="M2.5 11.5v-7a1 1 0 0 1 1-1h2.9l1.6 1.75h4.5a1 1 0 0 1 1 1v5.25a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z" /></Icon>;
export const CopyIcon = () => <Icon><path d="M7.5 5.5h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2zM10.5 5.5v-1a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h1" /></Icon>;
export const SoundIcon = ({ on }: { on: boolean }) => <Icon><path d="M2.5 6.25v3.5h2L8 12.75v-9.5l-3.5 3z" />{on ? <path d="M10.5 6a2.8 2.8 0 0 1 0 4M12.25 4a5.6 5.6 0 0 1 0 8" /> : <path d="m10.75 6.25 3.5 3.5M14.25 6.25l-3.5 3.5" />}</Icon>;
export const DropperIcon = () => <Icon><path d="m8.25 5.25 2.5 2.5M9 6 3.6 11.4a1 1 0 0 0-.3.6l-.3 1 1-.3a1 1 0 0 0 .6-.3L10 7M8.75 4.25l1.6-1.6a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2l-1.6 1.6z" /></Icon>;
export const NoteIcon = () => <Icon><path d="M6 11.75v-8l6.5-1.25v7.75M2.5 11.75a1.75 1.75 0 1 0 3.5 0a1.75 1.75 0 1 0 -3.5 0zM9 10.25a1.75 1.75 0 1 0 3.5 0a1.75 1.75 0 1 0 -3.5 0z" /></Icon>;
export const Spinner = () => <svg className="spinner" width="16" height="16" viewBox="0 0 16 16" fill="none" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6" stroke="rgb(var(--ink) / 0.14)" /><path d="M8 2a6 6 0 0 1 6 6" stroke="rgb(var(--ink) / 0.8)" /></svg>;

export const Ring = ({ value }: { value: number }) => (   // value 0..1
  <svg className="ring" data-full={value >= 1} width="16" height="16" viewBox="0 0 16 16" fill="none" strokeWidth="2" aria-hidden="true">
    <circle cx="8" cy="8" r="6" stroke="rgb(var(--ink) / 0.14)" />
    <circle className="ring-value" cx="8" cy="8" r="6" stroke="rgb(var(--ink) / 0.6)" pathLength="1" strokeDasharray="1 1" strokeDashoffset={1 - value} transform="rotate(-90 8 8)" />
  </svg>
);
