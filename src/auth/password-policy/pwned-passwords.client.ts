import { createHash } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import { tracer } from 'src/tracer';
import {
  PWNED_PASSWORDS_RANGE_URL,
  PWNED_PASSWORDS_TIMEOUT_MS,
  PWNED_PASSWORDS_USER_AGENT,
} from './password-policy.constants';

/**
 * Client of the HIBP Pwned Passwords range API (k-anonymity): only the first
 * 5 characters of the SHA-1 leave the server. Neither the password nor its
 * full SHA-1 is ever logged.
 */
@Injectable()
export class PwnedPasswordsClient {
  private readonly logger = new Logger(PwnedPasswordsClient.name);

  /**
   * Returns true when the password appears in a known breach, false when it
   * does not, and null when the service could not answer in time (fail-open:
   * the caller then relies on the local list only).
   */
  async isBreached(password: string): Promise<boolean | null> {
    const sha1 = createHash('sha1')
      .update(password, 'utf8')
      .digest('hex')
      .toUpperCase();
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);

    try {
      const response = await fetch(`${PWNED_PASSWORDS_RANGE_URL}${prefix}`, {
        headers: {
          'Add-Padding': 'true',
          'User-Agent': PWNED_PASSWORDS_USER_AGENT,
        },
        signal: AbortSignal.timeout(PWNED_PASSWORDS_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const body = await response.text();
      return body.split('\n').some((line) => {
        const [lineSuffix, count] = line.trim().split(':');
        // Padding lines have a count of 0
        return lineSuffix === suffix && Number(count) > 0;
      });
    } catch (error) {
      this.logger.warn(
        `Pwned Passwords unavailable, falling back to the local list: ${
          (error as Error).name
        }`
      );
      tracer.dogstatsd.increment('password_policy.hibp_error', 1);
      return null;
    }
  }
}
