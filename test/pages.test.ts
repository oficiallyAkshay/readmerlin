import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { check } from "../src/check/index.js";
import { format, formatResults } from "../src/check/format.js";
import { expandPages } from "../src/commands/check.js";
import { plainRepo } from "./repo.js";

const SCRIPT = resolve(__dirname, "../skills/readmerlin/scripts/readmerlin.mjs");
const REPO_ROOT = resolve(__dirname, "..");

/** A synthetic repo: a real .git marker at its root, so gitRoot and expandPages find it, plus whatever files are given. */
function repo(files: Record<string, string>): string {
  const dir = plainRepo(files);
  mkdirSync(join(dir, ".git"));
  return dir;
}

const CLEAN_PAGE = "## Notes\n\nA plain sentence, joined with a comma.\n";

const result = (file: string, fails: number, warns: number, rules: number) =>
  ({ file, findings: [], fails, warns, ran: Array.from({ length: rules }, (_, i) => `r/${i}`) });

describe("summary line", () => {
  it("says 1 fail and 1 warning in the singular, 0 and 2 in the plural, in text and github", () => {
    expect(format(result("README.md", 0, 1, 57), "text")).toBe("README.md: 0 fails, 1 warning, 57 rules\n");
    expect(format(result("README.md", 1, 2, 1), "text")).toBe("README.md: 1 fail, 2 warnings, 1 rule\n");
    expect(format(result("README.md", 2, 0, 57), "github")).toBe("::notice::readmerlin README.md: 2 fails, 0 warnings, 57 rules\n");
  });

  it("keeps a blank line before the summary only when there are findings", () => {
    const r = { ...result("a.md", 1, 0, 1), findings: [{ id: "r/0", level: "fail" as const, message: "Bad.", line: 2 }] };
    expect(format(r, "text")).toBe("  2\tfail\tBad.  [r/0]\n\na.md: 1 fail, 0 warnings, 1 rule\n");
  });

  it("ends several files with one total line of files, fails and warnings", () => {
    const rs = [result("a.md", 1, 0, 19), result("b.md", 0, 0, 19), result("c.md", 2, 1, 19)];
    const text = formatResults(rs, "text");
    expect(text.endsWith("\nTotal: 3 files, 3 fails, 1 warning\n")).toBe(true);
    expect(text.match(/^Total:/gm)).toHaveLength(1);
    expect(formatResults(rs, "github").endsWith("::notice::readmerlin Total: 3 files, 3 fails, 1 warning\n")).toBe(true);
    expect(formatResults([result("a.md", 0, 0, 1), result("b.md", 0, 0, 1)], "text")).toBe("a.md: 0 fails, 0 warnings, 1 rule\nb.md: 0 fails, 0 warnings, 1 rule\n\nTotal: 2 files, 0 fails, 0 warnings\n");
  });
});

describe("formatResults", () => {
  it("keeps the single-file shape for one file, in every format", async () => {
    const dir = repo({ "a.md": CLEAN_PAGE });
    const r = await check(join(dir, "a.md"), { format: "json", links: false });
    expect(formatResults([r], "json")).toBe(format(r, "json"));
    expect(formatResults([r], "text")).toBe(format(r, "text"));
    expect(formatResults([r], "github")).toBe(format(r, "github"));
  });

  it("reports several files in turn, in text, github and json", async () => {
    const dir = repo({
      "a.md": "## Notes\n\nA dead link: [nope](missing.md).\n",
      "b.md": CLEAN_PAGE,
    });
    const ra = await check(join(dir, "a.md"), { format: "json", links: false });
    const rb = await check(join(dir, "b.md"), { format: "json", links: false });
    expect(ra.fails).toBeGreaterThan(0);
    expect(rb.fails).toBe(0);

    const text = formatResults([ra, rb], "text");
    expect(text).toContain(`${join(dir, "a.md")}: ${ra.fails} fail`);
    expect(text).toContain(`${join(dir, "b.md")}: ${rb.fails} fails`);

    const github = formatResults([ra, rb], "github");
    expect(github).toContain(`::notice::readmerlin ${join(dir, "a.md")}`);
    expect(github).toContain(`::notice::readmerlin ${join(dir, "b.md")}`);

    const json = JSON.parse(formatResults([ra, rb], "json"));
    expect(Array.isArray(json)).toBe(true);
    expect(json).toHaveLength(2);
    expect(json.map((r: { file: string }) => r.file)).toEqual([join(dir, "a.md"), join(dir, "b.md")]);
  });
});

describe("a page other than the README", () => {
  it("fails on a dead relative link in CONTRIBUTING", async () => {
    const dir = repo({ "CONTRIBUTING.md": "## Commands\n\nSee [the guide](docs/missing.md) for more.\n" });
    const r = await check(join(dir, "CONTRIBUTING.md"), { format: "json", links: false });
    expect(r.findings.map((f) => f.id)).toContain("links/relative");
    expect(r.fails).toBeGreaterThan(0);
  });

  it("fails on an em dash in a docs page", async () => {
    const dir = repo({ "docs/guide.md": "## Guide\n\nDo this — then that.\n" });
    const r = await check(join(dir, "docs/guide.md"), { format: "json", links: false });
    expect(r.findings.map((f) => f.id)).toContain("prose/plain-punctuation");
  });

  it("passes a docs page with a Quick start heading, since shape rules do not run on pages", async () => {
    const dir = repo({ "docs/guide.md": "## Quick start\n\nSay hello to the agent, in one plain sentence.\n" });
    const r = await check(join(dir, "docs/guide.md"), { format: "json", links: false });
    expect(r.findings.map((f) => f.id)).not.toContain("shape/earned-headings");
    expect(r.ran.some((id) => id.startsWith("shape/") || id.startsWith("hero/"))).toBe(false);
    expect(r.fails).toBe(0);
  });
});

describe("expandPages", () => {
  it("checks README.md and CONTRIBUTING.md when there is no docs folder", () => {
    const dir = repo({ "README.md": "# t\n", "CONTRIBUTING.md": "## Commands\n" });
    const { files, root } = expandPages(dir);
    expect(root).toBe(dir);
    expect(files).toEqual([join(dir, "README.md"), join(dir, "CONTRIBUTING.md")]);
  });

  it("prefers .github/CONTRIBUTING.md and adds every docs page", () => {
    const dir = repo({
      "README.md": "# t\n",
      "CONTRIBUTING.md": "## Root copy, not used\n",
      ".github/CONTRIBUTING.md": "## Commands\n",
      "docs/guide.md": "## Guide\n",
      "docs/nested/reference.md": "## Reference\n",
    });
    const { files } = expandPages(dir);
    expect(files).toEqual([join(dir, "README.md"), join(dir, ".github/CONTRIBUTING.md"), join(dir, "docs/guide.md"), join(dir, "docs/nested/reference.md")]);
  });

  it("finds a readme whose name is not exactly README.md", () => {
    const dir = repo({ "readme.md": "# t\n" });
    expect(expandPages(dir).files).toEqual([join(dir, "readme.md")]);
  });

  it("adds AGENTS.md right after README.md when the repo has one", () => {
    const dir = repo({ "README.md": "# t\n", "AGENTS.md": "# AGENTS.md\n", "CONTRIBUTING.md": "## Commands\n" });
    const { files } = expandPages(dir);
    expect(files).toEqual([join(dir, "README.md"), join(dir, "AGENTS.md"), join(dir, "CONTRIBUTING.md")]);
  });
});

describe("the repo's own pages", () => {
  it("check --pages passes with 0 fails", () => {
    const out = execFileSync("node", [SCRIPT, "check", "--pages", "--no-links", "--no-exec", "--format", "json"], { cwd: REPO_ROOT, encoding: "utf8" });
    const results = JSON.parse(out) as Array<{ file: string; fails: number; warns: number }>;
    expect(results.length).toBeGreaterThanOrEqual(2);
    for (const r of results) expect(r.fails, `${r.file} has a fail`).toBe(0);
  });

  it("--pages lists every docs page, README, AGENTS.md and CONTRIBUTING", () => {
    const { files } = expandPages(REPO_ROOT);
    const rel = files.map((f) => f.slice(REPO_ROOT.length + 1));
    expect(rel).toContain("README.md");
    expect(rel).toContain("AGENTS.md");
    expect(rel).toContain(join(".github", "CONTRIBUTING.md"));
    const docsPages = [
      "README.md",
      "changelog.md",
      join("guides", "keep-it-true.md"),
      join("guides", "write-a-readme.md"),
      join("reference", "check.md"),
      join("reference", "context.md"),
      join("reference", "hero-spec.md"),
      join("reference", "init-workflow.md"),
      join("reference", "rule-ids.md"),
      join("reference", "rules.md"),
      join("reference", "settings.md"),
    ];
    for (const p of docsPages) expect(rel).toContain(join("docs", p));
    expect(rel).toHaveLength(3 + docsPages.length);
  });
});

describe("which README is the README", () => {
  it("is the one at the repo root or beside a manifest; a docs index named README.md is a page", async () => {
    const root = mkdtempSync(join(tmpdir(), "rm-kind-"));
    mkdirSync(join(root, ".git"));
    mkdirSync(join(root, "docs"));
    mkdirSync(join(root, "pkg"));
    writeFileSync(join(root, "docs/README.md"), "# Docs\n\nAn index.\n");
    writeFileSync(join(root, "pkg/package.json"), '{"name":"p"}');
    writeFileSync(join(root, "pkg/README.md"), "# p\n\nA package.\n");
    const page = await check(join(root, "docs/README.md"), { format: "json", links: false, exec: false });
    const readme = await check(join(root, "pkg/README.md"), { format: "json", links: false, exec: false });
    expect(page.ran.some((id) => id.startsWith("hero/"))).toBe(false);
    expect(readme.ran.some((id) => id.startsWith("hero/"))).toBe(true);
  });
});
