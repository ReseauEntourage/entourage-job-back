import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { ExecutionContext, Logger } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import Redis from 'ioredis';
import {
  ACCOUNT_THROTTLE_BLOCK_DURATION_MS,
  ACCOUNT_THROTTLE_LIMIT,
  ACCOUNT_THROTTLE_TTL_MS,
  ACCOUNT_THROTTLER_NAME,
  AccountThrottled,
  accountThrottleKey,
  accountThrottleRedisKeys,
  accountThrottler,
  accountTracker,
} from 'src/throttler/account-throttle';
import { FailOpenThrottlerStorage } from 'src/throttler/fail-open-throttler.storage';
import { LoginThrottleService } from 'src/throttler/login-throttle.service';
import { createThrottlerOptions } from 'src/throttler/throttler-options';
import { tracer } from 'src/tracer';

const EMAIL = 'Someone@Example.org';

const incrementAccount = (storage: ThrottlerStorage, email = EMAIL) =>
  storage.increment(
    accountThrottleKey(accountTracker(email)),
    ACCOUNT_THROTTLE_TTL_MS,
    ACCOUNT_THROTTLE_LIMIT,
    ACCOUNT_THROTTLE_BLOCK_DURATION_MS,
    ACCOUNT_THROTTLER_NAME
  );

const contextFor = (handler: () => void) =>
  ({ getHandler: () => handler }) as unknown as ExecutionContext;

describe('Throttler', () => {
  let redis: Redis;
  let storage: FailOpenThrottlerStorage;
  let incrementSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    // ioredis is mocked in tests/setup.ts, the Lua script included
    redis = new Redis();
    storage = new FailOpenThrottlerStorage(
      new ThrottlerStorageRedisService(redis)
    );
    incrementSpy = jest
      .spyOn(tracer.dogstatsd, 'increment')
      .mockImplementation(() => undefined);
    warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  describe('account limit', () => {
    it('tracks the sha256 of the normalised email, never the email', () => {
      expect(accountTracker('  someone@example.ORG ')).toBe(
        accountTracker(EMAIL)
      );
      expect(accountTracker(EMAIL)).toMatch(/^[0-9a-f]{64}$/);
      expect(accountTracker(EMAIL)).not.toContain('someone');
      expect(accountTracker(undefined)).toBe('invalid');
      expect(accountTracker('  ')).toBe('invalid');
    });

    it('only applies to the routes marked with @AccountThrottled()', () => {
      class Controller {
        @AccountThrottled()
        login() {
          return;
        }

        other() {
          return;
        }
      }
      const { skipIf } = accountThrottler;
      expect(skipIf(contextFor(Controller.prototype.login))).toBe(false);
      expect(skipIf(contextFor(Controller.prototype.other))).toBe(true);
    });

    it('blocks the 6th attempt for 15 minutes, per account', async () => {
      for (let i = 0; i < ACCOUNT_THROTTLE_LIMIT; i++) {
        expect((await incrementAccount(storage)).isBlocked).toBe(false);
      }
      const blocked = await incrementAccount(storage);
      expect(blocked.isBlocked).toBe(true);
      expect(blocked.timeToBlockExpire).toBe(15 * 60);
      expect(incrementSpy).toHaveBeenCalledWith('login.account_throttled', 1);

      expect(
        (await incrementAccount(storage, 'other@example.org')).isBlocked
      ).toBe(false);
    });

    it('writes the keys that a reset deletes (library key format)', async () => {
      // The keys are read from the library's own call, not from the mock
      const callSpy = jest.spyOn(redis, 'call');
      await incrementAccount(storage);
      const [hitsKey, blockedKey] = accountThrottleRedisKeys(EMAIL);
      expect(callSpy).toHaveBeenCalledWith(
        'eval',
        expect.any(String),
        2,
        hitsKey,
        blockedKey,
        ACCOUNT_THROTTLER_NAME,
        ACCOUNT_THROTTLE_TTL_MS,
        ACCOUNT_THROTTLE_LIMIT,
        ACCOUNT_THROTTLE_BLOCK_DURATION_MS
      );
      expect(hitsKey).toBe(
        `{login-account-${accountTracker(EMAIL)}:account}:hits`
      );
      expect(blockedKey).toBe(
        `{login-account-${accountTracker(EMAIL)}:account}:blocked`
      );
      expect(await redis.get(hitsKey)).toBe('1');
    });

    it('lifts the block of an account on unblockAccount', async () => {
      for (let i = 0; i <= ACCOUNT_THROTTLE_LIMIT; i++) {
        await incrementAccount(storage);
      }
      expect((await incrementAccount(storage)).isBlocked).toBe(true);

      await new LoginThrottleService(redis).unblockAccount(EMAIL);

      const next = await incrementAccount(storage);
      expect(next.isBlocked).toBe(false);
      expect(next.totalHits).toBe(1);
    });

    it('never fails the reset when Redis is down', async () => {
      jest.spyOn(redis, 'del').mockRejectedValue(new Error('down'));
      await expect(
        new LoginThrottleService(redis).unblockAccount(EMAIL)
      ).resolves.toBeUndefined();
      expect(warnSpy).toHaveBeenCalled();
    });
  });

  describe('FailOpenThrottlerStorage', () => {
    it('lets the request through when Redis fails', async () => {
      jest.spyOn(redis, 'call').mockRejectedValue(new Error('ECONNREFUSED'));

      const record = await incrementAccount(storage);

      expect(record.isBlocked).toBe(false);
      expect(incrementSpy).toHaveBeenCalledWith('throttler.storage_error', 1);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('request not throttled')
      );
    });

    it('lets the request through when Redis does not answer', async () => {
      jest
        .spyOn(redis, 'call')
        .mockReturnValue(new Promise(() => undefined) as never);
      const slowStorage = new FailOpenThrottlerStorage(
        new ThrottlerStorageRedisService(redis),
        50
      );

      const record = await incrementAccount(slowStorage);

      expect(record.isBlocked).toBe(false);
      expect(incrementSpy).toHaveBeenCalledWith('throttler.storage_error', 1);
    });
  });

  // The dedicated client connects lazily, so the worker opens no connection
  describe('createThrottlerOptions', () => {
    it('connects a client that has not connected yet (API only)', () => {
      const connect = jest.fn().mockResolvedValue(undefined);
      createThrottlerOptions({ status: 'wait', connect } as never);
      expect(connect).toHaveBeenCalledTimes(1);
    });

    it('leaves an already connected client alone', () => {
      const connect = jest.fn().mockResolvedValue(undefined);
      createThrottlerOptions({ status: 'ready', connect } as never);
      expect(connect).not.toHaveBeenCalled();
    });

    it('does not fail the startup when Redis is down', async () => {
      const connect = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
      expect(() =>
        createThrottlerOptions({ status: 'wait', connect } as never)
      ).not.toThrow();
      await Promise.resolve();
    });
  });
});
