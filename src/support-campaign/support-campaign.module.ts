import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { MessagingModule } from 'src/messaging/messaging.module';
import { Message } from 'src/messaging/models/message.model';
import { UserProfileRecommendationsModule } from 'src/user-profile-recommendations/user-profile-recommendations.module';
import { UserProfile } from 'src/user-profiles/models';
import { User } from 'src/users/models';
import { CoachSupportCampaignSend } from './models';
import { SupportCampaignController } from './support-campaign.controller';
import { SupportCampaignService } from './support-campaign.service';

/**
 * Year-end support campaign of the coaches. Throwaway: to be removed after
 * the campaign, keeping the `CoachSupportCampaignSends` table for measuring it.
 */
@Module({
  imports: [
    SequelizeModule.forFeature([
      CoachSupportCampaignSend,
      User,
      UserProfile,
      Message,
    ]),
    MessagingModule,
    UserProfileRecommendationsModule,
  ],
  controllers: [SupportCampaignController],
  providers: [SupportCampaignService],
})
export class SupportCampaignModule {}
