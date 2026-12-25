import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { capture, findChrome, findSite, runHero, siteCandidates } from "../src/commands/hero.js";
import { gitRepo, plainRepo } from "./repo.js";

// A fixture site with an endless animation, a finite one and a transition, so a capture that did not
// settle them would differ from run to run.
const PAGE = `<!doctype html><html><head><style>
body { margin: 0; font: 32px system-ui, sans-serif; background: #f6f4ff; }
.spin { display: inline-block; animation: spin 1.3s linear infinite; }
.grow { animation: grow 4s ease-out forwards; width: 10px; height: 40px; background: #5b4bd6; }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes grow { to { width: 600px; } }
</style></head><body><h1><span class="spin">*</span> Fixture site</h1><div class="grow"></div></body></html>`;

let server: Server;
let site: string;
beforeAll(async () => {
  server = createServer((_, res) => res.writeHead(200, { "content-type": "text/html" }).end(PAGE));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const chrome = findChrome();
const lines = () => {
  const out: string[] = [];
  return { out, log: (l: string) => void out.push(l) };
};

/** A git repo with one commit, its readmerlin.json pointing at the fixture site. */
function siteRepo(): string {
  const dir = gitRepo("# tidy\n", { "readmerlin.json": JSON.stringify({ site }) });
  execFileSync("git", ["-C", dir, "add", "-A"]);
  execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", "site"]);
  return dir;
}

describe("readmerlin hero: a repository with a live site", () => {
  it.skipIf(!chrome)("writes the hero picture and its sidecar, and two runs on the same site give the same bytes", async () => {
    const dir = siteRepo();
    const { out, log } = lines();
    expect(await runHero(dir, { log, now: new Date("2026-12-19T12:00:00Z") })).toBe(0);
    const png = join(dir, "assets/readme/hero.png");
    const first = readFileSync(png);
    expect(first.subarray(1, 4).toString()).toBe("PNG");
    expect(first.readUInt32BE(16)).toBe(1280);
    expect(first.readUInt32BE(20)).toBe(800);
    const sidecar = JSON.parse(readFileSync(join(dir, "assets/readme/hero.capture.json"), "utf8"));
    const head = execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    expect(sidecar).toMatchObject({ site, viewport: { width: 1280, height: 800 }, scale: 1, date: "2026-12-19", commit: head });
    expect(typeof sidecar.commitDate).toBe("string");
    expect(out.join("\n")).toMatch(new RegExp(`site commit ${head.slice(0, 7)}`));
    expect(await runHero(dir, { log })).toBe(0);
    expect(readFileSync(png).equals(first)).toBe(true);
  }, 120_000);
});

describe("readmerlin hero: a repository with no site", () => {
  it("writes no hero and says so in one plain line, with no error", async () => {
    const dir = plainRepo({ "README.md": "# tidy\n", "package.json": JSON.stringify({ homepage: "https://github.com/owner/tidy#readme" }) });
    const { out, log } = lines();
    expect(await runHero(dir, { log })).toBe(0);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/^No live site found, so no hero was written\./);
    expect(existsSync(join(dir, "assets"))).toBe(false);
  });
});

describe("where the site is looked for", () => {
  it("takes readmerlin.json's site, then a homepage that is not the GitHub repo page, then the Pages address", () => {
    const dir = gitRepo("# tidy\n", { "readmerlin.json": JSON.stringify({ site: "https://tidy.example/" }), "package.json": JSON.stringify({ homepage: "https://docs.tidy.example/" }) }, "https://github.com/Owner/tidy.git");
    expect(siteCandidates(dir)).toEqual(["https://tidy.example/", "https://docs.tidy.example/", "https://owner.github.io/tidy/"]);
  });
  it("gives a user site its root address, skips a non-web value, and has no Pages address off GitHub", () => {
    expect(siteCandidates(gitRepo("# x\n", { "package.json": JSON.stringify({ homepage: "tidy" }) }, "git@github.com:Owner/owner.github.io.git"))).toEqual(["https://owner.github.io/"]);
    expect(siteCandidates(gitRepo("# x\n", {}, "https://gitlab.com/owner/tidy.git"))).toEqual([]);
    expect(siteCandidates(plainRepo({ "package.json": "{not json" }))).toEqual([]);
  });
  it("stops with the config error when readmerlin.json is not valid JSON", async () => {
    const dir = plainRepo({ "readmerlin.json": "{not json" });
    expect(() => siteCandidates(dir)).toThrow(/Config is not valid JSON/);
    await expect(runHero(dir, { log: () => {} })).rejects.toThrow(/Config is not valid JSON/);
  });
  it("uses the first address that answers with a page", async () => {
    const fake = (async (url: string) => {
      if (url.includes("down")) throw new Error("refused");
      return { ok: !url.includes("missing") };
    }) as unknown as typeof fetch;
    expect(await findSite(["https://down.example/", "https://missing.example/", "https://up.example/"], fake)).toBe("https://up.example/");
    expect(await findSite(["https://missing.example/"], fake)).toBeUndefined();
  });
});

describe("which browser captures", () => {
  it("takes CHROME_PATH when it names a file, else the first usual install path, else none", () => {
    expect(findChrome({ CHROME_PATH: "/x/chrome" }, (p) => p === "/x/chrome")).toBe("/x/chrome");
    expect(findChrome({ CHROME: "/y/chrome" }, (p) => p === "/y/chrome")).toBe("/y/chrome");
    expect(findChrome({ CHROME_PATH: "/x/gone" }, (p) => p === "/usr/bin/chromium")).toBe("/usr/bin/chromium");
    expect(findChrome({}, () => false)).toBeUndefined();
  });
  it("stops with a line naming CHROME_PATH when the site answers but no browser is found", async () => {
    const { out, log } = lines();
    const dir = plainRepo({ "readmerlin.json": JSON.stringify({ site: "https://tidy.example/" }) });
    expect(await runHero(dir, { log, fetch: (async () => ({ ok: true })) as unknown as typeof fetch, findChrome: () => undefined })).toBe(2);
    expect(out[0]).toMatch(/no Chrome or Chromium to capture it\. Set CHROME_PATH/);
  });
});

// A stand-in for Chrome that speaks the debugging pipe, so each way a capture can go wrong runs without a browser.
const FAKE = `#!/usr/bin/env node
const fs = require("node:fs");
const mode = process.env.FAKE_CHROME_MODE;
const out = fs.createWriteStream(null, { fd: 4 });
const say = (m) => out.write(JSON.stringify(m) + "\\0");
let buf = "";
let shots = 0;
fs.createReadStream(null, { fd: 3, encoding: "utf8" }).on("data", (chunk) => {
  buf += chunk;
  for (let end = buf.indexOf("\\0"); end >= 0; end = buf.indexOf("\\0")) {
    const m = JSON.parse(buf.slice(0, end));
    buf = buf.slice(end + 1);
    if (m.method === "Browser.close" && mode !== "hang") process.exit(0);
    if (m.method === "Page.enable" && mode === "exit") process.exit(1);
    if (m.method === "Page.enable" && mode === "hang") continue;
    if (m.method === "Page.enable" && mode === "error") { say({ id: m.id, error: { message: "boom" } }); continue; }
    if (m.method === "Target.createTarget") say({ id: m.id, result: { targetId: "t" } });
    else if (m.method === "Target.attachToTarget") say({ id: m.id, result: { sessionId: "s" } });
    else if (m.method === "Page.navigate" && mode === "navfail") say({ id: m.id, result: { errorText: "net::ERR_NAME_NOT_RESOLVED" } });
    else if (m.method === "Page.navigate") { say({ id: m.id, result: { frameId: "f" } }); say({ method: "Page.loadEventFired", params: {}, sessionId: "s" }); }
    else if (m.method === "Page.captureScreenshot") say({ id: m.id, result: { data: Buffer.from(mode === "flicker" && ++shots < 3 ? "early frame " + shots : "fake png").toString("base64") } });
    else say({ id: m.id });
  }
});
`;

describe("a capture that goes wrong", () => {
  let fake: string;
  beforeAll(() => {
    fake = join(plainRepo({ "chrome.cjs": FAKE }), "chrome.cjs");
    chmodSync(fake, 0o755);
  });
  afterEach(() => {
    delete process.env.FAKE_CHROME_MODE;
  });
  const mode = (m: string) => (process.env.FAKE_CHROME_MODE = m);

  it("returns the bytes the browser sends, and writes them outside a git repository with no site commit", async () => {
    mode("ok");
    expect((await capture(fake, "https://tidy.example/")).toString()).toBe("fake png");
    const dir = plainRepo({ "readmerlin.json": JSON.stringify({ site: "https://tidy.example/" }) });
    const { out, log } = lines();
    expect(await runHero(dir, { log, findChrome: () => fake, fetch: (async () => ({ ok: true })) as unknown as typeof fetch })).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, "assets/readme/hero.capture.json"), "utf8"))).toMatchObject({ commit: null, commitDate: null });
    expect(out[0]).toMatch(/outside a git repository\.$/);
  });
  it("takes shots until two in a row agree, so a frame painted before the settle step is not kept", async () => {
    mode("flicker");
    expect((await capture(fake, "https://tidy.example/")).toString()).toBe("fake png");
  });
  it("names a page that did not load", async () => {
    mode("navfail");
    await expect(capture(fake, "https://gone.example/")).rejects.toThrow("https://gone.example/ did not load: net::ERR_NAME_NOT_RESOLVED");
  });
  it("passes on the browser's own error", async () => {
    mode("error");
    await expect(capture(fake, "https://tidy.example/")).rejects.toThrow("boom");
  });
  it("says so when the browser stops early", async () => {
    mode("exit");
    await expect(capture(fake, "https://tidy.example/")).rejects.toThrow("Chrome stopped before the capture finished.");
  });
  it("gives up after its time limit", async () => {
    mode("hang");
    await expect(capture(fake, "https://tidy.example/", 500)).rejects.toThrow("The capture took longer than 0.5 seconds.");
  });
  it("says so when the browser does not start", async () => {
    await expect(capture(join(fake, "..", "no-such-chrome"), "https://tidy.example/")).rejects.toThrow(/^Chrome did not start: /);
  });
});
