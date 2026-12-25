import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// Archify sets monospace text; one glyph is about 0.6 of the font size wide.
const GLYPH = 0.6;
const PADDING = 12;

describe("the architecture diagram", () => {
  it("keeps padding inside each box on both sides of every node subtitle", () => {
    const svg = readFileSync("assets/diagram/architecture.svg", "utf8");
    const nodes = [...svg.matchAll(/<g id="node-[^"]*"[\s\S]*?<\/g>\s*(?=<g id="node-|<!--)/g)].map((m) => m[0]);
    expect(nodes.length).toBeGreaterThanOrEqual(9);
    for (const node of nodes) {
      const width = Number(/<rect x="[\d.]+" y="[\d.]+" width="([\d.]+)"/.exec(node)![1]);
      const sub = /<text data-detail="[^"]*"[^>]*font-size="([\d.]+)"[^>]*>([^<]*)</.exec(node)!;
      const needed = sub[2].length * GLYPH * Number(sub[1]) + 2 * PADDING;
      expect(needed, `"${sub[2]}" needs ${needed.toFixed(0)} of ${width}`).toBeLessThanOrEqual(width);
    }
  });
});
