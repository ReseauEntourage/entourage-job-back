import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { SequelizeModuleOptions, SequelizeModule } from '@nestjs/sequelize';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { PoolOptions } from 'sequelize';
import { BusinessSectorsModule } from 'src/business-sectors/business-sectors.module';
import { ContractsModule } from 'src/contracts/contracts.module';
import { LanguagesModule } from 'src/languages/languages.module';
import { NudgesModule } from 'src/nudge/nudges.module';
import { SkillsModule } from 'src/skills/skills.module';
import { AiAssistantModule } from './ai-assistant/ai-assistant.module';
import { AssistantToolsModule } from './assistant-tools/assistant-tools.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards';
import { CheckinModule } from './checkin/checkin.module';
import { TimeoutInterceptor } from './common/interceptors';
import { ReviewsModule } from './common/reviews/reviews.module';
import { CompaniesModule } from './companies/companies.module';
import { ContactsModule } from './contacts/contacts.module';
import { CurrentUserModule } from './current-user/current-user.module';
import { ElearningModule } from './elearning/elearning.module';
import { EmbeddingsModule } from './embeddings/embeddings.module';
import { EventsModule } from './events/events.module';
import { ExternalCvsModule } from './external-cvs/external-cvs.module';
import { ExternalDatabasesModule } from './external-databases/external-databases.module';
import { CvExtractionModule } from './external-services/cv-extraction/cv-extraction.module';
import { LinkedInModule } from './external-services/linkedin/linkedin.module';
import { SalesforceModule } from './external-services/salesforce/salesforce.module';
import { FeatureFlagsModule } from './feature-flags/feature-flags.module';
import { GamificationModule } from './gamification/gamification.module';
import { HelpGroupsModule } from './help-groups/help-groups.module';
import { LocationsModule } from './locations/locations.module';
import { MailsModule } from './mails/mails.module';
import { MediasModule } from './medias/medias.module';
import { MessagingModule } from './messaging/messaging.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { PingModule } from './ping/ping.module';
import { PostsModule } from './posts/posts.module';
import { ProfileGenerationModule } from './profile-generation/profile-generation.module';
import { PublicCVsModule } from './public-cv/public-cvs.module';
import { QueuesBoardModule } from './queues/producers/queues-board.module';
import { ReadDocumentsModule } from './read-documents/read-documents.module';
import { RecruitementAlertsModule } from './recruitement-alerts/recruitement-alerts.module';
import { THROTTLER_REDIS_CLIENT } from './redis/redis.constants';
import { RedisModule, REDIS_CLIENT } from './redis/redis.module';
import { ReportsModule } from './reports/reports.module';
import { ReportsAdminModule } from './reports-admin/reports-admin.module';
import { RevisionsModule } from './revisions/revisions.module';
import { SupportCampaignModule } from './support-campaign/support-campaign.module';
import { createThrottlerOptions } from './throttler/throttler-options';
import { ThrottlerRedisModule } from './throttler/throttler-redis.module';
import { UserProfileSharesModule } from './user-profile-shares/user-profile-shares.module';
import { UserProfilesModule } from './user-profiles/user-profiles.module';
import { UserSocialSituationsModule } from './user-social-situations/user-social-situations.module';
import { UsersByIdModule } from './users/users-by-id.module';
import { UsersModule } from './users/users.module';
import { UsersCreationModule } from './users-creation/users-creation.module';
import { UsersDeletionModule } from './users-deletion/users-deletion.module';
import { UsersStatsModule } from './users-stats/users-stats.module';
import { VersionModule } from './version/version.module';

const ENV = `${process.env.NODE_ENV}`;

const getParsedURI = (uri: string) => new URL(uri);

export { getRedisOptions } from './redis/redis.options';
import { ZoneReferentsModule } from './zone-referents/zone-referents.module';

export function getSequelizeOptions(
  pool?: PoolOptions
): SequelizeModuleOptions {
  const dbUri = process.env.DATABASE_URL;

  const { hostname, port, username, password, pathname } = getParsedURI(dbUri);

  return {
    dialect: 'postgres',
    host: hostname,
    port: parseInt(port),
    username: username,
    password: password,
    database: pathname.replace('/', ''),
    autoLoadModels: true,
    // The schema is owned by the migrations: never create tables from the models
    synchronize: false,
    logging: false,
    pool,
    // On the test databases, Postgres' JIT compilation costs far more than it saves on
    // the wide user reads (tens of ms per query): turn it off for every session of the
    // pool. Other environments keep the server's own setting, and the startup
    // parameter would be refused by a connection pooler such as PgBouncer.
    ...(ENV === 'dev-test' || ENV === 'test'
      ? { dialectOptions: { options: '-c jit=off' } }
      : {}),
  };
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ENV === 'dev-test' || ENV === 'test' ? '.env.test' : '.env',
    }),
    RedisModule, // Module Redis partagé ajouté avant les modules qui utilisent Redis
    SequelizeModule.forRoot(getSequelizeOptions()),
    ThrottlerRedisModule,
    ThrottlerModule.forRootAsync({
      imports: [ThrottlerRedisModule],
      inject: [THROTTLER_REDIS_CLIENT],
      useFactory: createThrottlerOptions,
    }),
    BullModule.forRootAsync({
      imports: [RedisModule],
      inject: [REDIS_CLIENT],
      useFactory: (redisClient) => ({
        connection: redisClient,
      }),
    }),
    ...(process.env.QUEUES_ADMIN_PASSWORD ? [QueuesBoardModule] : []),
    RevisionsModule,
    UserProfilesModule,
    UsersModule,
    UsersDeletionModule,
    UsersCreationModule,
    UsersStatsModule,
    AuthModule,
    CurrentUserModule,
    ExternalCvsModule,
    BusinessSectorsModule,
    EmbeddingsModule,
    LocationsModule,
    ContractsModule,
    LanguagesModule,
    NudgesModule,
    SkillsModule,
    SupportCampaignModule,
    ReviewsModule,
    RecruitementAlertsModule,
    MailsModule,
    ExternalDatabasesModule,
    SalesforceModule,
    LinkedInModule,
    ContactsModule,
    OrganizationsModule,
    ReadDocumentsModule,
    MessagingModule,
    PostsModule,
    ReportsModule,
    ReportsAdminModule,
    NotificationsModule,
    HelpGroupsModule,
    AiAssistantModule,
    AssistantToolsModule,
    UserProfileSharesModule,
    UserSocialSituationsModule,
    MediasModule,
    CvExtractionModule,
    PublicCVsModule,
    CompaniesModule,
    ProfileGenerationModule,
    PingModule,
    VersionModule,
    EventsModule,
    ElearningModule,
    FeatureFlagsModule,
    GamificationModule,
    CheckinModule,
    ZoneReferentsModule,
    // Keep LAST: `GET /users/:id` must be registered after every static
    // `/users/...` route (see UsersByIdController).
    UsersByIdModule,
  ],
  providers: [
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
  ],
  exports: [
    RevisionsModule,
    UserProfilesModule,
    // Put UserProfilesModule before UsersModule
    UsersModule,
    UsersDeletionModule,
    UsersCreationModule,
    UsersStatsModule,
    AuthModule,
    BusinessSectorsModule,
    LocationsModule,
    ContractsModule,
    LanguagesModule,
    NudgesModule,
    SkillsModule,
    ReviewsModule,
    MailsModule,
    ExternalDatabasesModule,
    SalesforceModule,
    ContactsModule,
    OrganizationsModule,
    MessagingModule,
    MediasModule,
    UserProfileSharesModule,
    UserSocialSituationsModule,
  ],
})
export class AppModule {}
