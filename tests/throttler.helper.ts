import Redis from 'ioredis';

/**
 * Empties the throttler storage (Redis, emulated by the ioredis mock of
 * tests/setup.ts): every key it writes starts with "{".
 */
export async function clearThrottlerStorage(redis: Redis): Promise<void> {
  const keys = await redis.keys('{*');
  if (keys.length > 0) {
    await redis.del(...keys);
  }
}
