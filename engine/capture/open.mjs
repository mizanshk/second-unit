// Opening the page that is to be filmed. The studio's first look at a page uses this too, so what it lets through can be filmed.

// A site on this computer often speaks https with a certificate it made for itself.
export const isHere = (url) => /^(localhost|[\w.-]+\.localhost|127(\.\d+){3}|\[::1\])$/.test(new URL(url).hostname);

// A picture or a script may never arrive. So the page gets `patience` ms to load, and after that it is enough that there
// is something to see. One that shows nothing at all fails after `last` ms more.
export async function openPage(page, url, patience, last) {
  await page.goto(url, { waitUntil: "commit", timeout: patience + last });
  await loaded(page, patience, last);
}
export const loaded = (page, patience, last) => page.waitForLoadState("load", { timeout: patience })
  .catch(() => page.waitForFunction(() => document.readyState !== "loading" || document.body?.innerText.trim(), null, { timeout: last }));
// What the browser says to whoever asked a page something while it went on to another address.
export const GONE = /Execution context was destroyed|Cannot find context/;

// What comes of it, or after `ms` what `late` says.
export function within(what, ms, late = () => {}) {
  let timer;
  return Promise.race([what, new Promise((ok) => { timer = setTimeout(() => ok(late()), ms); })]).finally(() => clearTimeout(timer));
}

// A font may never arrive either. A picture waits for the fonts of its page, as the browser would, but not for ever.
process.env.PW_TEST_SCREENSHOT_NO_FONTS_READY = "1";   // so that only this one waits
const FONTS = 5000, without = new WeakSet();   // ms; pages that go without
export async function picture(page, how) {
  if (!without.has(page)) await within(page.evaluate(() => document.fonts.ready.then(() => {})).catch(() => {}), FONTS, () => without.add(page));
  return page.screenshot(how);
}

// Whether the page has turned into one that asks who you are. Asked for by its own address, a sign-in page is a page like any other.
export async function sentAway(page, url) {
  const bare = (u) => { const { hostname, pathname, hash } = new URL(u); return hostname.replace(/^www\./, "") + pathname.replace(/\/$/, "") + hash; }, now = bare(page.url());
  return now !== bare(url) && (/\b(log|sign)[-_]?(in|on)\b|\/(auth|sso)\b/i.test(now) || await page.locator("input[type=password]:visible").count() > 0);
}
