// Kept apart from redis.module.ts, which imports app.module.ts: providers
// loaded by the app can import this token without an import cycle.
export const REDIS_CLIENT = 'REDIS_CLIENT';

// Redis client of the throttler: fails fast instead of queueing commands
export const THROTTLER_REDIS_CLIENT = 'THROTTLER_REDIS_CLIENT';
