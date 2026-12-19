import { describe, expect, it, vi } from "vitest";
import { join, resolve } from "node:path";

// A case-insensitive disk cannot hold README.md and readme.md side by side, so the folder is faked:
// it lists readme.md first, as an unsorted directory read can, and each name has its own text.
const ROOT = resolve("/rm-fake-both-readmes");
const FILES: Record<string, string> = {
  "readme.md": "# lower\n\nWorks with Cursor.\n",
  "README.md": "# Upper\n\nWorks with Claude Code.\n",
};

vi.mock("node:fs", async (importOriginal) => {
  const fs = await importOriginal<typeof import("node:fs")>();
  const name = (p: unknown) => (typeof p === "string" && p.startsWith(ROOT) ? p.slice(ROOT.length + 1) : undefined);
  return {
    ...fs,
    readdirSync: ((p: string, ...rest: unknown[]) => (p === ROOT ? Object.keys(FILES) : (fs.readdirSync as (...a: unknown[]) => unknown)(p, ...rest))) as typeof fs.readdirSync,
    existsSync: ((p: string) => (p === ROOT || name(p) !== undefined ? name(p) === ".git" || name(p)! in FILES : fs.existsSync(p))) as typeof fs.existsSync,
    readFileSync: ((p: string, ...rest: unknown[]) => (name(p)! in FILES ? FILES[name(p)!] : (fs.readFileSync as (...a: unknown[]) => unknown)(p, ...rest))) as typeof fs.readFileSync,
  };
});

const { findReadme, readReadme, detectHosts } = await import("../src/context/readers.js");
const { expandPages } = await import("../src/commands/check.js");

describe("findReadme: README.md and readme.md both exist", () => {
  it("check and context read the same file, README.md", () => {
    expect(findReadme(ROOT)).toBe("README.md");
    expect(expandPages(ROOT).files).toEqual([join(ROOT, "README.md")]);
    expect(readReadme(ROOT).title).toBe("Upper");
    expect(detectHosts(ROOT, undefined, [])).toEqual(["Claude Code"]);
  });
});
