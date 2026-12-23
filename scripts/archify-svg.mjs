#!/usr/bin/env node
// Renders an Archify architecture source to a standalone SVG the README can embed.
// Usage: node scripts/archify-svg.mjs <archify checkout>/archify <source.archify.json> <out.svg>
// Archify delivers HTML with the stylesheet in the page head; this inlines it into the SVG inside CDATA.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const [archifyDir, source, out] = process.argv.slice(2);
if (!archifyDir || !source || !out) {
  console.error("usage: archify-svg.mjs <archify dir> <source.archify.json> <out.svg>");
  process.exit(2);
}
// Archify refuses an absolute output path, so it runs in a scratch folder and writes there by a relative name.
const work = mkdtempSync(join(tmpdir(), "archify-"));
const receipt = JSON.parse(execFileSync("node", [resolve(archifyDir, "bin/archify.mjs"), "deliver", "architecture", resolve(source), "architecture.html", "--quality", "showcase", "--json"], { cwd: work, encoding: "utf8" }));
if (!receipt.ok) {
  console.error(receipt.error ?? "archify deliver failed");
  process.exit(1);
}
const page = readFileSync(join(work, "architecture.html"), "utf8");
const css = [...page.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n").replace(/\]\]>/g, "]]]]><![CDATA[>");
let svg = /<svg\b[\s\S]*?<\/svg>/.exec(page)[0];
if (!/xmlns=/.test(svg.slice(0, 300))) svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
// CONTRIBUTING shows the SVG 900 px wide. Archify sets text from 7 to 12 units, so every size is raised
// to the floor that reads 12 px there, and the legend is laid out again for its wider labels.
const width = Number(/viewBox="[\d.]+ [\d.]+ ([\d.]+)/.exec(svg)[1]);
const floor = Math.ceil((12 * width) / 900);
svg = svg.replace(/font-size="([\d.]+)"/g, (m, size) => `font-size="${Math.max(Number(size), floor)}"`);
// The plate behind a boundary title grows with its text.
svg = svg.replace(/(<rect data-graph-role="structural-frame-label-mask" x="[\d.]+" y=")([\d.]+)(" width=")[\d.]+(" height=")[\d.]+("[^>]*>\s*<text[^>]*>)([^<]*)/g, (m, a, y, b, c, d, label) =>
  `${a}${Number(y) - floor + 13}${b}${Math.ceil(label.length * 0.6 * floor) + 8}${c}${floor + 4}${d}${label}`);
let x = 40;
svg = svg.replace(/(<g data-legend-semantic-kind[^>]*data-legend-x=")[\d.]+("[^>]*data-legend-width=")[\d.]+(">\s*<rect x=")[\d.]+([^>]*>\s*<text x=")[\d.]+("[^>]*>)([^<]*)/g, (m, a, b, c, d, e, label) => {
  const itemWidth = 22 + Math.ceil(label.length * 0.6 * floor);
  const out = `${a}${x}${b}${itemWidth}${c}${x}${d}${x + 22}${e}${label}`;
  x += itemWidth + 24;
  return out;
});
if (x - 24 > width) {
  console.error(`the legend is ${x - 24} units wide, more than the ${width} unit drawing: shorten its labels`);
  process.exit(1);
}
// An SVG shown through an image tag is its own document, so the page's body font never reaches its text.
const fonts = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'DejaVu Sans Mono', 'Liberation Mono', monospace";
svg = svg.replace(/^(<svg\b[^>]*>)/, (m) => `${m}\n<style><![CDATA[\n${css}\nsvg { font-family: ${fonts}; }\n]]></style>`);
writeFileSync(out, svg);
console.log(`wrote ${out} (${svg.length} bytes)`);
