/**
 * The single definition of the password rule: validation and the published
 * policy both read these values.
 */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;
export const EXAMPLE_PASSPHRASE = 'ensemble, on ouvre des portes';

export const PWNED_PASSWORDS_RANGE_URL =
  'https://api.pwnedpasswords.com/range/';
export const PWNED_PASSWORDS_TIMEOUT_MS = 1500;
export const PWNED_PASSWORDS_USER_AGENT = 'Entourage-Pro-Password-Policy';

/** Length in Unicode code points: an emoji counts as one character. */
export const passwordLength = (password: string): number =>
  [...password].length;

/** Trimmed, inner whitespace collapsed to one space, lower-cased. */
export const normalizePassphrase = (password: string): string =>
  password.trim().replace(/\s+/g, ' ').toLowerCase();
