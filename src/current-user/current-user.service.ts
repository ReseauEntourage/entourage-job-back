import {
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  generateStaffContactDto,
  StaffContactDto,
} from 'src/auth/dto/staff-contact.dto';
import { SalesforceService } from 'src/external-services/salesforce/salesforce.service';
import { MessagingService } from 'src/messaging/messaging.service';
import { ProfileGenerationService } from 'src/profile-generation/profile-generation.service';
import { SessionsService } from 'src/sessions/sessions.service';
import { UserProfilesService } from 'src/user-profiles/user-profiles.service';
import { UsersService } from 'src/users/users.service';
import { OnboardingStatus, UserRole, UserRoles } from 'src/users/users.types';
import { UsersStatsService } from 'src/users-stats/users-stats.service';
import {
  generateCurrentUserAchievementsDto,
  CurrentUserAchievementsDto,
} from './dto/current-user-achievements.dto';
import {
  generateCurrentUserCompanyDto,
  CurrentUserCompanyDto,
} from './dto/current-user-company.dto';
import { CurrentUserDonationBlockDto } from './dto/current-user-donation-block.dto';
import {
  generateCurrentUserIdentityDto,
  CurrentUserIdentityDto,
} from './dto/current-user-identity.dto';
import {
  generateCurrentUserOrganizationDto,
  CurrentUserOrganizationDto,
} from './dto/current-user-organization.dto';
import {
  generateCurrentUserProfileDto,
  generateCurrentUserProfileCompleteDto,
  CurrentUserProfileDto,
  CurrentUserProfileCompleteDto,
} from './dto/current-user-profile.dto';
import {
  generateCurrentUserReadDocumentsDto,
  CurrentUserReadDocumentsDto,
} from './dto/current-user-read-documents.dto';
import {
  generateCurrentUserReferredUsersDto,
  CurrentUserReferredUsersDto,
} from './dto/current-user-referred-users.dto';
import {
  generateCurrentUserReferrerDto,
  CurrentUserReferrerDto,
} from './dto/current-user-referrer.dto';
import { CurrentUserStatsDto } from './dto/current-user-stats.dto';
import { CurrentUserWhatsappZoneDto } from './dto/current-user-whatsapp-zone.dto';

@Injectable()
export class CurrentUserService {
  constructor(
    @Inject(forwardRef(() => UsersService))
    private readonly usersService: UsersService,
    @Inject(forwardRef(() => UserProfilesService))
    private readonly userProfilesService: UserProfilesService,
    private readonly profileGenerationService: ProfileGenerationService,
    @Inject(forwardRef(() => UsersStatsService))
    private readonly usersStatsService: UsersStatsService,
    private readonly sessionsService: SessionsService,
    private readonly salesforceService: SalesforceService,
    @Inject(forwardRef(() => MessagingService))
    private readonly messagingService: MessagingService
  ) {}

  private readonly logger = new Logger(CurrentUserService.name);

  async getIdentity(userId: string): Promise<CurrentUserIdentityDto> {
    const user =
      await this.usersService.findOneWithIdentityAndFeatureFlags(userId);
    if (!user) {
      throw new NotFoundException();
    }
    await this.sessionsService.createOrUpdateSession(userId);
    await this.usersService.updateWithoutReload(userId, {
      lastConnection: new Date(),
    });
    return generateCurrentUserIdentityDto(user);
  }

  async getProfile(userId: string): Promise<CurrentUserProfileDto> {
    const userProfile = await this.userProfilesService.findOneByUserId(
      userId,
      false
    );
    if (!userProfile) {
      throw new NotFoundException();
    }
    return generateCurrentUserProfileDto(userProfile);
  }

  async getProfileComplete(
    userId: string
  ): Promise<CurrentUserProfileCompleteDto> {
    const userProfile = await this.userProfilesService.findOneByUserId(
      userId,
      true
    );
    if (!userProfile) {
      throw new NotFoundException();
    }
    const hasExtractedCvData =
      await this.profileGenerationService.hasExtractedCVData(userProfile.id);
    return generateCurrentUserProfileCompleteDto(
      userProfile,
      hasExtractedCvData
    );
  }

  async getCompany(userId: string): Promise<CurrentUserCompanyDto | null> {
    const user = await this.usersService.findOneWithCompanyOnly(userId);
    if (!user) {
      throw new NotFoundException();
    }
    return generateCurrentUserCompanyDto(user);
  }

  async getOrganization(
    userId: string
  ): Promise<CurrentUserOrganizationDto | null> {
    const user = await this.usersService.findOneWithOrganizationOnly(userId);
    if (!user) {
      throw new NotFoundException();
    }
    return generateCurrentUserOrganizationDto(user);
  }

  async getStats(
    userId: string,
    userRole: UserRole
  ): Promise<CurrentUserStatsDto> {
    const user = await this.usersService.findOne(userId);
    const [
      averageDelayResponse,
      responseRate,
      totalConversationWithMirrorRoleCount,
      availableMirrorRoleParticipantsCount,
    ] = await Promise.all([
      this.usersStatsService.getAverageDelayResponse(userId),
      this.usersStatsService.getResponseRate(userId),
      this.usersStatsService.getTotalConversationWithMirrorRoleCount(
        userId,
        userRole
      ),
      this.usersStatsService.getAvailableMirrorRoleParticipantsCount(
        userId,
        userRole
      ),
    ]);

    return {
      createdAt: user.createdAt,
      averageDelayResponse,
      responseRate,
      totalConversationWithMirrorRoleCount,
      availableMirrorRoleParticipantsCount,
    };
  }

  async getWhatsappZone(userId: string): Promise<CurrentUserWhatsappZoneDto> {
    const user = await this.usersService.findOneWithAttributes(userId, [
      'id',
      'zone',
      'role',
    ]);
    if (!user) {
      throw new NotFoundException();
    }
    return {
      name: user.whatsappZoneName || null,
      url: user.whatsappZoneUrl || null,
      qr: user.whatsappZoneQR || null,
    };
  }

  async getStaffContact(userId: string): Promise<StaffContactDto> {
    const user = await this.usersService.findOneWithRelations(userId);
    if (!user || !user.staffContact) {
      throw new NotFoundException();
    }
    return generateStaffContactDto(user.staffContact);
  }

  async getReferredUsers(userId: string): Promise<CurrentUserReferredUsersDto> {
    const user =
      await this.usersService.findOneWithReferredCandidatesOnly(userId);
    if (!user) {
      throw new NotFoundException();
    }

    const candidates = user.referredCandidates ?? [];
    const emails = candidates
      .map((c) => c.email)
      .filter((e): e is string => !!e);

    const emailToContactId =
      await this.salesforceService.findContactIdsByEmails(emails);
    const contactIds = Object.values(emailToContactId);
    const contactIdToCount =
      await this.salesforceService.findEventParticipationCountByContactIds(
        contactIds
      );

    const eventsParticipatedCountByEmail = Object.fromEntries(
      emails.map((email) => {
        const contactId = emailToContactId[email.toLowerCase()];
        return [
          email.toLowerCase(),
          contactId ? (contactIdToCount[contactId] ?? 0) : 0,
        ];
      })
    );

    return generateCurrentUserReferredUsersDto(
      user,
      eventsParticipatedCountByEmail
    );
  }

  async getReferrer(userId: string): Promise<CurrentUserReferrerDto> {
    const user = await this.usersService.findOneWithRefererOnly(userId);
    if (!user) {
      throw new NotFoundException();
    }
    return generateCurrentUserReferrerDto(user);
  }

  async getAchievements(userId: string): Promise<CurrentUserAchievementsDto> {
    const user = await this.usersService.findOneWithAchievementsOnly(userId);
    if (!user) {
      throw new NotFoundException();
    }
    return generateCurrentUserAchievementsDto(user);
  }

  async getReadDocuments(userId: string): Promise<CurrentUserReadDocumentsDto> {
    const user = await this.usersService.findOneWithReadDocumentsOnly(userId);
    if (!user) {
      throw new NotFoundException();
    }
    return generateCurrentUserReadDocumentsDto(user);
  }

  /**
   * Whether the dashboard donation block is shown to the user. Rules are
   * evaluated in order, the first one that answers wins (see the
   * `home-donation-block` capability).
   */
  async getDonationBlock(userId: string): Promise<CurrentUserDonationBlockDto> {
    const user = await this.usersService.findOneForDonationBlock(userId);
    if (!user) {
      throw new NotFoundException();
    }

    if (user.role === UserRoles.ADMIN || user.donationBlockDismissedAt) {
      return { visible: false };
    }

    const isCompanyAdmin = (user.companyUsers ?? []).some((cu) => cu.isAdmin);
    if (user.role === UserRoles.REFERER || isCompanyAdmin) {
      return { visible: true };
    }

    if (user.onboardingStatus !== OnboardingStatus.COMPLETED) {
      return { visible: false };
    }

    if (user.role === UserRoles.COACH) {
      return {
        visible:
          await this.messagingService.hasMutualDirectExchangeAsCoach(userId),
      };
    }

    if (user.role === UserRoles.CANDIDATE) {
      return {
        visible: await this.messagingService.hasCoachMessageAsCandidate(userId),
      };
    }

    return { visible: false };
  }

  /**
   * Closes the donation block for good. Idempotent. The dismissal is logged
   * with the role only (no identifier) so it can be counted per role.
   */
  async dismissDonationBlock(userId: string, role: UserRole): Promise<void> {
    const isNewDismissal = await this.usersService.dismissDonationBlock(userId);
    if (isNewDismissal) {
      this.logger.log(`donation_block_dismissed role=${role}`);
    }
  }
}
