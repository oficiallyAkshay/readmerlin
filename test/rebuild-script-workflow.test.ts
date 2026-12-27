import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

const path = new URL('../.github/workflows/rebuild-script.yml', import.meta.url);
const raw = readFileSync(path, 'utf8');
const wf = parse(raw);

describe('rebuild-script workflow', () => {
  it('holds no call to the run-approve endpoint', () => {
    expect(raw).not.toMatch(/actions\/runs\/[^\s]*\/approve/);
    expect(raw).not.toMatch(/\/approve\b/);
  });
  it('gives no job the actions write permission', () => {
    for (const job of Object.values<any>(wf.jobs)) {
      expect(job.permissions?.actions).toBeUndefined();
    }
  });
});
