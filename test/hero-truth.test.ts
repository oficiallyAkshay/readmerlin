import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";

const spec = JSON.parse(readFileSync("assets/readme/hero.hero.json", "utf8")) as { tiers: Array<{ label: string; items: string[] }> };
const slug = (s: string) => s.toLowerCase().replace(/\s+/g, "-");

describe("readmerlin's own hero says only what is true", () => {
  it("lists on the docs card only pages that are in docs/", () => {
    const docs = spec.tiers.find((t) => t.label === "docs")!;
    const missing = docs.items.filter((i) => ![`docs/${slug(i)}.md`, `docs/guides/${slug(i)}.md`, `docs/reference/${slug(i)}.md`].some(existsSync));
    expect(missing).toEqual([]);
  });

  it("ends no card in etc.", () => {
    expect(spec.tiers.filter((t) => t.items.includes("etc.")).map((t) => t.label)).toEqual([]);
  });
});
