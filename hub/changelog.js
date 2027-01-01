'use strict';
// Reads CHANGELOG.md into releases, newest first. Used by the site and by the release workflow.
// Each release is "## 1.2.3 - 2026-01-31 - Title" followed by "- " bullets.
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'CHANGELOG.md');
const HEADING = /^## (\d+\.\d+\.\d+) - (\d{4}-\d{2}-\d{2}) - (.+)$/;

function parse(text) {
  const releases = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('## ')) {
      const m = HEADING.exec(line);
      if (!m) throw new Error(`CHANGELOG.md: can't read the heading "${line}"`);
      releases.push({ version: m[1], date: m[2], title: m[3], changes: [] });
    } else if (line.startsWith('- ') && releases.length) {
      releases[releases.length - 1].changes.push(line.slice(2));
    }
  }
  return releases;
}

const loadChangelog = () => parse(fs.readFileSync(FILE, 'utf8'));

module.exports = { parse, loadChangelog };
