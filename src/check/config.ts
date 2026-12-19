import { existsSync, readFileSync } from "node:fs";
import type { Config, Level } from "./types.js";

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
  // A field of the wrong type would crash a rule far from the cause, so it stops the run here and names the field.
  for (const [key, def] of Object.entries(DEFAULT_CONFIG)) {
    const v = (raw as Record<string, unknown>)[key];
    if (v === undefined || key === "maxFindingsPerRule") continue;
    if (Array.isArray(def) && !(Array.isArray(v) && v.every((x) => typeof x === "string"))) throw new Error(`${file}: ${key} must be an array of strings`);
    if (typeof def === "number" && !Number.isInteger(v)) throw new Error(`${file}: ${key} must be an integer`);
  }
  const rules: Record<string, Level> = {};
  for (const [k, v] of Object.entries(raw.rules ?? {})) {
    if (v === "off" || v === "warn" || v === "fail") rules[k] = v;
  }
  // A list of strings is the only shape the rules and the context read; anything else in it is dropped.
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const compare = raw.compare ? { repos: strings(raw.compare.repos), rows: strings(raw.compare.rows) } : undefined;
  const worksWith = Array.isArray(raw.worksWith) ? strings(raw.worksWith) : undefined;
  // A limit that is not a number would cap every rule at nothing, so it falls back to the default.
  const cap = raw.maxFindingsPerRule;
  const maxFindingsPerRule = typeof cap === "number" ? Math.floor(cap) : DEFAULT_CONFIG.maxFindingsPerRule;
  return { ...DEFAULT_CONFIG, ...raw, maxFindingsPerRule, rules, counts: raw.counts ?? {}, packageMode: raw.packageMode === true, compare, worksWith };
}
