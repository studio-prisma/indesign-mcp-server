/**
 * Checks on the repository itself: workflows and policy files that no other
 * test would notice drifting (audit 2026-11-03, ID-8 and ID-9).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const WORKFLOWS = fs.readdirSync(new URL('../.github/workflows/', import.meta.url))
  .filter((f) => /\.ya?ml$/.test(f));

test('ID-8: no workflow runs install or lifecycle scripts of a dependency', () => {
  let seen = 0;
  for (const file of WORKFLOWS) {
    for (const line of read(`.github/workflows/${file}`).split('\n')) {
      if (/^\s*#/.test(line) || !/\bnpm (?:ci|install|i|pack|publish)\b/.test(line)) continue;
      if (/echo /.test(line)) continue;
      seen++;
      assert.match(line, /--ignore-scripts\b/, `${file}: ${line.trim()}`);
    }
  }
  assert.ok(seen >= 4, `only ${seen} npm calls found - the pattern no longer matches`);
});

test('ID-8: every checkout drops the token', () => {
  for (const file of WORKFLOWS) {
    const src = read(`.github/workflows/${file}`);
    const checkouts = src.split(/uses: actions\/checkout@/).slice(1);
    for (const block of checkouts) {
      const step = block.split(/\n\s*- /)[0];
      assert.match(step, /persist-credentials: false/, `${file} keeps the token in .git/config`);
    }
  }
});

test('ID-9: SECURITY.md names the current minor release as supported', () => {
  const [major, minor] = JSON.parse(read('package.json')).version.split('.');
  const supported = [...read('SECURITY.md').matchAll(/^\| `([^`]+)` \| yes \|$/gm)].map((m) => m[1]);
  assert.deepEqual(supported, [`${major}.${minor}.x`]);
});
