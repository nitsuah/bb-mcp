import { chunkText, writeSseEvent, isTruthy } from '../src/http-utils.js';
import { describe, test, expect, vi } from 'vitest';

describe('chunkText', () => {
  test('returns [\"\"] for empty input', () => {
    expect(chunkText('')).toEqual(['']);
  });

  test('returns one chunk for text shorter than size', () => {
    expect(chunkText('short')).toEqual(['short']);
  });

  test('splits 1250 chars at default 600 into 600, 600, 50', () => {
    const text = 'a'.repeat(1250);
    const chunks = chunkText(text);
    expect(chunks).toHaveLength(3);
    expect(chunks[0].length).toBe(600);
    expect(chunks[1].length).toBe(600);
    expect(chunks[2].length).toBe(50);
  });

  test('custom size works', () => {
    const text = 'a'.repeat(100);
    const chunks = chunkText(text, 50);
    expect(chunks).toHaveLength(2);
    expect(chunks[0].length).toBe(50);
    expect(chunks[1].length).toBe(50);
  });
});

describe('writeSseEvent', () => {
  test('writes event then data with JSON payload', () => {
    const mockRes = {
      write: vi.fn()
    };

    writeSseEvent(mockRes, 'test-event', { data: 'test' });

    expect(mockRes.write).toHaveBeenCalledTimes(2);
    expect(mockRes.write).toHaveBeenNthCalledWith(1, 'event: test-event\n');
    expect(mockRes.write).toHaveBeenNthCalledWith(2, 'data: {"data":"test"}\n\n');
  });
});

describe('isTruthy', () => {
  test('false for null and empty', () => {
    expect(isTruthy(null)).toBe(false);
    expect(isTruthy('')).toBe(false);
  });

  test('true for 1, true, yes, on in any case', () => {
    expect(isTruthy('1')).toBe(true);
    expect(isTruthy('true')).toBe(true);
    expect(isTruthy('YES')).toBe(true);
    expect(isTruthy('on')).toBe(true);
  });

  test('false for 0, no, maybe', () => {
    expect(isTruthy('0')).toBe(false);
    expect(isTruthy('no')).toBe(false);
    expect(isTruthy('maybe')).toBe(false);
  });
});
