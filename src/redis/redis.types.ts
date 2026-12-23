import type { Redis } from 'ioredis';

/**
 * The ioredis client type behind each token. Both connections use the
 * same underlying client implementation; the distinct aliases exist so
 * call sites (and reviewers) can tell the cache role from the queue
 * role apart.
 */
export type CacheRedisClient = Redis;
export type QueueRedisClient = Redis;
