import { EventEmitter } from 'events';

jest.mock('ioredis', () => {
  const mockRedisBus = new EventEmitter();
  mockRedisBus.setMaxListeners(0);
  class MockRedis extends EventEmitter {
    private keyValueStore: Record<string, string> = {};
    // Expiry dates (ms) of the keys written by the throttler emulation
    private expiresAt: Record<string, number> = {};

    private readLive(key: string, now: number): string | undefined {
      if (this.expiresAt[key] !== undefined && this.expiresAt[key] <= now) {
        delete this.keyValueStore[key];
        delete this.expiresAt[key];
      }
      return this.keyValueStore[key];
    }

    constructor() {
      super();
      setTimeout(() => {
        this.emit('connect');
        this.emit('ready');
      }, 0);
    }

    on = jest.fn().mockImplementation((event, callback) => {
      super.on(event, callback);
      return this;
    });

    get = jest
      .fn()
      .mockImplementation((key) =>
        Promise.resolve(this.keyValueStore[key] || null)
      );
    // Honours the NX flag ("only if absent"), used for locks
    set = jest.fn().mockImplementation((key, value, ...args) => {
      if (args.includes('NX') && key in this.keyValueStore) {
        return Promise.resolve(null);
      }
      this.keyValueStore[key] = value;
      return Promise.resolve('OK');
    });
    del = jest.fn().mockImplementation((...keys: string[]) => {
      const deleted = keys.filter((key) => key in this.keyValueStore).length;
      keys.forEach((key) => {
        delete this.keyValueStore[key];
        delete this.expiresAt[key];
      });
      return Promise.resolve(deleted);
    });
    // Only the "prefix*" form is supported
    keys = jest.fn().mockImplementation((pattern: string) => {
      const prefix = pattern.replace(/\*$/, '');
      return Promise.resolve(
        Object.keys(this.keyValueStore).filter((key) => key.startsWith(prefix))
      );
    });
    // Emulates the Lua script of @nest-lab/throttler-storage-redis, called as
    // call('eval', script, 2, hitKey, blockKey, name, ttl, limit, blockDuration)
    call = jest
      .fn()
      .mockImplementation(
        (
          command: string,
          _script: string,
          _numKeys: number,
          hitKey: string,
          blockKey: string,
          _throttlerName: string,
          ttl: number,
          limit: number,
          blockDuration: number
        ) => {
          if (command !== 'eval') {
            return Promise.reject(new Error(`Unsupported command ${command}`));
          }
          const now = Date.now();
          const totalHits = Number(this.readLive(hitKey, now) ?? 0) + 1;
          this.keyValueStore[hitKey] = String(totalHits);
          let timeToExpire = (this.expiresAt[hitKey] ?? now) - now;
          if (timeToExpire <= 0) {
            this.expiresAt[hitKey] = now + Number(ttl);
            timeToExpire = Number(ttl);
          }
          let isBlocked = this.readLive(blockKey, now) !== undefined;
          let timeToBlockExpire = 0;
          if (isBlocked) {
            timeToBlockExpire = this.expiresAt[blockKey] - now;
          } else if (totalHits > Number(limit)) {
            this.keyValueStore[blockKey] = '1';
            this.expiresAt[blockKey] = now + Number(blockDuration);
            isBlocked = true;
            timeToBlockExpire = Number(blockDuration);
          }
          return Promise.resolve([
            totalHits,
            timeToExpire,
            isBlocked ? 1 : 0,
            timeToBlockExpire,
          ]);
        }
      );
    // Only the compare-and-delete script of the locks is emulated
    eval = jest
      .fn()
      .mockImplementation((_script, _numKeys, key: string, token: string) => {
        if (this.keyValueStore[key] === token) {
          delete this.keyValueStore[key];
          return Promise.resolve(1);
        }
        return Promise.resolve(0);
      });
    flushall = jest.fn().mockImplementation(() => {
      this.keyValueStore = {};
      this.expiresAt = {};
      return Promise.resolve('OK');
    });
    quit = jest.fn().mockResolvedValue('OK');
    // Pub/sub: every connection shares the same in-memory bus
    duplicate = jest.fn().mockImplementation(() => new MockRedis());
    subscribe = jest.fn().mockImplementation((channel: string) => {
      const listener = (message: string) =>
        this.emit('message', channel, message);
      mockRedisBus.on(channel, listener);
      return Promise.resolve(1);
    });
    publish = jest
      .fn()
      .mockImplementation((channel: string, message: string) => {
        const count = mockRedisBus.listenerCount(channel);
        mockRedisBus.emit(channel, message);
        return Promise.resolve(count);
      });

    pipeline = jest.fn().mockImplementation(() => ({
      set: jest.fn().mockReturnThis(),
      expire: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }));

    multi = jest.fn().mockImplementation(() => ({
      set: jest.fn().mockReturnThis(),
      expire: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }));
  }

  // Libraries compiled without interop (@nest-lab/throttler-storage-redis)
  // read require('ioredis').default and .Cluster
  return Object.assign(MockRedis, {
    Cluster: class MockCluster {},
    default: MockRedis,
  });
});

// E2E tests must never send real Slack messages: mock the @slack/bolt client
// itself, so SlackService still runs its normal logic (block generation, etc.)
// without ever calling the real Slack API or needing a valid
// SLACK_BOT_TOKEN/SLACK_SIGNING_SECRET.
jest.mock('@slack/bolt', () => {
  return {
    App: jest.fn().mockImplementation(() => ({
      client: {
        chat: {
          postMessage: jest.fn().mockResolvedValue({ ok: true, ts: 'mock-ts' }),
        },
        users: {
          lookupByEmail: jest.fn().mockResolvedValue({
            ok: true,
            user: { id: 'mock-slack-user-id' },
          }),
        },
      },
    })),
  };
});

// E2E tests must never call the real Pwned Passwords API: the HIBP client
// reports a single known test password as breached. Its own unit tests load
// the real implementation with jest.requireActual.
jest.mock('src/auth/password-policy/pwned-passwords.client', () => {
  const { PwnedPasswordsClientMock } = jest.requireActual<
    typeof import('tests/auth/pwned-passwords.client.mock')
  >('tests/auth/pwned-passwords.client.mock');
  return { PwnedPasswordsClient: PwnedPasswordsClientMock };
});
