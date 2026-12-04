# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project purpose

`jest-sift` is a CLI tool that reads Jest's `--json` output from stdin and emits a compact, token-efficient summary. The primary use case is piping test results into an LLM context window.

```bash
npx jest --json | jest-sift
```

## Workspace layout

This is an npm workspace monorepo:

- `packages/jest-sift/` — the published CLI package. Entry point: `src/index.js`. Binary: `bin/jest-sift.js`.
- `packages/test-project/` — a sample project used for manual end-to-end testing of `jest-sift`. Contains intentionally failing tests, snapshot tests, and snapshots that require updates.

## Commands

```bash
# Install all workspace dependencies
npm install

# Run the test project's tests and pipe through jest-sift
cd packages/test-project && npm run test:json

# Run a single test file in the test project
cd packages/test-project && npx jest __tests__/math.test.js

# Update snapshots in the test project
cd packages/test-project && npx jest --updateSnapshot

# Run jest-sift's own tests (node:test; fixtures in test/fixtures are real Jest --json captures)
cd packages/jest-sift && npm test
```

## Output format

```
Result: 8/11 Tests Passed

Tests: 8/9 Tests Passed

FAIL: Test Failed Name
Reason
File path:line

Snapshots: 1/3 Snapshots Passed
2 written

FAIL: Snapshot Failed Name
Reason
File path:line

OBSOLETE: snapshot key
Obsolete snapshot
File path
```

Rules:
- `Result` is the overall test count from Jest; it is red whenever Jest's `success` is false (including obsolete snapshots).
- `Tests` counts exclude tests that failed on a snapshot matcher (`toMatchSnapshot`/`toMatchInlineSnapshot`); those are reported under `Snapshots`. Failures follow as `FAIL:` blocks: name, reason (trimmed failure message), `file:line`.
- `Snapshots` is only emitted when there is snapshot activity (failed, written, updated, or obsolete). Written/updated snapshots are only available from Jest as counts (`N written`, `N updated`). Obsolete snapshots are listed as `OBSOLETE:` blocks with file only (no line).
- Failure reasons (`extractReason`): matcher errors (`expect(received).toX(...)`) are reduced to their detail lines — `Expected: 5, Received: 4`. Matchers that print no expected value keep their name (`toBeTruthy(): Received: 0`). `toEqual`-style diffs become `Expected: a, Received: b` for one change, or `Expected → Received:` plus `key: a → b` pairs (max 6) for several. Plain errors and `thrown: "..."` (timeouts) use their first sentence. Source code frames and stack traces are always dropped.
- Skipped/todo: Jest counts them inside `numTotalTests`, so `Result`/`Tests` append `(3 skipped, 2 todo)` when non-zero. They are not listed by name.
- Suite errors: a suite with `status: "failed"` and no failed *test* becomes an `ERROR:` block. This covers suites that never ran (syntax error, throwing `describe`) and failing `afterAll` hooks where every test passed. Never let a failing `success` look green in plain text — color is stripped when piped.
- Snapshot files: `filesRemovedList` without `-u` → `OBSOLETE:` block (`Obsolete snapshot file`, fails the run). With `-u` (`didUpdate`) → `N snapshot file removed` count. `--ci` + missing snapshot → `New snapshot not written (CI mode; run with -u to write it)`.
- Empty stdin usually means Jest failed before emitting JSON (e.g. no tests found: stdout is empty, the message is on stderr) — the error says so.
- Fixtures for these (hook-*, orphan-file*, ci-missing, updated, describe-throws, runtime-error) were captured from throwaway test files in `packages/test-project`, which were deleted afterwards; to re-capture one, recreate the scenario, run `npx jest --json -i ... > test/fixtures/<name>.json`, then remove the files.
- Ordering: suites are sorted by file path (and obsolete snapshots by file) because Jest reports suites in worker-completion order, which varies. Tests within a file keep Jest's definition order. Output must be identical for identical failures.
- Failure location: for matcher failures, the line of the assertion in the test file; for other errors, the first non-`node_modules` frame (where it was thrown).
- Principle: if we don't get what we expect, say so and show what we received — never silently drop it.
  - Bad input (empty, not JSON, not Jest `--json` shape) → `Unexpected input: <reason>` then `Received:` with the raw text, truncated at 2000 chars. Goes to stdout (it's what the pipe's reader sees); exit code 1. `siftRaw(raw)` does parse + validate + sift and never throws; `sift(json)` also validates.
  - A suite that failed before running any test (syntax error, bad import) → `ERROR: <file>` block under `Tests` with Jest's message (code frame kept, stack frames dropped, 800 char cap), no `file:line` line.
- No timing data, no suite headers — keep output minimal.
- Color: ANSI colors only when stdout is a TTY. `NO_COLOR` disables, `FORCE_COLOR` (not `0`) enables. Piped/captured output is plain, since escape codes cost LLM tokens. `sift(json, { cwd, color })` takes both as options; the library default is no color.

## Architecture

The core logic lives in `packages/jest-sift/src/index.js` and exports a single `sift(jestJson)` function that accepts a parsed Jest JSON result object and returns a formatted string. The binary (`bin/jest-sift.js`) handles stdin collection, JSON parsing, and writing the output — it is intentionally thin.

Jest's `--json` schema: the top-level object has `testResults` (array of suite objects), `numFailedTests`, `numPassedTests`, `snapshot` (object with counts), `success` (bool), and timing fields. Each suite has `name` (absolute path), `status`, `message`, and `assertionResults` (array of individual tests with `status`, `title`, `fullName`, `failureMessages`, `failureDetails`). Snapshot failures are identified by `failureDetails[].matcherResult.name`; failure location (file + line) is parsed from the stack trace in `failureMessages`. `snapshot` has `added`/`updated`/`unmatched`/`matched`/`unchecked` counts plus `uncheckedKeysByFile` (obsolete snapshot names).

## Test project design

`packages/test-project` is a minimal React app (no bundler — Jest + Babel only) that exercises all output cases `jest-sift` must handle. It uses `@testing-library/react` for component tests.

**Source files:**
- `src/math.js` — pure math utils (`add`, `subtract`, `multiply`, `divide`)
- `src/format.js` — string utils (`truncate`, `capitalize`), also used by `Card`
- `src/Button.jsx` — renders `<button class="btn btn-{variant}">`, default variant `primary`
- `src/Card.jsx` — renders `<div class="card">` with `<h2>` title, optional `<p>` body (truncated) and footer

**Test suites and their intended outcomes:**

| File | Outcome | Why |
|---|---|---|
| `__tests__/math.test.js` | Fully passes | All assertions correct |
| `__tests__/format.test.js` | Fully passes | All assertions correct |
| `__tests__/Button.test.jsx` | Partially passes | Inline snapshot uses wrong variant class (`btn-secondary` instead of `btn-primary`) |
| `__tests__/matchers.test.js` | Fully fails (16 tests) | One test per kind of failure message: `toBe`, `toEqual` (single and many diffs), `toContain`, `toHaveLength`, `toBeTruthy`, `toBeNull`, `toMatch`, `.not`, `toThrow` (2 ways), `toHaveBeenCalledWith`, `rejects`, an error thrown by the code under test, and an async timeout. Used to develop reason extraction; captured as `packages/jest-sift/test/fixtures/matchers.json` |
| `__tests__/pending.test.js` | Partially passes (2 intentional failures) | 3 skipped (`test.skip`, `xit`, `describe.skip`), 2 `test.todo`, 3-deep nested `describe`, and `test.each` with one failing row. Captured as `test/fixtures/pending.json` |
| `__tests__/Card.test.jsx` | Fully fails | Inline snapshot uses wrong elements (`<section>`/`<h1>` vs actual `<div>`/`<h2>`); second test queries for text that doesn't exist |

The `toMatchSnapshot()` test in `Button.test.jsx` writes a new snapshot on first run (always passes). The `toMatchInlineSnapshot(...)` tests carry their expected value inline, so failures are deterministic without pre-seeded snapshot files.

When developing `jest-sift`, run `cd packages/test-project && npm run test:json` and compare raw Jest JSON against the `jest-sift` output.
