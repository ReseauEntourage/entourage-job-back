import { EventEmitter } from 'events';

jest.mock('ioredis', () => {
  class MockRedis extends EventEmitter {
    private keyValueStore: Record<string, string> = {};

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
    del = jest.fn().mockImplementation((key) => {
      delete this.keyValueStore[key];
      return Promise.resolve(1);
    });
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
      return Promise.resolve('OK');
    });
    quit = jest.fn().mockResolvedValue('OK');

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

  return MockRedis;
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
