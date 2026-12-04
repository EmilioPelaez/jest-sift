'use strict';

const path = require('path');

const SNAPSHOT_MATCHERS = new Set(['toMatchSnapshot', 'toMatchInlineSnapshot']);

const CODES = { red: 31, green: 32, yellow: 33, dim: 2, bold: 1 };

function makePaint(enabled) {
  return (style, text) => (enabled ? `\x1b[${CODES[style]}m${text}\x1b[0m` : text);
}

function stripAnsi(str) {
  return str.replace(/\x1b\[[0-9;]*m/g, '');
}

function extractReason(message) {
  if (!message) return '';
  const clean = stripAnsi(message);

  // Snapshot failure — pull the first meaningful diff pair
  if (clean.includes('Snapshot name:')) {
    const lines = clean.split('\n');
    const removed = lines.find(l => /^-\s/.test(l) && !/^-\s+Snapshot/.test(l));
    const added   = lines.find(l => /^\+\s/.test(l) && !/^\+\s+Received/.test(l));
    if (removed && added) {
      const r = removed.replace(/^-\s+/, '').trim();
      const a = added.replace(/^\+\s+/, '').trim();
      return `${r} → ${a}`;
    }
    return 'Snapshot mismatch';
  }

  // Regular failure — first line, strip error-type prefix, trim at first sentence end
  const firstLine = clean.split('\n')[0].replace(/^[\w]*Error: /, '').trim();
  const sentenceEnd = firstLine.search(/\.\s/);
  return sentenceEnd > 0 ? firstLine.slice(0, sentenceEnd + 1) : firstLine;
}

function extractLocation(message, suitePath, cwd) {
  const clean = stripAnsi(message || '');
  const frameRe = /at .+? \((.+?):(\d+):\d+\)/g;
  let match;
  while ((match = frameRe.exec(clean)) !== null) {
    const [, filePath, line] = match;
    if (!filePath.includes('node_modules')) {
      return `${path.relative(cwd, filePath)}:${line}`;
    }
  }
  return path.relative(cwd, suitePath);
}

/**
 * @param {object} jestJson        Parsed output from `jest --json`
 * @param {object} [opts]
 * @param {string} [opts.cwd]      Base for relative paths (default: process.cwd())
 * @param {boolean} [opts.color]   Emit ANSI colors (default: false)
 * @returns {string}               Compact summary
 */
function sift(jestJson, { cwd = process.cwd(), color = false } = {}) {
  const { success, testResults, snapshot } = jestJson;
  const paint = makePaint(color);
  const testFailures = [];
  const snapshotFailures = [];

  for (const suite of testResults) {
    for (const test of suite.assertionResults) {
      if (test.status !== 'failed') continue;

      const isSnapshot = (test.failureDetails || []).some(
        d => d.matcherResult && SNAPSHOT_MATCHERS.has(d.matcherResult.name)
      );

      const msg = (test.failureMessages || [])[0] || '';
      const entry = {
        label: 'FAIL',
        name: test.fullName || test.title,
        reason: extractReason(msg),
        location: extractLocation(msg, suite.name, cwd),
      };

      (isSnapshot ? snapshotFailures : testFailures).push(entry);
    }
  }

  const formatBlock = ({ label, name, reason, location }) =>
    `${paint(label === 'FAIL' ? 'red' : 'yellow', `${label}: ${name}`)}\n${reason}\n${paint('dim', location)}`;

  // `label: passed/total <noun> Passed`, green when nothing failed, red otherwise
  const header = (label, passed, total, noun, ok) =>
    paint(ok ? 'green' : 'red', paint('bold', `${label}:`) + ` ${passed}/${total} ${noun} Passed`);

  const parts = [];

  // Result — overall test count, red if Jest reports any failure (incl. obsolete snapshots)
  const { numPassedTests = 0, numTotalTests = 0 } = jestJson;
  parts.push(header('Result', numPassedTests, numTotalTests, 'Tests', Boolean(success)));

  // Tests — excludes tests that failed on a snapshot (reported under Snapshots)
  const testsTotal = numTotalTests - snapshotFailures.length;
  let testsSection = header('Tests', numPassedTests, testsTotal, 'Tests', testFailures.length === 0);
  if (testFailures.length > 0) {
    testsSection += '\n\n' + testFailures.map(formatBlock).join('\n\n');
  }
  parts.push(testsSection);

  // Snapshots — only when there is snapshot activity
  const { added = 0, updated = 0, unmatched = 0, unchecked = 0, matched = 0, uncheckedKeysByFile = [] } =
    snapshot || {};
  if (added + updated + unmatched + unchecked > 0) {
    // Obsolete snapshots are listed by name; Jest gives no line number for them.
    const obsolete = uncheckedKeysByFile.flatMap(({ filePath, keys }) =>
      keys.map(key => ({
        label: 'OBSOLETE',
        name: key,
        reason: 'Obsolete snapshot',
        location: path.relative(cwd, filePath),
      }))
    );
    const failures = [...snapshotFailures, ...obsolete];

    const snapTotal = matched + unmatched + added + updated;
    let snapshotsSection = header(
      'Snapshots', snapTotal - unmatched, snapTotal, 'Snapshots', failures.length === 0
    );

    // Written/updated snapshots are only reported by Jest as counts.
    const counts = [];
    if (added > 0) counts.push(`${added} written`);
    if (updated > 0) counts.push(`${updated} updated`);
    if (counts.length > 0) snapshotsSection += '\n' + paint('yellow', counts.join(', '));

    if (failures.length > 0) {
      snapshotsSection += '\n\n' + failures.map(formatBlock).join('\n\n');
    }
    parts.push(snapshotsSection);
  }

  return parts.join('\n\n') + '\n';
}

module.exports = { sift };
