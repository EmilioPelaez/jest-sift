# jest-sift

A CLI tool that reads Jest's JSON output and emits a compact, token-efficient summary — useful when piping test results into an LLM or storing them for later analysis.

`jest-sift` strips the output of and emits only what matters:

- Whether or not any tests failed
- Just enough information about the failed test for an LLM to find it

## Usage

```bash
npx jest --json | jest-sift
```

Or install globally:

```bash
npm install -g jest-sift
jest --json | jest-sift
```
