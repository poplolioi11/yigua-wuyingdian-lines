// SPDX-License-Identifier: 0BSD
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const files = ['verify.mjs', 'wuying-lines.json', 'wuying-lines.txt', 'SHA256SUMS', 'CITATION.cff'];
const citation = await readFile(new URL('CITATION.cff', import.meta.url), 'utf8');

async function verify(t, file, contents) {
  const cwd = await mkdtemp(join(tmpdir(), 'wuying-verify-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  for (const name of files) {
    await copyFile(new URL(name, import.meta.url), join(cwd, name));
  }
  if (file) await writeFile(join(cwd, file), contents);
  const result = spawnSync(process.execPath, ['verify.mjs'], { cwd, encoding: 'utf8' });
  if (result.error) throw result.error;
  return result;
}

test('the published data and current citation pass together', async t => {
  const result = await verify(t);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.hexagrams, 64);
  assert.equal(report.ordinaryLineStatements, 384);
  assert.equal(report.ordinaryLineImageReferences, 384);
  assert.equal(report.specialStatements, 2);
  assert.equal(report.fixedSha256Checks, 2);
});

for (const [label, from, to, error] of [
  ['old title', /^title: .+$/mu, 'title: "《御纂周易折中》武英殿刊本·六十四卦爻辭"', /title mismatch/],
  ['duplicate title', /^title: .+$/mu, '$&\ntitle: "Other"', /title mismatch/],
  ['old author', 'family-names: Chu', 'family-names: "poplolioi11"', /authors mismatch/],
  ['given name', 'given-names: Chen-Yu', 'given-names: Chen', /authors mismatch/],
  ['missing ORCID', /^    orcid: .+\n/mu, '', /authors mismatch/],
  ['profile', 'website: https://github.com/poplolioi11', 'website: https://github.com/other', /authors mismatch/],
  ['project link', 'url: "https://github.com/poplolioi11/yigua-wuyingdian-lines"', 'url: "https://example.org"', /url mismatch/],
  ['license link', 'blob/main/LICENSE.md', 'blob/main/other.md', /license-url mismatch/],
  ['dataset type', 'type: dataset', 'type: software', /type mismatch/],
  ['CFF version', 'cff-version: 1.2.0', 'cff-version: 1.1.0', /cff-version mismatch/],
]) {
  test(`rejects incorrect citation metadata: ${label}`, async t => {
    const changed = citation.replace(from, to);
    assert.notEqual(changed, citation);
    const result = await verify(t, 'CITATION.cff', changed);
    assert.equal(result.status, 1);
    assert.match(result.stderr, error);
  });
}

for (const file of ['wuying-lines.json', 'wuying-lines.txt', 'SHA256SUMS']) {
  test(`rejects a change to ${file}`, async t => {
    const original = await readFile(new URL(file, import.meta.url), 'utf8');
    const result = await verify(t, file, original + 'x');
    assert.equal(result.status, 1);
    assert.match(result.stderr, file === 'SHA256SUMS' ? /SHA256SUMS:/ : /SHA-256 mismatch/);
  });
}
