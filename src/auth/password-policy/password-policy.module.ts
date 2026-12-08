import { Module } from '@nestjs/common';
import { PasswordPolicyService } from './password-policy.service';
import { PwnedPasswordsClient } from './pwned-passwords.client';

@Module({
  providers: [PasswordPolicyService, PwnedPasswordsClient],
  exports: [PasswordPolicyService],
})
export class PasswordPolicyModule {}
