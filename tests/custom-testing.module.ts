import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { SequelizeModule } from '@nestjs/sequelize';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { getSequelizeOptions } from 'src/app.module';
import { AssistantToolsModule } from 'src/assistant-tools/assistant-tools.module';
import { AuthModule } from 'src/auth/auth.module';
import { JwtAuthGuard } from 'src/auth/guards';
import { BusinessSectorsModule } from 'src/business-sectors/business-sectors.module';
import { CheckinModule } from 'src/checkin/checkin.module';
import { TimeoutInterceptor } from 'src/common/interceptors';
import { ReviewsModule } from 'src/common/reviews/reviews.module';
import { CompaniesModule } from 'src/companies/companies.module';
import { ContactsModule } from 'src/contacts/contacts.module';
import { ContractsModule } from 'src/contracts/contracts.module';
import { CurrentUserModule } from 'src/current-user/current-user.module';
import { ElearningModule } from 'src/elearning/elearning.module';
import { ExternalCvsModule } from 'src/external-cvs/external-cvs.module';
import { HelpGroupsModule } from 'src/help-groups/help-groups.module';
import { LanguagesModule } from 'src/languages/languages.module';
import { MessagingModule } from 'src/messaging/messaging.module';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { OrganizationsModule } from 'src/organizations/organizations.module';
import { PostsModule } from 'src/posts/posts.module';
import { ProfileGenerationModule } from 'src/profile-generation/profile-generation.module';
import { ReadDocumentsModule } from 'src/read-documents/read-documents.module';
import { RecruitementAlertsModule } from 'src/recruitement-alerts/recruitement-alerts.module';
import { THROTTLER_REDIS_CLIENT } from 'src/redis/redis.constants';
import { RedisModule } from 'src/redis/redis.module';
import { ReportsAdminModule } from 'src/reports-admin/reports-admin.module';
import { RevisionsModule } from 'src/revisions/revisions.module';
import { SkillsModule } from 'src/skills/skills.module';
import { SupportCampaignModule } from 'src/support-campaign/support-campaign.module';
import { createThrottlerOptions } from 'src/throttler/throttler-options';
import { ThrottlerRedisModule } from 'src/throttler/throttler-redis.module';
import { UserProfilesModule } from 'src/user-profiles/user-profiles.module';
import { UserSocialSituationsModule } from 'src/user-social-situations/user-social-situations.module';
import { UsersByIdModule } from 'src/users/users-by-id.module';
import { UsersModule } from 'src/users/users.module';
import { UsersCreationModule } from 'src/users-creation/users-creation.module';
import { UsersDeletionModule } from 'src/users-deletion/users-deletion.module';
import { VersionModule } from 'src/version/version.module';
import { ZoneReferentsModule } from 'src/zone-referents/zone-referents.module';
import { AuthTestingModule } from './auth/auth-testing.module';
import { BusinessSectorsTestingModule } from './business-sectors/business-sectors-testing.module';
import { CompaniesTestingModule } from './companies/companies-testing.module';
import { ContactsTestingModule } from './contacts/contacts-testing.module';
import { ContractsTestingModule } from './contracts/contracts-testing.module';
import { DatabaseHelper } from './database.helper';
import { ElearningTestingModule } from './elearning/elearning-testing.module';
import { ExternalCvsTestingModule } from './external-cvs/external-cvs-testing.module';
import { HelpGroupsTestingModule } from './help-groups/help-groups-testing.module';
import { LanguagesTestingModule } from './languages/languages-testing.module';
import { MessagingTestingModule } from './messaging/messaging-testing.module';
import { NudgesTestingModule } from './nudges/nudges-testing.module';
import { OrganizationsTestingModule } from './organizations/organizations-testing.module';
import { PublicCVsTestingModule } from './public-cvs/public-cvs-testing.module';
import { QueuesTestingModule } from './queues/queues-testing.module';
import { RecruitementAlertsTestingModule } from './recruitement-alerts/recruitement-alerts-testing.module';
import { ReportsTestingModule } from './reports/reports-testing.module';
import { UserCreationTestingModule } from './user-creation/user-creation-testing.module';
import { UserDeletionTestingModule } from './user-deletion/user-deletion-testing.module';
import { UserProfilesTestingModule } from './user-profiles/user-profiles-testing.module';
import { UsersTestingModule } from './users/users-testing.module';

@Module({
  imports: [
    // Configuration de base
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env.test',
    }),
    RedisModule,
    SequelizeModule.forRoot(getSequelizeOptions()),
    ThrottlerRedisModule,
    ThrottlerModule.forRootAsync({
      imports: [ThrottlerRedisModule],
      inject: [THROTTLER_REDIS_CLIENT],
      useFactory: createThrottlerOptions,
    }),
    // Note: BullModule n'est pas configuré pour les tests car QueuesTestingModule
    // mocke directement le QueuesService, évitant ainsi le besoin d'une vraie connexion Redis

    // Modules de base nécessaires pour les tests
    RevisionsModule,
    UserProfilesModule,
    UsersModule,
    UserSocialSituationsModule,
    AuthModule,
    CurrentUserModule,
    ProfileGenerationModule,
    BusinessSectorsModule,
    ContractsModule,
    LanguagesModule,
    SkillsModule,
    SupportCampaignModule,
    ReviewsModule,
    ContactsModule,
    OrganizationsModule,
    MessagingModule,
    PostsModule,
    NotificationsModule,
    HelpGroupsModule,
    ReportsAdminModule,
    CheckinModule,
    ReadDocumentsModule,
    UsersCreationModule,
    UsersDeletionModule,
    CompaniesModule,
    ZoneReferentsModule,
    ExternalCvsModule,
    ElearningModule,
    RecruitementAlertsModule,
    VersionModule,
    AssistantToolsModule,

    // Modules de test spécifiques
    AuthTestingModule,
    UsersTestingModule,
    OrganizationsTestingModule,
    ExternalCvsTestingModule,
    BusinessSectorsTestingModule,
    NudgesTestingModule,
    LanguagesTestingModule,
    ContractsTestingModule,
    PublicCVsTestingModule,
    UserCreationTestingModule,
    UserDeletionTestingModule,
    UserProfilesTestingModule,
    ContactsTestingModule,
    MessagingTestingModule,
    HelpGroupsTestingModule,
    ReportsTestingModule,
    QueuesTestingModule,
    CompaniesTestingModule,
    ElearningTestingModule,
    RecruitementAlertsTestingModule,
    // Keep LAST: `GET /users/:id` must be registered after every static
    // `/users/...` route (see UsersByIdController).
    UsersByIdModule,
  ],
  providers: [
    // Configuration du garde d'authentification global
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TimeoutInterceptor,
    },
    DatabaseHelper,
  ],
  exports: [DatabaseHelper],
})
export class CustomTestingModule {}
