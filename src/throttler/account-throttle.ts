import { createHash } from 'crypto';
import { ExecutionContext, SetMetadata } from '@nestjs/common';
import { ThrottlerOptions } from '@nestjs/throttler';

export const ACCOUNT_THROTTLER_NAME = 'account';
export const ACCOUNT_THROTTLE_LIMIT = 5;
export const ACCOUNT_THROTTLE_TTL_MS = 15 * 60 * 1000;
export const ACCOUNT_THROTTLE_BLOCK_DURATION_MS = 15 * 60 * 1000;

const ACCOUNT_THROTTLED_KEY = 'accountThrottled';
const INVALID_EMAIL_TRACKER = 'invalid';

/**
 * Marks the only route the `account` limit applies to (the login). A named
 * limit applies to every route otherwise.
 */
export const AccountThrottled = () => SetMetadata(ACCOUNT_THROTTLED_KEY, true);

/**
 * Tracker of the `account` limit: the SHA-256 of the normalised email, so no
 * email is ever written in clear in the throttler storage.
 */
export function accountTracker(email: unknown): string {
  if (typeof email !== 'string' || !email.trim()) {
    return INVALID_EMAIL_TRACKER;
  }
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

export function accountThrottleKey(tracker: string): string {
  return `login-account-${tracker}`;
}

/**
 * Keys written by @nest-lab/throttler-storage-redis 1.2.0 for the `account`
 * limit (`{<key>:<throttler>}:hits` and `:blocked`). A test pins this format
 * so that a change of the library is caught.
 */
export function accountThrottleRedisKeys(email: string): string[] {
  const key = `{${accountThrottleKey(accountTracker(email))}:${ACCOUNT_THROTTLER_NAME}}`;
  return [`${key}:hits`, `${key}:blocked`];
}

export const accountThrottler: ThrottlerOptions = {
  name: ACCOUNT_THROTTLER_NAME,
  limit: ACCOUNT_THROTTLE_LIMIT,
  ttl: ACCOUNT_THROTTLE_TTL_MS,
  blockDuration: ACCOUNT_THROTTLE_BLOCK_DURATION_MS,
  skipIf: (context: ExecutionContext) =>
    !Reflect.getMetadata(ACCOUNT_THROTTLED_KEY, context.getHandler()),
  getTracker: (req: { body?: { email?: unknown } }) =>
    accountTracker(req.body?.email),
  generateKey: (_context: ExecutionContext, tracker: string) =>
    accountThrottleKey(tracker),
};
