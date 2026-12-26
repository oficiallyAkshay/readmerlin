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
  it('gives each path allowance a reason and only waivable rules', () => {
    const s = JSON.parse(read('.github/spillproof.json').toString());
    expect(Object.keys(s)).toEqual(['pathAllow']);
    for (const a of s.pathAllow) {
      expect(a.reason).toBeTruthy();
      expect(a.glob).not.toBe('**');
      for (const r of a.rules) expect(['disallowed-dir', 'disallowed-file', 'binary-file']).toContain(r);
    }
  });
  it('pins the CI Spillproof step to the v0.3.0 commit', () => {
    const ci = read('.github/workflows/ci.yml').toString();
    expect(ci).toContain('spillproof@45c1587657a5159385b83ae00f3cd6a7935d15f9 # v0.3.0');
    expect(ci).not.toContain('# v0.2.0');
  });
});
