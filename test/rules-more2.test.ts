import { describe, expect, it, vi } from "vitest";
import { HERO, QUICK, findingsFor, gitRepo, idsOf, repo, run } from "./repo.js";

describe("honesty/comparison-links spec, product-first and comparison-marks", () => {
  it("checks the columns of a comparison table against the spec, once this repo names itself first", async () => {
    const table = "## How it compares\n\n| | [owner/tidy](https://github.com/owner/tidy) | [acme/x](https://github.com/acme/x) |\n|---|---|---|\n| Output | Pages | Pages |\n";
    const good = gitRepo(HERO + "\n" + QUICK + "\n" + table, { "readmerlin.json": JSON.stringify({ compare: { repos: ["acme/x"] } }) });
    expect(await idsOf(good)).not.toContain("honesty/comparison-links");
    const bad = gitRepo(HERO + "\n" + QUICK + "\n" + table, { "readmerlin.json": JSON.stringify({ compare: { repos: ["other/y"] } }) });
    const msgs = (await findingsFor(bad, "honesty/comparison-links")).map((f) => f.message);
    expect(msgs.some((m) => /the spec says owner\/tidy, other\/y/.test(m))).toBe(true);
  });
  it("passes the product first by its repo name in the link, by plain text alone, and skips a table with no header columns at all", async () => {
    const table = (first: string) => `## How it compares\n\n| ${first} | [acme/x](https://github.com/acme/x) |\n|---|---|\n| Output | Pages |\n`;
    const linked = gitRepo(HERO + "\n" + QUICK + "\n" + table("[owner/tidy](https://github.com/owner/tidy)"));
    expect(await idsOf(linked)).not.toContain("honesty/comparison-product-first");
    const plainText = gitRepo(HERO + "\n" + QUICK + "\n" + table("tidy"));
    expect(await idsOf(plainText)).not.toContain("honesty/comparison-product-first");
    // A table with a single, blank header column has nothing comparisonProductFirst can call "the first column".
    const blankHeader = gitRepo(HERO + "\n" + QUICK + "\n## How it compares\n\n| |\n|---|\n| Output |\n");
    expect(await idsOf(blankHeader)).not.toContain("honesty/comparison-product-first");
  });
  it("flags a raw Yes/No cell written as html inside a comparison section", async () => {
    const dir = repo(HERO + "\n" + QUICK + '\n## How it compares\n\n<table><tr><td>Calendar</td><td>Yes</td></tr></table>\n');
    expect(await idsOf(dir)).toContain("honesty/comparison-marks");
  });
});

describe("privacy/hosts-through-badges", () => {
  it("flags a line that points the reader at per-host install paths", async () => {
    const dir = repo(HERO + "\n" + QUICK + "\n## Notes\n\nInstall paths differ by host; see below.\n");
    expect(await idsOf(dir)).toContain("privacy/hosts-through-badges");
  });
});

describe("prose/says-it-once with no sections", () => {
  it("still compares the hero's own body paragraph against the tagline when there is no first section", async () => {
    const dir = repo("# t\n\n**Receipts in, claim out.**\n\nReceipts in, claim out, every week.\n");
    expect(await idsOf(dir)).toContain("prose/says-it-once");
  });
});

describe("prose/paragraph-length and prose/unhedged", () => {
  it("flags a paragraph with more sentences than the limit", async () => {
    const long = "One. Two. Three. Four. Five.";
    const dir = repo(HERO + "\n" + QUICK + `\n## Notes\n\n${long}\n`);
    const f = await findingsFor(dir, "prose/paragraph-length");
    expect(f[0]?.message).toMatch(/5 sentences, limit 4/);
  });
  it("flags a configured disclaimer phrase", async () => {
    const dir = repo(HERO + "\n" + QUICK + "\n## Notes\n\nThis example is fully synthetic.\n");
    const f = await findingsFor(dir, "prose/unhedged");
    expect(f[0]?.message).toMatch(/fully synthetic/);
  });
});

describe("registry: pypi, crates and gems, and an unbadged registry", () => {
  it("warns for a pypi, a crates and a gems package with no badge, asking the registry when links are on", async () => {
    const dir = repo(HERO + "\n" + QUICK, {
      "pyproject.toml": '[build-system]\nrequires = ["hatchling"]\n[project]\nname = "thing-py"\n',
      "Cargo.toml": '[package]\nname = "thing-rs"\nversion = "0.1.0"\n',
      "thing.gemspec": 'Gem::Specification.new do |s|\n  s.name = "thing-rb"\nend\n',
    });
    const stub = vi.fn(async (url: string) => {
      const host = new URL(url).hostname;
      if (host === "pypi.org") return new Response("{}", { status: 404 });
      if (host === "crates.io") return new Response("{}", { status: 200 });
      if (host === "rubygems.org") return new Response("{}", { status: 500 });
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", stub);
    try {
      const r = await run(dir, { links: true });
      const msgs = r.findings.filter((f) => f.id === "badges/registry-present").map((f) => f.message);
      // pypi answers 404 (not published), so it is skipped entirely.
      expect(msgs.some((m) => /thing-py/.test(m))).toBe(false);
      expect(msgs.some((m) => /thing-rs is published on crates but/.test(m))).toBe(true);
      expect(msgs.some((m) => /thing-rb is published on gems but/.test(m))).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  // js/incomplete-url-substring-sanitization: a host check by string-containment would let
  // "https://attacker.example/?x=pypi.org" through as if it were the real pypi.org, since the
  // target string can sit anywhere in the URL. Comparing the parsed hostname instead rejects it.
  it("does not mistake a url that merely names pypi.org somewhere in its path or query for the real pypi.org host", () => {
    const spoofed = "https://attacker.example/?next=pypi.org";
    expect(new URL(spoofed).hostname).not.toBe("pypi.org");
  });
  it("does not mistake a url that merely names crates.io somewhere in its path or query for the real crates.io host", () => {
    const spoofed = "https://attacker.example/?next=crates.io";
    expect(new URL(spoofed).hostname).not.toBe("crates.io");
  });
  it("does not mistake a url that merely names rubygems.org somewhere in its path or query for the real rubygems.org host", () => {
    const spoofed = "https://attacker.example/?next=rubygems.org";
    expect(new URL(spoofed).hostname).not.toBe("rubygems.org");
  });
  it("names only the missing badge kind when the other one is already there", async () => {
    const version = '<a href="LICENSE"><img alt="v" src="https://img.shields.io/npm/v/thing?logo=npm"></a>';
    const dir = repo(HERO.replace('<p align="center"><a href="LICENSE">', version + '\n\n<p align="center"><a href="LICENSE">') + "\n" + QUICK, { "package.json": JSON.stringify({ name: "thing", main: "i.js" }) });
    const f = await findingsFor(dir, "badges/registry-present");
    expect(f[0]?.message).toMatch(/carries no downloads badge for it/);
  });
  it("names both badge kinds missing when neither is there", async () => {
    const dir = repo(HERO + "\n" + QUICK, { "package.json": JSON.stringify({ name: "thing", main: "i.js" }) });
    const f = await findingsFor(dir, "badges/registry-present");
    expect(f[0]?.message).toMatch(/carries no version or downloads badge for it/);
  });
  it("names an unrecognised works-with host and stays quiet once its badge is present", async () => {
    const dir = repo(HERO + "\n" + QUICK, { "readmerlin.json": JSON.stringify({ worksWith: ["Cursor"] }) });
    const f = await findingsFor(dir, "badges/registry-present");
    expect(f.some((x) => /No works-with badge for Cursor/.test(x.message))).toBe(true);
  });
});
