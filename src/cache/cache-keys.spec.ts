import { describe, expect, it } from 'vitest';

import { CacheKeys } from './cache-keys.js';

describe('CacheKeys.projectStatistics', () => {
  it('builds the versioned tenant-scoped key', () => {
    expect(CacheKeys.projectStatistics('org-123', 'project-456')).toBe(
      'project-stats:v1:org-123:project-456',
    );
  });

  it('produces different keys for different organisations', () => {
    expect(CacheKeys.projectStatistics('org-a', 'project-1')).not.toBe(
      CacheKeys.projectStatistics('org-b', 'project-1'),
    );
  });

  it('rejects empty segments', () => {
    expect(() => CacheKeys.projectStatistics('', 'project-1')).toThrow(
      RangeError,
    );
    expect(() => CacheKeys.projectStatistics('org-1', '')).toThrow(RangeError);
  });
});
