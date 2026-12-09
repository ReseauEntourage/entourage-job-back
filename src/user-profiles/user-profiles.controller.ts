import {
  BadRequestException,
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserPayload } from 'src/auth/guards';
import { UserProfileAnalyticsService } from 'src/user-profile-analytics/user-profile-analytics.service';
import { UserProfileMediaService } from 'src/user-profile-media/user-profile-media.service';
import { UserProfileModerationService } from 'src/user-profile-moderation/user-profile-moderation.service';
import { RecommendationsPageDto } from 'src/user-profile-recommendations/dto/recommendations.dto';
import {
  APPEND_BATCH_SIZE,
  UserProfileRecommendationsService,
} from 'src/user-profile-recommendations/user-profile-recommendations-ai.service';
import {
  Self,
  SelfGuard,
  UserPermissions,
  UserPermissionsGuard,
} from 'src/users/guards';
import {
  AllUserRoles,
  Permissions,
  type UserRole,
  UserRoles,
} from 'src/users/users.types';
import { isEntourageAdmin, isRoleIncluded } from 'src/users/users.utils';
import { toArray } from 'src/utils/misc';
import { isUuid } from 'src/utils/misc/isUuid';
import { ZoneReferentsService } from 'src/zone-referents/zone-referents.service';
import { UpdateCoachUserProfileDto } from './dto';
import { generatePublicProfileDto } from './dto/public-profile.dto';
import { ReportAbuseUserProfileDto } from './dto/report-abuse-user-profile.dto';
import { ReportAbuseUserProfilePipe } from './dto/report-abuse-user-profile.pipe';
import { UpdateCandidateUserProfileDto } from './dto/update-candidate-user-profile.dto';
import { UpdateUserProfilePipe } from './dto/update-user-profile.pipe';
import { generateUserProfileDto } from './dto/user-profile.dto';
import { UserProfilesService } from './user-profiles.service';
import { ContactTypeEnum } from './user-profiles.types';
import { isProfileVisibilityEligible } from './user-profiles.utils';

@ApiTags('UserProfiles')
@ApiBearerAuth()
@Controller()
export class UserProfilesController {
  private readonly logger = new Logger(UserProfilesController.name);

  // Trigger background refill when the user has consumed this fraction of stored results.
  private readonly RECOMMENDATION_REFILL_THRESHOLD = 0.8;

  constructor(
    private readonly userProfilesService: UserProfilesService,
    private readonly userProfileRecommendationsService: UserProfileRecommendationsService,
    private readonly userProfileMediaService: UserProfileMediaService,
    private readonly userProfileAnalyticsService: UserProfileAnalyticsService,
    private readonly userProfileModerationService: UserProfileModerationService,
    private readonly zoneReferentsService: ZoneReferentsService
  ) {}

  @ApiBearerAuth()
  @Get('current/profile/completion')
  async getProfileCompletion(
    @UserPayload('id', new ParseUUIDPipe()) id: string
  ) {
    return await this.userProfileAnalyticsService.calculateProfileCompletion(
      id
    );
  }

  @Self('params.userId')
  @UseGuards(SelfGuard)
  @Put('users/:userId/profile')
  async updateByUserId(
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body(UpdateUserProfilePipe)
    updateUserProfileDto:
      UpdateCandidateUserProfileDto | UpdateCoachUserProfileDto
  ) {
    const user = this.userProfilesService.findOneUser(userId);

    if (!user) {
      this.logger.warn(`User not found: ${userId}`);
      throw new NotFoundException();
    }

    const updatedUserProfile = await this.userProfilesService.updateByUserId(
      userId,
      updateUserProfileDto
    );

    if (!updatedUserProfile) {
      throw new NotFoundException();
    }

    return generateUserProfileDto(updatedUserProfile, true);
  }

  @Post('users/:userId/profile/report')
  async reportAbuse(
    @UserPayload('id', new ParseUUIDPipe()) currentUserId: string,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body(new ReportAbuseUserProfilePipe())
    reportAbuseDto: ReportAbuseUserProfileDto
  ): Promise<{ id: string }> {
    return this.userProfileModerationService.reportAbuse(
      currentUserId,
      userId,
      reportAbuseDto
    );
  }

  @Get('users/profiles')
  async findAll(
    @UserPayload('id', new ParseUUIDPipe()) userId: string,
    @UserPayload('role') viewerRole: UserRole,
    @Query('limit', new ParseIntPipe())
    limit: number,
    @Query('offset', new ParseIntPipe())
    offset: number,
    @Query('role')
    role: UserRole | UserRole[] | undefined,
    @Query('search')
    search: string,
    @Query('nudgeIds')
    nudgeIds: string | string[] | undefined,
    @Query('departments')
    departments: string | string[] | undefined,
    @Query('businessSectorIds')
    businessSectorIds: string | string[] | undefined,
    @Query('contactTypes')
    contactTypes: ContactTypeEnum | ContactTypeEnum[] | undefined,
    @Query('isAvailable')
    isAvailableQuery?: string,
    @Query('sort')
    sort?: string,
    @Query('hasSuperCoachBadge')
    hasSuperCoachBadgeQuery?: string
  ) {
    role = toArray(role);
    nudgeIds = toArray(nudgeIds);
    departments = toArray(departments);
    businessSectorIds = toArray(businessSectorIds);
    contactTypes = toArray(contactTypes);

    if (!role || role.length === 0) {
      throw new BadRequestException();
    }

    if (departments) {
      for (const dept of departments) {
        if (!isUuid(dept)) {
          throw new BadRequestException('departmentId must be a UUID or null');
        }
      }
    }

    if (!isRoleIncluded(AllUserRoles, role)) {
      console.error('Invalid role provided');
      throw new BadRequestException();
    }

    if (role.includes(UserRoles.REFERER)) {
      throw new BadRequestException();
    }

    const isAvailable =
      isAvailableQuery === 'true'
        ? true
        : isAvailableQuery === 'false'
          ? false
          : undefined;

    const hasSuperCoachBadge =
      hasSuperCoachBadgeQuery === 'true' ? true : undefined;

    const filters = {
      role,
      offset,
      limit,
      search,
      nudgeIds,
      departments,
      businessSectorIds,
      contactTypes,
      isAvailable,
      hasSuperCoachBadge,
    };

    const isAdminRequester = isEntourageAdmin(viewerRole);

    try {
      if (sort === 'relevance') {
        return this.userProfilesService.findAllByRelevance(
          filters,
          userId,
          isAdminRequester
        );
      }
      return this.userProfilesService.findAll(filters, isAdminRequester);
    } catch (error) {
      console.error('Error in findAll:', error);
      throw new InternalServerErrorException();
    }
  }

  @UserPermissions(Permissions.REFERER)
  @UseGuards(UserPermissionsGuard)
  @Get('current/profile/referred-profiles')
  async findReferedCandidates(
    @UserPayload('id', new ParseUUIDPipe()) userId: string,
    @Query('limit', new ParseIntPipe())
    limit: number,
    @Query('offset', new ParseIntPipe())
    offset: number
  ) {
    return this.userProfilesService.findAllReferedCandidates(userId, {
      offset,
      limit,
    });
  }

  @UseInterceptors(FileInterceptor('profileImage', { dest: 'uploads/' }))
  @Post('users/me/profile/image')
  async uploadProfileImage(
    @UserPayload('id', new ParseUUIDPipe()) userId: string,
    @UploadedFile() file: Express.Multer.File
  ) {
    if (!file) {
      throw new BadRequestException();
    }

    const user = await this.userProfilesService.findOneUser(userId);
    const userProfile = await this.userProfilesService.findOneByUserId(userId);

    if (!user || !userProfile) {
      throw new NotFoundException();
    }

    const profileImage = await this.userProfileMediaService.uploadProfileImage(
      userId,
      file
    );

    if (!profileImage) {
      throw new InternalServerErrorException();
    }

    // The contact shown to users follows the picture of a referent account
    await this.zoneReferentsService.notifyAccountChanged(userId);

    return profileImage.key;
  }

  @Get('current/profile/recommendations')
  async findRecommendationsByUserId(
    @UserPayload('id', new ParseUUIDPipe()) userId: string,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('cursor', new DefaultValuePipe(0), ParseIntPipe) cursor: number
  ): Promise<RecommendationsPageDto> {
    const user = await this.userProfilesService.findOneUser(userId);
    const userProfile = await this.userProfilesService.findOneByUserId(userId);

    if (!user || !userProfile) {
      throw new NotFoundException();
    }

    if (userProfile.embeddingPendingAt !== null) {
      return { embeddingPending: true, recommendations: [], nextCursor: null };
    }

    // Ensure a fresh pool exists (recomputes if stale/empty/legacy).
    await this.userProfileRecommendationsService.ensureFreshPool(
      user,
      userProfile
    );

    // Fetch one extra item to detect if there are more results beyond this page.
    const rows =
      await this.userProfileRecommendationsService.findRecommendationsByUserId(
        userId,
        { limit: limit + 1, cursor }
      );

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const lastRank = page.length > 0 ? page[page.length - 1].rank : null;
    const nextCursor = hasMore ? lastRank : null;

    // Trigger background refill when the user is nearing the end of the stored pool.
    const storedCount =
      await this.userProfileRecommendationsService.countRecommendationsByUserId(
        userId
      );
    if (cursor + limit >= storedCount * this.RECOMMENDATION_REFILL_THRESHOLD) {
      this.userProfileRecommendationsService
        .appendRecommendationsForUserId(userId, APPEND_BATCH_SIZE)
        .catch((err) =>
          this.logger.error(`Recommendation refill failed for ${userId}:`, err)
        );
    }

    const recommendations = page.map((recoProfile) => {
      const publicProfile = generatePublicProfileDto(
        recoProfile.recUser,
        recoProfile.recUser.userProfile,
        null
      );
      if (!publicProfile) {
        throw new InternalServerErrorException(
          `Failed to generate public profile for user ${recoProfile.recUser.id}`
        );
      }
      return {
        id: recoProfile.id,
        publicProfile,
        reason: recoProfile.reason,
        profileScore: recoProfile.profileScore,
        needsScore: recoProfile.needsScore,
        activityScore: recoProfile.activityScore,
        locationCompatibilityScore: recoProfile.locationCompatibilityScore,
        finalScore: recoProfile.finalScore,
      };
    });

    return { embeddingPending: false, recommendations, nextCursor };
  }

  // Only for admin users to get recommendations for any user, not only themselves
  @UserPermissions(Permissions.ADMIN)
  @UseGuards(UserPermissionsGuard)
  @Get('users/:userId/profile/recommendations-ai')
  async findRecommendationsWithAIByUserId(
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Query('forceRefresh') forceRefresh: string,
    // Default pool size to 3 if not provided, and parse it to an integer
    @Query('poolSize', new DefaultValuePipe(3), ParseIntPipe) poolSize: number
  ) {
    const user = await this.userProfilesService.findOneUser(userId);
    const userProfile = await this.userProfilesService.findOneByUserId(userId);

    if (!user || !userProfile) {
      throw new NotFoundException();
    }

    if (forceRefresh === 'true') {
      await this.userProfileRecommendationsService.removeRecommendationsByUserId(
        userId
      );
    }

    return this.userProfileRecommendationsService.retrieveOrComputeRecommendationsForUserIdIA(
      user,
      userProfile,
      poolSize || 3
    );
  }

  @Get('users/:userId/profile/share-text')
  async getShareText(
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Query('channel') channel?: 'linkedin' | 'default'
  ) {
    const text = await this.userProfilesService.getShareText(userId, channel);
    return { text };
  }

  @Get('users/:userId/profile')
  async findByUserId(
    @Param('userId', new ParseUUIDPipe()) userIdToGet: string,
    @UserPayload('role') viewerRole: UserRole
  ) {
    const user = await this.userProfilesService.findOneUser(userIdToGet);
    const userProfile = await this.userProfilesService.findOneByUserId(
      userIdToGet,
      true
    );

    if (
      !user ||
      !userProfile ||
      (!isEntourageAdmin(viewerRole) && !isProfileVisibilityEligible(user))
    ) {
      throw new NotFoundException();
    }

    const usersStats = await this.userProfilesService.getUsersStats(
      user.id,
      user.role
    );

    return generatePublicProfileDto(user, userProfile, usersStats);
  }
}
