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

# Run jest-sift's own tests (once added)
cd packages/jest-sift && npm test
```

## Output format

```
Result: Success | Failure

Tests: Success | Failure

Test Failed Name
Reason
File path: line number

Snapshots: Success | Failure

Snapshot Failed Name
Reason
File path: line number
```

Rules:
- `Result` is `Success` if all tests and all snapshots passed; otherwise `Failure`.
- `Tests` section is always present. Failed tests are listed beneath it — one block per failure: name, reason (trimmed failure message), and `file:line` location.
- `Snapshots` section is only emitted when there is snapshot activity (failed, written, updated, or obsolete). Failed/obsolete snapshots follow the same name/reason/location block pattern.
- Sections with no failures show only the header line (e.g. `Tests: Success`) with no sub-items.
- No extra punctuation, no timing data, no suite headers — keep output minimal.

## Architecture

The core logic lives in `packages/jest-sift/src/index.js` and exports a single `sift(jestJson)` function that accepts a parsed Jest JSON result object and returns a formatted string. The binary (`bin/jest-sift.js`) handles stdin collection, JSON parsing, and writing the output — it is intentionally thin.

Jest's `--json` schema: the top-level object has `testResults` (array of suite objects), `numFailedTests`, `numPassedTests`, `snapshot` (object with counts), `success` (bool), and timing fields. Each suite has `testFilePath`, `status`, and `testResults` (array of individual test results with `status`, `title`, `ancestorTitles`, `failureMessages`). Failure location (file + line) is parsed from the stack trace in `failureMessages`.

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
| `__tests__/Card.test.jsx` | Fully fails | Inline snapshot uses wrong elements (`<section>`/`<h1>` vs actual `<div>`/`<h2>`); second test queries for text that doesn't exist |

The `toMatchSnapshot()` test in `Button.test.jsx` writes a new snapshot on first run (always passes). The `toMatchInlineSnapshot(...)` tests carry their expected value inline, so failures are deterministic without pre-seeded snapshot files.

When developing `jest-sift`, run `cd packages/test-project && npm run test:json` and compare raw Jest JSON against the `jest-sift` output.
