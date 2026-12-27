import { visit } from "unist-util-visit";
import { toString } from "mdast-util-to-string";
import type { Root, RootContent, Paragraph } from "mdast";
import { isAbsolute, relative, resolve } from "node:path";
import { stabilize } from "../text.js";
import type { Doc } from "./types.js";

/** decodeURIComponent that returns the input on malformed escapes instead of throwing. */
export function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Resolve a path inside the repo. Relative paths start at base, the README's folder; root-relative paths start at the repo root. Returns undefined when the path escapes the repo. */
export function localPath(root: string, src: string, base: string = root): string | undefined {
  const clean = safeDecode(src.split(/[?#]/)[0]);
  const p = clean.startsWith("/") ? resolve(root, clean.replace(/^\/+/, "")) : resolve(base, clean);
  const rel = relative(root, p);
  if (rel.startsWith("..") || isAbsolute(rel)) return undefined;
  return p;
}

/** Line numbers (1-based) that sit inside code blocks: fenced with any marker, or indented. */
export function fencedLines(doc: Doc): Set<number> {
  const out = new Set<number>();
  visit(doc.tree as Root, "code", (node) => {
    // remark-parse always attaches a position to a code node it parses.
    for (let i = node.position!.start.line; i <= node.position!.end.line; i++) out.add(i);
  });
  return out;
}

/** Decode the html entities that appear in attribute values and SVG text. */
export function decodeEntities(s: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (m, dec, hex, name) => {
    const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : -1;
    if (code >= 0) return code <= 0x10ffff ? String.fromCodePoint(code) : m;
    return named[name.toLowerCase()] ?? m;
  });
}

/** The document text with fenced code, inline code and html comments blanked out, offsets preserved. */
export function maskedText(doc: Doc): string {
  const fences = fencedLines(doc);
  const lines = doc.lines.map((l, i) => (fences.has(i + 1) ? " ".repeat(l.length) : l));
  let text = lines.join("\n");
  const blank = (m: string) => m.replace(/[^\n]/g, " ");
  text = text.replace(/<!--[\s\S]*?-->/g, blank);
  text = text.replace(/`[^`\n]*`/g, blank);
  return text;
}

// Hosts with no shields.io mirror, so a repo's own badge image is the only way to show them: the
// OpenSSF Best Practices badge and the Scorecard badge, each an image at a /badge path with no
// query string required, and a codecov.io badge (shields' own codecov mirror is already covered
// by the shields.io branch above). Each counts as a badge wherever a badge is checked: it belongs
// in the badge row, counts toward the row-length limit, is exempt from badges/logo-present since
// no shields logo parameter exists for it, and never counts as a second hero visual.
const BADGE_HOST_ALLOWLIST = /bestpractices\.dev\/projects\/\d+\/badge(?:[/?#]|$)|scorecard\.dev\/projects\/[^"'\s)]*\/badge(?:[/?#]|$)|codecov\.io\/[^"'\s)]*\/(?:graph\/)?badge/i;

const BADGE_RE = /img\.shields\.io|shields\.io|badgen\.net|https?:\/\/[^"'\s)]*\/badge\/|badge\.svg|img\.badgesize|deepwiki\.com\/badge|trendshift\.io\/api\/badge|api\.securityscorecards\.dev\/|\/workflows\/[^"'\s)]*\.svg/i;
export const isBadge = (src: string): boolean => BADGE_RE.test(src) || BADGE_HOST_ALLOWLIST.test(src);

export interface ImageRef {
  src: string;
  alt: string;
  line: number;
  inHero: boolean;
  linked: boolean;
  html: boolean;
  width?: number;
  height?: number;
  badge: boolean;
  /** True for a picture named only in a <source srcset>, which carries no alt of its own. */
  source?: boolean;
  /** True for a <source> whose media query limits it to a phone-width screen. */
  phoneOnly?: boolean;
}

export interface LinkRef {
  href: string;
  line: number;
  inHero: boolean;
  text: string;
  bold: boolean;
  html: boolean;
  /** The link holds nothing but an image, such as a badge. */
  imageOnly: boolean;
}

/** Yields [lineIndex, lineText] for lines outside code blocks. */
export function* proseLines(doc: Doc): Generator<[number, string]> {
  const fences = fencedLines(doc);
  for (let i = 0; i < doc.lines.length; i++) if (!fences.has(i + 1)) yield [i, doc.lines[i]];
}

// Shared by collectImages below (every attribute an <img> tag carries) and by
// visuals.ts's own SVG tag reader (numeric attributes only, reusing this
// instead of a second attribute regex for the same shape of markup).
export function attr(tag: string, name: string): string | undefined {
  const m = new RegExp(`(?:^|[\\s<])${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3]) : undefined;
}

/** A pixel size from an html attribute. A percentage is taken against a 900px column. */
function px(v: string | undefined, pctOf?: number): number | undefined {
  if (!v) return undefined;
  const n = parseFloat(v);
  if (Number.isNaN(n)) return undefined;
  if (/%\s*$/.test(v)) return pctOf === undefined ? undefined : Math.round((pctOf * n) / 100);
  return n;
}

/** Reference-style targets: [id]: url, keyed by the lower-cased label. */
function definitions(doc: Doc): Map<string, string> {
  const out = new Map<string, string>();
  visit(doc.tree as Root, "definition", (node) => {
    out.set(node.identifier.toLowerCase(), node.url);
  });
  return out;
}

/** Offset ranges of every markdown link, so inline html inside one counts as linked. */
function linkRanges(doc: Doc): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  visit(doc.tree as Root, (node) => {
    if ((node.type === "link" || node.type === "linkReference") && node.position?.start.offset !== undefined && node.position.end.offset !== undefined) out.push([node.position.start.offset, node.position.end.offset]);
  });
  return out;
}

/** Offsets where each line starts, so a line number is a binary search, not a scan of the page. */
function lineStarts(text: string): number[] {
  const out = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) out.push(i + 1);
  return out;
}

function lineAt(starts: number[], offset: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

function heroEndLine(doc: Doc): number {
  return doc.sections.length ? doc.sections[0].startLine : Number.MAX_SAFE_INTEGER;
}

const imageCache = new WeakMap<Doc, ImageRef[]>();

/** Every image on the page, read once per page: markdown, <img> and the files a <source srcset> names. */
export function collectImages(doc: Doc): ImageRef[] {
  const cached = imageCache.get(doc);
  if (cached) return cached;
  const out: ImageRef[] = [];
  const heroEnd = heroEndLine(doc);
  const defs = definitions(doc);
  const wrapped = (t: string | undefined) => t === "link" || t === "linkReference";
  // Markdown images, inline or reference-style, with link-wrapping detected by parent.
  visit(doc.tree as Root, (node, _index, parent) => {
    if (node.type !== "image" && node.type !== "imageReference") return;
    const src = node.type === "image" ? node.url : defs.get(node.identifier.toLowerCase());
    // remark-parse (mdast-util-from-markdown) only ever produces an imageReference node when a
    // matching definition exists somewhere in the same tree; definitions() scans that same tree,
    // so this lookup cannot miss given the parser that every caller here uses.
    /* v8 ignore next */
    if (src === undefined) return;
    // remark-parse always attaches a position to an image node it parses.
    const line = node.position!.start.line;
    // mdast-util-from-markdown always sets .alt to a string (possibly "") for both an image and
    // an imageReference node; the ?? "" only guards the mdast type, which allows null, and is
    // never hit by anything remark-parse itself produces.
    /* v8 ignore next */
    out.push({ src, alt: node.alt ?? "", line, inHero: line < heroEnd, linked: wrapped(parent?.type), html: false, badge: isBadge(src) });
  });
  // HTML images. Link wrapping: an <a> tag that opens before the img and has not closed, or a markdown link around it.
  const text = maskedText(doc);
  const starts = lineStarts(text);
  const ranges = linkRanges(doc);
  // One pass over the text for the <a> opens and </a> closes, then each image asks the nearest of each.
  const marks = [...text.matchAll(/<a[\s>]|<\/a>/gi)].map((x) => ({ at: x.index!, open: x[0][1] !== "/" }));
  const re = /<(img|source)\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  let mi = 0;
  let lastOpen = -1;
  let lastClose = -1;
  while ((m = re.exec(text))) {
    const at = m.index;
    const line = lineAt(starts, at);
    // Only a real <a> tag opens a link; <abbr>, <aside> or <audio> does not.
    for (; mi < marks.length && marks[mi].at < at; mi++) {
      if (marks[mi].open) lastOpen = marks[mi].at;
      else lastClose = marks[mi].at;
    }
    const linked = lastOpen > lastClose || ranges.some(([s, e]) => at >= s && at < e);
    if (m[1].toLowerCase() === "source") {
      const set = attr(m[0], "srcset") ?? "";
      const cap = /max-width\s*:\s*(\d+)px/i.exec(attr(m[0], "media") ?? "");
      const phoneOnly = !!cap && Number(cap[1]) <= 600;
      for (const cand of set.split(",")) {
        const src = cand.trim().split(/\s+/)[0];
        if (src) out.push({ src, alt: "", line, inHero: line < heroEnd, linked, html: true, badge: isBadge(src), source: true, phoneOnly });
      }
      continue;
    }
    const src = attr(m[0], "src") ?? "";
    const w = px(attr(m[0], "width"), 900);
    out.push({ src, alt: attr(m[0], "alt") ?? "", line, inHero: line < heroEnd, linked, html: true, width: w, height: px(attr(m[0], "height")), badge: isBadge(src) });
  }
  out.sort((a, b) => a.line - b.line);
  imageCache.set(doc, out);
  return out;
}

/** Every link. Image-only links, such as wrapped badges, come only when all is true. */
export function collectLinks(doc: Doc, all = false): LinkRef[] {
  const out: LinkRef[] = [];
  const heroEnd = heroEndLine(doc);
  const text = maskedText(doc);
  const defs = definitions(doc);
  visit(doc.tree as Root, (node, _i, parent) => {
    if (node.type !== "link" && node.type !== "linkReference") return;
    const href = node.type === "link" ? node.url : defs.get(node.identifier.toLowerCase());
    // Same guarantee as collectImages above: a linkReference node only exists when defs() already has it.
    /* v8 ignore next */
    if (href === undefined) return;
    // remark-parse always attaches a position to a link node it parses.
    const line = node.position!.start.line;
    const imageOnly = node.children.length === 1 && (node.children[0].type === "image" || node.children[0].type === "imageReference");
    if (imageOnly && !all) return;
    out.push({ href, line, inHero: line < heroEnd, text: toString(node), bold: parent?.type === "strong", html: false, imageOnly });
  });
  const re = /<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi;
  const starts = lineStarts(text);
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const inner = m[3];
    const strippedInner = stabilize(inner, /<[^>]+>/g, "");
    const imageOnly = /<img\b/i.test(inner) && !strippedInner.trim();
    if (imageOnly && !all) continue;
    const line = lineAt(starts, m.index);
    const before = text.slice(Math.max(0, m.index - 12), m.index);
    out.push({ href: decodeEntities(m[1] ?? m[2]), line, inHero: line < heroEnd, text: strippedInner.trim(), bold: /<b>\s*$|<strong>\s*$/i.test(before), html: true, imageOnly });
  }
  return out.sort((a, b) => a.line - b.line);
}

/** The anchor GitHub gives a heading: lower-cased, punctuation dropped, spaces to hyphens. A leading emoji leaves a leading hyphen. */
// GitHub's anchor: lower case, every character that is not a letter, a number, a mark, a space, a hyphen or an underscore dropped, and each space turned into a hyphen. Two spaces give two hyphens.
export function slug(heading: string): string {
  return stabilize(heading.toLowerCase(), /<[^>]+>/g, "")
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

export function paragraphs(nodes: RootContent[]): Paragraph[] {
  const out: Paragraph[] = [];
  for (const n of nodes) {
    if (n.type === "paragraph") out.push(n);
  }
  return out;
}

export function sentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export const EMOJI_RE = /^\s*(?:[\p{Extended_Pictographic}‍️]|:[a-z0-9_+-]+:)/u;
