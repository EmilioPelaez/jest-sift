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

test('matcher failures: reasons carry the actual values, locations hit the assertion', () => {
  const T = '__tests__/matchers.test.js';
  const expectedBlocks = [
    ['toBe on numbers', 'Expected: 5, Received: 4', `${T}:10`],
    ['toBe on strings', 'Expected: "world", Received: "hello"', `${T}:14`],
    ['toEqual on objects', 'Expected: 3, Received: 2', `${T}:18`],
    ['toEqual with many differences', [
      'Expected → Received:',
      'active: false → true',
      'age: 31 → 30',
      'city: "Rome" → "Oslo"',
      'id: 2 → 1',
      'name: "Bob" → "Ann"',
      'role: "user" → "admin"',
      '… 2 more',
    ].join('\n'), `${T}:24`],
    ['toContain', 'Expected value: 4, Received array: [1, 2, 3]', `${T}:28`],
    ['toHaveLength', 'Expected length: 5, Received length: 3, Received array: [1, 2, 3]', `${T}:32`],
    ['toBeTruthy', 'toBeTruthy(): Received: 0', `${T}:36`],
    ['toBeNull', 'toBeNull(): Received: 1', `${T}:40`],
    ['toMatch', 'Expected pattern: /goodbye/, Received string: "hello world"', `${T}:44`],
    ['not.toBe', 'Expected: not 3', `${T}:48`],
    ['toThrow when nothing throws', 'Expected substring: "Division by zero", Received function did not throw', `${T}:52`],
    // location is the assertion in the test file, not where the code under test threw
    ['toThrow with a different message', 'Expected substring: "Something else", Received message: "Division by zero"', `${T}:56`],
    ['toHaveBeenCalledWith', 'Expected: "expected", Received: "actual", Number of calls: 1', `${T}:62`],
    ['rejects expected but promise resolves', 'rejects.toThrow(): Received promise resolved instead of rejected, Resolved to value: 1', `${T}:66`],
    // a plain error points at where it was thrown
    ['error thrown by the code under test', 'Division by zero', 'src/math.js:7'],
    ['async test times out', 'Exceeded timeout of 100 ms for a test.', `${T}:73`],
  ];
  const out = sift(load('matchers'), { cwd });
  assert.ok(out.startsWith('Result: 0/16 Tests Passed\n\nTests: 0/16 Tests Passed\n\n'));
  for (const [title, reason, location] of expectedBlocks) {
    assert.ok(
      out.includes(`FAIL: failing matchers ${title}\n${reason}\n${location}\n`),
      `block for "${title}" not found in:\n${out}`
    );
  }
  assert.ok(!out.includes('Object.is equality')); // generic matcher header is gone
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

test('skipped and todo tests are counted, nested names are kept whole', () => {
  assert.strictEqual(
    sift(load('pending'), { cwd }),
    [
      'Result: 4/11 Tests Passed (3 skipped, 2 todo)',
      '',
      'Tests: 4/11 Tests Passed (3 skipped, 2 todo)',
      '',
      'FAIL: outer middle inner deeply nested FAILS',
      'Expected: 5, Received: 4',
      '__tests__/pending.test.js:39',
      '',
      'FAIL: add table add(2, 2) = 5',
      'Expected: 5, Received: 4',
      '__tests__/pending.test.js:51',
      '',
    ].join('\n')
  );
});

test('a failing afterAll hook is reported even though every test passed', () => {
  const out = sift(load('hook-after'), { cwd });
  assert.ok(out.startsWith('Result: 1/1 Tests Passed\n\nTests: 1/1 Tests Passed\n\nERROR: __tests__/tmp-after.test.js\n'));
  assert.ok(out.includes('Test suite failed to run:\nteardown exploded'));
  assert.ok(out.includes('> 1 | afterAll('));
});

test('a throwing beforeAll fails every test in the suite with its message', () => {
  assert.strictEqual(
    sift(load('hook-before'), { cwd }),
    [
      'Result: 0/2 Tests Passed',
      '',
      'Tests: 0/2 Tests Passed',
      '',
      'FAIL: t1',
      'setup exploded',
      '__tests__/tmp-before.test.js:1',
      '',
      'FAIL: t2',
      'setup exploded',
      '__tests__/tmp-before.test.js:1',
      '',
    ].join('\n')
  );
});

test('a describe block that throws is a suite error', () => {
  const out = sift(load('describe-throws'), { cwd });
  assert.ok(out.startsWith('Result: 0/0 Tests Passed\n\nTests: 0/0 Tests Passed\n\nERROR: __tests__/tmp-describe.test.js\n'));
  assert.ok(out.includes('describe exploded'));
});

test('--ci with a missing snapshot says the snapshot was not written', () => {
  assert.strictEqual(
    sift(load('ci-missing'), { cwd }),
    [
      'Result: 0/1 Tests Passed',
      '',
      'Tests: 0/0 Tests Passed',
      '',
      'Snapshots: 0/1 Snapshots Passed',
      '',
      'FAIL: t',
      'New snapshot not written (CI mode; run with -u to write it)',
      '__tests__/tmp-ci.test.js:1',
      '',
    ].join('\n')
  );
});

test('an obsolete snapshot file fails the run and is named', () => {
  assert.strictEqual(
    sift(load('orphan-file'), { cwd }),
    [
      'Result: 4/4 Tests Passed',
      '',
      'Tests: 4/4 Tests Passed',
      '',
      'Snapshots: 0/0 Snapshots Passed',
      '',
      'OBSOLETE: __tests__/__snapshots__/tmp-orphan.test.js.snap',
      'Obsolete snapshot file',
      '',
    ].join('\n')
  );
});

test('an obsolete snapshot file deleted with -u is only a count', () => {
  assert.strictEqual(
    sift(load('orphan-file-updated'), { cwd }),
    [
      'Result: 4/4 Tests Passed',
      '',
      'Tests: 4/4 Tests Passed',
      '',
      'Snapshots: 0/0 Snapshots Passed',
      '1 snapshot file removed',
      '',
    ].join('\n')
  );
});

test('--updateSnapshot run reports the updated count and succeeds', () => {
  assert.strictEqual(
    sift(load('updated'), { cwd }),
    [
      'Result: 1/1 Tests Passed',
      '',
      'Tests: 1/1 Tests Passed',
      '',
      'Snapshots: 1/1 Snapshots Passed',
      '1 updated',
      '',
    ].join('\n')
  );
});

test('empty stdin hints that Jest itself may have failed (e.g. no tests found)', () => {
  const { output, valid } = siftRaw('');
  assert.strictEqual(valid, false);
  assert.ok(output.includes('check its stderr'));
});

test('output does not depend on the order Jest finished the suites in', () => {
  const base = load('failing');
  assert.ok(base.testResults.length > 2);
  const expected = sift(base, { cwd });
  // every rotation plus the full reversal of the suite list
  const orders = base.testResults.map((_, i) => [
    ...base.testResults.slice(i), ...base.testResults.slice(0, i),
  ]);
  orders.push([...base.testResults].reverse());
  for (const testResults of orders) {
    assert.strictEqual(sift({ ...base, testResults }, { cwd }), expected);
  }
  // sorted by file path: Button's snapshot failure comes before Card's
  assert.ok(expected.indexOf('Button.test.jsx') < expected.indexOf('Card.test.jsx:7'));
});

test('obsolete snapshots are ordered by file regardless of input order', () => {
  const base = load('obsolete');
  const keys = f => ({ filePath: `${cwd}/__tests__/${f}.test.js`, keys: [`${f} 1`] });
  const a = { ...base, snapshot: { ...base.snapshot, unchecked: 2, uncheckedKeysByFile: [keys('a'), keys('b')] } };
  const b = { ...base, snapshot: { ...base.snapshot, unchecked: 2, uncheckedKeysByFile: [keys('b'), keys('a')] } };
  assert.strictEqual(sift(a, { cwd }), sift(b, { cwd }));
  assert.ok(sift(a, { cwd }).indexOf('OBSOLETE: a 1') < sift(a, { cwd }).indexOf('OBSOLETE: b 1'));
});

test('color: off by default, on when requested, same text underneath', () => {
  const plain = sift(load('failing'), { cwd });
  const colored = sift(load('failing'), { cwd, color: true });
  assert.ok(!plain.includes('\x1b['));
  assert.ok(colored.includes('\x1b[31m')); // red for failures
  assert.strictEqual(colored.replace(/\x1b\[[0-9;]*m/g, ''), plain);
});
