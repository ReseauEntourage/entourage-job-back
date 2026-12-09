import { RedisOptions } from 'ioredis';

const ENV = `${process.env.NODE_ENV}`;

/**
 * Connection options of Redis, shared by the API and the worker. Kept out of
 * app.module so the Redis clients can import it without loading the whole
 * module tree (import cycle through AuthModule).
 */
export function getRedisOptions(): Partial<RedisOptions> {
  if (ENV === 'dev-test' || ENV === 'test') {
    return {};
  }
  const redisUri = process.env.REDIS_TLS_URL || process.env.REDIS_URL;
  const { port, hostname, password } = new URL(redisUri);
  return {
    port: parseInt(port),
    host: hostname,
    password: password,
    tls: process.env.DEBUG_JOBS
      ? undefined
      : {
          rejectUnauthorized: false,
          requestCert: true,
        },
  };
}
