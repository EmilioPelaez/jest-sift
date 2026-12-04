const { test } = require('node:test');
const assert = require('node:assert');
const { sift, siftRaw } = require('../src/index');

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

test('suite that failed to run is reported with Jest\'s message', () => {
  const out = sift(load('runtime-error'), { cwd });
  assert.ok(out.startsWith('Result: 0/0 Tests Passed\n\nTests: 0/0 Tests Passed\n\nERROR: __tests__/tmp.test.js\n'));
  assert.ok(out.includes('Test suite failed to run:\nSyntaxError:'));
  assert.ok(out.includes("> 1 | test('a'")); // the code frame survives
  assert.ok(!out.includes('at parser.next')); // internal stack frames do not
});

test('unexpected input: says so and shows what was received', () => {
  const cases = [
    ['', 'no input on stdin', '(empty)'],
    ['   \n', 'no input on stdin', '(empty)'],
    ['hello world', 'not valid JSON', 'hello world'],
    ['[1,2]', 'expected a JSON object', '[1,2]'],
    ['{"foo":1}', 'missing "testResults" array', '{"foo":1}'],
    ['{"testResults":[{"name":"x"}]}', 'testResults[0] has no "assertionResults" array', '{"testResults":[{"name":"x"}]}'],
  ];
  for (const [raw, reason, received] of cases) {
    const { output, valid } = siftRaw(raw, { cwd });
    assert.strictEqual(valid, false, raw);
    assert.ok(output.startsWith('Unexpected input: '), raw);
    assert.ok(output.includes(reason), raw);
    assert.ok(output.endsWith(`Received:\n${received}\n`), raw);
  }
});

test('unexpected input: received text is truncated', () => {
  const { output } = siftRaw('x'.repeat(5000));
  assert.ok(output.includes('… (3000 more chars truncated)'));
  assert.ok(output.length < 2300);
});

test('sift() itself rejects non-Jest objects instead of throwing', () => {
  assert.ok(sift({ nope: true }).startsWith('Unexpected input: '));
  assert.ok(sift(null).startsWith('Unexpected input: '));
});

test('siftRaw: valid input passes through and is marked valid', () => {
  const raw = JSON.stringify(load('written'));
  const { output, valid } = siftRaw(raw, { cwd });
  assert.strictEqual(valid, true);
  assert.strictEqual(output, sift(load('written'), { cwd }));
});

test('color: off by default, on when requested, same text underneath', () => {
  const plain = sift(load('failing'), { cwd });
  const colored = sift(load('failing'), { cwd, color: true });
  assert.ok(!plain.includes('\x1b['));
  assert.ok(colored.includes('\x1b[31m')); // red for failures
  assert.strictEqual(colored.replace(/\x1b\[[0-9;]*m/g, ''), plain);
});
