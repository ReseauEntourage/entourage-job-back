import { forwardRef, Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AuthModule } from 'src/auth/auth.module';
import { PasswordPolicyModule } from 'src/auth/password-policy/password-policy.module';
import { BusinessSectorsModule } from 'src/business-sectors/business-sectors.module';
import { CompaniesModule } from 'src/companies/companies.module';
import { MailsModule } from 'src/mails/mails.module';
import { QueuesModule } from 'src/queues/producers/queues.module';
import { SmsModule } from 'src/sms/sms.module';
import { UserProfilesModule } from 'src/user-profiles/user-profiles.module';
import { User } from './models';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [
    PasswordPolicyModule,
    SequelizeModule.forFeature([User]),
    forwardRef(() => MailsModule),
    SmsModule,
    forwardRef(() => AuthModule),
    forwardRef(() => CompaniesModule),
    forwardRef(() => UserProfilesModule),
    QueuesModule,
    BusinessSectorsModule,
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService, SequelizeModule],
})
export class UsersModule {}
