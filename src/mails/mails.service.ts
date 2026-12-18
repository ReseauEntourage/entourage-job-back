import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import _ from 'lodash';
import moment from 'moment-timezone';
import { CompanyInvitation } from 'src/companies/models/company-invitation.model';
import { HeardAboutFilters } from 'src/contacts/contacts.types';
import { ContactUsFormDto } from 'src/contacts/dto';
import { Event, EventMode } from 'src/events/event.types';
import { MailjetTemplates } from 'src/external-services/mailjet/mailjet.types';
import {
  HelpGroupNotificationEmail,
  HelpGroupNotificationEmailKinds,
  HelpGroupsDailyDigestEmail,
} from 'src/help-groups/help-groups.types';
import { Conversation, Message } from 'src/messaging/models';
import { QueuesService } from 'src/queues/producers/queues.service';
import { Jobs } from 'src/queues/queues.types';
import { RecommendationDto } from 'src/user-profile-recommendations/dto/recommendations.dto';
import { MatchingReason } from 'src/user-profile-recommendations/user-profile-recommendation.types';
import { PublicProfileDto } from 'src/user-profiles/dto/public-profile.dto';
import { User } from 'src/users/models';
import { UserRole, UserRoles } from 'src/users/users.types';
import { getZoneDisplayLabel } from 'src/utils/constants/zones';
import { findConstantFromValue } from 'src/utils/misc/findConstantFromValue';
import { InternalStaffContact, ZoneName } from 'src/utils/types/zones.types';

@Injectable()
export class MailsService {
  private readonly logger = new Logger(MailsService.name);
  constructor(private queuesService: QueuesService) {}

  async sendPasswordResetLinkMail(user: User, token: string) {
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      replyTo: user.staffContact?.email,
      templateId: MailjetTemplates.PASSWORD_RESET,
      variables: {
        id: user.id,
        firstName: user.firstName,
        role: getRoleString(user),
        zone: getZoneDisplayLabel(user.zone),
        staffContact: user.staffContact,
        token,
      },
    });
  }

  async sendNewAccountMail(user: User, token: string) {
    const staffContactEmail = user.staffContact?.email;
    this.logger.log(
      `Sending new account mail to user with email ${user.email}`
    );

    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      replyTo: staffContactEmail,
      templateId: MailjetTemplates.ACCOUNT_CREATED,
      variables: {
        id: user.id,
        firstName: user.firstName,
        role: getRoleString(user),
        zone: getZoneDisplayLabel(user.zone),
        staffContact: user.staffContact,
        token,
      },
    });
  }

  async sendWelcomeMail(user: User) {
    // Send welcome message for company admins
    if (user.role === UserRoles.COACH && user.company?.companyUser?.isAdmin) {
      this.logger.log(
        `Sending welcome mail to company admin with email ${user.email}`
      );
      return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
        toEmail: user.email,
        userId: user.id,
        replyTo: user.staffContact?.email,
        templateId: MailjetTemplates.WELCOME_COACH_COMPANY_ADMIN,
        variables: {
          firstName: user.firstName,
          siteLinkAlertRecruit: `${process.env.FRONT_URL}/backoffice/dashboard`,
          siteLinkInvit: `${process.env.FRONT_URL}/backoffice/companies/${user.company.id}/collaborators`,
          companyGoal: user.company.goal || '',
          companyName: user.company.name,
          zone: getZoneDisplayLabel(user.zone),
          staffContact: user.staffContact,
        },
      });
    }

    // Send welcome message for referers
    if (user.role === UserRoles.REFERER) {
      this.logger.log(
        `Sending welcome mail to referer with email ${user.email}`
      );
      return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
        toEmail: user.email,
        userId: user.id,
        replyTo: user.staffContact?.email,
        templateId: MailjetTemplates.WELCOME_REFERER,
        variables: {
          id: user.id,
          firstName: user.firstName,
          role: user.role,
          zone: getZoneDisplayLabel(user.zone),
          staffContact: user.staffContact,
        },
      });
    }

    // Send welcome message for candidates and coaches
    if (user.role === UserRoles.CANDIDATE || user.role === UserRoles.COACH) {
      this.logger.log(
        `Sending welcome mail to user with email ${user.email} and role ${user.role}`
      );
      return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
        toEmail: user.email,
        userId: user.id,
        replyTo: user.staffContact?.email,
        templateId: MailjetTemplates.WELCOME_CANDIDATE_COACH,
        variables: {
          ctaUrl: `${process.env.FRONT_URL}/backoffice/dashboard`,
          id: user.id,
          firstName: user.firstName,
          role: user.role,
          zone: getZoneDisplayLabel(user.zone),
          staffContact: user.staffContact,
        },
      });
    }
  }

  async sendVerificationMail(
    user: User,
    token: string,
    otpCode: string = 'no_otp'
  ) {
    this.logger.log(
      `Sending verification mail to user with email ${user.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      replyTo: user.staffContact?.email,
      templateId: MailjetTemplates.USER_EMAIL_VERIFICATION,
      variables: {
        firstName: user.firstName,
        toEmail: user.email,
        userId: user.id,
        token,
        zone: getZoneDisplayLabel(user.zone),
        staffContact: user.staffContact,
        otpCode,
      },
    });
  }

  async sendOnboardingBAOMail(user: User) {
    this.logger.log(
      `Sending onboarding BAO mail to user with email ${user.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      templateId: MailjetTemplates.ONBOARDING_J1_BAO,
      variables: {
        firstName: user.firstName,
        role: getRoleString(user),
        zone: getZoneDisplayLabel(user.zone),
        staffContact: user.staffContact,
      },
    });
  }

  async sendOnboardingContactAdviceMail(user: User) {
    this.logger.log(
      `Sending onboarding contact advice mail to user with email ${user.email}`
    );
    const roleString = getRoleString(user);
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      templateId: MailjetTemplates.ONBOARDING_J4_CONTACT_ADVICE,
      variables: {
        subject:
          roleString === 'Candidat'
            ? 'Et si vous demandiez un coup de main ? ✋'
            : '10 façons de devenir un super coach 💡',
        firstName: user.firstName,
        role: roleString,
        zone: getZoneDisplayLabel(user.zone),
        toolboxUrl:
          roleString === 'Candidat'
            ? process.env.TOOLBOX_CANDIDATE_URL
            : process.env.TOOLBOX_COACH_URL,
        staffContact: user.staffContact,
      },
    });
  }

  async sendContactUsMail(contactUsFormDto: ContactUsFormDto) {
    this.logger.log(`Sending contact us mail from ${contactUsFormDto.email}`);
    await this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: process.env.MAILJET_CONTACT_EMAIL,
      templateId: MailjetTemplates.CONTACT_FORM,
      variables: {
        ..._.omitBy(
          {
            ...contactUsFormDto,
            heardAbout: contactUsFormDto.heardAbout
              ? findConstantFromValue(
                  contactUsFormDto.heardAbout,
                  HeardAboutFilters
                ).label
              : null,
          },
          _.isNil
        ),
      },
    });
  }

  /**
   * `autologinTokensByAddresseeId` is generated by the caller (`AuthService`
   * being a dependency of `MailsModule` would introduce a module cycle) and
   * embedded in each addressee's `conversationUrl`, letting them access the
   * conversation directly from the email without going through `/login`.
   */
  async sendNewMessageNotifMail(
    message: Message,
    addressees: User[],
    autologinTokensByAddresseeId: Record<string, string>
  ) {
    this.logger.log(
      `Sending new message notification mail to addressees: ${addressees
        .map((a) => a.email)
        .join(', ')}`
    );

    await Promise.all(
      addressees.map((addressee) => {
        const autologinToken = autologinTokensByAddresseeId[addressee.id];
        const conversationUrl = `${process.env.FRONT_URL}/backoffice/messaging?userId=${message.authorId}&autologinToken=${encodeURIComponent(autologinToken)}`;

        return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
          toEmail: addressee.email,
          userId: addressee.id,
          metadata: { authorId: message.authorId },
          templateId: MailjetTemplates.MESSAGING_MESSAGE,
          variables: {
            // Sender
            senderId: message.authorId,
            senderFirstName: message.author.firstName,
            senderLastName: message.author.lastName,
            senderRole: message.author.role,

            // Addressee
            addresseeFirstName: addressee.firstName,
            addresseeLastName: addressee.lastName,
            addresseeRole: addressee.role,
            addresseeId: addressee.id,

            // Message
            message: message.content,
            conversationUrl,

            // General
            zone: getZoneDisplayLabel(addressee.zone),
            role: addressee.role,
            staffContact: addressee.staffContact,
          },
        });
      })
    );
  }

  /**
   * `autologinToken` is generated by the caller for the same module-cycle reason as
   * `sendNewMessageNotifMail` above.
   */
  async sendCheckinInvitationMail(
    addressee: User,
    otherParticipant: User,
    conversationId: string,
    autologinToken: string
  ) {
    this.logger.log(
      `Sending checkin invitation mail to addressee with email ${addressee.email}`
    );
    const checkinUrl = `${process.env.FRONT_URL}/backoffice/checkin/${conversationId}?autologinToken=${encodeURIComponent(autologinToken)}`;

    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: addressee.email,
      userId: addressee.id,
      replyTo: addressee.staffContact?.email,
      templateId: MailjetTemplates.MAILER_CONVERSATION_CHECKIN_INVITATION,
      variables: {
        firstName: addressee.firstName,
        otherParticipantFirstName: otherParticipant.firstName,
        otherParticipantRole: otherParticipant.role,
        checkinUrl,
        zone: getZoneDisplayLabel(addressee.zone),
        role: getRoleString(addressee),
        staffContact: addressee.staffContact,
      },
    });
  }

  /**
   * `autologinToken` is generated by the caller for the same module-cycle reason as
   * `sendNewMessageNotifMail` above.
   */
  async sendCheckinRelanceMail(
    addressee: User,
    otherParticipant: User,
    conversationId: string,
    autologinToken: string
  ) {
    this.logger.log(
      `Sending checkin relance mail to addressee with email ${addressee.email}`
    );
    const checkinUrl = `${process.env.FRONT_URL}/backoffice/checkin/${conversationId}?autologinToken=${encodeURIComponent(autologinToken)}`;

    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: addressee.email,
      userId: addressee.id,
      replyTo: addressee.staffContact?.email,
      templateId: MailjetTemplates.MAILER_CONVERSATION_CHECKIN_RELANCE,
      variables: {
        firstName: addressee.firstName,
        otherParticipantFirstName: otherParticipant.firstName,
        otherParticipantRole: otherParticipant.role,
        checkinUrl,
        zone: getZoneDisplayLabel(addressee.zone),
        role: getRoleString(addressee),
        staffContact: addressee.staffContact,
      },
    });
  }

  /**
   * Immediate email of a help group reply or reaction. The links carry an
   * autologin token generated by the caller, for the same module-cycle
   * reason as `sendNewMessageNotifMail` above.
   */
  async sendHelpGroupNotification(
    addressee: User,
    email: HelpGroupNotificationEmail
  ) {
    const actor = email.actorFirstName;
    const { subject, reason } = {
      [HelpGroupNotificationEmailKinds.REPLY_TO_AUTHOR]: {
        subject: `${actor} vous a répondu dans « ${email.groupName} »`,
        reason: `Vous recevez cet email parce que quelqu'un a répondu à votre discussion dans le groupe « ${email.groupName} ».`,
      },
      [HelpGroupNotificationEmailKinds.REPLY_TO_PARTICIPANT]: {
        subject: `${actor} a répondu dans une discussion où vous avez participé`,
        reason: `Vous recevez cet email parce que vous avez participé à cette discussion du groupe « ${email.groupName} ».`,
      },
      [HelpGroupNotificationEmailKinds.REACTION]: {
        subject: `${actor} a réagi à votre message`,
        reason: `Vous recevez cet email parce que quelqu'un a réagi à votre message dans le groupe « ${email.groupName} ».`,
      },
    }[email.kind];

    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: addressee.email,
      userId: addressee.id,
      subject,
      templateId: MailjetTemplates.HELP_GROUP_NOTIFICATION,
      variables: {
        firstName: addressee.firstName,
        subject,
        kind: email.kind,
        // The template tests it against "" for the replies
        reactionTarget: email.reactionTarget ?? '',
        actorFirstName: actor,
        discussionAuthorFirstName: email.discussionAuthorFirstName,
        // Mailjet rejects a variable set to null (400): empty string instead
        discussionTitle: email.discussionTitle ?? '',
        groupName: email.groupName,
        excerpt: email.excerpt ?? '',
        discussionUrl: email.discussionUrl,
        reason,
        settingsUrl: email.settingsUrl,
        zone: getZoneDisplayLabel(addressee.zone),
        role: getRoleString(addressee),
        staffContact: addressee.staffContact,
      },
    });
  }

  /**
   * Daily email of the new discussions of the help groups. Links and subject
   * are built by the caller, as for `sendHelpGroupNotification`.
   */
  async sendHelpGroupsDailyDigest(
    addressee: User,
    digest: HelpGroupsDailyDigestEmail
  ) {
    const { subject } = digest;
    // Mailjet rejects a variable set to null (400): a null value is left out
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: addressee.email,
      userId: addressee.id,
      subject,
      templateId: MailjetTemplates.HELP_GROUPS_DAILY_DISCUSSIONS,
      variables: {
        firstName: addressee.firstName,
        subject,
        groups: digest.groups.map((group) => ({
          ...group,
          discussions: group.discussions.map((discussion) =>
            _.omitBy(discussion, _.isNull)
          ),
        })),
        ...(digest.groupsUrl ? { groupsUrl: digest.groupsUrl } : {}),
        reason:
          'Vous recevez cet email parce que vous êtes membre de ces groupes d’entraide.',
        zone: getZoneDisplayLabel(addressee.zone),
        role: getRoleString(addressee),
        staffContact: addressee.staffContact,
      },
    });
  }

  /**
   * `ctaUrl` is built by the caller from a verification token and an autologin
   * token, for the same module-cycle reason as `sendNewMessageNotifMail` above.
   */
  async sendUnverifiedAccountRelaunchMail(
    addressee: User,
    ctaUrl: string,
    nbRecommendation: number
  ) {
    this.logger.log(
      `Sending unverified account relaunch mail to addressee with email ${addressee.email}`
    );

    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: addressee.email,
      userId: addressee.id,
      replyTo: addressee.staffContact?.email,
      templateId: MailjetTemplates.UNVERIFIED_ACCOUNT_RELAUNCH,
      variables: {
        firstName: addressee.firstName,
        nbRecommendation,
        ctaUrl,
        staffContact: addressee.staffContact,
        role: getRoleString(addressee),
      },
    });
  }

  /**
   * `autologinToken` is generated by the caller for the same module-cycle reason as
   * `sendNewMessageNotifMail` above. Unlike `sendCheckinInvitationMail`/
   * `sendCheckinRelanceMail`, this is triggered synchronously from the note-sending
   * flow rather than a daily cron, so `conversationUrl` points at the conversation
   * itself (like `sendNewMessageNotifMail`), not the checkin screen.
   */
  async sendCheckinNoteMail(
    addressee: User,
    otherParticipant: User,
    message: string,
    autologinToken: string
  ) {
    this.logger.log(
      `Sending checkin note mail to addressee with email ${addressee.email}`
    );
    const conversationUrl = `${process.env.FRONT_URL}/backoffice/messaging?userId=${otherParticipant.id}&autologinToken=${encodeURIComponent(autologinToken)}`;

    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: addressee.email,
      userId: addressee.id,
      replyTo: addressee.staffContact?.email,
      templateId: MailjetTemplates.MAILER_CONVERSATION_CHECKIN_NOTE,
      variables: {
        firstName: addressee.firstName,
        staffContact: addressee.staffContact,
        conversationUrl,
        message,
        otherParticipantFirstName: otherParticipant.firstName,
      },
    });
  }

  async sendReferedCandidateFinalizeAccountMail(
    referer: User,
    candidate: User,
    token: string
  ) {
    this.logger.log(
      `Sending refered candidate finalize account mail to candidate with email ${candidate.email}`
    );
    await this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: candidate.email,
      userId: candidate.id,
      templateId: MailjetTemplates.REFERED_CANDIDATE_FINALIZE_ACCOUNT,
      variables: {
        id: candidate.id,
        candidateFirstName: candidate.firstName,
        refererFirstName: referer.firstName,
        refererLastName: referer.lastName,
        organizationName: referer.organization.name,
        finalizeAccountUrl: `${process.env.FRONT_URL}/finaliser-compte?token=${token}`,
        zone: getZoneDisplayLabel(candidate.zone),
        staffContact: candidate.staffContact,
      },
    });
  }

  async sendRefererCandidateHasVerifiedAccountMail(candidate: User) {
    this.logger.log(
      `Sending referer candidate has verified account mail to referer with email ${candidate.referer?.email}`
    );
    if (candidate.referer === null) {
      throw new NotFoundException();
    }

    const staffContactEmail = candidate.referer.staffContact?.email;
    await this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: {
        to: candidate.referer.email,
        bcc: staffContactEmail,
      },
      userId: candidate.referer.id,
      metadata: { candidateId: candidate.id },
      replyTo: staffContactEmail,
      templateId: MailjetTemplates.REFERER_CANDIDATE_HAS_FINALIZED_ACCOUNT,
      variables: {
        candidateFirstName: candidate.firstName,
        candidateLastName: candidate.lastName,
        refererFirstName: candidate.referer.firstName,
        zone: getZoneDisplayLabel(candidate.zone),
        staffContact: candidate.referer.staffContact,
        loginUrl: `${process.env.FRONT_URL}/login`,
      },
    });
  }

  async sendAdminNewRefererNotificationMail(referer: User) {
    const staffContactMainEmail = referer.staffContact?.email;
    if (!staffContactMainEmail) {
      this.logger.warn(
        `No staff contact for referer ${referer.id}: admin new referer notification mail not sent`
      );
      return;
    }
    this.logger.log(
      `Sending admin new referer notification mail to staff contact with email ${staffContactMainEmail}`
    );
    await this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: staffContactMainEmail,
      templateId: MailjetTemplates.ADMIN_NEW_REFERER_NOTIFICATION,
      variables: {
        refererFirstName: referer.firstName,
        refererLastName: referer.lastName,
        refererProfileUrl: `${process.env.FRONT_URL}/backoffice/admin/membres/${referer.id}`,
      },
    });
  }

  async sendUserDeletionEmail(user: User) {
    this.logger.log(
      `Sending user deletion mail to user with email ${user.email}`
    );
    await this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      templateId: MailjetTemplates.USER_ACCOUNT_DELETED,
      variables: { role: getRoleString(user) },
    });
  }

  async sendCompanyInvitation({
    sender,
    email,
    invitationWithCompany,
  }: {
    email: string;
    invitationWithCompany: CompanyInvitation;
    sender: User;
  }) {
    this.logger.log(
      `Sending company invitation mail to ${email} from sender with email ${sender.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: email,
      templateId: MailjetTemplates.COMPANY_COLLABORATORS_INVITATION,
      variables: {
        companyName: invitationWithCompany.company.name,
        senderFirstName: sender.firstName,
        senderLastName: sender.lastName,
        registerUrl: `${
          process.env.FRONT_URL
        }/inscription?companyName=${encodeURIComponent(
          invitationWithCompany.company.name
        )}&flow=coach&invitationId=${invitationWithCompany.id}`,
        zone: getZoneDisplayLabel(sender.zone), // We don't have zone of the collaborators, so we use the sender's zone by default
        staffContact: sender.staffContact,
      },
    });
  }

  async sendEmailCollaboratorInvitationUsed(
    companyAdmins: User[],
    createdUser: User
  ) {
    this.logger.log(
      `Sending collaborator invitation used mail to company admins with emails ${companyAdmins
        .map((admin) => admin.email)
        .join(', ')}`
    );
    const promises = companyAdmins.map((admin) => {
      return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
        toEmail: admin.email,
        userId: admin.id,
        templateId: MailjetTemplates.COMPANY_INVITATION_USED,
        variables: {
          createdUserFirstName: createdUser.firstName,
          createdUserLastName: createdUser.lastName,
          adminFirstName: admin.firstName,
          loginUrl: `${process.env.FRONT_URL}/login`,
          zone: getZoneDisplayLabel(admin.zone),
          staffContact: admin.staffContact,
        },
      });
    });
    return Promise.all(promises);
  }

  async sendAllElearningUnitsCompletedMail(user: User) {
    this.logger.log(
      `Sending all elearning units completed mail for user with id ${user.id}`
    );
    await this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      templateId: MailjetTemplates.ELEARNING_ALL_UNITS_COMPLETED,
      variables: {
        firstName: user.firstName,
        role: getRoleString(user),
        zone: getZoneDisplayLabel(user.zone),
        staffContact: user.staffContact,
      },
    });
    this.logger.log(
      `Sent all elearning units completed mail for user with id ${user.id}`
    );
  }

  async sendElearningCompletionReminderMail(user: User, mirrorRole: UserRole) {
    this.logger.log(
      `Sending elearning completion reminder mail for user with id ${user.id}`
    );
    await this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      templateId: MailjetTemplates.ELEARNING_COMPLETION_REMINDER,
      variables: {
        staffContact: user.staffContact,
        role: getRoleString(user),
        firstName: user.firstName,
        oppositeRole: getRoleStringFromRole(mirrorRole).toLowerCase(),
      },
    });
    this.logger.log(
      `Sent elearning completion reminder mail for user with id ${user.id}`
    );
  }

  /**
   * Sends the one-shot reminder to users who have not completed their
   * onboarding. When at least `ONBOARDING_REMINDER_PROFILES_COUNT` compatible
   * profiles are available, the mail shows the real number of compatible
   * profiles and that many of them; otherwise it is sent without any profile.
   * The subject is defined by the Mailjet template (from `nbReco`, `role` and
   * `nbCompatible`), so none is passed in the job: it would override the template's.
   * @returns Whether the version with profiles was sent
   */
  async sendReminderToCompleteOnboarding(
    user: User,
    compatibleProfiles: { count: number; profiles: PublicProfileDto[] }
  ): Promise<{ withProfiles: boolean }> {
    this.logger.log(
      `Sending reminder to complete onboarding mail to user with email ${user.email}`
    );

    const { count, profiles } = compatibleProfiles;
    const shownProfiles = profiles.slice(0, ONBOARDING_REMINDER_PROFILES_COUNT);
    const withProfiles =
      count >= ONBOARDING_REMINDER_PROFILES_COUNT &&
      shownProfiles.length === ONBOARDING_REMINDER_PROFILES_COUNT;
    const formattedProfiles = withProfiles
      ? shownProfiles.map(formatPublicProfileForMail)
      : [];

    await this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      templateId: MailjetTemplates.ONBOARDING_REMINDER_WITH_PROFILES,
      variables: {
        firstName: user.firstName,
        ctaUrl: `${process.env.FRONT_URL}/backoffice/dashboard`,
        role: getRoleString(user),
        staffContact: user.staffContact,
        nbCompatible: count,
        nbOthers: Math.max(count - ONBOARDING_REMINDER_PROFILES_COUNT, 0),
        nbReco: formattedProfiles.length,
        reco1: formattedProfiles[0] || null,
        reco2: formattedProfiles[1] || null,
        reco3: formattedProfiles[2] || null,
      },
    });

    return { withProfiles };
  }

  async sendOnboardingCompletedMail(
    user: User,
    recommendations: RecommendationDto[]
  ) {
    this.logger.log(
      `Sending onboarding completed mail to user with email ${user.email}`
    );
    const formattedRecommendedProfiles =
      await this.formatRecommendedProfilesFromPublicProfiles(
        user,
        recommendations
      );
    await this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      templateId: MailjetTemplates.ONBOARDING_COMPLETED,
      variables: {
        firstName: user.firstName,
        role: getRoleString(user),
        zone: getZoneDisplayLabel(user.zone),
        staffContact: user.staffContact,
        reco1: formattedRecommendedProfiles[0] || null,
        reco2: formattedRecommendedProfiles[1] || null,
        reco3: formattedRecommendedProfiles[2] || null,
        nbReco: formattedRecommendedProfiles.length,
      },
    });
  }

  /**
   * Invites a user who has finished their onboarding to join a welcome session.
   * With no session to offer, the mail is still sent, with a waiting message
   * and no registration call to action (`hasSessions` is false).
   */
  async sendWelcomeSessionInvitation(user: User, sessions: Event[]) {
    this.logger.log(
      `Sending welcome session invitation mail to user with email ${user.email}`
    );
    const eventsUrl = `${process.env.FRONT_URL}/backoffice/events`;
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      replyTo: user.staffContact?.email,
      templateId: MailjetTemplates.WELCOME_SESSION_INVITATION,
      variables: {
        firstName: user.firstName,
        role: getRoleString(user),
        staffContact: user.staffContact,
        eventsUrl,
        hasSessions: sessions.length > 0,
        sessions: sessions.map((session) => {
          const start = moment.tz(session.startDate, 'Europe/Paris');
          return {
            date: start.locale('fr').format('dddd D MMMM'),
            time: start.format('HH[h]mm'),
            mode: session.mode === EventMode.ONLINE ? 'Visio' : 'Présentiel',
            url: `${eventsUrl}/${session.salesForceId}`,
          };
        }),
      },
    });
  }

  async sendReminderToCompleteProfile(user: User) {
    this.logger.log(
      `Sending reminder to complete profile mail to user with email ${user.email}`
    );
    await this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      templateId: MailjetTemplates.NOT_COMPLETED_PROFILE_REMINDER,
      variables: {
        firstName: user.firstName,
        role: getRoleString(user),
        zone: getZoneDisplayLabel(user.zone),
        staffContact: user.staffContact,
      },
    });
  }

  async sendMailForNoResponseToFirstMessage(
    user: User,
    addresseesFirstNames: string,
    recommendations: RecommendationDto[]
  ) {
    this.logger.log(
      `Sending mail for no response to first message to user with email ${user.email}`
    );

    const formattedRecommendedProfiles =
      await this.formatRecommendedProfilesFromPublicProfiles(
        user,
        recommendations
      );

    await this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      templateId: MailjetTemplates.NO_RESPONSE_TO_FIRST_MESSAGE,
      variables: {
        firstName: user.firstName,
        role: getRoleStringFromRole(user.role),
        zone: getZoneDisplayLabel(user.zone),
        staffContact: user.staffContact,
        reco1: formattedRecommendedProfiles[0] || null,
        reco2: formattedRecommendedProfiles[1] || null,
        reco3: formattedRecommendedProfiles[2] || null,
        nbReco: formattedRecommendedProfiles.length,
        addresseesFirstNames,
      },
    });
  }

  async sendRecommendationsMail(
    user: User,
    recommendations: RecommendationDto[]
  ) {
    this.logger.log(
      `Sending recommendations mail to user with email ${user.email}`
    );

    const formattedRecommendedProfiles =
      await this.formatRecommendedProfilesFromPublicProfiles(
        user,
        recommendations
      );

    await this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      subject:
        user.role === UserRoles.CANDIDATE
          ? "Besoin d'un coup de pouce ? Voici 3 coachs prêts à vous aider"
          : 'Ces candidats ont besoin de votre coup de pouce pour avancer',
      templateId: MailjetTemplates.MAILER_USER_RECOMMENDATIONS,
      variables: {
        role: user.role,
        zone: getZoneDisplayLabel(user.zone),
        firstName: user.firstName || '',
        lastName: user.lastName || '',
        reco1: formattedRecommendedProfiles[0] || null,
        reco2: formattedRecommendedProfiles[1] || null,
        reco3: formattedRecommendedProfiles[2] || null,
        nbReco: formattedRecommendedProfiles.length,
        staffContact: user.staffContact,
      },
    });
  }

  async sendAutoSetUnavailableMail(user: User) {
    this.logger.log(
      `Sending auto set unavailable mail to user with email ${user.email}`
    );
    await this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      templateId: MailjetTemplates.AUTO_SET_UNAVAILABLE,
      variables: {
        firstName: user.firstName,
        ctaUrl: `${process.env.FRONT_URL}/backoffice/parametres?reactivate=true`,
        role: getRoleString(user),
        zone: getZoneDisplayLabel(user.zone),
        staffContact: user.staffContact,
      },
    });
  }

  /**
   * Mailjet template 8156335 variable naming (fixed external contract, per
   * the template copy): `sender*` = the actual mail recipient — the author
   * of the single message that never got a reply, greeted "Bonjour
   * {{senderFirstName}}" — `addressee*` = the user who became unavailable,
   * referred to as "vous avez écrit à {{addresseeFirstName}}".
   */
  async sendUnavailableSenderNotificationMail(
    unavailableUser: User,
    messageAuthor: User
  ) {
    this.logger.log(
      `Sending unavailable sender notification mail to message author with email ${messageAuthor.email}`
    );
    await this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: messageAuthor.email,
      userId: messageAuthor.id,
      templateId: MailjetTemplates.MAILER_UNAVAILABLE_SENDER_NOTIFICATION,
      variables: {
        // Sender (the recipient of this mail — the message author)
        senderFirstName: messageAuthor.firstName,
        senderRole: getRoleString(messageAuthor),

        // Addressee (the user who became unavailable)
        addresseeFirstName: unavailableUser.firstName,
        addresseeRole: getRoleString(unavailableUser),

        // General
        zone: getZoneDisplayLabel(messageAuthor.zone),
        role: messageAuthor.role,
        staffContact: messageAuthor.staffContact,
        siteLink: process.env.FRONT_URL,
      },
    });
  }

  async sendLinkedInShareProfileMail(coach: User, candidate: User) {
    this.logger.log(
      `Sending LinkedIn share profile mail to coach ${coach.email} for candidate ${candidate.id}`
    );
    return await this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: coach.email,
      userId: coach.id,
      replyTo: coach.staffContact?.email,
      templateId: MailjetTemplates.MAILER_LINKEDIN_SHARE_PROFILE,
      variables: {
        firstName: coach.firstName,
        interlocutorFirstName: candidate.firstName,
        ctaUrl: `${process.env.FRONT_URL}/backoffice/profile/${candidate.id}?openLinkedInSharer=true`,
        staffContact: coach.staffContact,
      },
    });
  }

  async sendFollowUpMailForMutuallyRepliedConversation(
    user: User,
    conversation: Conversation
  ) {
    this.logger.log(
      `Sending follow-up mail for mutually replied conversation to user with email ${user.email} for conversation with id ${conversation.id}`
    );
    return await this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      replyTo: user.staffContact?.email,
      templateId: MailjetTemplates.FOLLOW_UP_MUTUALLY_REPLIED_CONVERSATION,
      variables: {
        firstName: user.firstName,
        lastName: user.lastName,
        participantsFirstNames: conversation.participants
          .filter((p) => p.id !== user.id)
          .map((p) => p.firstName)
          .join(', '),
        role: getRoleStringFromRole(user.role),
        zone: getZoneDisplayLabel(user.zone),
        staffContact: user.staffContact,
      },
    });
  }

  private async formatRecommendedProfilesFromPublicProfiles(
    user: User,
    recommendationsDto: RecommendationDto[]
  ) {
    const formatReason = (user: User, reason: MatchingReason): string => {
      if (user.role === UserRoles.CANDIDATE) {
        switch (reason) {
          case MatchingReason.PROFILE:
            return 'Son profil correspond à ce que vous recherchez';
          case MatchingReason.NEEDS:
            return 'Ses besoins correspondent aux vôtres';
          case MatchingReason.ACTIVITY:
            return 'Très actif en ce moment';
          case MatchingReason.LOCATION_COMPATIBILITY:
            return 'Dans votre zone géographique';
          default:
            return '';
        }
      } else {
        switch (reason) {
          case MatchingReason.PROFILE:
            return 'Son profil correspond à ce que vous proposez';
          case MatchingReason.NEEDS:
            return 'Ses besoins correspondent à ce que vous proposez';
          case MatchingReason.ACTIVITY:
            return 'Très actif en ce moment';
          case MatchingReason.LOCATION_COMPATIBILITY:
            return 'Dans votre zone géographique';
          default:
            return '';
        }
      }
    };

    return (recommendationsDto || []).map((recommendation) => ({
      ...formatPublicProfileForMail(recommendation.publicProfile),
      reason: formatReason(user, recommendation.reason),
    }));
  }

  async sendSuperEngagedAchievementMail(
    user: {
      email: string;
      firstName: string;
      id: string;
      staffContact: InternalStaffContact;
      zone: ZoneName | null;
    },
    stats: { conversationCount: number; responseRate: number },
    nextEvaluationDate: Date,
    achievementId: string
  ) {
    this.logger.log(
      `Sending super engaged achievement mail to user with email ${user.email}`
    );
    const certUrl = `${process.env.FRONT_URL}/coach-certification/${achievementId}`;
    const issueDate = new Date();
    const ctaUrlParams = new URLSearchParams({
      startTask: 'CERTIFICATION_NAME',
      name: 'Coach Entourage Pro',
      organizationId: '42693016',
      issueYear: String(issueDate.getFullYear()),
      issueMonth: String(issueDate.getMonth() + 1),
      certUrl,
    });
    const ctaUrl = `https://www.linkedin.com/profile/add?${ctaUrlParams.toString()}`;
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      templateId: MailjetTemplates.SUPER_ENGAGED_ACHIEVEMENT,
      variables: {
        FirstName: user.firstName,
        zone: getZoneDisplayLabel(user.zone),
        siteLink: `${process.env.FRONT_URL}/backoffice/dashboard`,
        nextEvaluationDate: nextEvaluationDate.toLocaleDateString('fr-FR'),
        conversationCount: stats.conversationCount,
        responseRate: stats.responseRate,
        staffContact: user.staffContact,
        ctaUrl,
      },
    });
  }

  async sendSuperEngagedAchievementReminderMail(
    user: {
      email: string;
      firstName: string;
      id: string;
      staffContact: InternalStaffContact;
      zone: ZoneName | null;
    },
    stats: {
      conversationCount: number;
      goalAchieved: boolean;
      responseRate: number;
    },
    expireAt: Date
  ) {
    this.logger.log(
      `Sending super engaged achievement reminder mail to user with email ${user.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      templateId: MailjetTemplates.SUPER_ENGAGED_ACHIEVEMENT_REMINDER,
      variables: {
        FirstName: user.firstName,
        zone: getZoneDisplayLabel(user.zone),
        siteLink: `${process.env.FRONT_URL}/backoffice/dashboard`,
        expireAt: expireAt.toLocaleDateString('fr-FR'),
        conversationCount: stats.conversationCount,
        responseRate: stats.responseRate,
        staffContact: user.staffContact,
        goalAchieved: stats.goalAchieved ? 'true' : 'false',
      },
    });
  }

  async sendSuperEngagedAchievementExpiredMail(
    user: {
      email: string;
      firstName: string;
      id: string;
      staffContact: InternalStaffContact;
      zone: ZoneName | null;
    },
    stats: { conversationCount: number; responseRate: number }
  ) {
    this.logger.log(
      `Sending super engaged achievement expired mail to user with email ${user.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      templateId: MailjetTemplates.SUPER_ENGAGED_ACHIEVEMENT_EXPIRED,
      variables: {
        FirstName: user.firstName,
        zone: getZoneDisplayLabel(user.zone),
        siteLink: `${process.env.FRONT_URL}/backoffice/dashboard`,
        conversationCount: stats.conversationCount,
        responseRate: stats.responseRate,
        staffContact: user.staffContact,
      },
    });
  }

  async sendChurnUsersFeedbackMail(user: User) {
    this.logger.log(
      `Sending churn users feedback mail to user with email ${user.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      replyTo: user.staffContact?.email,
      templateId: MailjetTemplates.MAILER_CHURN_USERS_FEEDBACK,
      variables: {
        firstName: user.firstName || '',
        zone: getZoneDisplayLabel(user.zone),
        role: getRoleString(user),
        staffContact: user.staffContact,
        siteLink: `${process.env.FRONT_URL}/backoffice/dashboard`,
      },
    });
  }

  async sendWarnAccountDeletionMail(user: User) {
    this.logger.log(
      `Sending warn account deletion mail to user with email ${user.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      replyTo: user.staffContact?.email,
      templateId: MailjetTemplates.MAILER_WARN_ACCOUNT_DELETION,
      variables: {
        role: getRoleString(user),
        staffContact: user.staffContact,
      },
    });
  }

  async sendInactiveRefererMail(user: User) {
    this.logger.log(
      `Sending inactive referer mail to user with email ${user.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      replyTo: user.staffContact?.email,
      templateId: MailjetTemplates.MAILER_INACTIVE_REFERERS,
      variables: {
        firstName: user.firstName || '',
        zone: getZoneDisplayLabel(user.zone),
        staffContact: user.staffContact,
        siteLink: process.env.FRONT_URL,
      },
    });
  }

  async sendReferedNotActivatedMail(
    refererUser: User,
    candidate: {
      candidateEmail: string;
      candidateFirstName: string;
      candidateLastName: string;
    }
  ) {
    this.logger.log(
      `Sending refered not activated mail to referer with email ${refererUser.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: refererUser.email,
      userId: refererUser.id,
      replyTo: refererUser.staffContact?.email,
      templateId: MailjetTemplates.MAILER_INACTIVE_REFERED_CANDIDATE,
      variables: {
        firstName: candidate.candidateFirstName,
        lastName: candidate.candidateLastName,
        email: candidate.candidateEmail,
        refererFirstName: refererUser.firstName,
        refererLastName: refererUser.lastName,
        refererEmail: refererUser.email,
        role: 'Prescripteur',
        zone: getZoneDisplayLabel(refererUser.zone),
        staffContact: refererUser.staffContact,
        siteLink: process.env.FRONT_URL,
      },
    });
  }

  async sendCommittedUsersFeedbackMail(user: User) {
    this.logger.log(
      `Sending committed users feedback mail to user with email ${user.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      replyTo: user.staffContact?.email,
      templateId: MailjetTemplates.MAILER_COMMITTED_USERS_FEEDBACK,
      variables: {
        userId: user.id,
        email: user.email,
        firstName: user.firstName || '',
        zone: getZoneDisplayLabel(user.zone),
        role: getRoleString(user),
        staffContact: user.staffContact,
        siteLink: `${process.env.FRONT_URL}/backoffice/dashboard`,
      },
    });
  }

  async sendUnansweredConversationsMail(
    user: User,
    unansweredConversationsCount: number,
    days: number
  ) {
    this.logger.log(
      `Sending unanswered conversations mail to user with email ${user.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      replyTo: user.staffContact?.email,
      subject: getUnansweredConversationsSubject(
        days,
        user.role,
        unansweredConversationsCount
      ),
      templateId: MailjetTemplates.MAILER_UNANSWERED_CONVERSATIONS,
      variables: {
        firstName: user.firstName || '',
        role: getRoleString(user),
        zone: getZoneDisplayLabel(user.zone),
        days,
        roleDay: getRoleString(user) + days.toString(),
        count: unansweredConversationsCount,
        answerUrl: `${process.env.FRONT_URL}/backoffice/messaging`,
        staffContact: user.staffContact,
      },
    });
  }

  async sendUnavailableUserMail(user: User, unreadConversationsCount: number) {
    this.logger.log(
      `Sending unavailable user mail to user with email ${user.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: user.email,
      userId: user.id,
      replyTo: user.staffContact?.email,
      subject: 'Une petite pause ?',
      templateId: MailjetTemplates.MAILER_UNAVAILABLE_USER,
      variables: {
        firstName: user.firstName || '',
        role: getRoleString(user),
        zone: getZoneDisplayLabel(user.zone),
        profileUrl: `${process.env.FRONT_URL}/backoffice/dashboard`,
        count: unreadConversationsCount,
        staffContact: user.staffContact,
      },
    });
  }

  async sendCompanyNoAlertsReminderMail(adminUser: User) {
    this.logger.log(
      `Sending company no alerts reminder mail to user with email ${adminUser.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: adminUser.email,
      userId: adminUser.id,
      replyTo: adminUser.staffContact?.email,
      templateId: MailjetTemplates.MAILER_COMPANY_NO_ALERTS_REMINDER,
      variables: {
        firstName: adminUser.firstName || '',
        dashboardLink: `${process.env.FRONT_URL}/backoffice/dashboard`,
        zone: getZoneDisplayLabel(adminUser.zone),
        staffContact: adminUser.staffContact,
        siteLink: process.env.FRONT_URL,
      },
    });
  }

  async sendRemindCompanyInvitationMail(adminUser: User) {
    this.logger.log(
      `Sending remind company invitation mail to user with email ${adminUser.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: adminUser.email,
      userId: adminUser.id,
      replyTo: adminUser.staffContact?.email,
      templateId: MailjetTemplates.MAILER_REMIND_COMPANY_INVITATION,
      variables: {
        firstName: adminUser.firstName || '',
        zone: getZoneDisplayLabel(adminUser.zone),
        staffContact: adminUser.staffContact,
        linkUrl: `${process.env.FRONT_URL}/backoffice/companies/parametres`,
      },
    });
  }

  async sendCompanyInvitationPendingMail(
    adminUser: User,
    invitationEmail: string,
    companyId: string
  ) {
    this.logger.log(
      `Sending company invitation pending mail to user with email ${adminUser.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: adminUser.email,
      userId: adminUser.id,
      replyTo: adminUser.staffContact?.email,
      templateId: MailjetTemplates.MAILER_INACTIVE_COLLABORATORS,
      variables: {
        invitationEmail,
        companyAdminFirstName: adminUser.firstName || '',
        companyId,
        zone: getZoneDisplayLabel(adminUser.zone),
        staffContact: adminUser.staffContact,
        siteLink: process.env.FRONT_URL,
      },
    });
  }

  async sendNotCompletedCompanyMail(adminUser: User, companyName: string) {
    this.logger.log(
      `Sending not completed company mail to user with email ${adminUser.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: adminUser.email,
      userId: adminUser.id,
      replyTo: adminUser.staffContact?.email,
      templateId: MailjetTemplates.MAILER_NOT_COMPLETED_COMPANY,
      variables: {
        companyName: companyName || '',
        adminFirstName: adminUser.firstName || '',
        zone: getZoneDisplayLabel(adminUser.zone),
        staffContact: adminUser.staffContact,
        siteLink: `${process.env.FRONT_URL}/backoffice/companies/settings`,
      },
    });
  }

  async sendCompanyCollabFollowMail(
    adminUser: User,
    companyId: string,
    companyName: string
  ) {
    this.logger.log(
      `Sending company collab follow mail to user with email ${adminUser.email}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: adminUser.email,
      userId: adminUser.id,
      replyTo: adminUser.staffContact?.email,
      templateId: MailjetTemplates.MAILER_FOLLOW_COLLAB_COMPANY,
      variables: {
        email: adminUser.email,
        firstName: adminUser.firstName || '',
        zone: getZoneDisplayLabel(adminUser.zone),
        staffContact: adminUser.staffContact,
        siteLink: process.env.FRONT_URL,
        companyId,
        companyName: companyName || '',
      },
    });
  }

  async sendRecruitmentAlertMail(alert: {
    alertId: string;
    alertName: string;
    companyAdminEmail: string;
    companyAdminId: string;
    firstName: string;
    newCandidatesCount: number;
    staffContact: User['staffContact'];
    zone: string;
  }) {
    this.logger.log(
      `Sending recruitment alert mail to user with email ${alert.companyAdminEmail}`
    );
    return this.queuesService.addToWorkQueue(Jobs.SEND_MAIL, {
      toEmail: alert.companyAdminEmail,
      userId: alert.companyAdminId,
      replyTo: alert.staffContact?.email,
      templateId: MailjetTemplates.MAILER_RECRUITMENT_ALERT,
      variables: {
        firstName: alert.firstName || '',
        newCandidatesCount: alert.newCandidatesCount,
        alertName: alert.alertName,
        alertLink: `${process.env.FRONT_URL}/backoffice/alerte-candidats/${alert.alertId}`,
        zone: getZoneDisplayLabel(alert.zone),
        staffContact: alert.staffContact,
        siteLink: process.env.FRONT_URL,
      },
    });
  }
}

const getUnansweredConversationsSubject = (
  days: number,
  role: UserRole,
  count: number
): string => {
  if (role === UserRoles.CANDIDATE) {
    if (days === 4) {
      return `${count} conversation(s) attend(ent) votre réponse 💬`;
    }
    return `Toujours ${count} conversation(s) en attente… On vous encourage à y répondre ! 🎯`;
  }
  if (role === UserRoles.COACH) {
    if (days === 4) {
      return `Vous avez ${count} conversation(s) en attente 🕘`;
    }
    return `Toujours ${count} conversation(s) en attente… Et si vous y répondiez aujourd'hui ? 💡`;
  }
  return `Vous avez ${count} conversation(s) en attente 🕘`;
};

/** Number of compatible profiles shown in the onboarding reminder mail. */
const ONBOARDING_REMINDER_PROFILES_COUNT = 3;

/**
 * Formats a public profile for the profile blocks (`reco1`..`reco3`) shared by
 * the mails that show other members. Without a picture, the default image is used.
 */
const formatPublicProfileForMail = (publicProfile: PublicProfileDto) => {
  const awsS3Url = process.env.AWSS3_URL || '';
  const awsS3ImageDir = process.env.AWSS3_IMAGE_DIRECTORY || '';
  const imageBasePath = `${awsS3Url}${awsS3ImageDir}`;

  return {
    imageUrl: publicProfile.hasPicture
      ? `${imageBasePath}${publicProfile.id}.profile.jpg`
      : `${imageBasePath}profile-placeholder.png`,
    firstName: publicProfile?.firstName || '',
    zone: getZoneDisplayLabel(publicProfile?.zone),
    department: publicProfile?.department || '',
    workTitle:
      publicProfile.role === UserRoles.CANDIDATE
        ? publicProfile?.sectorOccupations?.[0]?.occupation?.name ||
          'Je suis ouvert à toutes les opportunités'
        : publicProfile?.currentJob || '',
    businessSector1:
      publicProfile?.sectorOccupations?.[0]?.businessSector?.name || '',
    businessSector2:
      publicProfile?.sectorOccupations?.[1]?.businessSector?.name || '',
    businessSector3:
      publicProfile?.sectorOccupations?.[2]?.businessSector?.name || '',
    profileUrl: `${process.env.FRONT_URL}/backoffice/profile/${publicProfile.id}`,
  };
};

const getRoleStringFromRole = (role: UserRole): string => {
  switch (role) {
    case UserRoles.CANDIDATE:
      return 'Candidat';
    case UserRoles.COACH:
      return 'Coach';
    case UserRoles.REFERER:
      return 'Prescripteur';
    case UserRoles.ADMIN:
      return 'Admin';
    default:
      throw new Error('Unknown role');
  }
};

const getRoleString = (user: User): string => {
  return getRoleStringFromRole(user.role);
};
