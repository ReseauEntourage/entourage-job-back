import { Module, Global } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import Redis from 'ioredis';
import { getRedisOptions } from '../app.module';

import { REDIS_CLIENT, THROTTLER_REDIS_CLIENT } from './redis.constants';

export { REDIS_CLIENT, THROTTLER_REDIS_CLIENT };
export const REDIS_OPTIONS = 'REDIS_OPTIONS';

export const createRedisClient = () => {
  const ENV = `${process.env.NODE_ENV}`;

  // Si nous sommes en environnement de test, retournons un mock ou un client minimal
  if (ENV === 'dev-test' || ENV === 'test') {
    // Utilisation de l'import Redis déjà existant en haut du fichier
    const client = new Redis();
    return client;
  }

  const options = getRedisOptions();

  const client = new Redis({
    port: options.port,
    host: options.host,
    password: options.password,
    tls: options.tls,
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    reconnectOnError: (err) => {
      // eslint-disable-next-line no-console
      console.log('Redis reconnection error:', err);
      return true;
    },
  });

  client.on('error', (err) => {
    console.error('Redis connection error:', err);
  });

  client.on('connect', () => {
    // eslint-disable-next-line no-console
    console.log('Connected to Redis');
  });

  client.on('ready', () => {
    // eslint-disable-next-line no-console
    console.log('Redis client ready');
  });

  client.on('close', () => {
    // eslint-disable-next-line no-console
    console.log('Redis connection closed');
  });

  return client;
};

/**
 * Dedicated client of the throttler, which runs on every request. The shared
 * client waits for Redis forever (maxRetriesPerRequest: null, offline queue,
 * needed by BullMQ): used by the global guard, a Redis outage would hang the
 * whole API. This one fails fast, so the storage lets requests through.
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

  client.on('error', (err) => {
    console.error('Throttler Redis connection error:', err);
  });

  return client;
};

// Fournisseur pour les options Redis
const redisOptionsProvider = {
  provide: REDIS_OPTIONS,
  useFactory: () => {
    const ENV = `${process.env.NODE_ENV}`;
    if (ENV === 'dev-test' || ENV === 'test') {
      // Retourner un objet vide mais valide pour les tests
      return {};
    }
    return getRedisOptions();
  },
};

// Fournisseur pour le client Redis partagé
const redisClientProvider = {
  provide: REDIS_CLIENT,
  useFactory: () => createRedisClient(),
};

// Fournisseur pour le client Redis du throttler (le client partagé en test)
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

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    redisOptionsProvider,
    redisClientProvider,
    throttlerRedisClientProvider,
  ],
  exports: [REDIS_OPTIONS, REDIS_CLIENT, THROTTLER_REDIS_CLIENT],
})
export class RedisModule {}
