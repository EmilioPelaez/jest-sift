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
    // --ci refuses to write new snapshots; there is no diff, so say what happened
    if (clean.includes('New snapshot was not written')) {
      return 'New snapshot not written (CI mode; run with -u to write it)';
    }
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

  const lines = errorBody(clean);
  const header = (lines[0] || '').replace(/^[\w$]*Error: /, '').trim();

  // Matcher failure: `expect(received).toBe(expected) // note`, details below
  const matcher = /^expect\((?:[^()]|\(\))*\)\.(.+?)(?:\s+\/\/.*)?$/.exec(header);
  if (matcher) {
    const chain = matcher[1].replace(/\((?:\.\.\.)?expected\)/, '()');
    return matcherReason(chain, lines.slice(1));
  }

  // Anything else: `thrown: "..."` (timeouts, thrown strings) or a plain error message.
  let first = header.replace(/^thrown: "?/, '').replace(/"$/, '');
  const sentenceEnd = first.search(/\.\s/);
  if (sentenceEnd > 0) first = first.slice(0, sentenceEnd + 1);
  return first;
}

/** Message lines without the stack trace or the source code frame. */
function errorBody(clean) {
  const lines = clean.split('\n');
  const end = lines.findIndex(l => /^ {4}at \S/.test(l) || /^\s*>?\s*\d+ \|/.test(l));
  return (end >= 0 ? lines.slice(0, end) : lines).map(l => l.trimEnd());
}

const MAX_REASON = 300;
const MAX_DIFF_LINES = 6;
const clip = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** One-line (or short diff) summary of a matcher's detail lines. */
function matcherReason(chain, body) {
  // Diff output (toEqual, toStrictEqual, toMatchObject): "- Expected  - 1 / + Received  + 1"
  if (body.some(l => /^- Expected\s+- \d+/.test(l))) {
    const changed = body.filter(l => /^[-+]\s/.test(l) && !/^[-+] (Expected|Received)\s/.test(l));
    const text = l => l.slice(1).trim().replace(/,$/, '');
    const removed = changed.filter(l => l[0] === '-').map(text);
    const added = changed.filter(l => l[0] === '+').map(text);
    if (removed.length === 1 && added.length === 1) {
      return clip(`Expected: ${removed[0]}, Received: ${added[0]}`, MAX_REASON);
    }
    // Jest prints all "-" lines before the matching "+" lines, so pair them back up.
    if (removed.length === added.length) {
      const pair = (r, a) => {
        const rk = /^("[^"]+"|[\w$]+): (.*)$/.exec(r);
        const ak = /^("[^"]+"|[\w$]+): (.*)$/.exec(a);
        return rk && ak && rk[1] === ak[1]
          ? `${rk[1].replace(/^"|"$/g, '')}: ${clip(rk[2], 80)} → ${clip(ak[2], 80)}`
          : `${clip(r, 80)} → ${clip(a, 80)}`;
      };
      const pairs = removed.slice(0, MAX_DIFF_LINES).map((r, i) => pair(r, added[i]));
      if (removed.length > MAX_DIFF_LINES) pairs.push(`… ${removed.length - MAX_DIFF_LINES} more`);
      return ['Expected → Received:', ...pairs].join('\n');
    }
    // Uneven add/remove: show a few of each, marked.
    const some = (arr, mark) => arr.slice(0, 3).map(s => `${mark} ${clip(s, 100)}`);
    const hidden = Math.max(0, removed.length - 3) + Math.max(0, added.length - 3);
    return [...some(removed, '-'), ...some(added, '+'), ...(hidden ? [`… ${hidden} more`] : [])].join('\n');
  }

  // Key/value detail lines: "Expected: 5" / "Received: 4"
  const parts = body.map(l => l.trim().replace(/\s+/g, ' ')).filter(Boolean);
  let text = parts.join(', ');
  // Matchers like toBeTruthy only print "Received: …", so keep the matcher name.
  if (!parts.some(p => /^Expected/.test(p))) text = text ? `${chain}: ${text}` : chain;
  return clip(text, MAX_REASON);
}

function extractLocation(message, suitePath, cwd) {
  const clean = stripAnsi(message || '');
  const frames = [...clean.matchAll(/at .+? \((.+?):(\d+):\d+\)/g)]
    .map(([, filePath, line]) => ({ filePath, line }))
    .filter(f => !f.filePath.includes('node_modules'));

  // A failed assertion belongs to the test file's line. Other errors (thrown by the
  // code under test) point at the first non-library frame, where it was thrown.
  const isMatcher = /^[\w$]*Error: expect\(/.test(clean);
  const frame = (isMatcher && frames.find(f => f.filePath === suitePath)) || frames[0];
  if (!frame) return path.relative(cwd, suitePath);

  // Frames inside a code frame can already be relative to the project root.
  const file = path.isAbsolute(frame.filePath) ? path.relative(cwd, frame.filePath) : frame.filePath;
  return `${file}:${frame.line}`;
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
    // Jest prints nothing to stdout when it can't run at all (e.g. no tests found).
    return {
      output: unexpected('no input on stdin (Jest may have failed before producing JSON; check its stderr)', '', opts),
      valid: false,
    };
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

  // Jest reports suites in the order they finish (parallel workers), which varies run to
  // run. Sort by path so identical failures always produce identical output.
  const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

  for (const suite of [...testResults].sort(byName)) {
    // A suite Jest marks failed although no individual test did: it never ran
    // (syntax error, bad import, a throwing describe) or a hook outside any test failed
    // (afterAll). Without this the run would look green with a failing Result.
    if (suite.status === 'failed' && !suite.assertionResults.some(t => t.status === 'failed')) {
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
  const header = (label, passed, total, noun, ok, extra = '') =>
    paint(ok ? 'green' : 'red', paint('bold', `${label}:`) + ` ${passed}/${total} ${noun} Passed${extra}`);

  const parts = [];

  // Jest counts skipped and todo tests in the total, so say how many never ran.
  const { numPassedTests = 0, numTotalTests = 0, numPendingTests = 0, numTodoTests = 0 } = jestJson;
  const notRun = [
    numPendingTests > 0 && `${numPendingTests} skipped`,
    numTodoTests > 0 && `${numTodoTests} todo`,
  ].filter(Boolean);
  const notRunNote = notRun.length ? ` (${notRun.join(', ')})` : '';

  // Result — overall test count, red if Jest reports any failure (incl. obsolete snapshots)
  parts.push(header('Result', numPassedTests, numTotalTests, 'Tests', Boolean(success), notRunNote));

  // Tests — excludes tests that failed on a snapshot (reported under Snapshots)
  const testsTotal = numTotalTests - snapshotFailures.length;
  let testsSection = header(
    'Tests', numPassedTests, testsTotal, 'Tests', testFailures.length === 0, notRunNote
  );
  if (testFailures.length > 0) {
    testsSection += '\n\n' + testFailures.map(formatBlock).join('\n\n');
  }
  parts.push(testsSection);

  // Snapshots — only when there is snapshot activity
  const {
    added = 0, updated = 0, unmatched = 0, unchecked = 0, matched = 0,
    uncheckedKeysByFile = [], filesRemovedList = [], didUpdate = false,
  } = snapshot || {};
  if (added + updated + unmatched + unchecked + filesRemovedList.length > 0) {
    // Obsolete snapshots are listed by name; Jest gives no line number for them.
    const byPath = (a, b) => byName({ name: a }, { name: b });
    const obsolete = [...uncheckedKeysByFile]
      .sort((a, b) => byPath(a.filePath, b.filePath))
      .flatMap(({ filePath, keys }) =>
        keys.map(key => ({
          label: 'OBSOLETE',
          name: key,
          reason: 'Obsolete snapshot',
          location: path.relative(cwd, filePath),
        }))
      );

    // A whole snapshot file with no test. Without -u it is obsolete (and fails the run);
    // with -u Jest has deleted it, which is only worth a count.
    const removedFiles = [...filesRemovedList].sort(byPath);
    if (!didUpdate) {
      obsolete.push(...removedFiles.map(f => ({
        label: 'OBSOLETE',
        name: path.relative(cwd, f),
        reason: 'Obsolete snapshot file',
        location: '',
      })));
    }
    const failures = [...snapshotFailures, ...obsolete];

    const snapTotal = matched + unmatched + added + updated;
    let snapshotsSection = header(
      'Snapshots', snapTotal - unmatched, snapTotal, 'Snapshots', failures.length === 0
    );

    // Written/updated snapshots are only reported by Jest as counts.
    const counts = [];
    if (added > 0) counts.push(`${added} written`);
    if (updated > 0) counts.push(`${updated} updated`);
    if (didUpdate && removedFiles.length > 0) {
      counts.push(`${removedFiles.length} snapshot file${removedFiles.length > 1 ? 's' : ''} removed`);
    }
    if (counts.length > 0) snapshotsSection += '\n' + paint('yellow', counts.join(', '));

    if (failures.length > 0) {
      snapshotsSection += '\n\n' + failures.map(formatBlock).join('\n\n');
    }
    parts.push(snapshotsSection);
  }

  return parts.join('\n\n') + '\n';
}

module.exports = { sift, siftRaw };
