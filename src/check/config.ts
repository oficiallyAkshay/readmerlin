import { existsSync, readFileSync } from "node:fs";
import schema from "../../readmerlin.schema.json";
import type { Config, Level } from "./types.js";

interface Schema {
  type?: string;
  enum?: string[];
  minimum?: number;
  pattern?: string;
  items?: Schema;
  properties?: Record<string, Schema>;
  additionalProperties?: boolean | Schema;
}

const A: Record<string, string> = { string: "a string", integer: "an integer", boolean: "true or false", object: "an object", array: "an array" };

/** The first way a value breaks its schema, as "field must be ...", or undefined. Covers the keywords readmerlin.schema.json uses. */
function validate(v: unknown, s: Schema, at: string): string | undefined {
  const name = at || "the file";
  if (s.enum) return s.enum.includes(v as string) ? undefined : `${name} must be one of ${s.enum.join(", ")}`;
  const ok = s.type === "integer" ? Number.isInteger(v) : s.type === "array" ? Array.isArray(v) : s.type === "object" ? typeof v === "object" && v !== null && !Array.isArray(v) : typeof v === s.type;
  if (s.type && !ok) return `${name} must be ${s.type === "array" && s.items?.type ? `an array of ${s.items.type}s` : A[s.type]}`;
  if (typeof v === "number" && s.minimum !== undefined && v < s.minimum) return `${name} must be at least ${s.minimum}`;
  if (typeof v === "string" && s.pattern && !new RegExp(s.pattern).test(v)) return `${name} does not match ${s.pattern}`;
  if (Array.isArray(v) && s.items) {
    for (let i = 0; i < v.length; i++) {
      const bad = validate(v[i], s.items, `${at}[${i}]`);
      if (bad) return s.items.type && !s.items.enum && typeof v[i] !== s.items.type ? `${name} must be an array of ${s.items.type}s` : bad;
    }
  }
  if (s.type === "object" && ok) {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      const sub = s.properties?.[k] ?? (typeof s.additionalProperties === "object" ? s.additionalProperties : undefined);
      if (!sub) return `${at ? `${at}.` : ""}${k} is not a known field`;
      const bad = validate(x, sub, at ? `${at}.${k}` : k);
      if (bad) return bad;
    }
  }
  return undefined;
}

export const DEFAULT_CONFIG: Config = {
  rules: {},
  killList: ["Limits", "Configuration", "Configuration and security", "Quick start", "Quickstart", "Getting started", "How it works", "Common workflows", "For agents", "Where it runs", "Example", "Examples", "What you need", "Prerequisites", "Requirements", "Contributing", "Contributing and license", "License", "Acknowledgments", "Acknowledgements", "Roadmap", "Built with", "Table of contents"],
  disclaimers: ["fully synthetic", "for illustration", "or the HTML master", "illustrative purposes"],
  headingAllowlist: ["README", "CI", "MCP", "API", "CLI", "PDF", "SVG", "JSON", "YAML", "URL", "HTML", "Claude", "Claude Code", "Cursor", "Codex", "Gemini", "Copilot", "GitHub", "OpenAI", "Anthropic", "Archify", "Wi-Fi", "Node", "Python"],
  sectionOrder: ["Features", "In action", "Fit", "How it compares", "Security and limits", "Badges"],
  maxSections: 8,
  maxSectionLines: 40,
  maxParagraphSentences: 4,
  maxBadgesPerRow: 6,
  maxImageHeight: 700,
  counts: {},
  maxFindingsPerRule: 10,
  packageMode: false,
};

export function loadConfig(path: string | undefined, cwd: string): Config {
  const file = path ?? `${cwd}/readmerlin.json`;
  if (!existsSync(file)) {
    if (path) throw new Error(`Config not found: ${file}`);
    return { ...DEFAULT_CONFIG };
  }
  let raw: Partial<Config>;
  try {
    raw = JSON.parse(readFileSync(file, "utf8")) as Partial<Config>;
  } catch (e) {
    throw new Error(`Config is not valid JSON: ${file} (${e instanceof Error ? e.message : String(e)})`);
  }
  // The schema the repo ships is the contract: a field it refuses stops the run here and names the field.
  const problem = validate(raw, schema as Schema, "");
  if (problem) throw new Error(`${file}: ${problem}`);
  const rules: Record<string, Level> = raw.rules ?? {};
  // A list of strings is the only shape the rules and the context read; anything else in it is dropped.
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const compare = raw.compare ? { repos: strings(raw.compare.repos), rows: strings(raw.compare.rows) } : undefined;
  const worksWith = Array.isArray(raw.worksWith) ? strings(raw.worksWith) : undefined;
  return { ...DEFAULT_CONFIG, ...raw, rules, counts: raw.counts ?? {}, packageMode: raw.packageMode === true, compare, worksWith };
}
