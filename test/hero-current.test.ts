import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { HERO, QUICK, findingsFor, gitRepo, idsOf, plainRepo, repo } from "./repo.js";

// A screenshot hero: the picture, its sidecar, and a README that shows it.
const SHOT = HERO.replace("assets/readme/hero.svg", "assets/readme/hero.png") + "\n" + QUICK;
// The smallest valid PNG header image-size reads: 1280 by 800.
const PNG = Buffer.concat([Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"), Buffer.from([0, 0, 5, 0, 0, 0, 3, 32, 8, 2, 0, 0, 0])]).toString("latin1");
const sidecar = (commitDate: unknown) => JSON.stringify({ site: "https://tidy.example/", viewport: { width: 1280, height: 800 }, scale: 1, settleMs: 1000, date: "2026-11-01", commit: "a".repeat(40), commitDate });

/** A git repo whose one commit is dated `date`, holding the given files. */
function committed(files: Record<string, string>, date: string): string {
  const dir = gitRepo(SHOT, files);
  execFileSync("git", ["-C", dir, "add", "-A"]);
  execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", "x"], { env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date } });
  return dir;
}

describe("visuals/hero-current", () => {
  it("passes a capture within the limit of the current commit", async () => {
    const dir = committed({ "assets/readme/hero.png": PNG, "assets/readme/hero.capture.json": sidecar("2026-11-01T00:00:00Z") }, "2026-11-30T00:00:00Z");
    expect(await idsOf(dir)).not.toContain("visuals/hero-current");
  });

  it("fails a capture more than 30 days older than the current commit", async () => {
    const dir = committed({ "assets/readme/hero.png": PNG, "assets/readme/hero.capture.json": sidecar("2026-11-01T00:00:00Z") }, "2026-12-19T00:00:00Z");
    const f = await findingsFor(dir, "visuals/hero-current");
    expect(f[0]?.message).toMatch(/^assets\/readme\/hero\.png shows the site as of commit aaaaaaa, 48 days older than the current commit [0-9a-f]{7}\. The limit is 30 days\.$/);
    expect(f[0]?.repair).toMatch(/readmerlin hero/);
  });

  it("fails a sidecar whose picture is missing", async () => {
    const dir = committed({ "assets/readme/hero.capture.json": sidecar("2026-12-19T00:00:00Z") }, "2026-12-19T00:00:00Z");
    const f = await findingsFor(dir, "visuals/hero-current");
    expect(f.map((x) => x.message)).toEqual(["hero.capture.json records a capture, but assets/readme/hero.png is missing."]);
  });

  it("fails a sidecar that is not JSON, or names no commit date", async () => {
    const bad = committed({ "assets/readme/hero.png": PNG, "assets/readme/hero.capture.json": "{not json" }, "2026-12-19T00:00:00Z");
    expect((await findingsFor(bad, "visuals/hero-current"))[0]?.message).toBe("hero.capture.json is not valid JSON.");
    const none = committed({ "assets/readme/hero.png": PNG, "assets/readme/hero.capture.json": sidecar(null) }, "2026-12-19T00:00:00Z");
    expect((await findingsFor(none, "visuals/hero-current"))[0]?.message).toMatch(/names no site commit date/);
  });

  it("measures no age outside a git repository, and finds nothing without an assets folder", async () => {
    expect(await idsOf(repo(SHOT, { "assets/readme/hero.png": PNG, "assets/readme/hero.capture.json": sidecar(null) }))).not.toContain("visuals/hero-current");
    expect(await idsOf(plainRepo({ "README.md": SHOT }))).not.toContain("visuals/hero-current");
  });

  it("does not call a captured screenshot hero an unexplained raster image", async () => {
    const dir = repo(SHOT, { "assets/readme/hero.png": PNG, "assets/readme/hero.capture.json": sidecar(null) });
    expect(await idsOf(dir)).not.toContain("visuals/raster");
    expect(await idsOf(repo(SHOT, { "assets/readme/hero.png": PNG }))).toContain("visuals/raster");
  });
});

describe("a hero needs no figurehead spec", () => {
  it("passes a hero SVG with no spec beside it", async () => {
    const dir = plainRepo({ "README.md": HERO + "\n" + QUICK, "assets/readme/hero.svg": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>', "examples/claim.pdf": "%PDF", LICENSE: "MIT License" });
    const ids = await idsOf(dir);
    expect(ids).not.toContain("visuals/spec-beside");
    expect(ids).not.toContain("visuals/spec-agrees");
  });

  it("still passes a repository that keeps its figurehead hero and spec, as it is", async () => {
    const dir = repo(HERO + "\n" + QUICK);
    const ids = await idsOf(dir);
    for (const id of ["visuals/spec-beside", "visuals/spec-agrees", "visuals/hero-current", "visuals/images-exist"]) expect(ids).not.toContain(id);
  });
});
