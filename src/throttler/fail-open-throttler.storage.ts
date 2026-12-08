import { Logger } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import { tracer } from 'src/tracer';
import { ACCOUNT_THROTTLER_NAME } from './account-throttle';

type ThrottlerStorageRecord = Awaited<
  ReturnType<ThrottlerStorage['increment']>
>;

/**
 * Wraps the Redis storage so that a Redis failure never turns the global
 * guard into a 500 on every route: the request goes through unthrottled,
 * with a warning and a metric. Same fail-open choice as for Pwned Passwords.
 */
export class FailOpenThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(FailOpenThrottlerStorage.name);

  constructor(private readonly storage: ThrottlerStorage) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string
  ): Promise<ThrottlerStorageRecord> {
    try {
      const record = await this.storage.increment(
        key,
        ttl,
        limit,
        blockDuration,
        throttlerName
      );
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
    }
  }
}
