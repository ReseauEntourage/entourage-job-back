/**
 * Password the HIBP client mock reports as breached. E2E tests never call the
 * real Pwned Passwords API: tests/setup.ts replaces the client with this mock.
 */
export const BREACHED_TEST_PASSWORD = 'zq-leaked-test-password-2026';

export class PwnedPasswordsClientMock {
  isBreached = jest.fn((password: string) =>
    Promise.resolve(password === BREACHED_TEST_PASSWORD)
  );
}
