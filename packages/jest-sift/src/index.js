'use strict';

const path = require('path');

const SNAPSHOT_MATCHERS = new Set(['toMatchSnapshot', 'toMatchInlineSnapshot']);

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

function extractLocation(message, suitePath) {
  const clean = stripAnsi(message || '');
  const frameRe = /at .+? \((.+?):(\d+):\d+\)/g;
  let match;
  while ((match = frameRe.exec(clean)) !== null) {
    const [, filePath, line] = match;
    if (!filePath.includes('node_modules')) {
      return `${path.relative(process.cwd(), filePath)}:${line}`;
    }
  }
  return path.relative(process.cwd(), suitePath);
}

function formatBlock({ name, reason, location }) {
  return `${name}\n${reason}\n${location}`;
}

function sift(jestJson) {
  const { success, testResults, snapshot } = jestJson;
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
        name: test.fullName || test.title,
        reason: extractReason(msg),
        location: extractLocation(msg, suite.name),
      };

      (isSnapshot ? snapshotFailures : testFailures).push(entry);
    }
  }

  const parts = [];

  parts.push(`Result: ${success ? 'Success' : 'Failure'}`);

  const testsStatus = testFailures.length > 0 ? 'Failure' : 'Success';
  let testsSection = `Tests: ${testsStatus}`;
  if (testFailures.length > 0) {
    testsSection += '\n\n' + testFailures.map(formatBlock).join('\n\n');
  }
  parts.push(testsSection);

  const { added = 0, updated = 0, unmatched = 0, unchecked = 0 } = snapshot || {};
  if (added + updated + unmatched + unchecked > 0) {
    const snapshotsStatus = snapshotFailures.length > 0 ? 'Failure' : 'Success';
    let snapshotsSection = `Snapshots: ${snapshotsStatus}`;
    if (snapshotFailures.length > 0) {
      snapshotsSection += '\n\n' + snapshotFailures.map(formatBlock).join('\n\n');
    }
    parts.push(snapshotsSection);
  }

  return parts.join('\n\n') + '\n';
}

module.exports = { sift };
