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

const MAX_RECEIVED = 2000; // chars of unexpected input echoed back
const MAX_SUITE_ERROR = 800; // chars of a "failed to run" message

function truncate(str, max) {
  if (str.length <= max) return str;
  return `${str.slice(0, max)}\n… (${str.length - max} more chars truncated)`;
}

/**
 * Anything we don't understand: say so, and show what we got.
 * @param {string} reason     Why the input was rejected
 * @param {*} received        Raw string, or an already-parsed value
 */
function unexpected(reason, received, { color = false } = {}) {
  const paint = makePaint(color);
  const text = typeof received === 'string' ? received : JSON.stringify(received);
  const shown = text === undefined || text === '' ? '(empty)' : truncate(text, MAX_RECEIVED);
  return `${paint('red', paint('bold', 'Unexpected input:'))} ${reason}\nReceived:\n${shown}\n`;
}

/** Returns a reason string if `json` isn't Jest `--json` output, otherwise null. */
function validate(json) {
  if (json === null || typeof json !== 'object' || Array.isArray(json)) {
    return 'expected a JSON object from "jest --json"';
  }
  if (!Array.isArray(json.testResults)) {
    return 'missing "testResults" array (is this output from "jest --json"?)';
  }
  const bad = json.testResults.findIndex(
    s => s === null || typeof s !== 'object' || !Array.isArray(s.assertionResults)
  );
  if (bad !== -1) return `testResults[${bad}] has no "assertionResults" array`;
  return null;
}

/** The useful part of Jest's "Test suite failed to run" message. */
function extractSuiteError(message) {
  const clean = stripAnsi(message || '');
  const details = clean.indexOf('Details:');
  let body = details >= 0 ? clean.slice(details + 'Details:'.length) : clean;
  body = body.replace(/^\s*●\s*Test suite failed to run\s*/, '');
  const lines = body.split('\n').map(l => l.replace(/^ {4}/, '').trimEnd());
  const stack = lines.findIndex(l => /^\s*at \S/.test(l)); // drop internal stack frames
  body = (stack >= 0 ? lines.slice(0, stack) : lines).join('\n').trim();
  return truncate(body || '(no message)', MAX_SUITE_ERROR);
}

/**
 * Parse raw stdin text and summarise it. Never throws on bad input.
 * @returns {{ output: string, valid: boolean }}
 */
function siftRaw(raw, opts = {}) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return { output: unexpected('no input on stdin', '', opts), valid: false };
  }
  let json;
  try {
    json = JSON.parse(raw);
  } catch (err) {
    return { output: unexpected(`not valid JSON (${err.message})`, raw, opts), valid: false };
  }
  const reason = validate(json);
  if (reason) return { output: unexpected(reason, json, opts), valid: false };
  return { output: sift(json, opts), valid: true };
}

/**
 * @param {object} jestJson        Parsed output from `jest --json`
 * @param {object} [opts]
 * @param {string} [opts.cwd]      Base for relative paths (default: process.cwd())
 * @param {boolean} [opts.color]   Emit ANSI colors (default: false)
 * @returns {string}               Compact summary (or an "Unexpected input" report)
 */
function sift(jestJson, { cwd = process.cwd(), color = false } = {}) {
  const invalid = validate(jestJson);
  if (invalid) return unexpected(invalid, jestJson, { color });

  const { success, testResults, snapshot } = jestJson;
  const paint = makePaint(color);
  const testFailures = [];
  const snapshotFailures = [];

  for (const suite of testResults) {
    // A suite that failed before running any test (syntax error, bad import, ...)
    if (suite.status === 'failed' && suite.assertionResults.length === 0) {
      testFailures.push({
        label: 'ERROR',
        name: path.relative(cwd, suite.name || ''),
        reason: `Test suite failed to run:\n${extractSuiteError(suite.message)}`,
        location: '',
      });
      continue;
    }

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
    [
      paint(label === 'OBSOLETE' ? 'yellow' : 'red', `${label}: ${name}`),
      reason,
      location && paint('dim', location),
    ].filter(Boolean).join('\n');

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

module.exports = { sift, siftRaw };
