import { spawn } from "node:child_process";
import { EventEmitter, once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import { loadConfig } from "../check/config.js";
import { headCommit, remoteOf } from "../context/git.js";

/** The capture settings. A fixed viewport, scale and settle step, so the same site gives the same picture. */
export const VIEWPORT = { width: 1280, height: 800 };
export const SCALE = 1;
/** How long the page may run after its load event and its fonts, before its animations are settled. */
export const SETTLE_MS = 1000;
/** How many more shots a capture may take while it waits for two in a row to agree. */
const SHOTS = 10;
export const HERO_DIR = join("assets", "readme");

function packageHomepage(root: string): unknown {
  try {
    return (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as Record<string, unknown>).homepage;
  } catch {
    return undefined;
  }
}

/** The addresses that may hold the repository's live site, in the order they are tried: the site field of readmerlin.json, the homepage field of package.json, then the GitHub Pages address of the origin remote. */
export function siteCandidates(root: string): string[] {
  const out: string[] = [];
  for (const v of [loadConfig(undefined, root).site, packageHomepage(root)]) {
    // A homepage that points back at the repository on GitHub is its README, not a site.
    if (typeof v === "string" && /^https?:\/\//i.test(v) && !/^https?:\/\/(www\.)?github\.com\//i.test(v)) out.push(v);
  }
  const { host, owner, name } = remoteOf(root);
  if (host === "github.com" && owner && name) {
    const user = owner.toLowerCase();
    out.push(name.toLowerCase() === `${user}.github.io` ? `https://${user}.github.io/` : `https://${user}.github.io/${name}/`);
  }
  return out;
}

/** The first candidate that answers with a page, or undefined when none does. */
export async function findSite(candidates: string[], fetchImpl: typeof fetch): Promise<string | undefined> {
  for (const url of candidates) {
    try {
      const res = await fetchImpl(url, { redirect: "follow", signal: AbortSignal.timeout(10_000) });
      if (res.ok) return url;
    } catch {
      /* not reachable: try the next one */
    }
  }
  return undefined;
}

const CHROME_PATHS = [
  "/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
];

/** CHROME_PATH, else CHROME, when it names a file, else the first browser found at a usual install path. */
export function findChrome(env: NodeJS.ProcessEnv = process.env, exists: (p: string) => boolean = existsSync): string | undefined {
  const named = [env.CHROME_PATH, env.CHROME].find((p) => p && exists(p));
  if (named) return named;
  return CHROME_PATHS.find((p) => exists(p));
}

// Runs in the page: wait for fonts and a short settle time, then finish every animation that ends and
// cancel every endless one, so the picture does not depend on the moment it is taken.
const SETTLE = `(async () => {
  await document.fonts.ready;
  await new Promise((r) => setTimeout(r, ${SETTLE_MS}));
  const style = document.createElement("style");
  style.textContent = "*, *::before, *::after { caret-color: transparent !important; }";
  document.documentElement.append(style);
  for (const a of document.getAnimations()) {
    try { a.finish(); } catch { a.cancel(); }
  }
  window.scrollTo(0, 0);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
})()`;

/** The first screen of url as PNG bytes, taken by a headless Chrome driven over its debugging pipe. */
export async function capture(chrome: string, url: string, timeoutMs = 60_000): Promise<Buffer> {
  const profile = mkdtempSync(join(tmpdir(), "readmerlin-chrome-"));
  const child = spawn(
    chrome,
    ["--headless=new", "--remote-debugging-pipe", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--mute-audio", "--force-prefers-reduced-motion", `--window-size=${VIEWPORT.width},${VIEWPORT.height}`, "about:blank"],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] },
  );
  const toChrome = child.stdio[3] as Writable;
  const fromChrome = child.stdio[4] as Readable;
  const waiting = new Map<number, { resolve: (v: Record<string, unknown>) => void; reject: (e: Error) => void }>();
  // Page events go out here, so a step can wait for one with once().
  const events = new EventEmitter();
  let fail!: (e: Error) => void;
  const failed = new Promise<never>((_, reject) => (fail = reject));
  // Nothing may stay unhandled when the capture ends before a step awaits this.
  failed.catch(() => {});
  const stop = (e: Error) => {
    for (const w of waiting.values()) w.reject(e);
    waiting.clear();
    fail(e);
  };
  // A write to a browser that has gone fails with EPIPE; its exit, or its spawn error, already says why.
  toChrome.on("error", () => {});
  child.on("error", (e) => stop(new Error(`Chrome did not start: ${e.message}`)));
  child.on("exit", () => stop(new Error("Chrome stopped before the capture finished.")));
  const timer = setTimeout(() => stop(new Error(`The capture took longer than ${timeoutMs / 1000} seconds.`)), timeoutMs);
  let buf = "";
  fromChrome.setEncoding("utf8");
  fromChrome.on("data", (chunk: string) => {
    buf += chunk;
    for (let end = buf.indexOf("\0"); end >= 0; end = buf.indexOf("\0")) {
      const msg = JSON.parse(buf.slice(0, end)) as { id?: number; method?: string; result?: Record<string, unknown>; error?: { message: string } };
      buf = buf.slice(end + 1);
      if (msg.method) events.emit(msg.method);
      const w = msg.id === undefined ? undefined : waiting.get(msg.id);
      if (!w) continue;
      waiting.delete(msg.id as number);
      if (msg.error) w.reject(new Error(msg.error.message));
      else w.resolve(msg.result ?? {});
    }
  });
  let next = 0;
  const send = (method: string, params: Record<string, unknown> = {}, sessionId?: string) =>
    Promise.race([
      failed,
      new Promise<Record<string, unknown>>((resolve, reject) => {
        const id = ++next;
        waiting.set(id, { resolve, reject });
        toChrome.write(JSON.stringify({ id, method, params, sessionId }) + "\0");
      }),
    ]);
  try {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = (await send("Target.attachToTarget", { targetId, flatten: true })) as { sessionId: string };
    const page = (method: string, params?: Record<string, unknown>) => send(method, params, sessionId);
    await page("Page.enable");
    await page("Emulation.setDeviceMetricsOverride", { width: VIEWPORT.width, height: VIEWPORT.height, deviceScaleFactor: SCALE, mobile: false });
    await page("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    const load = once(events, "Page.loadEventFired");
    const nav = await page("Page.navigate", { url });
    if (nav.errorText) throw new Error(`${url} did not load: ${String(nav.errorText)}`);
    await Promise.race([failed, load]);
    await page("Runtime.evaluate", { expression: SETTLE, awaitPromise: true });
    // A busy machine can paint a frame from before the settle step: take shots until two in a row agree.
    const shot = async () => Buffer.from(((await page("Page.captureScreenshot", { format: "png" })) as { data: string }).data, "base64");
    let png = await shot();
    for (let i = 0; i < SHOTS; i++) {
      const again = await shot();
      if (again.equals(png)) break;
      png = again;
    }
    return png;
  } finally {
    clearTimeout(timer);
    child.removeAllListeners("exit");
    // Let the browser close its own profile before it is removed; a browser that does not close in time is stopped.
    if (child.pid !== undefined && child.exitCode === null && child.signalCode === null) {
      toChrome.write(JSON.stringify({ id: ++next, method: "Browser.close" }) + "\0");
      await new Promise<void>((resolve) => {
        const kill = setTimeout(() => {
          child.kill("SIGKILL");
          resolve();
        }, 3000);
        child.once("exit", () => {
          clearTimeout(kill);
          resolve();
        });
      });
    }
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

export interface HeroOptions {
  fetch?: typeof fetch;
  findChrome?: () => string | undefined;
  now?: Date;
  log?: (line: string) => void;
}

/** Capture the repository's live site as the README hero: assets/readme/hero.png and its sidecar, hero.capture.json. */
export async function runHero(root: string, opts: HeroOptions = {}): Promise<number> {
  const log = opts.log ?? ((line: string) => console.log(line));
  const site = await findSite(siteCandidates(root), opts.fetch ?? fetch);
  if (!site) {
    log("No live site found, so no hero was written. readmerlin looked at the site field of readmerlin.json, the homepage field of package.json and the GitHub Pages address.");
    return 0;
  }
  const chrome = (opts.findChrome ?? findChrome)();
  if (!chrome) {
    log(`Found the site ${site}, but no Chrome or Chromium to capture it. Set CHROME_PATH to the browser's program file.`);
    return 2;
  }
  const png = await capture(chrome, site);
  const head = headCommit(root);
  const dir = join(root, HERO_DIR);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "hero.png"), png);
  const sidecar = {
    site,
    viewport: VIEWPORT,
    scale: SCALE,
    settleMs: SETTLE_MS,
    date: (opts.now ?? new Date()).toISOString().slice(0, 10),
    commit: head?.commit ?? null,
    commitDate: head?.date ?? null,
  };
  writeFileSync(join(dir, "hero.capture.json"), JSON.stringify(sidecar, null, 2) + "\n");
  log(`Wrote ${join(HERO_DIR, "hero.png")} and ${join(HERO_DIR, "hero.capture.json")} from ${site}, at ${VIEWPORT.width}x${VIEWPORT.height}, scale ${SCALE}${head ? `, site commit ${head.commit.slice(0, 7)}` : ", outside a git repository"}.`);
  return 0;
}
