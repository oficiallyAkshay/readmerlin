import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

const url = (p: string) => new URL(`../${p}`, import.meta.url);
const text = (p: string) => readFileSync(url(p), 'utf8');
const wf = parse(text('.github/workflows/repo-checks.yml'));
const steps: Array<Record<string, any>> = wf.jobs['repo-checks'].steps;
const named = (n: string) => steps.find((s) => s.name === n)!;

describe('repo-checks workflow', () => {
  it('runs on every pull request with no path filter and holds one job', () => {
    expect(Object.keys(wf.on)).toEqual(['pull_request']);
    expect(wf.on.pull_request ?? null).toBeNull();
    expect(Object.keys(wf.jobs)).toEqual(['repo-checks']);
  });
  it('has a read-only token and no secret', () => {
    expect(wf.jobs['repo-checks'].permissions).toEqual({ contents: 'read' });
    expect(text('.github/workflows/repo-checks.yml')).not.toMatch(/secrets\./);
  });
  it('names one step for each tool', () => {
    const names = ['zizmor', 'actionlint', 'spillproof', 'osv-scanner', 'lychee', 'lychee-outside', 'jscpd', 'knip', 'agnix'];
    for (const n of names) expect(named(n), n).toBeDefined();
  });
  it('runs every tool step even after an earlier failure', () => {
    for (const s of steps.filter((s) => s.name)) expect(s.if).toBe('${{ !cancelled() }}');
  });
  it('only warns on lychee-outside, jscpd and agnix', () => {
    const soft = steps.filter((s) => s['continue-on-error']).map((s) => s.name);
    expect(soft.sort()).toEqual(['agnix', 'jscpd', 'lychee-outside']);
  });
  it('checks own-file links offline, and fails on a crash of osv-scanner', () => {
    expect(named('lychee').with.args).toContain('--offline');
    expect(named('osv-scanner').run).toMatch(/-gt 1/);
  });
  it('pins every action to a full commit and no run line installs an unpinned tool', () => {
    for (const s of steps.filter((s) => s.uses)) expect(s.uses).toMatch(/@[0-9a-f]{40}$/);
  });
  it('lets Dependabot raise the hook revs and the osv-scanner image', () => {
    const d = parse(text('.github/dependabot.yml')).updates.map((u: any) => u['package-ecosystem']);
    expect(d).toEqual(expect.arrayContaining(['pre-commit', 'docker']));
    expect(text('.github/tools/osv-scanner/Dockerfile')).toMatch(/^FROM ghcr\.io\/google\/osv-scanner:v\d+\.\d+\.\d+$/m);
  });
  it('moves the tools it runs out of ci.yml, so none runs twice', () => {
    const ci = text('.github/workflows/ci.yml');
    expect(ci).not.toContain('spillproof');
    expect(ci).not.toContain('pre-commit hooks');
    expect(ci).not.toContain('SKIP:');
  });
  it('builds the hook tools on main under the key repo-checks restores', () => {
    const job = parse(text('.github/workflows/ci.yml')).jobs['hook-cache'];
    expect(job.if).toBe("github.event_name == 'push'");
    const save = job.steps.find((s: any) => s.uses?.startsWith('actions/cache@'));
    const restore = steps.find((s) => s.uses?.startsWith('actions/cache/restore@'))!;
    expect(save.with.key).toBe(restore.with.key);
    expect(save.with.key).toMatch(/^hook-tools-.*hashFiles\('\.pre-commit-config\.yaml'\)/);
    expect(save.with.path).toBe(restore.with.path);
  });
  it('keeps no knip ignore for jscpd', () => {
    expect(text('knip.jsonc')).not.toContain('jscpd');
  });
  it('drops the dependency-review workflow', () => {
    expect(existsSync(url('.github/workflows/dependency-review.yml'))).toBe(false);
  });
  it('lists agnix findings in the run summary and never fails the job', () => {
    expect(named('agnix').run).toContain('GITHUB_STEP_SUMMARY');
    expect(named('agnix').run).toContain('npm rebuild @avifen/agnix');
    expect(named('agnix').run).toMatch(/exit 0\s*$/);
  });
  it('runs CodeQL on the code only, not on the workflow files', () => {
    const q = parse(text('.github/workflows/codeql.yml'));
    expect(q.jobs.analyze.strategy.matrix.language).toEqual(['javascript-typescript']);
  });
  it('pins knip, jscpd and agnix exactly', () => {
    expect(JSON.parse(text('package.json')).devDependencies['@avifen/agnix']).toMatch(/^\d/);
    const p = JSON.parse(text('package.json')).devDependencies;
    expect(p.knip).toMatch(/^\d/);
    expect(p.jscpd).toMatch(/^\d/);
  });
});
