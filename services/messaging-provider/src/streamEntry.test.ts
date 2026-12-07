import { describe, expect, it, vi } from 'vitest';
import { MastodonMessage } from '@coop/messaging-core';
import { decodeEntries, isEntryId } from './streamEntry.js';
import { mastodonMessage } from './testUtils.js';

describe('streamEntry', () => {
  it('validates redis entry ids', () => {
    expect(isEntryId('1700000000000-0')).toBe(true);
    expect(isEntryId('abc')).toBe(false);
    expect(isEntryId('$')).toBe(false);
  });

  it('decodes valid entries and skips invalid ones', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const message = mastodonMessage('1');
    const entries = decodeEntries(MastodonMessage, [
      ['1-0', ['payload', JSON.stringify(message)]],
      ['2-0', ['payload', '{"platform":"mastodon"}']],
    ]);
    expect(entries).toEqual([{ entryId: '1-0', message }]);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
