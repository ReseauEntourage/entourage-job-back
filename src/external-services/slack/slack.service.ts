import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { App } from '@slack/bolt';
import {
  CHECKIN_EMPLOYMENT_TYPE_LABELS,
  CHECKIN_EXCHANGE_FREQUENCY_LABELS,
  CHECKIN_EXCHANGE_MODE_LABELS,
  CHECKIN_PERCEIVED_BENEFIT_LABELS,
  CHECKIN_PERCEIVED_SUPPORT_LABELS,
  CHECKIN_STILL_IN_TOUCH_LABELS,
  CheckinPerceivedBenefit,
} from 'src/checkin/checkin.types';
import { ConversationCheckin } from 'src/checkin/models/conversation-checkin.model';
import {
  ReportOrigin,
  ReportOrigins,
  ReportTarget,
  ReportTargetTypes,
} from 'src/reports/reports.types';
import {
  REPORT_TARGET_SLACK_ACTION_VALUE,
  getGroupMessageModerationSlackActions,
  getReportTargetSlackAction,
  getResolveSlackAction,
  getVisibleGroupMessageModerationSlackActions,
} from 'src/reports/reports.utils';
import { User } from 'src/users/models';
import {
  SentSlackMessage,
  SlackBlockConfig,
  slackChannelEnvVars,
  slackChannels,
  Block,
  KnownBlock,
  SlackMessageResponse,
  SlackMsgAction,
  SlackMsgContext,
  SlackMsgContextImage,
  SlackMsgContextMrkdwn,
  SlackMsgPart,
} from './slack.types';

export interface HelpGroupMessageReport {
  author: User;
  comment: string | null;
  excerpt: string;
  groupName: string;
  // An AUTOMATIC report whose message is already hidden (raced ahead by a
  // member report crossing the auto-hide threshold) gets the hidden-state
  // actions (restore/delete) instead of the visible ones (dismiss/delete),
  // which `resolveTarget` would otherwise reject with 400
  isHidden?: boolean;
  isReply: boolean;
  messageUrl: string;
  // Defaults to MEMBER
  origin?: ReportOrigin;
  reasonLabel: string;
  // Null for an AUTOMATIC report, which has no human reporter
  reporter: User | null;
  // The reported message, for the page of its reports in the admin tab
  target: ReportTarget;
}

export interface HelpGroupMessageAutoHidden {
  author: User;
  groupName: string;
  isReply: boolean;
  messageUrl: string;
  reasonLabels: string[];
}

/**
 * Escapes a user written text for Slack mrkdwn: `&`, `<` and `>` are the
 * control characters of links and mentions (`<!channel>`, `<@U…>`).
 */
export const escapeSlackText = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const formatSlackUser = (user: User | null | undefined) =>
  user
    ? escapeSlackText(`${user.firstName} ${user.lastName} (${user.email})`)
    : 'Compte supprimé';

/**
 * Slack ids of the referents of the given users, each once. A user without
 * referent, a referent without Slack email, or not found on Slack, is
 * ignored. Shared by every moderation alert.
 */
export const resolveReferentSlackUserIds = async (
  users: (User | null | undefined)[],
  getUserIdByEmail: (email: string) => Promise<string | null>
): Promise<string[]> => {
  const emails = [
    ...new Set(
      users.map((user) => user?.staffContact?.accountEmail).filter(Boolean)
    ),
  ];
  const ids = await Promise.all(emails.map((email) => getUserIdByEmail(email)));
  return [...new Set(ids.filter(Boolean))];
};

@Injectable()
export class SlackService implements OnModuleInit {
  private app: App;
  private logger = new Logger(SlackService.name);

  constructor() {
    this.app = new App({
      token: process.env.SLACK_BOT_TOKEN,
      signingSecret: process.env.SLACK_SIGNING_SECRET,
    });
  }

  onModuleInit() {
    this.warnOnMissingChannelConfig();
  }

  /**
   * In production (prod and preprod), warn when a channel env var is missing:
   * its notifications would silently go to the dev channel instead.
   */
  warnOnMissingChannelConfig(): void {
    if (process.env.NODE_ENV !== 'production') {
      return;
    }
    const missingEnvVars = Object.values(slackChannelEnvVars).filter(
      (envVar) => !process.env[envVar]
    );
    if (missingEnvVars.length > 0) {
      this.logger.warn(
        `Missing Slack channel configuration: ${missingEnvVars.join(
          ', '
        )} - notifications will be sent to the dev channels`
      );
    }
  }

  /**
   * Send a slack message
   * @param channel - The Channel to send the message
   * @param blocks - The message as blocks to send
   * @param message - The message as string to send
   */
  sendMessage = async (
    channel: string,
    blocks: (Block | KnownBlock)[],
    message?: string
  ): Promise<SlackMessageResponse> => {
    return await this.app.client.chat.postMessage({
      channel: channel,
      text: message,
      token: process.env.SLACK_BOT_TOKEN,
      blocks: blocks,
    });
  };

  /**
   * Posts a moderation alert and returns what is needed to rewrite it later,
   * or null when Slack did not say where the message landed.
   */
  postModerationAlert = async (
    blocks: (Block | KnownBlock)[],
    message: string
  ): Promise<SentSlackMessage | null> => {
    const response = await this.sendMessage(
      slackChannels.ENTOURAGE_PRO_MODERATION,
      blocks,
      message
    );
    const channel = response?.channel;
    if (!response?.ok || typeof channel !== 'string' || !response.ts) {
      return null;
    }
    return { channel, ts: response.ts, blocks };
  };

  /**
   * Once the reports of its target are handled, a moderation alert loses its
   * action buttons for the given status. « Voir la fiche » stays.
   */
  markModerationAlertHandled = async (
    message: SentSlackMessage,
    status: string
  ): Promise<void> => {
    const blocks = message.blocks.flatMap((block) => {
      if (block.type !== 'actions') {
        return [block];
      }
      const elements = (
        block as { elements: { action_id?: string }[] }
      ).elements.filter(({ action_id }) =>
        action_id?.startsWith(`${REPORT_TARGET_SLACK_ACTION_VALUE}-`)
      );
      const statusBlock = {
        type: 'context',
        elements: [{ type: 'mrkdwn', text: status }],
      } as KnownBlock;
      return elements.length > 0
        ? [statusBlock, { ...block, elements } as KnownBlock]
        : [statusBlock];
    });
    await this.app.client.chat.update({
      channel: message.channel,
      ts: message.ts,
      blocks,
      text: status,
      token: process.env.SLACK_BOT_TOKEN,
    });
  };

  sendReplyMessage = async (
    channel: string,
    thread_ts: string,
    blocks: (Block | KnownBlock)[],
    message?: string
  ): Promise<void> => {
    try {
      await this.app.client.chat.postMessage({
        channel: channel,
        text: message,
        token: process.env.SLACK_BOT_TOKEN,
        blocks: blocks,
        thread_ts: thread_ts,
      });
    } catch (error) {
      this.logger.error('SlackService - sendReplyMessage - error: ', error);
    }
  };

  /**
   * A profile was reported: reporter, reported person, motive, comment, the
   * referent of the reported person when identifiable and a link to the page
   * of the profile in the reports admin tab. Never any email.
   */
  sendMessageUserReported = async (
    userReporter: User,
    userReported: User,
    reasonLabel: string,
    comment: string | null
  ): Promise<SentSlackMessage | null> => {
    const [slackStaffContactUserId] = await this.getReferentSlackUserIds([
      userReported,
    ]);
    return this.postModerationAlert(
      await this.generateProfileReportedBlocks(
        userReporter,
        userReported,
        reasonLabel,
        comment,
        slackStaffContactUserId ?? null
      ),
      `Le profil de ${userReported.firstName} ${userReported.lastName} a été signalé`
    );
  };

  /**
   * Slack ids of the referents of the given users, each once.
   */
  private getReferentSlackUserIds(users: User[]): Promise<string[]> {
    return resolveReferentSlackUserIds(users, (email) =>
      this.getUserIdByEmail(email)
    );
  }

  /**
   * A help group message was reported: link, group, excerpt, motive,
   * comment, reporter and author, with the referents of the author and of
   * the reporter mentioned once each. Never any email.
   *
   * An AUTOMATIC report (no human reporter, the message stays visible) shows
   * "Détection automatique" instead of a reporter, and its decisions are
   * "Supprimer" / "Classer sans suite" instead of "Rétablir" / "Supprimer"
   * (nothing to restore, since the message was never hidden).
   */
  sendHelpGroupMessageReported = async ({
    author,
    comment,
    excerpt,
    groupName,
    isHidden = false,
    isReply,
    messageUrl,
    reasonLabel,
    reporter,
    origin = ReportOrigins.MEMBER,
    target,
  }: HelpGroupMessageReport): Promise<SentSlackMessage | null> => {
    const isAutomatic = origin === ReportOrigins.AUTOMATIC;
    const showVisibleActions = isAutomatic && !isHidden;
    const referentIds = await this.getReferentSlackUserIds(
      [author, reporter].filter(Boolean) as User[]
    );
    const blocks = this.generateSlackBlockMsg({
      title: isAutomatic
        ? '🚨 Expression interdite détectée dans un groupe d’entraide'
        : '🚨 Un message de groupe d’entraide a été signalé',
      context: [
        {
          title: isAutomatic ? 'Origine' : 'Signalé par',
          content: isAutomatic
            ? 'Détection automatique'
            : formatSlackUser(reporter),
        },
        { title: 'Auteur du message', content: formatSlackUser(author) },
        {
          title: '👮 Référents',
          content: referentIds.length
            ? referentIds.map((id) => `<@${id}>`).join(' ')
            : 'Aucun référent identifié',
        },
      ],
      msgParts: [
        { content: `*Groupe* : ${escapeSlackText(groupName)}` },
        {
          content: `*${isReply ? 'Réponse' : 'Discussion'}* : <${messageUrl}|Voir le message>`,
        },
        { content: `*Extrait* : ${escapeSlackText(excerpt)}` },
        { content: `*Motif* : ${reasonLabel}` },
        {
          content: `*Commentaire* : ${comment ? escapeSlackText(comment) : 'Aucun commentaire'}`,
        },
      ],
      actions: [
        ...(showVisibleActions
          ? getVisibleGroupMessageModerationSlackActions(
              target.targetType,
              target.targetId,
              messageUrl
            )
          : getGroupMessageModerationSlackActions(messageUrl)),
        getReportTargetSlackAction(target.targetType, target.targetId),
      ],
    });
    return this.postModerationAlert(
      blocks,
      isAutomatic
        ? `Expression interdite détectée dans le groupe ${escapeSlackText(groupName)}`
        : `Un message du groupe ${escapeSlackText(groupName)} a été signalé`
    );
  };

  /**
   * Priority alert: a help group message was hidden automatically after
   * reports, so that an admin restores it quickly in case of abuse.
   */
  sendHelpGroupMessageAutoHidden = async ({
    author,
    groupName,
    isReply,
    messageUrl,
    reasonLabels,
  }: HelpGroupMessageAutoHidden): Promise<SentSlackMessage | null> => {
    const [referentId] = await this.getReferentSlackUserIds([author]);
    const blocks = this.generateSlackBlockMsg({
      title: '‼️ PRIORITAIRE — Message masqué automatiquement',
      context: [
        { title: 'Auteur du message', content: formatSlackUser(author) },
        {
          title: '👮 Référent de l’auteur',
          content: referentId ? `<@${referentId}>` : 'Aucun référent identifié',
        },
      ],
      msgParts: [
        { content: `*Groupe* : ${escapeSlackText(groupName)}` },
        {
          content: `*${isReply ? 'Réponse' : 'Discussion'}* : <${messageUrl}|Voir le message>`,
        },
        { content: `*Motifs reçus* : ${reasonLabels.join(', ')}` },
        {
          content:
            'Le message n’est plus visible des membres. Un admin peut le rétablir ou le supprimer depuis le groupe.',
        },
      ],
      actions: getGroupMessageModerationSlackActions(messageUrl),
    });
    return this.postModerationAlert(
      blocks,
      `PRIORITAIRE : un message du groupe ${escapeSlackText(groupName)} a été masqué automatiquement`
    );
  };

  sendAdminNewRefererNotification = async (referer: User): Promise<void> => {
    const staffContactSlackEmail = referer.staffContact?.accountEmail;
    let slackStaffContactUserId = null;
    if (staffContactSlackEmail) {
      slackStaffContactUserId = await this.getUserIdByEmail(
        staffContactSlackEmail
      );
    }
    await this.sendMessage(
      slackChannels.ENTOURAGE_PRO_MODERATION,
      await this.generateRegisteredRefererBlocks(
        referer,
        slackStaffContactUserId
      ),
      `Nouveau prescripteur inscrit : ${referer.firstName} ${referer.lastName}`
    );
  };

  sendAdminNewReferingNotification = async (
    referredUser: User,
    referer: User
  ): Promise<void> => {
    const staffContactSlackEmail = referredUser.staffContact?.accountEmail;
    let slackStaffContactUserId = null;
    if (staffContactSlackEmail) {
      slackStaffContactUserId = await this.getUserIdByEmail(
        staffContactSlackEmail
      );
    }
    await this.sendMessage(
      slackChannels.ENTOURAGE_PRO_MODERATION,
      await this.generateReferedCandidateBlocks(
        referredUser,
        referer,
        slackStaffContactUserId
      ),
      `Un nouveau candidat a été orienté : ${referredUser.firstName} ${referredUser.lastName}`
    );
  };

  /**
   * Generate a the slack blocks for a message
   * @param param0 message configuration
   * @returns blocks for the message
   */
  generateSlackBlockMsg = ({
    title,
    context,
    msgParts,
    actions,
  }: SlackBlockConfig): (Block | KnownBlock)[] => {
    const blocksBuffer = [];

    // Title
    blocksBuffer.push(this.generateTitleBlock(title));

    // Divider
    blocksBuffer.push(this.generateDividerBlock());

    // Context with divider
    if (context && context.length) {
      blocksBuffer.push(this.generateContextBlock(context));
      blocksBuffer.push(this.generateDividerBlock());
    }

    // Message parts with divider
    if (msgParts.length) {
      blocksBuffer.push(this.generateMsgPartBlock(msgParts));
      blocksBuffer.push(this.generateDividerBlock());
    }

    // Actions with divider
    if (actions && actions.length) {
      blocksBuffer.push(this.generateActionsBlock(actions));
      blocksBuffer.push(this.generateDividerBlock());
    }
    return blocksBuffer;
  };

  /**
   * Generate a slack message for a profile reported
   * @param userReporter - The user who reported
   * @param userReported - The user who was reported
   * @param reasonLabel - The label of the motive of the report
   * @param comment - The optional comment of the report
   * @returns blocks for the message
   */
  generateProfileReportedBlocks = async (
    userReporter: User,
    userReported: User,
    reasonLabel: string,
    comment: string | null,
    slackStaffContactUserId: string | null
  ): Promise<(Block | KnownBlock)[]> => {
    return this.generateSlackBlockMsg({
      title: '🚨 Un profil a été signalé',
      context: [
        {
          title: 'Signalé par',
          content: `\n${userReporter.firstName} ${userReporter.lastName} <${userReporter.email}>`,
        },
        {
          title: 'Référent de la personne signalée',
          content: slackStaffContactUserId
            ? `<@${slackStaffContactUserId}>`
            : 'Aucun référent assigné',
        },
      ],
      msgParts: [
        {
          content: `Profil signalé : ${userReported.firstName} ${userReported.lastName} <${userReported.email}>`,
        },
        {
          content: `Raison du signalement : ${reasonLabel}`,
        },
        {
          content: `Commentaire : ${comment ? escapeSlackText(comment) : 'Aucun commentaire'}`,
        },
      ],
      actions: [
        getResolveSlackAction(ReportTargetTypes.USER_PROFILE, userReported.id),
        getReportTargetSlackAction(
          ReportTargetTypes.USER_PROFILE,
          userReported.id
        ),
      ],
    });
  };

  async generateRegisteredRefererBlocks(
    referer: User,
    slackStaffContactUserId: string | null
  ): Promise<(Block | KnownBlock)[]> {
    return this.generateSlackBlockMsg({
      title: "👋 Nouveau prescripteur d'association inscrit",
      context: [
        {
          title: 'Référent de la personne inscrite',
          content: slackStaffContactUserId
            ? `<@${slackStaffContactUserId}>`
            : 'Aucun référent assigné',
        },
      ],
      msgParts: [
        {
          content: `Nouveau prescripteur inscrit : ${referer.firstName} ${referer.lastName} <${referer.email}>`,
        },
        {
          content: `Ce prescripteur est rattaché à l'association : ${
            referer.organization?.name || 'Aucune'
          }`,
        },
      ],
    });
  }

  async generateReferedCandidateBlocks(
    referredUser: User,
    referer: User,
    slackStaffContactUserId: string | null
  ): Promise<(Block | KnownBlock)[]> {
    return this.generateSlackBlockMsg({
      title: '👋 Nouveau candidat orienté',
      context: [
        {
          title: 'Référent de la personne orientée',
          content: slackStaffContactUserId
            ? `<@${slackStaffContactUserId}>`
            : 'Aucun référent assigné',
        },
      ],
      msgParts: [
        {
          content: `Nouveau candidat orienté : ${referredUser.firstName} ${referredUser.lastName} <${referredUser.email}>`,
        },
        {
          content: `Ce candidat a été orienté par : ${referer.firstName} ${referer.lastName}`,
        },
      ],
    });
  }

  async generateTechNotificationBlocks(
    success: boolean,
    title: string,
    context: SlackMsgContext[],
    message?: string
  ): Promise<(Block | KnownBlock)[]> {
    return this.generateSlackBlockMsg({
      title: `${
        success ? ':steam_locomotive::railway_car::railway_car:' : ':warning:'
      } ${title} - env: ${process.env.HEROKU_APP_NAME}`,
      context: context,
      msgParts: [
        ...(message
          ? [
              {
                content: message,
              },
            ]
          : []),
      ],
    });
  }

  async sendTechnicalMonitoringMessage(
    success: boolean,
    title: string,
    context: SlackMsgContext[],
    details?: string,
    channel = slackChannels.TECH_PRO_MONITORING
  ) {
    // Send slack notification with summary of users that have not completed onboarding
    const slackMessage = await this.sendMessage(
      channel,
      await this.generateTechNotificationBlocks(success, title, context),
      title
    );

    if (slackMessage && details) {
      await this.sendReplyMessage(channel, slackMessage.ts, [], details);
    }
  }

  /**
   * Alerts a user's staffContact that they asked to be recontacted after rating a
   * conversation checkin poorly (see messaging-conversation-checkin capability).
   */
  sendCheckinContactRequestAlert = async (
    user: User,
    checkin: ConversationCheckin,
    otherParticipant: User | null
  ): Promise<void> => {
    const staffContactSlackEmail = user.staffContact?.accountEmail;
    const slackStaffContactUserId = staffContactSlackEmail
      ? await this.getUserIdByEmail(staffContactSlackEmail)
      : null;
    const otherParticipantDescription = otherParticipant
      ? `${otherParticipant.firstName} ${otherParticipant.lastName} <mailto:${otherParticipant.email}|${otherParticipant.email}> (${otherParticipant.role})`
      : 'interlocuteur inconnu';
    const slackMessage = await this.sendMessage(
      slackChannels.ENTOURAGE_PRO_MODERATION,
      this.generateSlackBlockMsg({
        title: '🙋 Une personne souhaite être recontactée après son bilan',
        context: [
          {
            title: 'Référent de la personne',
            content: slackStaffContactUserId
              ? `<@${slackStaffContactUserId}>`
              : 'Aucun référent assigné',
          },
        ],
        msgParts: [
          {
            content: `${user.firstName} ${user.lastName} <mailto:${user.email}|${user.email}> a noté sa relation d'accompagnement avec ${otherParticipantDescription} à ${checkin.rating}/5 dans son bilan de conversation, et a demandé à être recontacté·e.`,
          },
        ],
      }),
      `${user.firstName} ${user.lastName} souhaite être recontacté·e après son bilan avec ${otherParticipant ? `${otherParticipant.firstName} ${otherParticipant.lastName}` : 'un interlocuteur inconnu'}`
    );

    if (slackMessage?.ts) {
      await this.sendReplyMessage(
        slackChannels.ENTOURAGE_PRO_MODERATION,
        slackMessage.ts,
        [],
        this.formatCheckinDetails(checkin)
      );
    }
  };

  /**
   * Formats every answered field of a checkin into a plain-text block, for the Slack
   * thread reply attached to `sendCheckinContactRequestAlert`. Skips fields the user
   * never got to (e.g. a checkin can reach the low-rating final screen without a free
   * comment, or the employment-type sub-question when not applicable).
   */
  private formatCheckinDetails(checkin: ConversationCheckin): string {
    const lines: string[] = [
      `*Encore en lien ?* ${checkin.stillInTouch ? CHECKIN_STILL_IN_TOUCH_LABELS[checkin.stillInTouch] : '—'}`,
      `*Modes d'échange :* ${checkin.exchangeModes?.length ? checkin.exchangeModes.map((mode) => CHECKIN_EXCHANGE_MODE_LABELS[mode]).join(', ') : '—'}`,
      `*Fréquence des échanges :* ${checkin.exchangeFrequency ? CHECKIN_EXCHANGE_FREQUENCY_LABELS[checkin.exchangeFrequency] : '—'}`,
      `*Ce que ces échanges leur ont permis de :* ${
        checkin.perceivedBenefits?.length
          ? checkin.perceivedBenefits
              .map(
                (benefit) =>
                  CHECKIN_PERCEIVED_BENEFIT_LABELS[
                    benefit as CheckinPerceivedBenefit
                  ] ?? benefit
              )
              .join(', ')
          : '—'
      }`,
    ];
    if (checkin.employmentType) {
      lines.push(
        `*De quoi il s'agit :* ${CHECKIN_EMPLOYMENT_TYPE_LABELS[checkin.employmentType]}`
      );
    }
    lines.push(
      `*Soutien perçu :* ${checkin.perceivedSupport ? CHECKIN_PERCEIVED_SUPPORT_LABELS[checkin.perceivedSupport] : '—'}`,
      `*Note de la relation :* ${checkin.rating ?? '—'}/5`
    );
    if (checkin.comment) {
      lines.push(`*Commentaire libre :* ${checkin.comment}`);
    }
    return lines.join('\n');
  }

  /***************** */
  /* Private methods */
  /***************** */

  /**
   * Generate title block
   * @param title - The title
   * @returns The title block
   */
  private generateTitleBlock = (title: string) => {
    return {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*${title}*`,
      },
    };
  };

  /**
   * Generate divider block
   * @returns The divider block
   */
  private generateDividerBlock = () => {
    return {
      type: 'divider',
    };
  };

  /**
   * Generate context block
   * @param contexts The context configuration
   * @returns The context block
   */
  private generateContextBlock = (contexts: SlackMsgContext[]) => {
    // Append environment context before generate
    contexts.push({
      title: 'Environnement',
      content: process.env.HEROKU_APP_NAME,
    });

    return {
      type: 'context',
      elements: contexts.map((context) => {
        if (
          context.hasOwnProperty('imageUrl') &&
          context.hasOwnProperty('altText')
        ) {
          const c = context as SlackMsgContextImage;
          return {
            type: 'image',
            image_url: c.imageUrl,
            alt_text: c.altText,
          };
        } else {
          const c = context as SlackMsgContextMrkdwn;
          return {
            type: 'mrkdwn',
            text: `${c.title}: ${c.content}`,
          };
        }
      }),
    } as Block;
  };

  /**
   * Generate message part block
   * @param msgParts message parts configuration
   * @returns The message part block
   */
  private generateMsgPartBlock = (msgParts: SlackMsgPart[]) => {
    return {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: msgParts.map((p) => p.content).join('\n'),
      },
    };
  };

  /**
   * Generate actions block
   * @param actions action configuration
   * @returns The actions block
   */
  private generateActionsBlock = (actions: SlackMsgAction[]) => {
    return {
      type: 'actions',
      elements: actions.map((action, idx) => ({
        type: 'button',
        // Identifies the button when the message is rewritten; unique in the
        // message, as Slack requires
        action_id: `${action.value}-${idx}`,
        text: {
          type: 'plain_text',
          text: action.label,
          emoji: true,
        },
        value: `action-${idx}}`,
        url: action.url,
        ...(action.style ? { style: action.style } : {}),
      })),
    };
  };

  /**
   * Récupère l'ID utilisateur Slack à partir de son email
   * @param email - L'adresse email de l'utilisateur
   * @returns L'ID utilisateur Slack ou null si non trouvé
   */
  async getUserIdByEmail(email: string): Promise<string | null> {
    try {
      const response = await this.app.client.users.lookupByEmail({
        email,
        token: process.env.SLACK_BOT_TOKEN,
      });

      if (response.ok && response.user && response.user.id) {
        return response.user.id;
      } else {
        this.logger.error(
          'SlackService - getUserIdByEmail - user not found:',
          email
        );
        return null;
      }
    } catch (error) {
      this.logger.error('SlackService - getUserIdByEmail - error:', error);
      return null;
    }
  }
}
