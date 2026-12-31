// A page of the film with other values of its own, or with its clicks at other times: its picture is taken again, and then the scenes that show the page turn
// to the new one. One at a time for each page, the newest; the older one is let go of.
import { film } from "../stage";
import { asCss, controlOf, getState, isDragging, onWaiting, pageIn, request, same, sentence, set, settle, subscribe, turnPage, type Page, type Waiting } from "../store";
import { toast } from "../Toasts";
import { askToMove } from "../clicks/ask";

const begun = new Map<string, Waiting & { over: AbortController }>(), first = (dir: string) => dir.replace(/@\d+$/, "");   // the folder of the page all of them come from

onWaiting(() => {
  for (const [dir, wants] of Object.entries(getState().waiting)) { const b = begun.get(dir); if (!b || b.values !== wants.values || b.times !== wants.times) filmWith(dir, wants); }
});
subscribe((s, before) => { if (s.waiting !== before.waiting) for (const [dir, { over }] of begun) if (!s.waiting[dir]) { over.abort(); begun.delete(dir); } });   // it is there, or was undone

async function filmWith(dir: string, { values, times }: Waiting) {
  const over = new AbortController(), { signal } = over, { waiting, past, data } = getState();
  begun.get(dir)?.over.abort(); begun.set(dir, { values, times, over });
  set({ waiting: { ...waiting, [dir]: { values, times, past } } });
  const itself = (name: string, value: string) => { const c = controlOf(getState(), name); return c?.value !== undefined && value === asCss(c, c.value); };   // what the page has by itself needs no saying
  const page = pageIn(getState(), dir), timesOf = (p?: Page) => p?.steps?.map((s) => s.at), vars = Object.fromEntries(Object.entries({ ...page?.vars, ...values }).filter(([name, value]) => !itself(name, value)));
  const known = data!.pages.find((p) => first(p.plate) === first(dir) && p.again === page?.again && same(p.vars ?? {}, vars) && same(timesOf(p), times ?? timesOf(page)));
  if (known) return turnPage(dir, known.plate);   // back and forth between two of them needs no camera
  try {
    const res = await request("POST", "again/with", { plate: dir, vars, times }, { signal }), { page, trouble } = JSON.parse((await res.text()).trim().split("\n").at(-1)!) as { page?: Page; trouble?: { title: string; detail: string; stopped?: true } };
    if (!page) throw Object.assign(new Error(trouble ? `${sentence(trouble.title)} ${trouble.detail}` : "The studio has stopped"), trouble);
    await film!.learn([page.plate]);
    while (isDragging() && !signal.aborted) await new Promise((ok) => setTimeout(ok, 100));   // so it is a step of its own to undo
    settle();   // which may begin another one
    if (signal.aborted) return;
    const { data } = getState();
    set({ data: { ...data!, pages: [...data!.pages.filter((p) => p.plate !== page.plate), page] } });
    turnPage(dir, page.plate);
  } catch (e) {
    if (signal.aborted) return;
    const { [dir]: _, ...waiting } = getState().waiting;
    set({ waiting });
    if (times && (e as { stopped?: true }).stopped) return askToMove(dir, times);
    toast({ id: "control", text: `${times ? "" : "Couldn’t update the page. "}${sentence((e as Error).message)}`, error: true });
  }
}
