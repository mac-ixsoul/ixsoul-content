// The first check of a change to the words, run on every pull request here and every push to main.
// It keeps this repository to the words and the settings: the folder holds only
// the files named below; every words file is a JSON object whose every text is
// plain; and settings.json, the facts and dates the Terms and the privacy notice
// name (BO-3a), holds only plain texts, whole numbers, true or false, and null
// for a fact still to be given; and shapes.json, the website's rules for every
// file written out as data for the editor (BO-3b), holds only plain texts and
// whole numbers. The full check is the website's: its reader holds
// each file to its shape (which fields, how many, how long, which values), and a
// new version of this repository reaches the website only as a pull request
// there, where every check runs again. The website reads these files as data and
// never runs this script (BO-3a); its own tests are in tests/check.test.mjs.
//
// Uses nothing but Node itself, so it installs nothing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const WORDS = ['desks', 'form', 'home', 'home2', 'home3', 'legal', 'products', 'report', 'site', 'terms'];
const SETTINGS = 'settings.json';
// Written by the website (`npm run shapes` there), whose tests hold it to the website's own rules;
// read by the editor (ixsoul-admin).
const SHAPES = 'shapes.json';
const ALLOWED = new Set([
  '.github/dependabot.yml', '.github/workflows/check.yml', '.nvmrc', 'README.md', 'scripts/check.mjs',
  'tests/check.test.mjs', SETTINGS, SHAPES, ...WORDS.map((name) => `en/${name}.json`),
]);
// What each kind of file may hold besides objects, lists and texts, and how a fault names it.
const OTHER_VALUES = {
  words: { allows: () => false, says: 'text, a list or a set of named fields' },
  settings: {
    allows: (value) => value === null || typeof value === 'boolean' || Number.isSafeInteger(value),
    says: 'text, a whole number, true, false, null, a list or a set of named fields',
  },
  shapes: {
    allows: (value) => Number.isSafeInteger(value), says: 'text, a whole number, a list or a set of named fields',
  },
};
// The same characters the website's reader refuses (form/lib/text.mjs in ixsoul-website): control
// characters, the marks that turn writing right to left, and unseen marks, spaces and tag characters.
// The two joiners Indian scripts need, U+200C and U+200D, are allowed. The website's tests read this list
// as text, never running it, and hold it to their own, character by character (tests/content-link.test.mjs
// there); the website's reader stays the final gate either way.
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

/**
 * Every fault of a value read from a file of the `kind` named in OTHER_VALUES: texts are checked; besides
 * objects, lists and texts, only the values that kind allows.
 */
function faultsOf(value, at, kind) {
  if (typeof value === 'string') return textFaults(value, at);
  if (Array.isArray(value)) return value.flatMap((item, i) => faultsOf(item, `${at}[${i}]`, kind));
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, item]) => faultsOf(item, `${at}.${key}`, kind));
  }
  return OTHER_VALUES[kind].allows(value) ? [] : [`${at}: should be ${OTHER_VALUES[kind].says}`];
}

/** The faults of one JSON file of the repository, read from `root`. */
function fileFaults(root, file, kind) {
  let value;
  try {
    value = JSON.parse(fs.readFileSync(`${root}/${file}`, 'utf8'));
  } catch (error) {
    return [`${file}: is not JSON (${error.message})`];
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return [`${file}: should be a set of named fields`];
  }
  return faultsOf(value, file, kind);
}

/** Every fault of the repository as git holds it in this folder. */
export function repositoryFaults(root = '.') {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  const faults = files.filter((file) => !ALLOWED.has(file)).map((file) => `${file}: is not a file of this repository`);
  faults.push(...[...ALLOWED].filter((file) => !files.includes(file)).map((file) => `${file}: is missing`));
  for (const file of WORDS.map((name) => `en/${name}.json`)) {
    if (files.includes(file)) faults.push(...fileFaults(root, file, 'words'));
  }
  if (files.includes(SETTINGS)) faults.push(...fileFaults(root, SETTINGS, 'settings'));
  if (files.includes(SHAPES)) faults.push(...fileFaults(root, SHAPES, 'shapes'));
  return faults;
}

// Run as `node scripts/check.mjs`, it checks this folder; imported, it only lends its functions.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const faults = repositoryFaults();
  if (faults.length > 0) {
    console.error(`The words do not pass:\n  ${faults.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`ok  ${WORDS.length} words files, the settings and the shapes, each one read; `
    + 'nothing else in the repository');
}
