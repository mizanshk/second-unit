// A picture behind the page: bringing one in, by choosing or dropping a file or by taking one of ours, and taking it away.
import { PLACED } from "../../../engine/background.js";
import type { Field } from "../../../engine/film.js";
import { film } from "../stage";
import { api, edit, getState, isDragging, sentence, set, settle } from "../store";
import { dismiss, toast } from "../Toasts";

export const KINDS = ["image/png", "image/jpeg", "image/webp", "image/avif"];
export const OURS = ["storm", "smoke", "silk", "grain"];
export const isOurs = (file: string) => OURS.some((name) => file === `${name}.webp`);
const MOST = 100e6, LONGEST = 6000;   // bytes and px
const say = (patch: Partial<ReturnType<typeof getState>["background"]>) => set({ background: { ...getState().background, ...patch } });
const refuse = (text: string) => toast({ id: "background", text, error: true });

export function addPicture(file: File) {
  if (!KINDS.includes(file.type)) return refuse("That file can’t be used. Choose a PNG, JPEG, WebP or AVIF file.");
  if (file.size > MOST) return refuse("That image is larger than 100 MB. Choose a smaller file.");
  return bring(true, async () => { const fits = await fitted(file); return api("POST", `background?name=${encodeURIComponent(fits.name)}`, fits); });
}
export const takeOurs = (name: string) => bring(false, () => api("POST", `background?ours=${name}`));

// The film's own pictures: all in its folder but ours.
export const findOwn = () => api("GET", "background").then((all: { file: string; changed: number }[]) => say({ own: all.filter(({ file }) => !isOurs(file)) })).catch(() => {});

let turn = 0;   // the last thing pressed is what counts
export const letGo = () => { turn++; say({ adding: false }); };   // of a picture that is still on its way
async function bring(own: boolean, send: () => Promise<{ file: string }>) {
  if (getState().status !== "ready") return;
  const mine = ++turn;
  dismiss("background");
  say({ adding: own });   // one of ours is there at once
  try {
    const { file } = await send();
    await findOwn();
    while (isDragging()) await new Promise((ok) => setTimeout(ok, 100));   // so it is a step of its own to undo
    if (mine !== turn) return;
    place(file);
    film!.lookAgain();   // the same name can hold a file that was missing until now
  } catch (e) { if (mine === turn) refuse(`Couldn’t add the image. ${sentence((e as Error).message)}`); } finally { if (mine === turn) say({ adding: false }); }
}
export function place(image: string) {
  settle();
  const { field } = getState().shot;
  const { zoom, offset, ...rest } = field;   // the part that was cut out of the last one says nothing about this one
  edit(["field"], { ...rest, image, distance: field.distance ?? PLACED.distance, brightness: field.brightness ?? PLACED.brightness });
}
// Scaled down here, where a photo's rotation and colours are read the way the film shows them.
async function fitted(file: File): Promise<File> {
  const picture = await createImageBitmap(file).catch(() => { throw new Error("that file can’t be read as an image"); });
  const { width, height } = picture, k = LONGEST / Math.max(width, height);
  if (k >= 1) { picture.close(); return file; }
  const canvas = new OffscreenCanvas(Math.round(width * k), Math.round(height * k)), c = canvas.getContext("2d")!;
  c.imageSmoothingQuality = "high";
  c.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return new File([await canvas.convertToBlob({ type: "image/webp", quality: 0.92 })], `${file.name.replace(/\.\w+$/, "")}.webp`);
}

// Back to the colours, and from them to the picture there was.
let before: Field | null = null;
export const hasBefore = () => !!before;
export function toColour() {
  letGo();
  const { field } = getState().shot;
  if (!field.image) return;
  before = field;
  edit(["field"], { center: field.center, edge: field.edge });
}
export function toPicture() {
  const { center, edge, ...picture } = before!;
  edit(["field"], { ...getState().shot.field, ...picture });
}

// A picture can be dropped anywhere on the window. It is taken before the music hears of it.
export function followPictures() {
  const comes = (e: DragEvent) => [...(e.dataTransfer?.items ?? [])].some((i) => i.kind === "file" && i.type.startsWith("image/"));
  const over = (over: boolean) => { if (over !== getState().background.over) say({ over }); };
  const on = (name: "dragover" | "drop", f: (e: DragEvent) => void) => window.addEventListener(name, (e) => { if (comes(e)) { e.preventDefault(); e.stopImmediatePropagation(); f(e); } }, true);
  on("dragover", (e) => { e.dataTransfer!.dropEffect = "copy"; over(getState().status === "ready"); });
  on("drop", (e) => { over(false); addPicture([...e.dataTransfer!.files].find((f) => f.type.startsWith("image/"))!); });
  window.addEventListener("dragleave", (e) => { if (!e.relatedTarget) over(false); });
  window.addEventListener("focus", () => film?.lookAgain());
}
