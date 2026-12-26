import { isLeaseExpired } from "../src/lease";
import { test, expect } from 'vitest';

test('isLeaseExpired(0) gives true', () => {
    expect(isLeaseExpired(0)).toBe(true);
});

test('isLeaseExpired(1700000000) gives true', () => {
    expect(isLeaseExpired(1700000000)).toBe(true);
});

test('isLeaseExpired(17000000000) gives false', () => {
    expect(isLeaseExpired(17000000000)).toBe(true);
});

test('isLeaseExpired(170000000000) gives false', () => {
    expect(isLeaseExpired(170000000000)).toBe(true);
});