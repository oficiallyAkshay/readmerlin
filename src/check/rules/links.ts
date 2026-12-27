import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { cacheFile } from "../../cache.js";
import { toString } from "mdast-util-to-string";
import { visit } from "unist-util-visit";
import { collectImages, collectLinks, localPath, maskedText, safeDecode, slug } from "../util.js";
import type { Rule } from "../types.js";

const isExternal = (h: string) => /^(https?:)?\/\//i.test(h);
// Any other scheme, such as mailto: or vscode:, is neither a file in the repo nor a page to probe.
const isSkippable = (h: string) => /^[a-z][a-z0-9+.-]+:/i.test(h) && !isExternal(h);

const relativeLinks: Rule = {
  id: "links/relative",
  level: "fail",
  pages: true,
  description: "Every relative link resolves to a file and every anchor to a heading",
  run: ({ doc }) => {
    const out = [];
    const slugs = new Set<string>();
    // A repeated heading gets a numbered anchor on GitHub: the second "Setup" is #setup-1.
    const seen = new Map<string, number>();
    const addHeading = (title: string) => {
      const s = slug(title);
      const n = seen.get(s) ?? 0;
      seen.set(s, n + 1);
      slugs.add(n === 0 ? s : `${s}-${n}`);
    };
    // The parsed headings, so an underlined heading counts and a linked heading keeps only its text.
    visit(doc.tree, "heading", (h) => addHeading(toString(h)));
    // Any HTML element with an id or a name is an anchor, a <b id> inside a <summary> included.
    for (const m of maskedText(doc).matchAll(/<[a-z][a-z0-9]*\b[^>]*\s(?:id|name)\s*=\s*(?:"([^"]+)"|'([^']+)')/gi)) slugs.add((m[1] ?? m[2]).toLowerCase());
    const refs = [...collectLinks(doc, true).map((l) => ({ href: l.href, line: l.line })), ...collectImages(doc).map((i) => ({ href: i.src, line: i.line }))];
    for (const r of refs) {
      const href = r.href.trim();
      if (!href || isExternal(href) || isSkippable(href)) continue;
      const [pathPart, anchor] = href.split("#");
      if (pathPart) {
        const p = localPath(doc.repoRoot, pathPart, doc.dir);
        if (!p) {
          out.push({ message: `Link points outside the repo: ${pathPart}`, line: r.line, repair: "Link to a file in the repo or to a URL." });
          continue;
        }
        if (!existsSync(p)) {
          out.push({ message: `Link target not found: ${pathPart}`, line: r.line, repair: "Fix the path or commit the file." });
          continue;
        }
      }
      if (anchor !== undefined && !pathPart) {
        const a = anchor.toLowerCase();
        // GitHub resolves an empty anchor, #top and #readme on every page.
        if (a === "" || a === "top" || a === "readme") continue;
        if (!slugs.has(a) && !slugs.has(slug(safeDecode(a)))) out.push({ message: `Anchor not found: #${anchor}`, line: r.line, repair: "Match the heading text, lower-cased with hyphens." });
      }
    }
    return out;
  },
};

const noWorkflowFiles: Rule = {
  id: "links/reader-can-act",
  level: "fail",
  pages: true,
  description: "Every link goes to something the reader acts on; YAML files are described in CONTRIBUTING",
  run: ({ doc }) => {
    const out = [];
    const lines = maskedText(doc).split("\n");
    for (let i = 0; i < lines.length; i++) {
      const hrefs = [...lines[i].matchAll(/\]\(\s*<?([^)\s>]+)/g), ...lines[i].matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
      for (const h of hrefs) {
        if (/\.ya?ml$/i.test(h.split(/[?#]/)[0])) out.push({ message: `Link to a YAML file: ${h}`, line: i + 1, repair: "Link only to what a reader acts on. Workflow files are described in CONTRIBUTING." });
      }
    }
    return out;
  },
};

interface CacheEntry { ok: boolean; at: number }
const DAY = 24 * 3600 * 1000;

/** The saved answers, keeping only entries of the right shape: the file is read from disk and is never trusted. */
function loadCache(file: string | undefined): Record<string, CacheEntry> {
  const out: Record<string, CacheEntry> = {};
  try {
    const raw: unknown = JSON.parse(readFileSync(file ?? "", "utf8"));
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
    for (const [k, v] of Object.entries(raw)) {
      const e = v as Partial<CacheEntry> | null;
      if (e && typeof e.ok === "boolean" && typeof e.at === "number") out[k] = { ok: e.ok, at: e.at };
    }
  } catch {
    /* no cache yet, or an unreadable one */
  }
  return out;
}

function saveCache(file: string | undefined, c: Record<string, CacheEntry>): void {
  if (!file) return;
  try {
    const week = 7 * DAY;
    for (const [k, v] of Object.entries(c)) if (Date.now() - v.at > week) delete c[k];
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(c));
    renameSync(tmp, file);
  } catch {
    /* cache is best effort */
  }
}

const UA = "readmerlin link check (+https://github.com/oficiallyAkshay/readmerlin)";

// A host that returns one of these to an automated request is refusing the bot, not saying the link is dead.
// The link exists but was not verified, so this stays a warning rather than a hard fail.
const REFUSED_STATUSES = new Set([401, 403, 405, 429, 999]);

/** HEAD first, GET on refusal, one retry on network error. Returns the status, 0 on a network failure. */
export async function probe(fetchFn: typeof fetch, url: string, timeoutMs = 15000): Promise<number> {
  const attempt = async (method: "HEAD" | "GET") => {
    const res = await fetchFn(url, { method, redirect: "follow", headers: { "user-agent": UA, accept: "*/*" }, signal: AbortSignal.timeout(timeoutMs) });
    if (method === "GET") await res.body?.cancel();
    return res.status;
  };
  for (let i = 0; i < 2; i++) {
    try {
      const first = await attempt("HEAD");
      if (first !== 405 && first !== 403 && first !== 404 && first !== 501 && first !== 400) return first;
      const retry = await attempt("GET");
      // The GET retry exists for a host that mishandles HEAD, not to relitigate a status HEAD already proved.
      // A refusal from the retry only wins when HEAD's own status was itself ambiguous (a refusal, not a definitive failure);
      // a definitive failure such as 404 stays definitive even when the GET retry comes back refused.
      if (REFUSED_STATUSES.has(retry) && !REFUSED_STATUSES.has(first)) return first;
      return retry;
    } catch {
      if (i === 1) return 0;
    }
  }
  // The loop runs i = 0 then i = 1: i = 0 either returns from the try block or falls through to
  // i = 1, and i = 1 always returns (from the try block, or from the catch above). Every path
  // returns from inside the loop, so this line can never run.
  /* v8 ignore next */
  return 0;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

const externalLinks: Rule = {
  id: "links/external",
  level: "fail",
  pages: true,
  description: "Every external link answers, or the host's refusal to an automated request is a warning",
  run: async ({ doc, links, fetch }) => {
    if (!links) return [];
    const refs = collectLinks(doc, true).filter((l) => isExternal(l.href));
    if (refs.length === 0) return [];
    const file = cacheFile("links.json");
    const cache = loadCache(file);
    const fresh = (u: string) => cache[u] && Date.now() - cache[u].at < DAY && cache[u].ok;
    const urls = [...new Set(refs.map((r) => (r.href.startsWith("//") ? "https:" + r.href : r.href)).filter((u) => !fresh(u)))];
    const statuses = await mapLimit(urls, 12, async (u) => [u, await probe(fetch, u)] as const);
    const failed = new Map<string, number>();
    const refused = new Map<string, number>();
    for (const [u, status] of statuses) {
      const ok = status >= 200 && status < 400;
      if (!ok) {
        if (REFUSED_STATUSES.has(status)) refused.set(u, status);
        else failed.set(u, status);
      }
      // A refusal did not verify the link, so it is never cached as ok.
      cache[u] = { ok, at: Date.now() };
    }
    saveCache(file, cache);
    return refs
      .map((r) => ({ r, u: r.href.startsWith("//") ? "https:" + r.href : r.href }))
      .filter(({ u }) => failed.has(u) || refused.has(u))
      .map(({ r, u }) => {
        if (refused.has(u)) return { level: "warn" as const, message: `Host refused an automated request, status ${refused.get(u)}, link not verified: ${u}`, line: r.line, repair: "Verify by hand; the host blocks automated HEAD/GET requests." };
        return { message: `Link answers ${failed.get(u) || "with a network error"}: ${u}`, line: r.line, repair: "Fix or remove the link." };
      });
  },
};

export const LINK_RULES: Rule[] = [relativeLinks, noWorkflowFiles, externalLinks];
