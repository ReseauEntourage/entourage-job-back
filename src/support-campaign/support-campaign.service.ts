import { randomUUID } from 'crypto';
import {
  ConflictException,
  Inject,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import Redis from 'ioredis';
import { QueryTypes, Transaction } from 'sequelize';
import { userAchievementInclude } from 'src/gamification/models/user-achievement/user-achievement.helper';
import { MessagingService } from 'src/messaging/messaging.service';
import { REDIS_CLIENT } from 'src/redis/redis.module';
import { UserProfileRecommendationsService } from 'src/user-profile-recommendations/user-profile-recommendations-ai.service';
import { generatePublicProfileDto } from 'src/user-profiles/dto/public-profile.dto';
import { UserProfile } from 'src/user-profiles/models';
import {
  UserProfilesAttributes,
  UserProfilesUserAttributes,
} from 'src/user-profiles/models/user-profile.attributes';
import { getUserProfileInclude } from 'src/user-profiles/models/user-profile.include';
import { User } from 'src/users/models';
import { OnboardingStatus, UserRoles } from 'src/users/users.types';
import { SendSupportCampaignDto } from './dto/send-support-campaign.dto';
import { CoachSupportCampaignSend } from './models';
import {
  SupportCampaignDto,
  SupportCampaignRecipient,
  SupportCampaignSendResultDto,
  SupportCampaignStatuses,
} from './support-campaign.types';
import {
  buildSupportCampaignDefaultMessage,
  getSupportCampaignPeriod,
  isSupportCampaignActive,
  personalizeSupportCampaignMessage,
  SUPPORT_CAMPAIGN_MAX_CANDIDATES,
} from './support-campaign.utils';

/** Safety net if a send crashes without releasing its lock */
const SEND_LOCK_TTL_MS = 2 * 60 * 1000;

/** Redis is considered unavailable past this delay */
const LOCK_ACQUIRE_TIMEOUT_MS = 3000;

/** Deletes the lock only if it still holds our token (compare and delete) */
const RELEASE_LOCK_SCRIPT =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";

interface RankedCandidate {
  conversationsCount: number;
  firstName: string;
  hasPicture: boolean;
  id: string;
  zone: string | null;
}

/**
 * Year-end support campaign of the coaches (capability
 * `coach-christmas-support-campaign`): who has access, which candidates are
 * offered, and the single send of the support message.
 */
@Injectable()
export class SupportCampaignService {
  private readonly logger = new Logger(SupportCampaignService.name);

  constructor(
    @InjectModel(CoachSupportCampaignSend)
    private sendModel: typeof CoachSupportCampaignSend,
    @InjectModel(User)
    private userModel: typeof User,
    @InjectModel(UserProfile)
    private userProfileModel: typeof UserProfile,
    private messagingService: MessagingService,
    private userProfileRecommendationsService: UserProfileRecommendationsService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis
  ) {}

  async getCampaign(coachId: string): Promise<SupportCampaignDto> {
    const empty: SupportCampaignDto = {
      status: SupportCampaignStatuses.INACTIVE,
      candidates: [],
      isOtherZones: false,
      defaultMessage: null,
      recipients: [],
    };

    const period = getSupportCampaignPeriod();
    if (!period || !isSupportCampaignActive(new Date(), period)) {
      return empty;
    }

    const coach = await this.userModel.findByPk(coachId);
    if (!coach) {
      throw new NotFoundException();
    }
    if (coach.role !== UserRoles.COACH) {
      throw new ForbiddenException();
    }

    const recipients = await this.findRecipients(coachId);
    if (recipients.length > 0) {
      return { ...empty, status: SupportCampaignStatuses.SENT, recipients };
    }

    const { candidates, isOtherZones } = await this.getCandidates(coach);
    return {
      ...empty,
      status: SupportCampaignStatuses.AVAILABLE,
      candidates,
      isOtherZones,
      defaultMessage: buildSupportCampaignDefaultMessage(coach.firstName),
    };
  }

  /**
   * Light state of the campaign for the dashboard banner: no candidate
   * selection, so it can be called on every dashboard view.
   */
  async getStatus(
    coachId: string
  ): Promise<Pick<SupportCampaignDto, 'status'>> {
    const period = getSupportCampaignPeriod();
    if (!period || !isSupportCampaignActive(new Date(), period)) {
      return { status: SupportCampaignStatuses.INACTIVE };
    }
    const alreadySent = await this.sendModel.count({ where: { coachId } });
    return {
      status:
        alreadySent > 0
          ? SupportCampaignStatuses.SENT
          : SupportCampaignStatuses.AVAILABLE,
    };
  }

  /**
   * Sends the support message, one individual conversation per candidate.
   * A per-coach Redis lock serialises concurrent calls without holding a
   * database connection for the whole send: each candidate is sent in its own
   * transaction, so a failure only skips that candidate, and many coaches can
   * send at once without exhausting the connection pool. The campaign is used
   * up as soon as one message went out.
   */
  async send(
    coachId: string,
    { content, candidateIds }: SendSupportCampaignDto
  ): Promise<SupportCampaignSendResultDto> {
    const period = getSupportCampaignPeriod();
    if (!period || !isSupportCampaignActive(new Date(), period)) {
      throw new ForbiddenException();
    }

    const lockKey = `support-campaign:send:${coachId}`;
    const lockToken = randomUUID();
    const locked = await this.acquireSendLock(lockKey, lockToken);
    if (locked !== 'OK') {
      // Another send of this coach is running
      throw new ConflictException();
    }

    try {
      const alreadySent = await this.sendModel.count({ where: { coachId } });
      if (alreadySent > 0) {
        throw new ConflictException();
      }

      const coach = await this.userModel.findByPk(coachId);
      if (!coach || coach.role !== UserRoles.COACH) {
        throw new ForbiddenException();
      }

      const eligibleById = new Map(
        (await this.findEligibleCandidates(coach, { ids: candidateIds })).map(
          (candidate) => [candidate.id, candidate]
        )
      );

      const sent: SupportCampaignRecipient[] = [];
      const failed: string[] = [];

      for (const candidateId of candidateIds) {
        const candidate = eligibleById.get(candidateId);
        if (!candidate) {
          failed.push(candidateId);
          continue;
        }
        try {
          const message =
            await this.messagingService.createMessageWithConversation(
              {
                content: personalizeSupportCampaignMessage(
                  content,
                  candidate.firstName
                ),
                participantIds: [candidateId],
              },
              coachId,
              undefined,
              {
                skipAuthorElearningCheck: true,
                skipDailyConversationLimit: true,
                afterMessageCreated: async (createdMessage, transaction) => {
                  await this.sendModel.create(
                    {
                      coachId,
                      candidateId,
                      conversationId: createdMessage.conversationId,
                    },
                    { transaction }
                  );
                },
              }
            );
          sent.push({
            candidateId,
            firstName: candidate.firstName,
            hasPicture: candidate.hasPicture,
            conversationId: message.conversationId,
          });
        } catch (err) {
          this.logger.error(
            `support_campaign_send_failed coach=${coachId} candidate=${candidateId}`,
            err
          );
          failed.push(candidateId);
        }
      }

      this.logger.log(
        `support_campaign_sent coach=${coachId} sent=${sent.length} failed=${failed.length}`
      );
      return { sent, failed };
    } finally {
      // Release only our own lock (it may have expired and been retaken),
      // in one atomic step
      await this.redis
        .eval(RELEASE_LOCK_SCRIPT, 1, lockKey, lockToken)
        .catch((err) =>
          this.logger.warn(`support_campaign_lock_release_failed`, err)
        );
    }
  }

  /**
   * Takes the send lock of a coach. The Redis client waits for a reconnection
   * when Redis is down: give up after a short delay rather than keep the
   * request hanging.
   */
  private async acquireSendLock(
    lockKey: string,
    lockToken: string
  ): Promise<string | null> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new ServiceUnavailableException()),
        LOCK_ACQUIRE_TIMEOUT_MS
      );
    });
    try {
      return await Promise.race([
        this.redis.set(lockKey, lockToken, 'PX', SEND_LOCK_TTL_MS, 'NX'),
        timeout,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async findRecipients(
    coachId: string
  ): Promise<SupportCampaignRecipient[]> {
    const sends = await this.sendModel.findAll({
      where: { coachId },
      include: [
        {
          model: User,
          as: 'candidate',
          attributes: ['id', 'firstName'],
          include: [
            {
              model: UserProfile,
              as: 'userProfile',
              attributes: ['hasPicture'],
            },
          ],
        },
      ],
      order: [['createdAt', 'ASC']],
    });
    return sends.map((send) => ({
      candidateId: send.candidateId,
      firstName: send.candidate?.firstName ?? '',
      hasPicture: !!send.candidate?.userProfile?.hasPicture,
      conversationId: send.conversationId,
    }));
  }

  /**
   * Candidates offered to the coach: the coach's recommendation pool first
   * (same zone, then other zones when none is from the zone), sorted from the
   * least to the most solicited (fewest conversations since registration,
   * recommendation rank as tie-break). Without a pool, the same rules apply
   * to every eligible candidate.
   */
  private async getCandidates(coach: User) {
    const poolIds = await this.getRecommendationPoolIds(coach);

    let selected: RankedCandidate[] = [];
    let isOtherZones = false;

    if (poolIds.length > 0) {
      const rankByPool = new Map(poolIds.map((id, index) => [id, index]));
      const ranked = (
        await this.findEligibleCandidates(coach, { ids: poolIds })
      ).sort(
        (a, b) =>
          a.conversationsCount - b.conversationsCount ||
          (rankByPool.get(a.id) ?? 0) - (rankByPool.get(b.id) ?? 0)
      );
      const inZone = ranked.filter(({ zone }) => zone === coach.zone);
      if (inZone.length > 0) {
        selected = inZone;
      } else {
        selected = ranked;
        isOtherZones = ranked.length > 0;
      }
    } else {
      selected = await this.findEligibleCandidates(coach, {
        zone: { sameAs: coach.zone },
        limit: SUPPORT_CAMPAIGN_MAX_CANDIDATES,
      });
      if (selected.length === 0) {
        selected = await this.findEligibleCandidates(coach, {
          zone: { otherThan: coach.zone },
          limit: SUPPORT_CAMPAIGN_MAX_CANDIDATES,
        });
        isOtherZones = selected.length > 0;
      }
    }

    const ids = selected
      .slice(0, SUPPORT_CAMPAIGN_MAX_CANDIDATES)
      .map(({ id }) => id);
    return { candidates: await this.loadPublicProfiles(ids), isOtherZones };
  }

  private async getRecommendationPoolIds(coach: User): Promise<string[]> {
    const userProfile = await this.userProfileModel.findOne({
      where: { userId: coach.id },
    });
    if (!userProfile || userProfile.embeddingPendingAt !== null) {
      return [];
    }
    try {
      await this.userProfileRecommendationsService.ensureFreshPool(
        coach,
        userProfile
      );
      const recommendations =
        await this.userProfileRecommendationsService.findRecommendationsByUserId(
          coach.id
        );
      return recommendations.map(({ recommendedUserId }) => recommendedUserId);
    } catch (err) {
      // The campaign must not depend on the recommendation engine being up:
      // fall back to the direct query
      this.logger.warn(
        `support_campaign_recommendations_unavailable coach=${coach.id}`,
        err
      );
      return [];
    }
  }

  /**
   * Candidates that may receive the support message: candidate role,
   * onboarded, eLearning completed, available, already connected, and not yet
   * in a conversation with the coach. Ordered by number of conversations
   * since registration, then most recent connection.
   */
  private async findEligibleCandidates(
    coach: User,
    {
      ids,
      zone,
      limit,
      transaction,
    }: {
      ids?: string[];
      zone?: { sameAs: string } | { otherThan: string };
      limit?: number;
      transaction?: Transaction;
    } = {}
  ): Promise<RankedCandidate[]> {
    if (ids && ids.length === 0) {
      return [];
    }
    const sequelize = this.userModel.sequelize;
    if (!sequelize) {
      throw new Error('Sequelize connection unavailable');
    }

    const filters: string[] = [];
    if (ids) {
      filters.push('AND u.id IN (:ids)');
    }
    if (zone && 'sameAs' in zone) {
      // A user may have no zone: NULL is then "the same zone" as NULL
      filters.push('AND u.zone IS NOT DISTINCT FROM :zone');
    } else if (zone && 'otherThan' in zone) {
      filters.push('AND u.zone IS DISTINCT FROM :zone');
    }

    return sequelize.query<RankedCandidate>(
      `
      SELECT
        u.id,
        u.zone,
        u."firstName",
        up."hasPicture",
        COUNT(cp.id)::int AS "conversationsCount"
      FROM "Users" u
      INNER JOIN "UserProfiles" up ON up."userId" = u.id
      LEFT JOIN "ConversationParticipants" cp ON cp."userId" = u.id
      WHERE u.role = :candidateRole
        AND u."onboardingStatus" = :onboardingCompleted
        AND u."elearningCompletedAt" IS NOT NULL
        AND u."lastConnection" IS NOT NULL
        AND up."unavailableAt" IS NULL
        AND NOT EXISTS (
          SELECT 1
          FROM "ConversationParticipants" cp_coach
          INNER JOIN "ConversationParticipants" cp_cand
            ON cp_cand."conversationId" = cp_coach."conversationId"
           AND cp_cand."userId" = u.id
          WHERE cp_coach."userId" = :coachId
        )
        ${filters.join('\n        ')}
      GROUP BY u.id, up."hasPicture"
      ORDER BY "conversationsCount" ASC, u."lastConnection" DESC
      ${limit ? 'LIMIT :limit' : ''}
      `,
      {
        type: QueryTypes.SELECT,
        replacements: {
          candidateRole: UserRoles.CANDIDATE,
          onboardingCompleted: OnboardingStatus.COMPLETED,
          coachId: coach.id,
          ids: ids ?? [],
          zone: zone ? ('sameAs' in zone ? zone.sameAs : zone.otherThan) : null,
          limit: limit ?? null,
        },
        transaction,
      }
    );
  }

  /** Directory-card data of the given candidates, in the given order. */
  private async loadPublicProfiles(ids: string[]) {
    if (ids.length === 0) {
      return [];
    }
    const users = await this.userModel.findAll({
      where: { id: ids },
      attributes: UserProfilesUserAttributes,
      include: [
        {
          model: UserProfile,
          as: 'userProfile',
          attributes: UserProfilesAttributes,
          include: getUserProfileInclude(),
        },
        userAchievementInclude(),
      ],
    });
    const usersById = new Map(users.map((user) => [user.id, user]));
    return ids
      .map((id) => usersById.get(id))
      .filter((user): user is User => !!user && !!user.userProfile)
      .map((user) => generatePublicProfileDto(user, user.userProfile));
  }
}
