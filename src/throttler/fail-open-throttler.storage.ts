import { Logger } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import { tracer } from 'src/tracer';
import { ACCOUNT_THROTTLER_NAME } from './account-throttle';

type ThrottlerStorageRecord = Awaited<
  ReturnType<ThrottlerStorage['increment']>
>;

// Longest wait for Redis before letting the request through
export const THROTTLER_STORAGE_TIMEOUT_MS = 1000;

/**
 * Wraps the Redis storage so that a Redis failure never turns the global
 * guard into a 500 on every route: the request goes through unthrottled,
 * with a warning and a metric. Same fail-open choice as for Pwned Passwords.
 * A Redis that does not answer counts as a failure after a short delay, so
 * the guard can never hang the API.
 */
export class FailOpenThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(FailOpenThrottlerStorage.name);

  constructor(
    private readonly storage: ThrottlerStorage,
    private readonly timeoutMs = THROTTLER_STORAGE_TIMEOUT_MS
  ) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string
  ): Promise<ThrottlerStorageRecord> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new ThrottlerStorageTimeoutError()),
          this.timeoutMs
        );
      });
      const record = await Promise.race([
        this.storage.increment(key, ttl, limit, blockDuration, throttlerName),
        timeout,
      ]);
      if (record.isBlocked && throttlerName === ACCOUNT_THROTTLER_NAME) {
        this.logger.warn('Login attempts blocked for an account');
        tracer.dogstatsd.increment('login.account_throttled', 1);
      }
      return record;
    } catch (error) {
      this.logger.warn(
        `Throttler storage unavailable, request not throttled: ${
          (error as Error).name
        }`
      );
      tracer.dogstatsd.increment('throttler.storage_error', 1);
      return {
        isBlocked: false,
        timeToBlockExpire: 0,
        timeToExpire: Math.ceil(ttl / 1000),
        totalHits: 0,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

class ThrottlerStorageTimeoutError extends Error {
  name = 'ThrottlerStorageTimeoutError';
}
