'use strict';
const assert = require('assert');
const { parse, loadChangelog } = require('../changelog');
const pkg = require('../../package.json');
const lock = require('../../package-lock.json');

const releases = loadChangelog();
assert.strictEqual(releases[0].version, pkg.version, 'the newest CHANGELOG.md release must match the version in package.json');
assert.strictEqual(lock.version, pkg.version, 'package-lock.json version must match package.json');
assert.strictEqual(lock.packages[''].version, pkg.version, 'package-lock.json version must match package.json');

const rank = (v) => v.split('.').map(Number);
const newer = (a, b) => { const i = a.findIndex((n, k) => n !== b[k]); return i >= 0 && a[i] > b[i]; };
releases.forEach((r, i) => {
  assert(r.changes.length, `${r.version} lists no changes`);
  const older = releases[i + 1];
  if (!older) return;
  assert(newer(rank(r.version), rank(older.version)), `${r.version} must be higher than ${older.version}`);
  assert(r.date >= older.date, `${r.version} is dated before ${older.version}`);
});
assert.throws(() => parse('## 1.2 - soon'), /can't read the heading/);

console.log('changelog tests passed');
