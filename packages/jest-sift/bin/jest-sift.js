#!/usr/bin/env node
'use strict';

const { sift } = require('../src/index');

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
  try {
    const json = JSON.parse(raw);
    process.stdout.write(sift(json, { color: useColor() }));
  } catch (err) {
    process.stderr.write(`jest-sift: failed to parse input — ${err.message}\n`);
    process.exit(1);
  }
});
