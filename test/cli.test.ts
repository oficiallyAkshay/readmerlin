import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { plainRepo } from "./repo.js";

// The command line, run in this process so its own lines count toward coverage. Each run imports a fresh copy
// of src/cli.ts, which reads process.argv and sets process.exitCode when main() settles.

interface Ran {
  code: number;
  out: string;
  err: string;
}

const argv = process.argv;
const cwd = process.cwd();

afterEach(() => {
  process.argv = argv;
  process.chdir(cwd);
  process.exitCode = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.doUnmock("node:util");
});

/** Runs the CLI with args, from dir when given, and calls during() while its stdout error handler is still attached. */
async function cli(args: string[], opts: { dir?: string; log?: (...a: unknown[]) => void; during?: () => void } = {}): Promise<Ran> {
  const out: string[] = [];
  const err: string[] = [];
  const handlers = process.stdout.listeners("error");
  vi.spyOn(process.stdout, "write").mockImplementation((s: unknown) => {
    out.push(String(s));
    return true;
  });
  vi.spyOn(console, "log").mockImplementation(opts.log ?? ((...a: unknown[]) => void out.push(`${a.join(" ")}\n`)));
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void err.push(`${a.join(" ")}\n`));
  if (opts.dir) process.chdir(opts.dir);
  process.argv = ["node", "readmerlin", ...args];
  process.exitCode = undefined;
  try {
    vi.resetModules();
    await import("../src/cli.js");
    await vi.waitFor(() => expect(process.exitCode).toBeDefined(), { timeout: 30000 });
    // A parse error sets the code before main() runs; let main()'s own settle land too.
    await new Promise((r) => setImmediate(r));
    opts.during?.();
    return { code: Number(process.exitCode), out: out.join(""), err: err.join("") };
  } finally {
    for (const h of process.stdout.listeners("error")) if (!handlers.includes(h)) process.stdout.off("error", h as (e: Error) => void);
  }
}

describe("cli: help, version and wrong input", () => {
  it("prints the version and the help, each with 0", async () => {
    expect(await cli(["--version"])).toMatchObject({ code: 0, out: "test\n" });
    const help = await cli(["--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toContain("Commands");
    // A standard terminal is 80 columns wide; a longer line wraps and breaks the two columns.
    expect(help.out.split("\n").filter((l) => l.length > 80)).toEqual([]);
  });
  it("names a missing file as given, says it was not found, and exits 2", async () => {
    const r = await cli(["check", "nope.md", "--no-links"], { dir: plainRepo() });
    expect(r.code).toBe(2);
    expect(r.err).toContain("nope.md");
    expect(r.err).toContain("not found");
    expect(r.err).toContain("--pages");
    expect(r.err).not.toContain("ENOENT");
    expect(r.out).toBe("");
  });
  it("prints the help with 2 when no command is given", async () => {
    const r = await cli([]);
    expect(r.code).toBe(2);
    expect(r.out).toContain("Commands");
  });
  it("names an unknown flag and an unknown command, each with 2", async () => {
    const flag = await cli(["--bogus"]);
    expect(flag.code).toBe(2);
    expect(flag.err).toMatch(/bogus/);
    expect(flag.out).toBe("");
    const command = await cli(["bogus"]);
    expect(command.code).toBe(2);
    expect(command.err).toContain("Unknown command: bogus");
  });
  it("keeps a usage error to 3 lines or fewer, ending on --help, with 2", async () => {
    // A 24-row terminal must still show the error: no help text after it.
    for (const args of [["check", "README.md", "--bogus"], ["chek"], ["bogus"], ["check", "-x"], ["check", "--format"]]) {
      const r = await cli(args);
      expect(r.code, args.join(" ")).toBe(2);
      const lines = r.err.trimEnd().split("\n");
      expect(lines.length, r.err).toBeLessThanOrEqual(3);
      expect(lines.at(-1)).toContain("--help");
      expect(r.err).not.toContain("Commands");
      expect(r.out).toBe("");
    }
  });
  it("names the option the user meant", async () => {
    const json = await cli(["check", "README.md", "--json"]);
    expect(json.err).toContain("Unknown option --json");
    expect(json.err).toContain("--format json");
    expect((await cli(["check", "--no-link"])).err).toContain("--no-links");
    expect((await cli(["chek"])).err).toContain("check");
    expect((await cli(["bogus"])).err).not.toContain("Did you mean");
  });
  it("reports a parse failure that is not an Error by its text", async () => {
    vi.doMock("node:util", () => ({ parseArgs: () => {
      throw "not an Error";
    } }));
    const r = await cli(["check"]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("not an Error");
  });
  it("reports a failure of main() with 2, whether or not it is an Error", async () => {
    const format = await cli(["context", ".", "--format", "xml"]);
    expect(format.code).toBe(2);
    expect(format.err).toContain("Unknown --format xml");
    const thrown = await cli(["--version"], { log: () => {
      throw "log failed";
    } });
    expect(thrown.code).toBe(2);
    expect(thrown.err).toContain("log failed");
  });
});

describe("cli: commands", () => {
  it("prints the rules", async () => {
    const r = await cli(["rules"]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("## Rule ids and levels as shipped");
  });
  it("prints the context as json by default from the current folder, and as markdown for a named folder", async () => {
    const dir = plainRepo({ "README.md": "# tidy\n\n**Receipts in.**\n" });
    const json = await cli(["context"], { dir });
    expect(json.code).toBe(0);
    expect(JSON.parse(json.out).readme.title).toBe("tidy");
    const md = await cli(["context", dir, "--format", "md"]);
    expect(md.code).toBe(0);
    expect(md.out).toContain("tidy");
  });
  it("checks README.md by default and named files when given, with 1 for a README that fails", async () => {
    const dir = plainRepo({ "README.md": "# Bad\n\nSome text.\n" });
    const byDefault = await cli(["check", "--no-links"], { dir });
    expect(byDefault.code).toBe(1);
    expect(byDefault.out).toContain("README.md");
    const named = await cli(["check", "README.md", "--no-links", "--exec", "--no-exec", "--format", "json"], { dir });
    expect(named.code).toBe(1);
    expect(JSON.parse(named.out).file).toBe("README.md");
  });
  it("writes the workflow into the current folder or a named one", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("offline");
    });
    const here = plainRepo();
    expect((await cli(["init-workflow"], { dir: here })).code).toBe(0);
    expect(existsSync(join(here, ".github/workflows/readme-check.yml"))).toBe(true);
    const named = plainRepo();
    expect((await cli(["init-workflow", named, "--clones"])).code).toBe(0);
    expect(readFileSync(join(named, ".github/workflows/clonometer.yml"), "utf8")).toContain("clonometer@<sha>");
  });
});

describe("cli: a closed pipe", () => {
  it("exits quietly with the code so far on EPIPE, and throws any other stdout error", async () => {
    // A real exit never returns, so the stand-in stops the handler the same way.
    const exit = vi.spyOn(process, "exit").mockImplementation(((code: number) => {
      throw new Error(`exit ${code}`);
    }) as never);
    const epipe = Object.assign(new Error("closed"), { code: "EPIPE" });
    await cli(["--version"], {
      during: () => {
        process.exitCode = undefined;
        expect(() => process.stdout.emit("error", epipe)).toThrow("exit 0");
        process.exitCode = 2;
        expect(() => process.stdout.emit("error", epipe)).toThrow("exit 2");
        expect(() => process.stdout.emit("error", Object.assign(new Error("broken"), { code: "EIO" }))).toThrow("broken");
      },
    });
    expect(exit.mock.calls).toEqual([[0], [2]]);
  });
});

describe("cli: a wrongly typed config field", () => {
  it("names the field and the type it expects, with no TypeError", async () => {
    const dir = plainRepo({ "README.md": "# t\n\nx\n", "readmerlin.json": JSON.stringify({ killList: "Limits" }) });
    const r = await cli(["check", "README.md", "--no-links"], { dir });
    expect(r.code).not.toBe(0);
    expect(r.err).toContain("readmerlin.json: killList must be an array of strings");
    expect(r.err).not.toMatch(/TypeError|is not a function/);
  });
});

describe("cli: hero", () => {
  it("writes no hero for a repository with no site, says so in one line, and exits 0", async () => {
    const dir = plainRepo({ "README.md": "# t\n" });
    const r = await cli(["hero"], { dir });
    expect(r).toMatchObject({ code: 0, err: "" });
    expect(r.out).toMatch(/^No live site found, so no hero was written\./);
    expect(existsSync(join(dir, "assets"))).toBe(false);
  });
});
