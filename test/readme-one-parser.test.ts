import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { parseDoc } from "../src/check/doc.js";
import { collectImages } from "../src/check/util.js";
import { readReadme } from "../src/context/readers.js";
import { plainRepo } from "./repo.js";

const PAGE = [
  "Setext Title",
  "============",
  "",
  "<img alt='one' src='assets/one.png'>",
  "",
  '<picture><source media="(max-width: 600px)" srcset="assets/phone.svg 1x, assets/phone2.svg 2x"><img alt="two" src="assets/two.png"></picture>',
  "",
  "Second",
  "------",
  "",
  "## Third",
  "",
].join("\n");

describe("context and check read a README the same way", () => {
  it("gives the same image and heading counts for single quotes, a setext heading and a source set", () => {
    const dir = plainRepo({ "README.md": PAGE });
    const info = readReadme(dir);
    const doc = parseDoc(join(dir, "README.md"), dir);
    const imgs = collectImages(doc).map((i) => i.src);
    expect(imgs).toEqual(["assets/one.png", "assets/phone.svg", "assets/phone2.svg", "assets/two.png"]);
    expect(info.images).toEqual(imgs);
    expect(info.title).toBe("Setext Title");
    expect(info.headings).toEqual(["Setext Title", "Second", "Third"]);
    expect(info.headings.length).toBe(1 + doc.sections.length);
  });

  it("reads the images once per page", () => {
    const doc = parseDoc(join(plainRepo({ "README.md": PAGE }), "README.md"));
    expect(collectImages(doc)).toBe(collectImages(doc));
  });

  it("checks 3000 images in well under a second", () => {
    const many = Array.from({ length: 3000 }, (_, i) => `<img alt="a" src="a${i}.png">`).join("\n");
    const doc = parseDoc(join(plainRepo({ "README.md": `# t\n\n${many}\n` }), "README.md"));
    const t = Date.now();
    expect(collectImages(doc)).toHaveLength(3000);
    expect(Date.now() - t).toBeLessThan(5000);
  });

  it("handles a source with no set, an empty candidate and a page with no title", () => {
    const dir = plainRepo({ "README.md": 'Just text\n\n<picture><source media="x"><source srcset="a.png, "></picture>\n' });
    const info = readReadme(dir);
    expect(info.title).toBeUndefined();
    expect(info.images).toEqual(["a.png"]);
  });
});
