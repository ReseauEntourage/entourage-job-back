/**
 * The password rule published by `GET /auth/password-policy`, read by the
 * front for its immediate checks and its criteria, so that no value is
 * copied there.
 */
export interface PasswordPolicy {
  /** Fixed passphrase shown as an example by the help, itself refused. */
  examplePassphrase: string;
  maxLength: number;
  minLength: number;
  rejectsBreachedPasswords: boolean;
  /** Character types a password must contain: empty, none is required. */
  requiredCharacterTypes: string[];
}

export enum PasswordPolicyError {
  Breached = 'PASSWORD_BREACHED',
  IsExample = 'PASSWORD_IS_EXAMPLE',
  TooLong = 'PASSWORD_TOO_LONG',
  TooShort = 'PASSWORD_TOO_SHORT',
}

export type PasswordPolicyResult =
  { ok: true } | { ok: false; error: PasswordPolicyError };
