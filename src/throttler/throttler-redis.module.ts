import { Global, Module } from '@nestjs/common';
import Redis from 'ioredis';
import { getRedisOptions } from 'src/app.module';
import {
  REDIS_CLIENT,
  THROTTLER_REDIS_CLIENT,
} from 'src/redis/redis.constants';

/**
 * Dedicated client of the throttler, which runs on every request. The shared
 * client waits for Redis forever (maxRetriesPerRequest: null, offline queue,
 * needed by BullMQ): used by the global guard, a Redis outage would hang the
 * whole API. This one fails fast, so the storage lets requests through.
 * Imported by the API only: the worker opens no extra connection.
 */
export const createThrottlerRedisClient = () => {
  const options = getRedisOptions();

  const client = new Redis({
    port: options.port,
    host: options.host,
    password: options.password,
    tls: options.tls,
    enableReadyCheck: false,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    commandTimeout: 500,
    connectTimeout: 2000,
  });

  // One log per outage, not one per reconnection attempt
  let isDown = false;
  client.on('error', (err) => {
    if (!isDown) {
      isDown = true;
      console.error('Throttler Redis connection error:', err);
    }
  });
  client.on('ready', () => {
    isDown = false;
  });

  return client;
};

// In the test environments, the shared (mocked) client
const throttlerRedisClientProvider = {
  provide: THROTTLER_REDIS_CLIENT,
  inject: [REDIS_CLIENT],
  useFactory: (sharedClient: Redis) => {
    const ENV = `${process.env.NODE_ENV}`;
    if (ENV === 'dev-test' || ENV === 'test') {
      return sharedClient;
    }
    return createThrottlerRedisClient();
  },
};

// REDIS_CLIENT comes from the global RedisModule (no import: avoids a cycle)
@Global()
@Module({
  providers: [throttlerRedisClientProvider],
  exports: [THROTTLER_REDIS_CLIENT],
})
export class ThrottlerRedisModule {}
