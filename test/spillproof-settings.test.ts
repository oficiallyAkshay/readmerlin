import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url));

describe('current files stay clear of Spillproof finds', () => {
  it('holds no .npmrc, which the secret-file rule flags by name', () => {
    expect(existsSync(new URL('../.npmrc', import.meta.url))).toBe(false);
  });
  it('lists the shipped files in package.json', () => {
    expect(JSON.parse(read('package.json').toString()).files).toEqual(['skills/readmerlin']);
  });
  it('carries no Exif or Photoshop segment in the hero example picture', () => {
    const d = read('docs/reference/hero-example.jpg');
    let i = 2;
    while (d[i] === 0xff && d[i + 1] !== 0xda) {
      expect([0xe1, 0xed, 0xfe]).not.toContain(d[i + 1]);
      i += 2 + d.readUInt16BE(i + 2);
    }
  });
  it('has no Spillproof settings file, so no per-repo exception', () => {
    expect(existsSync(new URL('../.github/spillproof.json', import.meta.url))).toBe(false);
  });
  it('pins the repo-checks Spillproof step to the v0.3.1 commit', () => {
    const wf = read('.github/workflows/repo-checks.yml').toString();
    expect(wf).toContain('spillproof@0d75456e6d075f2447c77567db00dee024f2349d # v0.3.1');
    expect(wf).not.toContain('# v0.3.0');
  });
});
