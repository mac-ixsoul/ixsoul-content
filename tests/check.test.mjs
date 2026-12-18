// The tests of this repository's own check, scripts/check.mjs (BO-3a; the shapes, BO-3b). They
// were the website's until BO-3a; they live here now, because the website reads
// this repository as data and never runs its code.
//
// Each test builds a small repository of its own in a temporary folder, from
// the files git holds here, so it never touches this one. Run with `node --test`
// from the top folder; the workflow runs them on every pull request.
//
// What these tests cannot see: that the workflow runs the check, and that the
// rule set on "main" requires it. Those are read on GitHub.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { repositoryFaults, textFaults } from '../scripts/check.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// Every file git holds here, staged ones among them, as the check itself reads the repository.
const OWN_FILES = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);
const made = [];
test.after(() => { for (const folder of made) fs.rmSync(folder, { recursive: true, force: true }); });

/** A repository holding this one's files, changed by `change`, with every file in it added. */
function copyOfRepository(change = () => {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ixsoul-content-'));
  made.push(folder);
  for (const file of OWN_FILES) {
    fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, file), path.join(folder, file));
  }
  change(folder);
  execFileSync('git', ['init', '-q', folder]);
  // Added whatever this machine's git is told to ignore, as an installer adds them.
  execFileSync('git', ['-C', folder, '-c', 'core.excludesFile=/dev/null', 'add', '-f', '-A']);
  return folder;
}

/** Writes `text` into `file` of the copy at `at`. */
const write = (at, file, text) => fs.writeFileSync(path.join(at, file), text);

test('the repository as it stands passes its own check', () => {
  assert.deepEqual(repositoryFaults(copyOfRepository()), []);
});

test('its check names a stray file, a missing file, a file that is not JSON and one that is a list', () => {
  const folder = copyOfRepository((at) => {
    write(at, 'en/draft.json', '{}\n');
    fs.rmSync(path.join(at, '.nvmrc'));
    write(at, 'en/site.json', '{"name": "IxSoul",}\n');
    write(at, 'en/legal.json', '["IxSoul"]\n');
  });
  const faults = repositoryFaults(folder);
  assert.deepEqual(faults.slice(0, 2), ['en/draft.json: is not a file of this repository', '.nvmrc: is missing']);
  assert.match(faults[2], /^en\/legal\.json: should be a set of named fields$/);
  assert.match(faults[3], /^en\/site\.json: is not JSON \(/);
  assert.equal(faults.length, 4);
});

test('its check refuses an empty, padded or doubly spaced text, "&", a hidden character and a value not text', () => {
  assert.deepEqual(textFaults('Learn more', 'w'), []);
  assert.deepEqual(textFaults(' ', 'w'), ['w: is empty']);
  assert.deepEqual(textFaults('Learn ', 'w'), ['w: begins or ends with a space']);
  assert.deepEqual(textFaults('Learn  more', 'w'), ['w: holds two spaces together']);
  assert.deepEqual(textFaults('Q&A', 'w'), ['w: holds "&"; write "and"']);
  assert.deepEqual(textFaults('Learn more', 'w'), ['w: holds a hidden character']);
  assert.deepEqual(textFaults('क्‍ष', 'w'), [], 'the joiner Indian scripts need is kept');
  const folder = copyOfRepository((at) => {
    write(at, 'en/desks.json', '{"count": 3, "name": " IxSoul", "list": [null]}\n');
  });
  assert.deepEqual(repositoryFaults(folder), [
    'en/desks.json.count: should be text, a list or a set of named fields',
    'en/desks.json.name: begins or ends with a space',
    'en/desks.json.list[0]: should be text, a list or a set of named fields',
  ]);
});

test('the settings may hold null, a whole number, true or false; no fraction, and their texts are checked', () => {
  const folder = copyOfRepository((at) => {
    write(at, 'settings.json', JSON.stringify({
      fact: null, ruled: false, year: 2027, share: 1.5, city: 'Mumbai ', list: [null, 'x&y'],
    }));
  });
  const why = 'should be text, a whole number, true, false, null, a list or a set of named fields';
  assert.deepEqual(repositoryFaults(folder), [
    `settings.json.share: ${why}`,
    'settings.json.city: begins or ends with a space',
    'settings.json.list[1]: holds "&"; write "and"',
  ]);
  const listed = copyOfRepository((at) => write(at, 'settings.json', '[]\n'));
  assert.deepEqual(repositoryFaults(listed), ['settings.json: should be a set of named fields']);
});

test('the shapes may hold whole numbers besides texts; no blank, no true or false, and their texts are checked', () => {
  const folder = copyOfRepository((at) => {
    const site = { kind: 'text', most: 80, least: null, open: true, label: 'a&b' };
    write(at, 'shapes.json', JSON.stringify({ site }));
  });
  const why = 'should be text, a whole number, a list or a set of named fields';
  assert.deepEqual(repositoryFaults(folder), [
    `shapes.json.site.least: ${why}`, `shapes.json.site.open: ${why}`, 'shapes.json.site.label: holds "&"; write "and"',
  ]);
});
