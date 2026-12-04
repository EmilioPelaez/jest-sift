#!/usr/bin/env node
'use strict';

const { siftRaw } = require('../src/index');

// Color only for a terminal (plain text costs fewer tokens when piped/captured).
// NO_COLOR disables; FORCE_COLOR (other than "0") enables.
function useColor() {
  if (process.env.NO_COLOR) return false;
  if (process.env.FORCE_COLOR) return process.env.FORCE_COLOR !== '0';
  return Boolean(process.stdout.isTTY);
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => { raw += chunk; });
process.stdin.on('end', () => {
  const { output, valid } = siftRaw(raw, { color: useColor() });
  // Unexpected-input reports go to stdout too: that is what the reader of the pipe sees.
  process.stdout.write(output);
  if (!valid) process.exitCode = 1;
});
