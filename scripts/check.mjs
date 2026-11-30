// The first check of a change to the words, run on every pull request here and every push to main.
// It keeps this repository to the words: the folder holds only the files named
// below, and every words file is a JSON object whose every text is plain. The
// full check is the website's: its reader holds each file to its shape (which
// fields, how many, how long), and a new version of this repository reaches the
// website only as a pull request there, where every check runs again.
//
// Uses nothing but Node itself, so it installs nothing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const WORDS = ['desks', 'form', 'home', 'home2', 'home3', 'legal', 'report', 'site', 'terms'];
const ALLOWED = new Set([
  '.github/dependabot.yml', '.github/workflows/check.yml', '.nvmrc', 'README.md', 'scripts/check.mjs',
  ...WORDS.map((name) => `en/${name}.json`),
]);
// The same characters the website's reader refuses (form/lib/text.mjs in ixsoul-website): control
// characters, the marks that turn writing right to left, and unseen marks, spaces and tag characters.
// The two joiners Indian scripts need, U+200C and U+200D, are allowed. The website's tests hold the two
// lists to each other, character by character (tests/content-link.test.mjs there).
export const UNSEEN = new RegExp(`[${[
  '\\u0000-\\u001f\\u007f-\\u009f', '\\u00ad\\u034f\\u180e\\u3164\\ufeff',
  '\\u061c\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069', '\\u200b\\u2028\\u2029\\u2060-\\u2065\\u206a-\\u206f',
  '\\u{e0000}-\\u{e007f}',
].join('')}]|\\p{Cs}`, 'u');

/** Every fault of one text, with its place. */
export function textFaults(text, at) {
  const faults = [];
  if (text.trim() === '') faults.push(`${at}: is empty`);
  else if (text !== text.trim()) faults.push(`${at}: begins or ends with a space`);
  if (/\s{2}/u.test(text)) faults.push(`${at}: holds two spaces together`);
  if (UNSEEN.test(text)) faults.push(`${at}: holds a hidden character`);
  if (text.includes('&')) faults.push(`${at}: holds "&"; write "and"`);
  return faults;
}

/** Every fault of a value read from a words file: texts are checked, and nothing but objects, lists and texts. */
function faultsOf(value, at) {
  if (typeof value === 'string') return textFaults(value, at);
  if (Array.isArray(value)) return value.flatMap((item, i) => faultsOf(item, `${at}[${i}]`));
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, item]) => faultsOf(item, `${at}.${key}`));
  }
  return [`${at}: should be text, a list or a set of named fields`];
}

/** Every fault of the repository as git holds it in this folder. */
export function repositoryFaults(root = '.') {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  const faults = files.filter((file) => !ALLOWED.has(file)).map((file) => `${file}: is not a file of this repository`);
  faults.push(...[...ALLOWED].filter((file) => !files.includes(file)).map((file) => `${file}: is missing`));
  for (const name of WORDS) {
    const file = `en/${name}.json`;
    if (!files.includes(file)) continue;
    let words;
    try {
      words = JSON.parse(fs.readFileSync(`${root}/${file}`, 'utf8'));
    } catch (error) {
      faults.push(`${file}: is not JSON (${error.message})`);
      continue;
    }
    if (typeof words !== 'object' || words === null || Array.isArray(words)) {
      faults.push(`${file}: should be a set of named fields`);
    } else {
      faults.push(...faultsOf(words, file));
    }
  }
  return faults;
}

// Run as `node scripts/check.mjs`, it checks this folder; imported, it only lends its functions.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const faults = repositoryFaults();
  if (faults.length > 0) {
    console.error(`The words do not pass:\n  ${faults.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`ok  ${WORDS.length} words files, each one read; nothing else in the repository`);
}
