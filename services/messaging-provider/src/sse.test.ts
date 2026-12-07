import { describe, expect, it } from 'vitest';
import { sseComment, sseEvent } from './sse.js';

describe('sse', () => {
  it('formats an event with id, type and JSON data', () => {
    expect(sseEvent('1-0', { a: 1 })).toBe('id: 1-0\nevent: message\ndata: {"a":1}\n\n');
  });

  it('formats a comment', () => {
    expect(sseComment('ping')).toBe(': ping\n\n');
  });
});
