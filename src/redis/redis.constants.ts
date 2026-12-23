/**
 * Explicit injection tokens for the two Redis connections.
 *
 * Only this module creates Redis clients. Future consumers are narrow:
 * the cache connection is for the future CacheModule/CacheService, and
 * the queue connection is for the future queue producers/processors.
 * Feature services must not inject these tokens directly (curriculum
 * constraint C6.1).
 */
export const CACHE_REDIS_CLIENT = 'CACHE_REDIS_CLIENT';
export const QUEUE_REDIS_CLIENT = 'QUEUE_REDIS_CLIENT';
