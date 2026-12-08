import { createHash } from 'crypto';
import { Logger } from '@nestjs/common';
import { PasswordPolicyService } from 'src/auth/password-policy/password-policy.service';
import { PasswordPolicyError } from 'src/auth/password-policy/password-policy.types';
import type { PwnedPasswordsClient as PwnedPasswordsClientType } from 'src/auth/password-policy/pwned-passwords.client';

// tests/setup.ts mocks the client for every e2e test: load the real one here.
const { PwnedPasswordsClient } = jest.requireActual<{
  PwnedPasswordsClient: new () => PwnedPasswordsClientType;
}>('src/auth/password-policy/pwned-passwords.client');

const sha1 = (value: string) =>
  createHash('sha1').update(value, 'utf8').digest('hex').toUpperCase();

const rangeResponse = (body: string) =>
  ({ ok: true, status: 200, text: () => Promise.resolve(body) }) as Response;

describe('Password policy', () => {
  describe('PasswordPolicyService', () => {
    let isBreached: jest.Mock;
    let service: PasswordPolicyService;

    beforeEach(() => {
      isBreached = jest.fn().mockResolvedValue(false);
      service = new PasswordPolicyService({
        isBreached,
      } as unknown as PwnedPasswordsClientType);
    });

    it.each([
      ['a'.repeat(11), PasswordPolicyError.TooShort],
      ['Abcdef1!xyz', PasswordPolicyError.TooShort],
      ['a'.repeat(129), PasswordPolicyError.TooLong],
    ])('refuses %s', async (password, error) => {
      expect(await service.validateNewPassword(password)).toEqual({
        ok: false,
        error,
      });
    });

    it.each([
      ['zqxwvutsrpkj'],
      ['zqxw2vut8srp'],
      ['z'.repeat(64)],
      ['y'.repeat(128)],
      ["mon chat aime le soleil d'hiver"],
      ['ensemble, on ouvre des portes closes'],
    ])('accepts %s', async (password) => {
      expect(await service.validateNewPassword(password)).toEqual({
        ok: true,
      });
    });

    it('counts length in code points: 12 emojis are 12 characters', async () => {
      expect(await service.validateNewPassword('🙂'.repeat(12))).toEqual({
        ok: true,
      });
      expect(await service.validateNewPassword('🙂'.repeat(11))).toEqual({
        ok: false,
        error: PasswordPolicyError.TooShort,
      });
    });

    it.each([
      ['ensemble, on ouvre des portes'],
      ['Ensemble, on ouvre des Portes'],
      ['  ensemble,  on ouvre des portes '],
    ])('refuses the help example %p', async (password) => {
      expect(await service.validateNewPassword(password)).toEqual({
        ok: false,
        error: PasswordPolicyError.IsExample,
      });
      expect(isBreached).not.toHaveBeenCalled();
    });

    it('refuses a common password of the local list when HIBP is unavailable', async () => {
      isBreached.mockResolvedValue(null);
      expect(await service.validateNewPassword('motdepasse123')).toEqual({
        ok: false,
        error: PasswordPolicyError.Breached,
      });
      expect(await service.validateNewPassword('MotDePasse123')).toEqual({
        ok: false,
        error: PasswordPolicyError.Breached,
      });
    });

    it('accepts a password absent from the local list when HIBP is unavailable', async () => {
      isBreached.mockResolvedValue(null);
      expect(await service.validateNewPassword('zqxwvutsrpkj')).toEqual({
        ok: true,
      });
    });

    it('refuses a password HIBP reports as breached', async () => {
      isBreached.mockResolvedValue(true);
      expect(await service.validateNewPassword('zqxwvutsrpkj')).toEqual({
        ok: false,
        error: PasswordPolicyError.Breached,
      });
    });

    it('publishes the rule', () => {
      expect(service.getPolicy()).toEqual({
        minLength: 12,
        maxLength: 128,
        requiredCharacterTypes: [],
        rejectsBreachedPasswords: true,
        examplePassphrase: 'ensemble, on ouvre des portes',
      });
    });
  });

  describe('PwnedPasswordsClient', () => {
    const password = 'zqxwvutsrpkj';
    const hash = sha1(password);
    let fetchMock: jest.SpyInstance;
    let warn: jest.SpyInstance;
    let client: PwnedPasswordsClientType;

    beforeEach(() => {
      fetchMock = jest.spyOn(global, 'fetch');
      warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      client = new PwnedPasswordsClient();
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('sends only the 5-character prefix, with padding and a User-Agent', async () => {
      fetchMock.mockResolvedValue(rangeResponse(''));
      await client.isBreached(password);

      const [url, options] = fetchMock.mock.calls[0];
      expect(url).toBe(
        `https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`
      );
      expect(url).not.toContain(hash.slice(5));
      expect(options.headers).toEqual({
        'Add-Padding': 'true',
        'User-Agent': 'Entourage-Pro-Password-Policy',
      });
    });

    it('reports a suffix found with a positive count as breached', async () => {
      fetchMock.mockResolvedValue(
        rangeResponse(
          `0000000000000000000000000000000000A:3\r\n${hash.slice(5)}:42\r\n`
        )
      );
      expect(await client.isBreached(password)).toBe(true);
    });

    it('ignores a padding line with a count of 0', async () => {
      fetchMock.mockResolvedValue(rangeResponse(`${hash.slice(5)}:0\r\n`));
      expect(await client.isBreached(password)).toBe(false);
    });

    it('fails open on a timeout and logs a warning without the password', async () => {
      fetchMock.mockRejectedValue(
        Object.assign(new Error('timeout'), { name: 'TimeoutError' })
      );
      expect(await client.isBreached(password)).toBeNull();
      expect(warn).toHaveBeenCalledTimes(1);
      const message = warn.mock.calls[0][0] as string;
      expect(message).not.toContain(password);
      expect(message).not.toContain(hash);
    });

    it('fails open on an HTTP error', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 503,
        text: () => Promise.resolve(''),
      } as Response);
      expect(await client.isBreached(password)).toBeNull();
    });
  });
});
