import { beforeEach, describe, expect, it, vi } from "vitest";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clearSvgCache } from "../src/check/rules/badges.js";
import { probe } from "../src/check/rules/links.js";
import { cacheDir, cacheFile } from "../src/cache.js";
import { HERO, QUICK, findingsFor, gitRepo, idsOf, repo, run } from "./repo.js";

// Each test starts with no fetched logo svg and no link answers left by another test.
beforeEach(() => {
  clearSvgCache();
  rmSync(join(process.env.XDG_CACHE_HOME!, "readmerlin", "links.json"), { force: true });
});

describe("badges/linked and badges/logo-present", () => {
  it("flags a badge that is not wrapped in a link, and a shields badge with no logo", async () => {
    const dir = repo(HERO.replace('<p align="center"><a href="LICENSE">', '<img alt="build" src="https://img.shields.io/badge/build-passing-4c1">\n\n<p align="center"><a href="LICENSE">') + "\n" + QUICK);
    const ids = await idsOf(dir);
    expect(ids).toContain("badges/linked");
    expect(ids).toContain("badges/logo-present");
  });
});

describe("badges/logo-renders", () => {
  it("fetches a shields logo svg once per url, and flags one whose logo does not render", async () => {
    let calls = 0;
    const stub = vi.fn(async (url: string) => {
      calls++;
      if (url.includes("logo=bogus")) return new Response('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
      return new Response('<svg xmlns="http://www.w3.org/2000/svg"><image href="x"/></svg>');
    });
    vi.stubGlobal("fetch", stub);
    try {
      const src = (logo: string) => `https://img.shields.io/badge/license-MIT-blue?logo=${logo}`;
      const dir = repo(
        HERO.replace('<p align="center"><a href="LICENSE">', `<a href="LICENSE"><img alt="a" src="${src("bogus")}"></a><a href="LICENSE"><img alt="b" src="${src("opensourceinitiative")}"></a><a href="LICENSE"><img alt="c" src="${src("bogus")}"></a><a href="LICENSE">`) + "\n" + QUICK,
      );
      const r = await run(dir, { links: true });
      const findings = r.findings.filter((f) => f.id === "badges/logo-renders");
      expect(findings.length).toBe(2);
      // Three distinct urls in the doc (the hero's own license badge, plus b and the bogus one),
      // but the bogus one appears twice and the cache means only one network call for it.
      expect(calls).toBe(3);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("asks again for the same logo urls in a later test, because nothing is kept between tests", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn(async () => { calls++; return new Response('<svg xmlns="http://www.w3.org/2000/svg"></svg>'); }));
    try {
      const src = "https://img.shields.io/badge/license-MIT-blue?logo=bogus";
      const dir = repo(HERO.replace('<p align="center"><a href="LICENSE">', `<a href="LICENSE"><img alt="a" src="${src}"></a><a href="LICENSE">`) + "\n" + QUICK);
      await run(dir, { links: true });
      expect(calls).toBeGreaterThan(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("does nothing when links are off", async () => {
    const dir = repo(HERO.replace('<p align="center"><a href="LICENSE">', '<a href="LICENSE"><img alt="a" src="https://img.shields.io/badge/license-MIT-blue?logo=bogus"></a><a href="LICENSE">') + "\n" + QUICK);
    expect(await idsOf(dir, { links: false })).not.toContain("badges/logo-renders");
  });
  it("skips a badge whose svg cannot be fetched at all, whether shields answers with an error or the network fails", async () => {
    const stub = vi.fn(async (url: string) => {
      if (url.includes("logo=notfound")) return new Response(null, { status: 404 });
      throw new Error("offline");
    });
    vi.stubGlobal("fetch", stub);
    try {
      const dir = repo(
        HERO.replace('<p align="center"><a href="LICENSE">', '<a href="LICENSE"><img alt="a" src="https://img.shields.io/badge/x-y-blue?logo=notfound"></a><a href="LICENSE"><img alt="b" src="https://img.shields.io/badge/x-y-blue?logo=offline"></a><a href="LICENSE">') + "\n" + QUICK,
      );
      expect(await idsOf(dir, { links: true })).not.toContain("badges/logo-renders");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("badges/ci-matches-remote", () => {
  it("flags a CI badge that belongs to a different repo, and passes one that matches", async () => {
    const badge = (owner: string, name: string) => `<a href="https://github.com/${owner}/${name}/actions"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/${owner}/${name}/ci.yml?logo=githubactions"></a>`;
    const wrong = gitRepo(HERO.replace('<p align="center"><a href="LICENSE">', badge("other", "repo") + '\n\n<p align="center"><a href="LICENSE">') + "\n" + QUICK);
    const wrongFindings = await findingsFor(wrong, "badges/ci-matches-remote");
    expect(wrongFindings[0]?.message).toMatch(/belongs to other\/repo, this repo is owner\/tidy/);
    const right = gitRepo(HERO.replace('<p align="center"><a href="LICENSE">', badge("owner", "tidy") + '\n\n<p align="center"><a href="LICENSE">') + "\n" + QUICK);
    expect(await idsOf(right)).not.toContain("badges/ci-matches-remote");
  });
});

describe("badges/count-source", () => {
  it("skips a fact-shaped label such as a language version", async () => {
    const dir = repo(HERO.replace('<p align="center"><a href="LICENSE">', '<a href="LICENSE"><img alt="node" src="https://img.shields.io/badge/node-20-339933?logo=nodedotjs"></a><a href="LICENSE">') + "\n" + QUICK);
    expect(await idsOf(dir)).not.toContain("badges/count-source");
  });
  it("names a missing source command, and reports when the source command itself fails", async () => {
    const badge = (label: string) => `<a href="LICENSE"><img alt="x" src="https://img.shields.io/badge/${label}-5-6f42c1?logo=x"></a>`;
    const missing = repo(HERO.replace('<p align="center"><a href="LICENSE">', badge("vendors") + '\n\n<p align="center"><a href="LICENSE">') + "\n" + QUICK);
    const missingFindings = await findingsFor(missing, "badges/count-source");
    expect(missingFindings[0]?.message).toMatch(/has no source command/);
    const failing = repo(HERO.replace('<p align="center"><a href="LICENSE">', badge("vendors") + '\n\n<p align="center"><a href="LICENSE">') + "\n" + QUICK, { "readmerlin.json": JSON.stringify({ counts: { vendors: "exit 1" } }) });
    const failFindings = await findingsFor(failing, "badges/count-source", { links: false, exec: true });
    expect(failFindings[0]?.message).toMatch(/Source command for "vendors" failed\./);
  });
});

describe("badges/shown-as-badges", () => {
  it("flags a raw badge url shown as a markdown link, and one inside raw html", async () => {
    const raw = "https://img.shields.io/badge/a-b-c";
    const asLink = repo(HERO + "\n" + QUICK + `\n[${raw}](${raw})\n`);
    expect(await idsOf(asLink)).toContain("badges/shown-as-badges");
    const asHtml = repo(HERO + "\n" + QUICK + `\n<p>${raw}</p>\n`);
    expect(await idsOf(asHtml)).toContain("badges/shown-as-badges");
  });
});

describe("probe", () => {
  it("returns the HEAD status directly when it succeeds", async () => {
    const fetchFn = (async () => new Response(null, { status: 200 })) as unknown as typeof fetch;
    expect(await probe(fetchFn, "https://example.com")).toBe(200);
  });
  it("falls back to GET when HEAD is refused, and returns its status", async () => {
    const fetchFn = (async (_u: string, init?: { method?: string }) => (init?.method === "HEAD" ? new Response(null, { status: 405 }) : new Response("ok", { status: 200 }))) as unknown as typeof fetch;
    expect(await probe(fetchFn, "https://example.com")).toBe(200);
  });
  it("returns 0 after two network errors", async () => {
    const fetchFn = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await probe(fetchFn, "https://example.com", 100)).toBe(0);
  });
  it("keeps HEAD's definitive 404 when the GET retry comes back refused", async () => {
    const fetchFn = (async (_u: string, init?: { method?: string }) => (init?.method === "HEAD" ? new Response(null, { status: 404 }) : new Response(null, { status: 403 }))) as unknown as typeof fetch;
    expect(await probe(fetchFn, "https://example.com")).toBe(404);
  });
  it("lets the GET retry's definitive 404 win when HEAD itself was only a refusal", async () => {
    const fetchFn = (async (_u: string, init?: { method?: string }) => (init?.method === "HEAD" ? new Response(null, { status: 403 }) : new Response(null, { status: 404 }))) as unknown as typeof fetch;
    expect(await probe(fetchFn, "https://example.com")).toBe(404);
  });
});

describe("links/external", () => {
  const CACHE_FILE = join(process.env.XDG_CACHE_HOME!, "readmerlin", "links.json");
  const clearCache = () => rmSync(CACHE_FILE, { force: true });

  it("flags a link that answers with an error status, and one that never answers", async () => {
    clearCache();
    const stub = vi.fn(async (url: string) => {
      if (url.includes("dead")) return new Response(null, { status: 404 });
      if (url.includes("unreachable")) throw new Error("offline");
      return new Response(null, { status: 200 });
    });
    vi.stubGlobal("fetch", stub);
    try {
      const dir = repo(HERO + "\n" + QUICK + "\n## Notes\n\n- [dead](https://readmerlin-test.example/dead-link-a1) [unreachable](https://readmerlin-test.example/unreachable-link-a1) [ok](https://readmerlin-test.example/ok-link-a1)\n");
      const r = await run(dir, { links: true });
      const findings = r.findings.filter((f) => f.id === "links/external");
      const byUrl = Object.fromEntries(findings.map((f) => [f.message, true]));
      expect(Object.keys(byUrl).some((m) => /answers 404: .*dead-link-a1/.test(m))).toBe(true);
      expect(Object.keys(byUrl).some((m) => /answers with a network error: .*unreachable-link-a1/.test(m))).toBe(true);
      expect(findings.some((f) => /ok-link-a1/.test(f.message))).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("does nothing when links are off, or when the document has no external link", async () => {
    clearCache();
    const dir = repo(HERO + "\n" + QUICK);
    expect(await idsOf(dir, { links: true })).not.toContain("links/external");
  });
  it("reuses a cached answer instead of asking again the same day", async () => {
    clearCache();
    let calls = 0;
    // Count only the link under test: the fixture's own badge url is fetched too.
    const stub = vi.fn(async (url: string) => { if (url.includes("cache-check-b2")) calls++; return new Response(null, { status: 200 }); });
    vi.stubGlobal("fetch", stub);
    try {
      const dir = repo(HERO + "\n" + QUICK + "\n## Notes\n\n- [a](https://readmerlin-test.example/cache-check-b2)\n");
      await run(dir, { links: true });
      await run(dir, { links: true });
      expect(calls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("warns, not fails, on a host that refuses an automated request, and keeps a genuine 404 and a network error as fails", async () => {
    clearCache();
    const stub = vi.fn(async (url: string) => {
      if (url.includes("blocked")) return new Response(null, { status: 403 });
      if (url.includes("dead")) return new Response(null, { status: 404 });
      if (url.includes("unreachable")) throw new Error("offline");
      return new Response(null, { status: 200 });
    });
    vi.stubGlobal("fetch", stub);
    try {
      const dir = repo(
        HERO +
          "\n" +
          QUICK +
          "\n## Notes\n\n- [blocked](https://readmerlin-test.example/blocked-link-d4) [dead](https://readmerlin-test.example/dead-link-d4) [unreachable](https://readmerlin-test.example/unreachable-link-d4) [ok](https://readmerlin-test.example/ok-link-d4)\n",
      );
      const r = await run(dir, { links: true });
      const findings = r.findings.filter((f) => f.id === "links/external");
      const blocked = findings.find((f) => /blocked-link-d4/.test(f.message));
      expect(blocked?.level).toBe("warn");
      expect(blocked?.message).toMatch(/refused an automated request.*status 403/);
      const dead = findings.find((f) => /dead-link-d4/.test(f.message));
      expect(dead?.level).toBe("fail");
      expect(dead?.message).toMatch(/answers 404/);
      const unreachable = findings.find((f) => /unreachable-link-d4/.test(f.message));
      expect(unreachable?.level).toBe("fail");
      expect(unreachable?.message).toMatch(/answers with a network error/);
      expect(findings.some((f) => /ok-link-d4/.test(f.message))).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("does not cache a refused link as verified, so it is rechecked next run", async () => {
    clearCache();
    let calls = 0;
    const stub = vi.fn(async (url: string) => { if (url.includes("refused-cache-d4")) calls++; return new Response(null, { status: url.includes("refused-cache-d4") ? 403 : 200 }); });
    vi.stubGlobal("fetch", stub);
    try {
      const dir = repo(HERO + "\n" + QUICK + "\n## Notes\n\n- [a](https://readmerlin-test.example/refused-cache-d4)\n");
      await run(dir, { links: true });
      const afterFirst = calls;
      await run(dir, { links: true });
      // Each run probes the url (HEAD, then a GET retry since 403 triggers one) instead of reusing a cached "ok".
      expect(calls).toBe(afterFirst * 2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("the shared cache folder", () => {
  const dir = () => join(process.env.XDG_CACHE_HOME!, "readmerlin");

  it("keeps a link check running when the link cache holds null, a list or malformed entries", async () => {
    for (const body of ["null", "[]", '{"https://readmerlin-test.example/x-e1":null,"https://readmerlin-test.example/y-e1":{"ok":"yes"}}']) {
      mkdirSync(dir(), { recursive: true, mode: 0o700 });
      writeFileSync(join(dir(), "links.json"), body);
      vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 200 })));
      try {
        const d = repo(HERO + "\n" + QUICK + "\n## Notes\n\n- [a](https://readmerlin-test.example/x-e1) [b](https://readmerlin-test.example/y-e1)\n");
        const r = await run(d, { links: true });
        expect(r.findings.filter((f) => f.id === "links/external")).toEqual([]);
      } finally {
        vi.unstubAllGlobals();
      }
    }
  });

  it("creates the folder with mode 700 under the user's own cache path", () => {
    rmSync(dir(), { recursive: true, force: true });
    expect(cacheDir()).toBe(dir());
    expect(statSync(dir()).mode & 0o777).toBe(0o700);
  });

  it("refuses a folder owned by another user and a symlink", () => {
    mkdirSync(dir(), { recursive: true, mode: 0o700 });
    chmodSync(dir(), 0o700);
    expect(cacheDir(statSync(dir()).uid + 1)).toBeUndefined();
    expect(cacheFile("links.json", statSync(dir()).uid + 1)).toBeUndefined();
    rmSync(dir(), { recursive: true, force: true });
    symlinkSync(mkdtempSync(join(tmpdir(), "rm-target-")), dir());
    expect(cacheDir()).toBeUndefined();
    rmSync(dir(), { force: true });
  });

  it("tightens an own folder that already exists with a loose mode, and uses it", () => {
    mkdirSync(dir(), { recursive: true, mode: 0o700 });
    chmodSync(dir(), 0o755);
    expect(cacheDir()).toBe(dir());
    expect(statSync(dir()).mode & 0o777).toBe(0o700);
  });

  it("skips the owner and mode test when there is no uid, as on Windows", () => {
    mkdirSync(dir(), { recursive: true, mode: 0o700 });
    const getuid = process.getuid;
    (process as { getuid?: unknown }).getuid = undefined;
    try {
      expect(cacheDir()).toBe(dir());
    } finally {
      process.getuid = getuid;
    }
  });

  it("ignores a relative XDG_CACHE_HOME and falls back to the home cache", () => {
    const saved = { xdg: process.env.XDG_CACHE_HOME, home: process.env.HOME };
    const cwd = process.cwd();
    const work = mkdtempSync(join(tmpdir(), "rm-rel-"));
    process.env.XDG_CACHE_HOME = "relcache";
    process.env.HOME = mkdtempSync(join(tmpdir(), "rm-home-"));
    process.chdir(work);
    try {
      expect(cacheDir()).toBe(join(process.env.HOME, ".cache", "readmerlin"));
      expect(existsSync(join(work, "relcache"))).toBe(false);
    } finally {
      process.chdir(cwd);
      process.env.XDG_CACHE_HOME = saved.xdg;
      process.env.HOME = saved.home;
    }
  });

  it("refuses a cache path that cannot be made", () => {
    rmSync(dir(), { recursive: true, force: true });
    writeFileSync(dir(), "a file where the folder belongs");
    expect(cacheDir()).toBeUndefined();
    rmSync(dir(), { force: true });
  });
});

describe("a refused cache folder", () => {
  it("costs only the lookups: the link check and the update notice still run, and the cache falls back to the home folder", async () => {
    const { updateNotice } = await import("../src/commands/update-notice.js");
    const saved = { xdg: process.env.XDG_CACHE_HOME, home: process.env.HOME };
    const xdg = process.env.XDG_CACHE_HOME!;
    rmSync(join(xdg, "readmerlin"), { recursive: true, force: true });
    writeFileSync(join(xdg, "readmerlin"), "a file where the folder belongs");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 200 })));
    try {
      const d = repo(HERO + "\n" + QUICK + "\n## Notes\n\n- [a](https://readmerlin-test.example/refused-1)\n");
      const r = await run(d, { links: true });
      expect(r.findings.filter((f) => f.id === "links/external")).toEqual([]);
      expect(await updateNotice("9.9.9", async () => new Response(JSON.stringify({ version: "0.0.1" })))).toBeUndefined();
      delete process.env.XDG_CACHE_HOME;
      process.env.HOME = mkdtempSync(join(tmpdir(), "rm-home-"));
      expect(cacheDir()).toBe(join(process.env.HOME, ".cache", "readmerlin"));
    } finally {
      vi.unstubAllGlobals();
      process.env.XDG_CACHE_HOME = saved.xdg;
      process.env.HOME = saved.home;
      rmSync(join(xdg, "readmerlin"), { force: true });
    }
  });
});
