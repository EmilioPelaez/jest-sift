const { test } = require('node:test');
const assert = require('node:assert');
const { sift } = require('../src/index');

// Fixtures were captured from real Jest runs in packages/test-project.
const cwd = '/Users/emiliomodus/Developer/Projects/jest-sift/packages/test-project';
const load = name => require(`./fixtures/${name}.json`);

test('failing run: counts, FAIL blocks, tests vs snapshots split', () => {
  assert.strictEqual(
    sift(load('failing'), { cwd }),
    [
      'Result: 8/11 Tests Passed',
      '',
      'Tests: 8/9 Tests Passed',
      '',
      'FAIL: renders body text when provided',
      'Unable to find an element with the text: Wrong content.',
      '__tests__/Card.test.jsx:23',
      '',
      'Snapshots: 1/3 Snapshots Passed',
      '',
      'FAIL: renders disabled button with secondary variant',
      'class="btn btn-secondary" → class="btn btn-primary"',
      '__tests__/Button.test.jsx:17',
      '',
      'FAIL: renders card with correct structure',
      '<section → <div',
      '__tests__/Card.test.jsx:7',
      '',
    ].join('\n')
  );
});

test('written snapshots are reported as a count', () => {
  assert.strictEqual(
    sift(load('written'), { cwd }),
    [
      'Result: 2/2 Tests Passed',
      '',
      'Tests: 2/2 Tests Passed',
      '',
      'Snapshots: 2/2 Snapshots Passed',
      '2 written',
      '',
    ].join('\n')
  );
});

test('obsolete snapshots are listed and fail the run', () => {
  assert.strictEqual(
    sift(load('obsolete'), { cwd }),
    [
      'Result: 1/1 Tests Passed',
      '',
      'Tests: 1/1 Tests Passed',
      '',
      'Snapshots: 1/1 Snapshots Passed',
      '',
      'OBSOLETE: b 1',
      'Obsolete snapshot',
      '__tests__/tmp.test.js',
      '',
    ].join('\n')
  );
});

test('color: off by default, on when requested, same text underneath', () => {
  const plain = sift(load('failing'), { cwd });
  const colored = sift(load('failing'), { cwd, color: true });
  assert.ok(!plain.includes('\x1b['));
  assert.ok(colored.includes('\x1b[31m')); // red for failures
  assert.strictEqual(colored.replace(/\x1b\[[0-9;]*m/g, ''), plain);
});
