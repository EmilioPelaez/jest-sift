'use strict';

// Every test in this file fails on purpose, each with a different kind of
// failure message, so jest-sift's reason extraction can be checked against all of them.

const { add, divide } = require('../src/math');

describe('failing matchers', () => {
  test('toBe on numbers', () => {
    expect(add(2, 2)).toBe(5);
  });

  test('toBe on strings', () => {
    expect('hello').toBe('world');
  });

  test('toEqual on objects', () => {
    expect({ a: 1, b: [1, 2], c: 'x' }).toEqual({ a: 1, b: [1, 3], c: 'x' });
  });

  test('toEqual with many differences', () => {
    const received = { id: 1, name: 'Ann', role: 'admin', tags: ['a', 'b'], active: true, age: 30, city: 'Oslo', zip: '0150' };
    const expected = { id: 2, name: 'Bob', role: 'user', tags: ['a', 'c'], active: false, age: 31, city: 'Rome', zip: '0184' };
    expect(received).toEqual(expected);
  });

  test('toContain', () => {
    expect([1, 2, 3]).toContain(4);
  });

  test('toHaveLength', () => {
    expect([1, 2, 3]).toHaveLength(5);
  });

  test('toBeTruthy', () => {
    expect(0).toBeTruthy();
  });

  test('toBeNull', () => {
    expect(1).toBeNull();
  });

  test('toMatch', () => {
    expect('hello world').toMatch(/goodbye/);
  });

  test('not.toBe', () => {
    expect(3).not.toBe(3);
  });

  test('toThrow when nothing throws', () => {
    expect(() => divide(1, 2)).toThrow('Division by zero');
  });

  test('toThrow with a different message', () => {
    expect(() => divide(1, 0)).toThrow('Something else');
  });

  test('toHaveBeenCalledWith', () => {
    const fn = jest.fn();
    fn('actual');
    expect(fn).toHaveBeenCalledWith('expected');
  });

  test('rejects expected but promise resolves', async () => {
    await expect(Promise.resolve(1)).rejects.toThrow();
  });

  test('error thrown by the code under test', () => {
    divide(1, 0);
  });

  test('async test times out', async () => {
    await new Promise(() => {});
  }, 100);
});
