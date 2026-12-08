import { BadRequestException, Injectable } from '@nestjs/common';
import { COMMON_PASSWORDS } from '../data/common-passwords';
import { tracer } from 'src/tracer';
import {
  EXAMPLE_PASSPHRASE,
  normalizePassphrase,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  passwordLength,
} from './password-policy.constants';
import {
  PasswordPolicy,
  PasswordPolicyError,
  PasswordPolicyResult,
} from './password-policy.types';
import { PwnedPasswordsClient } from './pwned-passwords.client';

const COMMON_PASSWORDS_SET = new Set(
  COMMON_PASSWORDS.map((password) => password.toLowerCase())
);

/**
 * The password rule for any new password (registration, reset, account
 * finalization, change). It never applies to login.
 */
@Injectable()
export class PasswordPolicyService {
  constructor(private readonly pwnedPasswordsClient: PwnedPasswordsClient) {}

  getPolicy(): PasswordPolicy {
    return {
      minLength: PASSWORD_MIN_LENGTH,
      maxLength: PASSWORD_MAX_LENGTH,
      requiredCharacterTypes: [],
      rejectsBreachedPasswords: true,
      examplePassphrase: EXAMPLE_PASSPHRASE,
    };
  }

  async validateNewPassword(password: string): Promise<PasswordPolicyResult> {
    const error = await this.findError(password);
    if (error) {
      tracer.dogstatsd.increment('password_policy.rejected', 1, {
        reason: error,
      });
      return { ok: false, error };
    }
    return { ok: true };
  }

  /** Throws a 400 whose message is the PASSWORD_* code of the refusal. */
  async assertValidNewPassword(password: unknown): Promise<void> {
    if (typeof password !== 'string') {
      throw new BadRequestException(PasswordPolicyError.TooShort);
    }
    const result = await this.validateNewPassword(password);
    if (result.ok === false) {
      throw new BadRequestException(result.error);
    }
  }

  private async findError(
    password: string
  ): Promise<PasswordPolicyError | null> {
    const length = passwordLength(password);
    if (length < PASSWORD_MIN_LENGTH) {
      return PasswordPolicyError.TooShort;
    }
    if (length > PASSWORD_MAX_LENGTH) {
      return PasswordPolicyError.TooLong;
    }
    if (normalizePassphrase(password) === EXAMPLE_PASSPHRASE) {
      return PasswordPolicyError.IsExample;
    }
    if (COMMON_PASSWORDS_SET.has(password.toLowerCase())) {
      return PasswordPolicyError.Breached;
    }
    const isBreached = await this.pwnedPasswordsClient.isBreached(password);
    if (isBreached) {
      return PasswordPolicyError.Breached;
    }
    return null;
  }
}
