import {
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, QueryTypes, Sequelize, Transaction } from 'sequelize';
import { AuthService } from 'src/auth/auth.service';
import {
  resolveReferentSlackUserIds,
  SlackService,
} from 'src/external-services/slack/slack.service';
import {
  SlackBlockConfig,
  slackChannels,
} from 'src/external-services/slack/slack.types';
import { GamificationService } from 'src/gamification/gamification.service';
import { MailsService } from 'src/mails/mails.service';
import { MediasService } from 'src/medias/medias.service';
import { Media } from 'src/medias/models';
import { QueuesService } from 'src/queues/producers/queues.service';
import { Jobs } from 'src/queues/queues.types';
import {
  getConversationReportZone,
  ReportsService,
} from 'src/reports/reports.service';
import {
  ReportReasonLabels,
  ReportTargetTypes,
} from 'src/reports/reports.types';
import { getReportTargetAdminUrl } from 'src/reports/reports.utils';
import { UserProfile } from 'src/user-profiles/models';
import { User } from 'src/users/models';
import { UsersService } from 'src/users/users.service';
import { UserRole, UserRoles } from 'src/users/users.types';
import { isEntourageAdmin } from 'src/users/users.utils';
import { ConversationPipelineService } from './conversation-pipeline.service';
import { CreateMessageDto } from './dto';
import { CreateMailingListDto } from './dto/create-mailing-list.dto';
import { ReportConversationDto } from './dto/report-conversation.dto';
import {
  mediaAttributes,
  messageAttributes,
  userAttributes,
  userAttributesWithDeletedAt,
} from './messaging.attributes';
import {
  ErrorMessagingCantParticipate,
  ErrorMessagingElearningNotCompleted,
  ErrorMessagingInvalidMessage,
  ErrorMessagingMailingListInvalid,
  ErrorMessagingNeedParticipantsOrConversationId,
  ErrorMessagingReachedDailyConversationLimit,
  ErrorMessagingRecipientNotEligible,
} from './messaging.errors';
import {
  buildMessagesCursorWhere,
  messagingConversationIncludes,
  messagingMessageIncludes,
} from './messaging.includes';
import {
  bindVariableInContent,
  encodeMessageCursor,
  generateSlackMsgConfigConversationReported,
  generateSlackMsgConfigUserSuspiciousUser,
  MessageCursor,
} from './messaging.utils';
import { ConversationParticipant, MessageMedia } from './models';
import {
  Conversation,
  ConversationStage,
  ConversationType,
} from './models/conversation.model';
import {
  Message,
  MessageType,
  ServiceMessageKind,
} from './models/message.model';

/**
 * Options of `createMessageWithConversation` reserved to internal callers;
 * never filled from a request body.
 */
export interface CreateMessageInternalOptions {
  /** Runs inside the message transaction, right after the message is created. */
  afterMessageCreated?: (
    message: Message,
    transaction: Transaction
  ) => Promise<void>;
  /** Lets an author without completed eLearning start the conversation (recipients are still checked). */
  skipAuthorElearningCheck?: boolean;
  /** Does not count this new conversation against the daily limit. */
  skipDailyConversationLimit?: boolean;
}

@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);

  constructor(
    @InjectModel(Message)
    private messageModel: typeof Message,
    @InjectModel(Conversation)
    private conversationModel: typeof Conversation,
    @InjectModel(ConversationParticipant)
    private conversationParticipantModel: typeof ConversationParticipant,
    @InjectModel(MessageMedia)
    private messageMediaModel: typeof MessageMedia,
    private slackService: SlackService,
    @Inject(forwardRef(() => UsersService))
    private usersService: UsersService,
    @Inject(forwardRef(() => GamificationService))
    private gamificationService: GamificationService,
    @Inject(forwardRef(() => AuthService))
    private authService: AuthService,
    private mailsService: MailsService,
    private mediaService: MediasService,
    private queuesService: QueuesService,
    private conversationPipelineService: ConversationPipelineService,
    private reportsService: ReportsService
  ) {}

  private readonly DAILY_CONVERSATION_LIMIT_THRESHOLD = 8;
  private readonly DEFAULT_MESSAGES_PAGE_SIZE = 30;
  private readonly MAX_MESSAGES_PAGE_SIZE = 200;

  /**
   * @param internalOptions - never exposed over HTTP: only internal journeys
   * (e.g. the year-end support campaign) may relax the guards of a new
   * conversation. `afterMessageCreated` runs inside the same transaction.
   */
  async createMessageWithConversation(
    createMessageDto: CreateMessageDto,
    userId: string,
    files?: Express.Multer.File[],
    internalOptions: CreateMessageInternalOptions = {}
  ) {
    if ((!files || files.length <= 0) && createMessageDto.content.length <= 0) {
      throw new ErrorMessagingInvalidMessage(
        'Le message doit contenir au moins un caractère.'
      );
    }
    if (!createMessageDto.conversationId && !createMessageDto.participantIds) {
      throw new ErrorMessagingNeedParticipantsOrConversationId(
        'Vous devez fournir un identifiant de conversation ou une liste de participants.'
      );
    }

    // Check if user can participate
    const canParticipate = await this.canParticipate(
      userId,
      createMessageDto,
      internalOptions
    );
    if (!canParticipate) {
      throw new ErrorMessagingCantParticipate();
    }

    const sequelize = this.messageModel.sequelize;
    if (!sequelize) {
      throw new Error(
        'Failed to initialize database transaction in createConversationWithFirstMessage: Sequelize connection unavailable'
      );
    }
    return await sequelize.transaction(async (transaction) => {
      // Create the conversation if needed
      let conversationId = createMessageDto.conversationId;
      if (!conversationId && createMessageDto.participantIds) {
        const normalizedParticipantIds = this.normalizeParticipantIds(
          userId,
          createMessageDto.participantIds
        );

        // We always include the author in a conversation; at least 2 unique users are required.
        if (normalizedParticipantIds.length < 2) {
          throw new ErrorMessagingNeedParticipantsOrConversationId(
            'Vous devez fournir au moins un participant ou un identifiant de conversation.'
          );
        }

        const existingConversationId =
          await this.findConversationIdByExactParticipants(
            normalizedParticipantIds,
            { transaction }
          );

        if (existingConversationId) {
          conversationId = existingConversationId;
        } else {
          const conversation = await this.createConversation(
            {
              authorId: userId,
              participantIds: createMessageDto.participantIds,
              messageContent: createMessageDto.content,
            },
            {
              transaction,
              skipDailyConversationLimit:
                internalOptions.skipDailyConversationLimit,
            }
          );
          conversationId = conversation.id;
        }
      }
      const message = await this.createMessage(
        {
          ...createMessageDto,
          conversationId: conversationId,
          authorId: userId,
          files: files,
        },
        { transaction }
      );
      if (internalOptions.afterMessageCreated) {
        await internalOptions.afterMessageCreated(message, transaction);
      }
      return message;
    });
  }

  private normalizeParticipantIds(authorId: string, participantIds: string[]) {
    return Array.from(new Set([...(participantIds || []), authorId]))
      .filter(Boolean)
      .sort();
  }

  /**
   * Returns an existing conversation id whose participants match EXACTLY the given set.
   * Order does not matter; duplicates are ignored by the caller via normalizeParticipantIds.
   */
  async findConversationIdByExactParticipants(
    participantIds: string[],
    options?: { transaction?: Transaction }
  ): Promise<string | null> {
    const participantCount = participantIds.length;

    // Match conversations that:
    // 1) contain all requested participants (and only them)
    // 2) have exactly participantCount participants total
    const matches = await this.conversationParticipantModel.findAll({
      attributes: ['conversationId'],
      where: {
        userId: {
          [Op.in]: participantIds,
        },
      },
      group: ['conversationId'],
      having: Sequelize.and(
        Sequelize.literal(`COUNT(DISTINCT "userId") = ${participantCount}`),
        Sequelize.literal(
          `(SELECT COUNT(DISTINCT "userId") FROM "ConversationParticipants" cp2 WHERE cp2."conversationId" = "ConversationParticipant"."conversationId") = ${participantCount}`
        )
      ),
      transaction: options?.transaction,
    });

    const firstMatch = matches?.[0];
    if (!firstMatch) {
      return null;
    }

    return firstMatch.getDataValue('conversationId') as string;
  }

  /**
   * User can participate to a conversation
   */
  private async canParticipate(
    userId: string,
    createMessageDto: CreateMessageDto,
    internalOptions: CreateMessageInternalOptions = {}
  ) {
    // New conversation: verify both the author and every recipient have
    // completed their eLearning before allowing the conversation to start.
    if (!createMessageDto.conversationId && createMessageDto.participantIds) {
      await this.assertElearningCompletedForNewConversation(
        userId,
        createMessageDto.participantIds,
        { skipAuthorCheck: internalOptions.skipAuthorElearningCheck }
      );
      return true;
    }

    const conversation = await this.findConversation(
      createMessageDto.conversationId
    );
    if (
      !conversation.participants.some(
        (participant) => participant.id === userId
      )
    ) {
      return false;
    }

    return true;
  }

  /**
   * Guards the creation of a new conversation (not a reply to an existing
   * one): both the author and every designated recipient must have
   * `elearningCompletedAt` set. Two distinct errors are thrown so the author
   * gets an actionable message (own training incomplete) while a blocked
   * recipient's training status is never revealed (neutral message).
   */
  private async assertElearningCompletedForNewConversation(
    authorId: string,
    recipientIds: string[],
    { skipAuthorCheck = false }: { skipAuthorCheck?: boolean } = {}
  ): Promise<void> {
    // Only the role and the eLearning date are needed: loading the users with
    // all their relations took seconds and slowed down every new conversation
    const users = await this.usersService.findElearningStatusByIds([
      authorId,
      ...recipientIds,
    ]);
    const usersById = new Map(users.map((user) => [user.id, user]));

    const author = usersById.get(authorId);
    if (!author || (!skipAuthorCheck && !author.elearningCompletedAt)) {
      throw new ErrorMessagingElearningNotCompleted();
    }

    if (isEntourageAdmin(author.role)) {
      return;
    }

    const hasIneligibleRecipient = recipientIds.some((recipientId) => {
      const recipient = usersById.get(recipientId);
      return !recipient || !recipient.elearningCompletedAt;
    });
    if (hasIneligibleRecipient) {
      throw new ErrorMessagingRecipientNotEligible();
    }
  }

  /**
   * Get all conversations for a user
   */
  async getConversationsForUser(userId: string) {
    const conversationParticipants =
      await this.conversationParticipantModel.findAll({
        where: {
          userId,
        },
        include: [
          {
            model: Conversation,
            as: 'conversation',
            include: [...messagingConversationIncludes({ limit: 10 })],
          },
        ],
        order: [
          [
            Sequelize.literal(
              '(SELECT MAX("createdAt") FROM "Messages" WHERE "Messages"."conversationId" = "conversation"."id")'
            ),
            'DESC',
          ],
        ],
      });

    // Medias come straight from the includes here, so they still need their
    // signed URL before being serialized to the client
    await this.mediaService.attachSignedUrls(
      conversationParticipants.flatMap(
        ({ conversation }) =>
          conversation?.messages?.flatMap(({ medias }) => medias ?? []) ?? []
      )
    );

    return conversationParticipants
      .filter((cp) => cp.conversation)
      .map((cp) => {
        cp.conversation.messages = cp.conversation.messages.sort((a, b) => {
          return (
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        });

        return {
          ...cp.conversation.toJSON(),
          createdAt: cp.createdAt,
          updatedAt: cp.updatedAt,
          seenAt: cp.seenAt,
          archivedAt: cp.archivedAt,
          assistantBannerDismissedAt: cp.assistantBannerDismissedAt,
        };
      });
  }

  /**
   * Get a conversation by its ID, with its messages paginated by cursor.
   * @param conversationId - The ID of the conversation to fetch
   * @param userId - The ID of the user fetching the conversation
   * @param cursor - `before`: the 30 messages preceding it (older page, infinite scroll).
   *                 `after`: every message following it, up to 200 (polling delta).
   *                 Neither: the 30 most recent messages (initial load).
   * @returns The conversation if the user is a participant, otherwise null
   */
  async getConversationById(
    conversationId: string,
    userId: string,
    cursor?: { before?: MessageCursor; after?: MessageCursor }
  ) {
    const conversationParticipants =
      await this.conversationParticipantModel.findAll({
        where: {
          userId,
          conversationId,
        },
        include: [
          {
            model: Conversation,
            as: 'conversation',
            include: [
              ...messagingConversationIncludes({
                before: cursor?.before,
                after: cursor?.after,
                limit: cursor?.after
                  ? this.MAX_MESSAGES_PAGE_SIZE
                  : this.DEFAULT_MESSAGES_PAGE_SIZE,
              }),
            ],
          },
        ],
      });

    const cp = conversationParticipants[0];

    if (!cp) {
      return null;
    }

    if (cursor?.after) {
      // Queried ASC (nearest-to-cursor-first) so the limit keeps the
      // right messages — see messagingConversationIncludes. Reverse back
      // to the newest-first order used everywhere else.
      cp.conversation.messages.reverse();
    }

    const conversationMedias =
      await this.findMediasByConversationId(conversationId);

    cp.conversation.messages.forEach((message) => {
      const messageMedias = conversationMedias.filter((media) =>
        message.medias.map((m) => m.id).includes(media.id)
      );
      message.setDataValue('medias', messageMedias);
    });

    return {
      ...cp.conversation.toJSON(),
      createdAt: cp.createdAt,
      updatedAt: cp.updatedAt,
      seenAt: cp.seenAt,
      archivedAt: cp.archivedAt,
      assistantBannerDismissedAt: cp.assistantBannerDismissedAt,
    };
  }

  /**
   * Read only page of the messages of a conversation, for the moderation of
   * a reported conversation by an Entourage admin, who is not a participant:
   * the 30 messages preceding `before`, or the 30 most recent ones. Only the
   * messages, their authors and the medias of this page are loaded. A
   * deleted author is returned null, shown without identity. The caller
   * checks the conversation was reported. Null when it does not exist.
   */
  async getConversationMessagesForModeration(
    conversationId: string,
    before?: MessageCursor
  ) {
    const conversation = await this.conversationModel.findByPk(conversationId, {
      attributes: ['id'],
    });
    if (!conversation) {
      return null;
    }
    const cursorWhere = buildMessagesCursorWhere({ before });
    const messages = await this.messageModel.findAll({
      attributes: messageAttributes,
      where: { conversationId, ...(cursorWhere ?? {}) },
      include: [
        {
          model: User,
          as: 'author',
          paranoid: false,
          attributes: userAttributesWithDeletedAt,
        },
        {
          model: Media,
          as: 'medias',
          attributes: mediaAttributes,
          through: { attributes: [] },
        },
      ],
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: this.DEFAULT_MESSAGES_PAGE_SIZE,
    });
    await this.mediaService.attachSignedUrls(
      messages.flatMap(({ medias }) => medias ?? [])
    );
    const oldest = messages[messages.length - 1];
    return {
      messages: messages.map((message) => {
        const { author, ...rest } = message.toJSON();
        return { ...rest, author: author?.deletedAt ? null : author };
      }),
      // Another page may exist only when this one is full
      nextCursor:
        oldest && messages.length === this.DEFAULT_MESSAGES_PAGE_SIZE
          ? encodeMessageCursor({ createdAt: oldest.createdAt, id: oldest.id })
          : null,
    };
  }

  /**
   * Counts the conversations holding at least one message the user has not read yet.
   * Only messages that are actually shown to them as incoming count: service messages
   * and their own messages are ignored, so this stays aligned with the unread rule the
   * frontend applies when it builds the "Non lues" tab. Without that alignment the
   * navigation badge would keep announcing conversations the user cannot find.
   */
  async getUnseenConversationsCount(userId: string) {
    const unseenConversations = await this.conversationParticipantModel.findAll(
      {
        where: {
          [Op.or]: [
            {
              seenAt: {
                [Op.lte]: Sequelize.col('conversation.messages.createdAt'),
              },
            },
            {
              seenAt: null,
            },
          ],
          userId,
        },
        include: [
          {
            model: Conversation,
            as: 'conversation',
            include: [
              {
                model: Message,
                as: 'messages',
                attributes: ['createdAt'],
                // Restricting the join here is what makes a conversation count only
                // when an unread message of someone else is left in it.
                where: {
                  type: MessageType.USER,
                  authorId: { [Op.ne]: userId },
                },
                required: true,
              },
              {
                model: User,
                as: 'participants',
                attributes: userAttributesWithDeletedAt,
                paranoid: false,
                through: { attributes: [] },
              },
            ],
          },
        ],
      }
    );

    const unseenConversationIds = unseenConversations
      .filter((cp) => {
        const participants = cp.conversation?.participants;
        if (!participants) return false;
        const otherParticipants = participants.filter((p) => p.id !== userId);
        return otherParticipants.some((p) => p.deletedAt === null);
      })
      .map((c) => c.conversationId);

    return unseenConversationIds.length;
  }

  /**
   * Create a new conversation with the given participants
   * @param participantIds
   */
  private async createConversation(
    {
      authorId,
      participantIds,
      messageContent,
    }: { authorId: string; messageContent?: string; participantIds: string[] },
    options?: {
      transaction?: Transaction;
      skipDailyConversationLimit?: boolean;
    }
  ) {
    if (!options?.skipDailyConversationLimit) {
      await this.handleDailyConversationLimit(
        authorId,
        participantIds,
        messageContent
      );
    }

    const uniqueParticipantIds = Array.from(
      new Set([...participantIds, authorId])
    );

    const type =
      uniqueParticipantIds.length > 2
        ? ConversationType.GROUP
        : ConversationType.DIRECT;

    const conversation = await this.conversationModel.create(
      { type },
      { transaction: options?.transaction }
    );

    await this.addMembersToConversation(
      conversation.id,
      uniqueParticipantIds,
      options?.transaction
    );
    return conversation;
  }

  async setConversationHasSeen(
    conversationId: string,
    userId: string,
    transaction?: Transaction
  ) {
    const conversationParticipant =
      await this.conversationParticipantModel.findOne({
        where: {
          conversationId,
          userId,
        },
        transaction,
      });
    if (conversationParticipant) {
      conversationParticipant.seenAt = new Date();
      await conversationParticipant.save({ transaction });
    }
  }

  /**
   * Archives or unarchives a conversation for a single participant. This only affects
   * that participant's own `ConversationParticipant.archivedAt` and has no effect on the
   * other participant's view of the conversation, nor on the ability to send/receive
   * messages in it.
   */
  async setConversationArchived(
    conversationId: string,
    userId: string,
    archived: boolean
  ) {
    const conversationParticipant =
      await this.conversationParticipantModel.findOne({
        where: {
          conversationId,
          userId,
        },
      });
    if (conversationParticipant) {
      conversationParticipant.archivedAt = archived ? new Date() : null;
      await conversationParticipant.save();
    }
    return conversationParticipant;
  }

  /**
   * Dismisses the AI assistant banner ("Besoin d'aide pour répondre ?") for a single
   * participant, for the remainder of this conversation. Only affects that participant's
   * own `ConversationParticipant.assistantBannerDismissedAt` and has no effect on the
   * other participant, nor on other conversations.
   */
  async dismissAiAssistantBanner(conversationId: string, userId: string) {
    const conversationParticipant =
      await this.conversationParticipantModel.findOne({
        where: {
          conversationId,
          userId,
        },
      });
    if (conversationParticipant) {
      conversationParticipant.assistantBannerDismissedAt = new Date();
      await conversationParticipant.save();
    }
    return conversationParticipant;
  }

  async findConversation(conversationId: string) {
    return this.conversationModel.findByPk(conversationId, {
      include: [
        {
          model: Message,
          as: 'messages',
          include: messagingMessageIncludes,
          order: [['createdAt', 'DESC']],
          limit: 1,
        },
        {
          model: User,
          as: 'participants',
          attributes: userAttributes,
          paranoid: false,
        },
      ],
    });
  }

  async findConversationWithRecentMessages(
    conversationId: string,
    messageLimit: number
  ) {
    return this.conversationModel.findByPk(conversationId, {
      include: [
        {
          model: Message,
          as: 'messages',
          include: messagingMessageIncludes,
          order: [['createdAt', 'DESC']],
          limit: messageLimit,
        },
        {
          model: User,
          as: 'participants',
          attributes: userAttributes,
          paranoid: false,
        },
      ],
    });
  }

  /**
   * Saves the report of a conversation by one of its participants (checked
   * by the guard), with the zone of the reported person, then alerts the
   * moderation channel. A Slack failure never loses the report. 409 when a
   * report of the same person on this conversation is still to handle.
   */
  async reportConversation(
    conversationId: string,
    reportConversationDto: ReportConversationDto,
    reporterUserId: string
  ): Promise<{ id: string }> {
    const conversation = await this.findConversation(conversationId);
    if (!conversation) {
      throw new NotFoundException();
    }
    // Every participant (reporter included), deleted accounts too: their
    // zone and role still resolve a staff contact
    const participants = await this.usersService.findByIdsWithRelations(
      conversation.participants.map((participant) => participant.id),
      { paranoid: false }
    );
    const reporterUser = participants.find(({ id }) => id === reporterUserId);
    if (!reporterUser) {
      throw new NotFoundException();
    }

    const report = await this.reportsService.create({
      targetType: ReportTargetTypes.CONVERSATION,
      targetId: conversation.id,
      reporterId: reporterUserId,
      reason: reportConversationDto.reason,
      comment: reportConversationDto.comment,
      zone: getConversationReportZone(conversation.participants, reporterUser),
    });

    try {
      await this.sendConversationReportedAlert(
        conversation,
        reportConversationDto,
        reporterUser,
        participants
      );
    } catch (error) {
      this.logger.error(
        `[MessagingService] Slack alert not sent for the report of the conversation ${conversation.id}: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
    return { id: report.id };
  }

  /**
   * Tags the referents of every participant, each once.
   */
  private async sendConversationReportedAlert(
    conversation: Conversation,
    reportConversationDto: ReportConversationDto,
    reporterUser: User,
    participants: User[]
  ) {
    const referentSlackUserIds = await resolveReferentSlackUserIds(
      participants,
      (email) => this.slackService.getUserIdByEmail(email)
    );
    const slackMsgConfig: SlackBlockConfig =
      generateSlackMsgConfigConversationReported(
        conversation,
        ReportReasonLabels[reportConversationDto.reason],
        reportConversationDto.comment || null,
        reporterUser,
        referentSlackUserIds,
        getReportTargetAdminUrl(ReportTargetTypes.CONVERSATION, conversation.id)
      );
    const slackMessage =
      this.slackService.generateSlackBlockMsg(slackMsgConfig);
    const sent = await this.slackService.postModerationAlert(
      slackMessage,
      'Conversation de la messagerie signalée'
    );
    // Kept to replace its action buttons once the conversation is handled
    await this.reportsService.recordSlackAlert(
      { targetType: ReportTargetTypes.CONVERSATION, targetId: conversation.id },
      sent
    );
  }

  async findOneMessage(messageId: string, transaction?: Transaction) {
    const message = await this.messageModel.findByPk(messageId, {
      include: messagingMessageIncludes,
      transaction,
    });
    const medias = await this.mediaService.findMediaByMessageId(
      messageId,
      transaction
    );
    // Link medias to the message
    message.setDataValue('medias', medias);
    return message;
  }

  /**
   * Creates a `SERVICE` message (no human author) in a conversation, e.g. the note sent
   * to the other participant after a well-rated conversation checkin (see
   * messaging-conversation-checkin capability). Unlike `createMessage`, this does not
   * notify participants by email, trigger achievement checks, or recompute the
   * conversation pipeline, since it isn't a message from either participant.
   *
   * `content` is the flat-text fallback rendering of `metadata`, read as-is by consumers
   * that don't distinguish `type` (e.g. the AI assistant prompt context). `serviceMessageKind`
   * and `metadata` are only used by the frontend to render the message bubble in a
   * structured way, without reparsing `content`.
   */
  async createServiceMessage(
    conversationId: string,
    content: string,
    serviceMessageKind?: ServiceMessageKind,
    metadata?: Record<string, unknown>,
    transaction?: Transaction
  ) {
    const createdMessage = await this.messageModel.create(
      {
        conversationId,
        content,
        type: MessageType.SERVICE,
        authorId: null,
        serviceMessageKind: serviceMessageKind ?? null,
        metadata: metadata ?? null,
      },
      { transaction }
    );
    return this.findOneMessage(createdMessage.id, transaction);
  }

  /**
   * Compute the average delay response for a user profile (in days)
   * Based on the 10 last messages of each conversation excluding the last message (can be a message that don't need a response)
   * and the messages sent by the user.
   *
   * @param userProfileId - The ID of the user profile to fetch the average delay response for
   * @return The average delay response in days or null if no messages are found
   */
  async getAverageDelayResponse(userId: string): Promise<number | null> {
    // Get all conversations for the user profile
    const conversations = await this.conversationParticipantModel.findAll({
      where: { userId },
      include: [this.conversationModel],
    });

    const delays: number[] = [];

    for (const participant of conversations) {
      const conversationId = participant.conversationId;

      // Get the messages of the conversation (SERVICE messages, e.g. checkin thank-you
      // notes, have no author and must not be counted as a reply)
      const messages = await this.messageModel.findAll({
        where: { conversationId, type: MessageType.USER },
        order: [['createdAt', 'ASC']],
      });

      // Determine the received messages and the user replies
      for (let i = 0; i < messages.length; i++) {
        const message = messages[i];

        // If the message is not from the user profile
        if (message.authorId !== userId) {
          // Find first reply from the user after the message
          const reply = messages.find(
            (m) => m.authorId === userId && m.createdAt > message.createdAt
          );

          if (reply) {
            const delay =
              reply.createdAt.getTime() - message.createdAt.getTime();
            delays.push(delay);
          }
        }
      }
    }

    if (delays.length === 0) return null;

    const averageMs = delays.reduce((a, b) => a + b, 0) / delays.length;
    const averageDays = averageMs / (1000 * 60 * 60 * 24);

    return Math.ceil(averageDays);
  }

  /**
   * Compute the response rate for a user profile based on the ratio of conversations with a response
   * over conversations that require one. A conversation has a response when the user has sent at least
   * one message in a conversation that also contains at least one message from another participant,
   * regardless of the order in which those messages were sent.
   *
   * Ignored conversations (excluded from both numerator and denominator):
   * - Conversations older than 6 months
   * - Conversations where another participant is an Admin (the user is not expected to reply)
   * - Conversations where all other participants have been deleted (soft-deleted via deletedAt)
   * - Conversations with no message from another participant (no reply is expected)
   *
   * Returns null rather than 0% when there are no valid conversations to evaluate, to avoid
   * unfairly penalising users who have only been contacted by Admins or deleted accounts.
   *
   * @param userId - The ID of the user profile to compute the response rate for
   * @returns The response rate as a percentage (0–100), or null if there are no eligible conversations
   */
  async getResponseRate(userId: string): Promise<number | null> {
    const sixMonthAgo = new Date();
    sixMonthAgo.setMonth(sixMonthAgo.getMonth() - 6);

    // Get all conversations for the user profile created in the last 6 months
    const conversations = await this.conversationParticipantModel.findAll({
      where: {
        userId,
        createdAt: {
          [Op.gte]: sixMonthAgo,
        },
      },
      include: [
        {
          model: Conversation,
          as: 'conversation',
          include: [
            {
              model: Message,
              as: 'messages',
              // SERVICE messages (e.g. checkin thank-you notes) have no author and must
              // not be counted as a reply; required: false keeps conversations with no
              // USER message included (LEFT JOIN) instead of being dropped.
              where: { type: MessageType.USER },
              required: false,
            },
            {
              model: User,
              as: 'participants',
              attributes: ['id', 'firstName', 'lastName', 'role', 'deletedAt'],
              paranoid: false,
            },
          ],
        },
      ],
    });

    // If there is no conversation, we return null
    if (conversations.length === 0) return null;

    let conversationsWithResponse = 0;
    let conversationsToIgnore = 0;

    for (const participant of conversations) {
      const conversation = participant.conversation;
      const messages = conversation.messages;
      const participants = conversation.participants;

      // Determine if there is at least one message from another participant and at least one message from the user after a message from another participant
      const hasOneMessageFromOther = messages.some(
        (m) => m.authorId !== userId
      );

      // Determine if there is at least one message from the user
      const hasOneMessageFromUser = messages.some((m) => m.authorId === userId);

      // Ignore conversations where all other participants have been deleted
      const otherParticipants = participants.filter((p) => p.id !== userId);
      const allOthersDeleted =
        otherParticipants.length > 0 &&
        otherParticipants.every((p) => p.deletedAt !== null);
      if (allOthersDeleted) {
        conversationsToIgnore++;
        continue;
      }

      // We ignore the conversation between a user and an Admin because we consider that the user doesn't need to respond to a message from an Admin
      const hasAdmin = participants.some(
        (p) => p.role === UserRoles.ADMIN && p.id !== userId
      );
      if (hasAdmin) {
        conversationsToIgnore++;
        continue; // If there is an Admin in the conversation, we don't consider that the conversation needs a response from the user
      }

      // If there is no message from another participant, we don't take into account the conversation in the response rate calculation because we consider that the user profile doesn't need to respond to a message if there is no message from another participant
      if (!hasOneMessageFromOther) {
        conversationsToIgnore++;
        continue; // If there is no message from another participant, we don't consider that the conversation needs a response
      }

      // If there is at least one message from another participant and at least one message from the user profile, we consider that the conversation has received a response from the user
      const hasResponse = hasOneMessageFromOther && hasOneMessageFromUser;
      if (hasResponse) {
        conversationsWithResponse++;
      }
    }

    // We calculate the response rate by dividing the number of conversations with response by the number of conversations that need a response (conversations with at least one message from another participant) and we multiply by 100 to have the rate in percentage. We ignore the conversations that are between a user and an Admin because we consider that the user doesn't need to respond to a message from an Admin.
    const validConversationsCount =
      conversations.length - conversationsToIgnore;
    if (validConversationsCount === 0) return null;
    return Math.round(
      (conversationsWithResponse / validConversationsCount) * 100
    );
  }

  /**
   * Returns the number of direct conversations within a given time window where:
   * - All participants have sent at least one message (mutual exchange)
   * - The conversation has mirror roles: at least one CANDIDATE and at least one COACH/REFERER
   * - No ADMIN participant is involved
   * - Group conversations are excluded
   *
   * @param userId - The ID of the user to count conversations for
   * @param delayMonths - How far back to look, in months (ignored if not provided, meaning all conversations are considered)
   * @param options.onlyAvailableMirrorParticipant - When true, only count conversations whose mirror role participant is available
   * @param options.onlyLongTermSupport - When true, only count conversations whose stage is LONG_TERM_SUPPORT (used by the profile stats, not by the "Super Engagé" achievement)
   * @returns The count of mirror role conversations with mutual exchange for the user within the specified time window
   */
  async getMirrorRoleConversationCount(
    userId: string,
    userRole: UserRole,
    delayMonths?: number,
    {
      onlyAvailableMirrorParticipant = false,
      onlyLongTermSupport = false,
    }: {
      onlyAvailableMirrorParticipant?: boolean;
      onlyLongTermSupport?: boolean;
    } = {}
  ): Promise<number> {
    const mirrorRole = await this.usersService.getUserMirrorRole(userRole);
    const createdAtFilter =
      delayMonths !== undefined
        ? (() => {
            const since = new Date();
            since.setMonth(since.getMonth() - delayMonths);
            return { [Op.gte]: since };
          })()
        : undefined;

    const participations = await this.conversationParticipantModel.findAll({
      where: {
        userId,
        ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
      },
      include: [
        {
          model: Conversation,
          as: 'conversation',
          where: {
            type: ConversationType.DIRECT,
            ...(onlyLongTermSupport
              ? { stage: ConversationStage.LONG_TERM_SUPPORT }
              : {}),
          },
          include: [
            {
              model: Message,
              as: 'messages',
              attributes: ['authorId'],
            },
            {
              model: User,
              as: 'participants',
              attributes: ['id', 'role'],
              paranoid: false,
              include: onlyAvailableMirrorParticipant
                ? [
                    {
                      model: UserProfile,
                      as: 'userProfile',
                      attributes: ['unavailableAt'],
                    },
                  ]
                : [],
            },
          ],
        },
      ],
    });

    let count = 0;

    for (const participation of participations) {
      const { messages, participants } = participation.conversation;

      // Exclude conversations involving an Admin
      const hasAdmin = participants.some((p) => p.role === UserRoles.ADMIN);
      if (hasAdmin) continue;

      // The conversation must have mirror roles: at least one CANDIDATE and at least one COACH or REFERER
      if (mirrorRole) {
        const hasMirrorParticipant = participants.some(
          (p) => p.role === mirrorRole
        );
        if (!hasMirrorParticipant) continue;
      }

      // All participants must have sent at least one message (mutual exchange)
      const participantIds = participants.map((p) => p.id);
      const allParticipantsReplied = participantIds.every((participantId) =>
        messages.some((m) => m.authorId === participantId)
      );
      if (!allParticipantsReplied) continue;

      // Restrict to conversations whose mirror role participant is available
      if (onlyAvailableMirrorParticipant) {
        const mirrorParticipant = participants.find(
          (p) => p.role === mirrorRole
        );
        if (mirrorParticipant?.userProfile?.unavailableAt) continue;
      }

      count++;
    }
    return count;
  }

  /**
   * Whether a coach has at least one direct conversation, without any admin,
   * where both they and a candidate have each sent a message. Cheap `EXISTS`
   * lookup (it never loads the messages), meant for the dashboard donation block.
   */
  async hasMutualDirectExchangeAsCoach(userId: string): Promise<boolean> {
    const [row] = await this.conversationModel.sequelize.query<{
      exists: boolean;
    }>(
      `
        SELECT EXISTS (
          SELECT 1
          FROM "ConversationParticipants" me
          JOIN "Conversations" c
            ON c.id = me."conversationId" AND c.type = :directType
          JOIN "ConversationParticipants" other
            ON other."conversationId" = c.id AND other."userId" <> me."userId"
          JOIN "Users" candidate
            ON candidate.id = other."userId"
            AND candidate.role = :candidateRole
            AND candidate."deletedAt" IS NULL
          WHERE me."userId" = :userId
            AND NOT EXISTS (
              SELECT 1
              FROM "ConversationParticipants" p
              JOIN "Users" u ON u.id = p."userId"
              WHERE p."conversationId" = c.id AND u.role = :adminRole
            )
            AND EXISTS (
              SELECT 1 FROM "Messages" m
              WHERE m."conversationId" = c.id AND m."authorId" = me."userId"
            )
            AND EXISTS (
              SELECT 1 FROM "Messages" m
              WHERE m."conversationId" = c.id AND m."authorId" = other."userId"
            )
        ) AS "exists"
      `,
      {
        type: QueryTypes.SELECT,
        replacements: {
          userId,
          directType: ConversationType.DIRECT,
          candidateRole: UserRoles.CANDIDATE,
          adminRole: UserRoles.ADMIN,
        },
      }
    );
    return row?.exists === true;
  }

  /**
   * Whether a candidate has received at least one message from a coach in a
   * direct conversation without any admin, whoever wrote first. Cheap `EXISTS`
   * lookup (it never loads the messages), meant for the dashboard donation block.
   */
  async hasCoachMessageAsCandidate(userId: string): Promise<boolean> {
    const [row] = await this.conversationModel.sequelize.query<{
      exists: boolean;
    }>(
      `
        SELECT EXISTS (
          SELECT 1
          FROM "ConversationParticipants" me
          JOIN "Conversations" c
            ON c.id = me."conversationId" AND c.type = :directType
          JOIN "ConversationParticipants" other
            ON other."conversationId" = c.id AND other."userId" <> me."userId"
          JOIN "Users" coach
            ON coach.id = other."userId"
            AND coach.role = :coachRole
            AND coach."deletedAt" IS NULL
          WHERE me."userId" = :userId
            AND NOT EXISTS (
              SELECT 1
              FROM "ConversationParticipants" p
              JOIN "Users" u ON u.id = p."userId"
              WHERE p."conversationId" = c.id AND u.role = :adminRole
            )
            AND EXISTS (
              SELECT 1 FROM "Messages" m
              WHERE m."conversationId" = c.id AND m."authorId" = other."userId"
            )
        ) AS "exists"
      `,
      {
        type: QueryTypes.SELECT,
        replacements: {
          userId,
          directType: ConversationType.DIRECT,
          coachRole: UserRoles.COACH,
          adminRole: UserRoles.ADMIN,
        },
      }
    );
    return row?.exists === true;
  }

  /**
   * === PRIVATE METHODS ===
   */

  /**
   * Find medias linked to a conversation
   * @param conversationId
   * @returns the medias linked to the conversation
   */
  private async findMediasByConversationId(conversationId: string) {
    return this.mediaService.findMediasByConversationId(conversationId);
  }
  /**
   * Add members to a conversation
   * @param conversationId - The conversation to add members to
   * @param userIds - The users to add to the conversation
   */
  private async addMembersToConversation(
    conversationId: string,
    userIds: string[],
    transaction?: Transaction
  ) {
    await this.conversationParticipantModel.bulkCreate(
      userIds.map((userId) => ({
        conversationId,
        userId,
      })),
      { transaction }
    );
  }

  /**
   * Create a new message
   * @param message - The message to create
   */
  private async createMessage(
    createMessageDto: Partial<
      Message & {
        files: Express.Multer.File[];
        mediaIds?: string[];
      }
    >,
    options?: { transaction?: Transaction }
  ) {
    const transaction = options?.transaction;
    if (createMessageDto.files) {
      const mediaRecords = await this.mediaService.bulkUploadAndCreateMedias(
        createMessageDto.files,
        createMessageDto.authorId
      );
      createMessageDto.mediaIds = mediaRecords.map((media: Media) => media.id);
    }
    const createdMessage = await this.messageModel.create(createMessageDto, {
      transaction,
    });
    if (createMessageDto.mediaIds && createMessageDto.mediaIds.length > 0) {
      await this.addMediasToMessage(
        createdMessage.id,
        createMessageDto.mediaIds,
        transaction
      );
    }
    // Set conversation as seen because the user has sent a message
    await this.setConversationHasSeen(
      createMessageDto.conversationId,
      createMessageDto.authorId,
      transaction
    );
    const message = await this.findOneMessage(createdMessage.id, transaction);

    const allParticipantIds = message.conversation.participants.map(
      (p) => p.id
    );

    const notifyOtherParticipants = async () => {
      const otherParticipants = message.conversation.participants.filter(
        (participant) => participant.id !== createMessageDto.authorId
      );
      const autologinTokensByAddresseeId = Object.fromEntries(
        await Promise.all(
          otherParticipants.map(async (participant) => [
            participant.id,
            await this.authService.generateAutologinToken(participant.id),
          ])
        )
      );
      this.mailsService.sendNewMessageNotifMail(
        message,
        otherParticipants,
        autologinTokensByAddresseeId
      );
    };

    const triggerAchievementChecks = () => {
      for (const participantId of allParticipantIds) {
        void this.gamificationService
          .checkAndGrantAchievements(participantId)
          .catch((err) =>
            this.logger.error(
              `[gamification] checkAndGrantAchievements failed for user ${participantId}`,
              err
            )
          );
      }
    };

    const recomputeConversationPipeline = () => {
      void this.conversationPipelineService
        .recomputeStage(createdMessage.conversationId)
        .catch((err) =>
          this.logger.error(
            `[conversation-pipeline] recomputeStage failed for conversation ${createdMessage.conversationId}`,
            err
          )
        );
      void this.conversationPipelineService
        .markActive(createdMessage.conversationId)
        .catch((err) =>
          this.logger.error(
            `[conversation-pipeline] markActive failed for conversation ${createdMessage.conversationId}`,
            err
          )
        );
      void this.conversationPipelineService
        .detectFirstMeeting(createdMessage.conversationId, createdMessage)
        .catch((err) =>
          this.logger.error(
            `[conversation-pipeline] detectFirstMeeting failed for conversation ${createdMessage.conversationId}`,
            err
          )
        );
    };

    if (transaction) {
      transaction.afterCommit(() => {
        void notifyOtherParticipants().catch((err) =>
          this.logger.error('Failed to notify other participants', err)
        );
        triggerAchievementChecks();
        recomputeConversationPipeline();
      });
    } else {
      void notifyOtherParticipants().catch((err) =>
        this.logger.error('Failed to notify other participants', err)
      );
      triggerAchievementChecks();
      recomputeConversationPipeline();
    }

    return message;
  }

  private async addMediasToMessage(
    messageId: string,
    mediasId: string[],
    transaction?: Transaction
  ) {
    if (mediasId.length === 0) {
      return;
    }
    await this.messageMediaModel.bulkCreate(
      mediasId.map((mediaId) => ({
        messageId,
        mediaId,
      })),
      { transaction }
    );
  }

  private async handleDailyConversationLimit(
    senderId: string,
    participantIds: string[],
    message?: string
  ) {
    const sender = await this.usersService.findOneWithRelations(senderId);
    if (sender.role === UserRoles.ADMIN) {
      // Admins can create as many conversations as they want
      return;
    }
    const countDailyConversation = await this.countDailyConversations(
      sender.id
    );
    if (countDailyConversation >= this.DAILY_CONVERSATION_LIMIT_THRESHOLD - 1) {
      const recipients: User[] = [];
      for (const id of participantIds) {
        const recipient = await this.usersService.findOneWithRelations(id);
        if (recipient) {
          recipients.push(recipient);
        }
      }

      const moderatorSlackEmail = sender.staffContact?.accountEmail;
      // No referent (line missing): the alert is sent without a tag
      const referentSlackUserId = moderatorSlackEmail
        ? await this.slackService.getUserIdByEmail(moderatorSlackEmail)
        : undefined;
      const slackMsgConfig: SlackBlockConfig =
        generateSlackMsgConfigUserSuspiciousUser(
          sender,
          recipients,
          `Un utilisateur tente de créer sa ${
            countDailyConversation + 1
          }ème conversation aujourd\'hui`,
          referentSlackUserId,
          message || 'Aucun message fourni'
        );
      const slackMessage =
        this.slackService.generateSlackBlockMsg(slackMsgConfig);
      this.slackService.sendMessage(
        slackChannels.ENTOURAGE_PRO_MODERATION,
        slackMessage,
        'Conversation de la messagerie signalée'
      );

      throw new ErrorMessagingReachedDailyConversationLimit();
    }
  }

  /**
   * Count the number of conversations created by a user that day
   * @param userId - The ID of the user to count the conversations for
   * @returns The number of conversations created by the user that day
   */
  async countDailyConversations(userId: string) {
    return this.conversationParticipantModel.count({
      where: {
        userId,
        createdAt: {
          [Op.gte]: new Date(new Date().setHours(0, 0, 0, 0)),
        },
      },
    });
  }

  async createMailingList(createMailingListDto: CreateMailingListDto) {
    const { recipientEmails, content } = createMailingListDto;
    // Check if emails exists in the database and get the corresponding users
    const users =
      await this.usersService.findByEmailsWithRelations(recipientEmails);
    const existingEmails = users.map((user) => user.email);
    const nonExistingEmails = recipientEmails.filter(
      (email) => !existingEmails.includes(email)
    );
    if (nonExistingEmails.length > 0) {
      throw new ErrorMessagingMailingListInvalid(
        `Les emails suivants n'existent pas dans la base de données: ${nonExistingEmails.join(
          ', '
        )}`
      );
    }
    // Check all users are CANDIDATE or COACH role
    const invalidRoleUsers = users.filter(
      (user) =>
        user.role !== UserRoles.CANDIDATE && user.role !== UserRoles.COACH
    );
    if (invalidRoleUsers.length > 0) {
      throw new ErrorMessagingMailingListInvalid(
        `Les utilisateurs suivants n'ont pas un rôle valide (CANDIDATE ou COACH): ${invalidRoleUsers
          .map((user) => user.email)
          .join(', ')}`
      );
    }

    const messages = recipientEmails.map((email) => {
      const user = users.find((u) => u.email === email);
      return {
        addresseeEmail: email,
        message: bindVariableInContent(content, {
          email: email,
          firstName: user?.firstName || '',
          lastName: user?.lastName || '',
          staffContactName: user?.staffContact?.name || '',
        }),
      };
    });

    await this.queuesService.addToWorkQueue(
      Jobs.BULK_SEND_STAFF_MESSAGING_MESSAGE,
      {
        messages,
      }
    );
  }

  /**
   * Get all conversations that reached the stage where every participant has sent at least one message
   * exactly X days ago (window of 1 day, i.e. between J-(X+1) and J-X).
   * This is used to identify conversations that may need a feedback from users because they have had a real interaction between all participants.
   *
   * @param daysSinceMutualReply - The number of days since the conversation became "mutually replied" (exactly)
   * @param excludeConversationsWithAdmin - Whether to exclude conversations with admins or not (default: true).
   */
  async getAllMutuallyRepliedConversations(
    daysSinceMutualReply: number,
    excludeConversationsWithAdmin = true
  ) {
    const excludeAdminSql = excludeConversationsWithAdmin
      ? `
        AND NOT EXISTS (
          SELECT 1
          FROM "ConversationParticipants" cp_admin
          JOIN "Users" u_admin ON u_admin.id = cp_admin."userId"
          WHERE cp_admin."conversationId" = f."conversationId"
            AND u_admin.role = '${UserRoles.ADMIN}'
        )
      `
      : '';

    const conversations: { id: string }[] =
      await this.conversationModel.sequelize.query(
        `
        WITH first_message_per_participant AS (
          SELECT
            cp."conversationId" AS "conversationId",
            cp."userId" AS "userId",
            MIN(m."createdAt") AS "firstMessageAt"
          FROM "ConversationParticipants" cp
          JOIN "Messages" m
            ON m."conversationId" = cp."conversationId"
           AND m."authorId" = cp."userId"
          GROUP BY cp."conversationId", cp."userId"
        )
        SELECT f."conversationId" AS id
        FROM first_message_per_participant f
        JOIN "Conversations" c ON c.id = f."conversationId"
        WHERE c.type = '${ConversationType.DIRECT}'
        GROUP BY f."conversationId"
        HAVING
          -- every participant has sent at least one message
          COUNT(*) = (
            SELECT COUNT(*)
            FROM "ConversationParticipants" cp
            WHERE cp."conversationId" = f."conversationId"
          )
          -- the moment the conversation became mutually replied is when the last participant sent their first message
          AND MAX(f."firstMessageAt") BETWEEN
            (NOW() - make_interval(days => :daysPlusOne))
            AND (NOW() - make_interval(days => :days))
          ${excludeAdminSql}
      `,
        {
          type: QueryTypes.SELECT,
          replacements: {
            days: daysSinceMutualReply,
            daysPlusOne: daysSinceMutualReply + 1,
          },
        }
      );
    const conversationIds = conversations.map((c) => c.id);
    return this.conversationModel.findAll({
      where: {
        id: {
          [Op.in]: conversationIds,
        },
      },
      include: [
        {
          model: User,
          attributes: userAttributes,
          as: 'participants',
        },
      ],
    });
  }

  async getConversationsReadyForLinkedInShareMail(
    daysSinceThirdMessage: number
  ) {
    const conversations: { id: string }[] =
      await this.conversationModel.sequelize.query(
        `
        SELECT c."id"
        FROM "Conversations" c
        WHERE
          -- The 3rd message was sent on the calendar day exactly :days days ago
          (
            SELECT m."createdAt"::date
            FROM "Messages" m
            WHERE m."conversationId" = c."id"
            ORDER BY m."createdAt" ASC
            OFFSET 2 LIMIT 1
          ) = CURRENT_DATE - make_interval(days => :days)
          AND (
            SELECT COUNT(*)
            FROM "ConversationParticipants" cp
            JOIN "Users" u ON u."id" = cp."userId" AND u."deletedAt" IS NULL
            WHERE cp."conversationId" = c."id"
              AND u.role IN (:coachRole, :candidateRole)
          ) = 2
          AND (
            SELECT COUNT(*)
            FROM "ConversationParticipants" cp
            JOIN "Users" u ON u."id" = cp."userId" AND u."deletedAt" IS NULL
            WHERE cp."conversationId" = c."id"
              AND u.role = :coachRole
          ) = 1
          AND NOT EXISTS (
            SELECT 1
            FROM "ConversationParticipants" cp_all
            JOIN "Users" u_all ON u_all."id" = cp_all."userId"
              AND u_all."deletedAt" IS NULL
              AND u_all.role IN (:coachRole, :candidateRole)
            WHERE cp_all."conversationId" = c."id"
            AND NOT EXISTS (
              SELECT 1
              FROM "Messages" m
              WHERE m."conversationId" = c."id"
                AND m."authorId" = cp_all."userId"
            )
          )
        `,
        {
          type: QueryTypes.SELECT,
          replacements: {
            days: daysSinceThirdMessage,
            coachRole: UserRoles.COACH,
            candidateRole: UserRoles.CANDIDATE,
          },
        }
      );

    const conversationIds = conversations.map((c) => c.id);
    if (conversationIds.length === 0) {
      return [];
    }
    return this.conversationModel.findAll({
      where: { id: { [Op.in]: conversationIds } },
      include: [
        {
          model: User,
          attributes: userAttributes,
          as: 'participants',
        },
      ],
    });
  }

  /**
   * Get IDs of users who are still available but haven't logged in for at least
   * `daysWithoutConnection` days AND have at least one unread conversation message
   * that is older than `daysWithUnreadMessage` days.
   *
   * These users are eligible for automatic unavailability.
   */
  async getInactiveUsersWithUnreadConversations(
    daysWithoutConnection: number,
    daysWithUnreadMessage: number
  ): Promise<{ id: string }[]> {
    return this.conversationModel.sequelize.query(
      `
      SELECT u."id"
      FROM "Users" u
      JOIN "UserProfiles" up ON up."userId" = u.id
      WHERE
        up."unavailableAt" IS NULL
        AND u."deletedAt" IS NULL
        AND u.role NOT IN (:adminRole)
        AND u."lastConnection" < NOW() - make_interval(days => :daysWithoutConnection)
        AND EXISTS (
          SELECT 1
          FROM "ConversationParticipants" cp
          JOIN "Messages" m ON m."conversationId" = cp."conversationId"
          WHERE cp."userId" = u.id
            AND m."authorId" != u.id
            AND m."createdAt" < NOW() - make_interval(days => :daysWithUnreadMessage)
            AND (
              cp."seenAt" IS NULL
              OR cp."seenAt" < m."createdAt"
            )
        )
      `,
      {
        type: QueryTypes.SELECT,
        replacements: {
          daysWithoutConnection,
          daysWithUnreadMessage,
          adminRole: [UserRoles.ADMIN],
        },
      }
    );
  }
}
