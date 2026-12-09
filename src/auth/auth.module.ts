import { forwardRef, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { SequelizeModule } from '@nestjs/sequelize';
import { MailsModule } from 'src/mails/mails.module';
import { ProfileGenerationModule } from 'src/profile-generation/profile-generation.module';
import { QueuesModule } from 'src/queues/producers/queues.module';
import { SessionsModule } from 'src/sessions/sessions.module';
import { SessionsService } from 'src/sessions/sessions.service';
import { LoginThrottleService } from 'src/throttler/login-throttle.service';
import { ThrottlerRedisModule } from 'src/throttler/throttler-redis.module';
import { UserProfilesModule } from 'src/user-profiles/user-profiles.module';
import { UsersModule } from 'src/users/users.module';
import { UsersStatsModule } from 'src/users-stats/users-stats.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy, LocalStrategy } from './guards';
import { AutologinToken } from './models/autologin-token.model';
import { PasswordPolicyModule } from './password-policy/password-policy.module';

@Module({
  imports: [
    PassportModule,
    JwtModule.register({
      secret: `${process.env.JWT_SECRET}`,
      signOptions: { expiresIn: '30d' },
    }),
    SequelizeModule.forFeature([AutologinToken]),
    MailsModule,
    forwardRef(() => UsersModule),
    forwardRef(() => UsersStatsModule),
    forwardRef(() => UserProfilesModule),
    SessionsModule,
    forwardRef(() => QueuesModule),
    ProfileGenerationModule,
    PasswordPolicyModule,
    // LoginThrottleService needs the throttler client, in the worker too
    ThrottlerRedisModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionsService,
    LocalStrategy,
    JwtStrategy,
    LoginThrottleService,
  ],
  exports: [AuthService],
})
export class AuthModule {}
