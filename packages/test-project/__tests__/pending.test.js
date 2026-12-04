'use strict';

// Mix of skipped, todo, nested, and parameterised tests. Everything passes or is
// pending except the two marked FAILS, which exist to check how names are rendered.

const { add } = require('../src/math');

describe('pending', () => {
  test('runs and passes', () => {
    expect(add(1, 1)).toBe(2);
  });

  test.skip('skipped with test.skip', () => {
    expect(add(1, 1)).toBe(3);
  });

  xit('skipped with xit', () => {
    expect(add(1, 1)).toBe(3);
  });

  test.todo('todo: handle negative numbers');
  test.todo('todo: handle floats');

  describe.skip('skipped describe', () => {
    test('inside skipped describe', () => {
      expect(true).toBe(false);
    });
  });
});

describe('outer', () => {
  describe('middle', () => {
    describe('inner', () => {
      test('deeply nested passes', () => {
        expect(add(2, 2)).toBe(4);
      });

      test('deeply nested FAILS', () => {
        expect(add(2, 2)).toBe(5);
      });
    });
  });
});

describe('add table', () => {
  test.each([
    [1, 1, 2],
    [2, 2, 5], // FAILS
    [3, 3, 6],
  ])('add(%i, %i) = %i', (a, b, expected) => {
    expect(add(a, b)).toBe(expected);
  });
});
