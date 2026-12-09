import { Inject, Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { THROTTLER_REDIS_CLIENT } from 'src/redis/redis.constants';
import { accountThrottleRedisKeys } from './account-throttle';

@Injectable()
export class LoginThrottleService {
  private readonly logger = new Logger(LoginThrottleService.name);

  constructor(@Inject(THROTTLER_REDIS_CLIENT) private readonly redis: Redis) {}

  /**
   * Lifts the login block of an account after a successful password reset.
   * Never fails the reset itself: a Redis error only leaves the block to
   * expire on its own.
   */
  async unblockAccount(email: string): Promise<void> {
    try {
      await this.redis.del(...accountThrottleRedisKeys(email));
    } catch (error) {
      this.logger.warn(
        `Could not lift the login block after a reset: ${(error as Error).name}`
      );
    }
  }
}
