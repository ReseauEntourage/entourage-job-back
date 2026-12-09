import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { ThrottlerModuleOptions } from '@nestjs/throttler';
import Redis from 'ioredis';
import { accountThrottler } from './account-throttle';
import { FailOpenThrottlerStorage } from './fail-open-throttler.storage';

/**
 * Throttler configuration of the API, shared by the app and the e2e tests:
 * the `default` limit (100 per minute) and the `account` limit of the login,
 * both stored in Redis so they survive restarts and stay right across dynos.
 */
export function createThrottlerOptions(redis: Redis): ThrottlerModuleOptions {
  // The dedicated client connects lazily (the worker never uses it): the API
  // connects it now, so the first requests do not find it offline. A failure
  // is logged by the client and the storage lets requests through.
  if (redis.status === 'wait') {
    redis.connect().catch((): undefined => undefined);
  }

  return {
    throttlers: [{ name: 'default', ttl: 60000, limit: 100 }, accountThrottler],
    storage: new FailOpenThrottlerStorage(
      new ThrottlerStorageRedisService(redis)
    ),
  };
}
