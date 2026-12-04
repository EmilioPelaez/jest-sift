#!/usr/bin/env node
'use strict';

const { sift } = require('../src/index');

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => { raw += chunk; });
process.stdin.on('end', () => {
  try {
    const json = JSON.parse(raw);
    process.stdout.write(sift(json));
  } catch (err) {
    process.stderr.write(`jest-sift: failed to parse input — ${err.message}\n`);
    process.exit(1);
  }
});
