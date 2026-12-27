import { describe, expect, it, vi } from "vitest";
import { join } from "node:path";
import { check } from "../src/check/index.js";
import { loadConfig } from "../src/check/config.js";
import { RULES } from "../src/check/rules/index.js";
import { plainRepo as repo } from "./repo.js";

const cfg = (c: unknown) => repo({ "readmerlin.json": JSON.stringify(c), "README.md": "# Title\n\nText.\n" });

describe("config refusal by field", () => {
  it("names maxSections when it is below the minimum", () => {
    expect(() => loadConfig(undefined, cfg({ maxSections: -1 }))).toThrow(/readmerlin\.json: maxSections must be at least 1$/);
  });
  it("names denylistFile when it is not a string", () => {
    expect(() => loadConfig(undefined, cfg({ denylistFile: 5 }))).toThrow(/readmerlin\.json: denylistFile must be a string$/);
  });
  it("names a bad rule level and an unknown field", () => {
    expect(() => loadConfig(undefined, cfg({ rules: { "prose/plain-punctuation": "loud" } }))).toThrow(/rules\.prose\/plain-punctuation must be one of off, warn, fail/);
    expect(() => loadConfig(undefined, cfg({ maxSection: 3 }))).toThrow(/maxSection is not a known field/);
  });
  it("refuses a misspelled rule id by name", async () => {
    const dir = cfg({ rules: { "prose/plain-punctuatoin": "off" } });
    await expect(check(join(dir, "README.md"), { format: "text", links: false })).rejects.toThrow(/rules\.prose\/plain-punctuatoin is not a rule id/);
  });
  it("keeps the run when one rule throws and reports one finding for it", async () => {
    const dir = cfg({});
    const spy = vi.spyOn(RULES[0], "run").mockImplementation(() => {
      throw new Error("boom");
    });
    const r = await check(join(dir, "README.md"), { format: "text", links: false });
    spy.mockRestore();
    const mine = r.findings.filter((f) => f.id === RULES[0].id);
    expect(mine).toHaveLength(1);
    expect(mine[0].message).toContain("boom");
    expect(r.ran.length).toBeGreaterThan(1);
  });
  it("reports a rule that throws a plain string", async () => {
    const dir = cfg({});
    const spy = vi.spyOn(RULES[0], "run").mockImplementation(() => {
      throw "plain";
    });
    const r = await check(join(dir, "README.md"), { format: "text", links: false });
    spy.mockRestore();
    expect(r.findings.filter((f) => f.id === RULES[0].id)[0].message).toContain("plain");
  });
  it("names a misspelled field inside compare", () => {
    expect(() => loadConfig(undefined, cfg({ compare: { repo: [] } }))).toThrow(/compare\.repo is not a known field/);
  });
});
