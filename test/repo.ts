import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { check } from "../src/check/index.js";

// The sample README and the temp-repo builders every suite shares, so a change to the fixture is made once.

export const HERO = `<h1 align="center">🧾 tidy</h1>\n\n<p align="center"><b>Receipts in, claim out.</b><br>One week of receipts becomes one claim.</p>\n\n<p align="center"><a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-2f6f4e?logo=opensourceinitiative"></a></p>\n\n<p align="center"><img alt="Receipts flow into one claim" src="assets/readme/hero.svg" width="900"></p>\n\n<p align="center"><b><a href="examples/claim.pdf">See the example claim</a></b></p>\n\nAdd the tidy skill to your agent, then hand it the week.\n`;
export const QUICK = `## Features\n\n- 🧾 **Every receipt found.** The inbox is searched for the trip window only.\n`;
export const AGENTS = `## Callouts\n\n- It reads the inbox your agent can already read.\n`;
export const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><style>text{font-family:system-ui}</style><rect x="0" y="0" width="100" height="40"/><text x="4" y="20" font-size="12">Hi</text></svg>';

/** A temp folder holding only the given files. */
export function plainRepo(files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "rm-"));
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(join(dir, rel, ".."), { recursive: true });
    writeFileSync(join(dir, rel), content);
  }
  return dir;
}

/** A temp repo with the given README, the hero image, example and licence it links to, and any other files. */
export function repo(readme: string, files: Record<string, string> = {}): string {
  return plainRepo({ "assets/readme/hero.svg": SVG, "assets/readme/hero.hero.json": "{}", "examples/claim.pdf": "%PDF", LICENSE: "MIT License", ...files, "README.md": readme });
}

/** A repo with a real git remote, so remoteOf(dir) resolves an owner and a name. */
export function gitRepo(readme: string, files: Record<string, string> = {}, remote = "https://github.com/owner/tidy.git"): string {
  const dir = repo(readme, files);
  execFileSync("git", ["init", "-q", dir]);
  execFileSync("git", ["-C", dir, "remote", "add", "origin", remote]);
  return dir;
}

export const run = (dir: string, opts: { links?: boolean; exec?: boolean } = {}) => check(join(dir, "README.md"), { format: "json", links: opts.links ?? false, exec: opts.exec, repoRoot: dir });
export const idsOf = async (dir: string, opts?: { links?: boolean; exec?: boolean }) => (await run(dir, opts)).findings.map((f) => f.id);
export const findingsFor = async (dir: string, id: string, opts?: { links?: boolean; exec?: boolean }) => (await run(dir, opts)).findings.filter((f) => f.id === id);
