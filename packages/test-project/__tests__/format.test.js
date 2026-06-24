'use strict';

const { truncate, capitalize } = require('../src/format');

describe('format', () => {
  test('truncates strings that exceed max length', () => {
    expect(truncate('Hello World', 5)).toBe('Hello...');
    expect(truncate('Hi', 10)).toBe('Hi');
    expect(truncate('exactly', 7)).toBe('exactly');
  });

  test('capitalizes the first character', () => {
    expect(capitalize('hello')).toBe('Hello');
    expect(capitalize('world')).toBe('World');
    expect(capitalize('')).toBe('');
  });
});
