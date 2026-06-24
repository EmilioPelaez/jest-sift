'use strict';

const { add, subtract, multiply, divide } = require('../src/math');

describe('math', () => {
  test('adds two numbers', () => {
    expect(add(2, 3)).toBe(5);
    expect(add(-1, 1)).toBe(0);
  });

  test('subtracts two numbers', () => {
    expect(subtract(10, 4)).toBe(6);
    expect(subtract(0, 5)).toBe(-5);
  });

  test('multiplies two numbers', () => {
    expect(multiply(3, 4)).toBe(12);
    expect(multiply(-2, 5)).toBe(-10);
  });

  test('throws on division by zero', () => {
    expect(() => divide(1, 0)).toThrow('Division by zero');
    expect(divide(10, 2)).toBe(5);
  });
});
