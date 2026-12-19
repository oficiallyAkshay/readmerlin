import { existsSync, readdirSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { check, type CheckOptions } from "../check/index.js";
import { gitRoot } from "../check/doc.js";
import { findReadme } from "../context/readers.js";
import { formatResults } from "../check/format.js";
import type { CheckResult } from "../check/types.js";
import { updateNotice } from "./update-notice.js";

export interface RunCheckOptions extends CheckOptions {
  /** Expand to README.md, AGENTS.md when present, CONTRIBUTING and every docs page, relative to the repo root. Overrides the given files. */
  pages?: boolean;
}

/** Every *.md file under dir, depth first, sorted so the order is stable. */
function collectMd(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectMd(p));
    else if (extname(entry.name).toLowerCase() === ".md") out.push(p);
  }
  return out;
}

/** The README in any letter case, AGENTS.md when present, .github/CONTRIBUTING.md (or CONTRIBUTING.md), and every docs page, each one that exists, relative to the nearest repo root. */
export function expandPages(cwd: string): { files: string[]; root: string } {
  const root = gitRoot(resolve(cwd)) ?? resolve(cwd);
  const files: string[] = [];
  const readme = findReadme(root);
  if (readme) files.push(join(root, readme));
  const agents = join(root, "AGENTS.md");
  if (existsSync(agents)) files.push(agents);
  const ghContributing = join(root, ".github", "CONTRIBUTING.md");
  const rootContributing = join(root, "CONTRIBUTING.md");
  if (existsSync(ghContributing)) files.push(ghContributing);
  else if (existsSync(rootContributing)) files.push(rootContributing);
  const docsDir = join(root, "docs");
  if (existsSync(docsDir)) files.push(...collectMd(docsDir));
  return { files, root };
}

export async function runCheck(files: string[], opts: RunCheckOptions): Promise<number> {
  let list = files;
  let repoRoot = opts.repoRoot;
  if (opts.pages) {
    const expanded = expandPages(process.cwd());
    list = expanded.files;
    repoRoot ??= expanded.root;
    if (list.length === 0) {
      process.stderr.write(`No page to check under ${expanded.root}: no README, AGENTS.md, CONTRIBUTING or docs page.\n`);
      return 1;
    }
  }
  // A wrong path gets a hint, not the system error with the full local path.
  const missing = list.filter((file) => !existsSync(file));
  if (missing.length > 0) {
    for (const file of missing) console.error(`${file}: not found. Give the right path, or use --pages to check README.md, CONTRIBUTING and every docs page.`);
    return 2;
  }
  const results: CheckResult[] = [];
  // Reports name a file the way a person wrote it, relative to where the command runs. The ||
  // fallback only matters when relative() returns "", which needs resolve(file) === cwd; cwd is
  // always a directory, and check() above would already have thrown reading it as a file, so
  // this line is never reached with that fallback in play.
  /* v8 ignore next */
  for (const file of list) results.push({ ...(await check(file, { ...opts, repoRoot })), file: relative(process.cwd(), resolve(file)) || file });
  process.stdout.write(formatResults(results, opts.format));
  // Only where a person or their agent reads the output, and only when the network is allowed.
  if (opts.format === "text" && opts.links) {
    const notice = await updateNotice(__VERSION__);
    if (notice) process.stdout.write(`\n${notice}\n`);
  }
  return results.some((r) => r.fails > 0) ? 1 : 0;
}
