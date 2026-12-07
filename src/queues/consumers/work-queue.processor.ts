import { Processor, WorkerHost, InjectQueue } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { CommunicationLogsService } from 'src/communication-logs/communication-logs.service';
import {
  CommunicationChannels,
  CommunicationLogEntry,
} from 'src/communication-logs/communication-logs.types';
import {
  getAcceptedMessageIndexes,
  getEmailCommunicationType,
  getMailjetMessageId,
} from 'src/communication-logs/communication-logs.utils';
import { CompaniesService } from 'src/companies/companies.service';
import { EventsService } from 'src/events/events.service';
import { MailjetService } from 'src/external-services/mailjet/mailjet.service';
import { SalesforceService } from 'src/external-services/salesforce/salesforce.service';
import { SlackService } from 'src/external-services/slack/slack.service';
import { VonageService } from 'src/external-services/vonage/vonage.service';
import { HelpGroupsNotificationEmailsService } from 'src/help-groups/help-groups-notification-emails.service';
import { MessagingService } from 'src/messaging/messaging.service';
import {
  BulkSendStaffMessagingMessageJob,
  CreateOrUpdateSalesforceCompanyJob,
  CreateOrUpdateSalesforceUserJob,
  Jobs,
  NewsletterSubscriptionJob,
  OnOnboardingCompletedJob,
  Queues,
  SendHelpGroupNotificationEmailJob,
  SendMailJob,
  SendSmsJob,
  SendStaffMessagingMessageJob,
  SendWelcomeSessionInvitationMailJob,
  UpdateSalesforceUserCompanyJob,
  UserNewsletterSubscriptionJob,
} from 'src/queues/queues.types';
import { WORKER_METRICS_OPTIONS } from 'src/queues/queues.utils';
import { UserProfileRecommendationsService } from 'src/user-profile-recommendations/user-profile-recommendations-ai.service';
import { UserProfilesService } from 'src/user-profiles/user-profiles.service';
import { User } from 'src/users/models';
import { UsersService } from 'src/users/users.service';
import { UserRoles } from 'src/users/users.types';

// Delay between the end of the onboarding and the welcome session invitation mail
const WELCOME_SESSION_INVITATION_DELAY_MS = 60 * 60 * 1000;

const getStaffWelcomeMessageJobId = (userId: string) =>
  `staff-welcome-message-${userId}`;

// BullMQ refuses a custom job id holding a single ":"
const getWelcomeSessionInvitationJobId = (userId: string) =>
  `welcome-session-invitation-${userId}`;

@Processor(Queues.WORK, { metrics: WORKER_METRICS_OPTIONS })
export class WorkQueueProcessor extends WorkerHost {
  private readonly logger = new Logger(WorkQueueProcessor.name);

  constructor(
    @InjectQueue(Queues.WORK) private workQueue: Queue,
    private mailjetService: MailjetService,
    private vonageService: VonageService,
    private salesforceService: SalesforceService,
    private companiesService: CompaniesService,
    private usersService: UsersService,
    private userProfilesService: UserProfilesService,
    private messagingService: MessagingService,
    private userProfileRecommendationsService: UserProfileRecommendationsService,
    private slackService: SlackService,
    private helpGroupNotificationEmailsService: HelpGroupsNotificationEmailsService,
    private communicationLogsService: CommunicationLogsService,
    private eventsService: EventsService
  ) {
    super();
  }

  async process(job: Job): Promise<string> {
    this.logger.log(`Processing job ${job.id} of type ${job.name}`);

    switch (job.name) {
      case Jobs.SEND_MAIL:
        return this.processSendMail(job as Job<SendMailJob | SendMailJob[]>);
      case Jobs.SEND_SMS:
        return this.processSendSms(job as Job<SendSmsJob>);
      case Jobs.CREATE_OR_UPDATE_SALESFORCE_COMPANY:
        return this.processCreateOrUpdateSalesforceCompany(
          job as Job<CreateOrUpdateSalesforceCompanyJob>
        );
      case Jobs.CREATE_OR_UPDATE_SALESFORCE_USER:
        return this.processCreateOrUpdateSalesforceUser(
          job as Job<CreateOrUpdateSalesforceUserJob>
        );
      case Jobs.UPDATE_SALESFORCE_USER_COMPANY:
        return this.processUpdateSalesforceUserCompany(
          job as Job<UpdateSalesforceUserCompanyJob>
        );
      case Jobs.NEWSLETTER_SUBSCRIPTION:
        return this.processNewsletterSubscription(
          job as Job<NewsletterSubscriptionJob>
        );
      case Jobs.USER_NEWSLETTER_SUBSCRIPTION:
        return this.processUserNewsletterSubscription(
          job as Job<UserNewsletterSubscriptionJob>
        );
      case Jobs.SEND_STAFF_MESSAGING_MESSAGE:
        return this.processSendStaffMessagingMessage(
          job as Job<SendStaffMessagingMessageJob>
        );
      case Jobs.BULK_SEND_STAFF_MESSAGING_MESSAGE:
        return this.processBulkSendStaffMessagingMessage(
          job as Job<BulkSendStaffMessagingMessageJob>
        );
      case Jobs.SEND_HELP_GROUP_NOTIFICATION_EMAIL:
        return this.helpGroupNotificationEmailsService.sendNotificationEmail(
          (job as Job<SendHelpGroupNotificationEmailJob>).data
        );
      case Jobs.SEND_WELCOME_SESSION_INVITATION_MAIL:
        return this.processSendWelcomeSessionInvitationMail(
          job as Job<SendWelcomeSessionInvitationMailJob>
        );
      case Jobs.ON_ONBOARDING_COMPLETED:
        return this.processOnOnboardingCompleted(
          job as Job<OnOnboardingCompletedJob>
        );
      default:
        this.logger.error(
          `No process method for job ${job.id} with name ${job.name}`
        );
        throw new Error(`Unknown job type: ${job.name}`);
    }
  }

  /**
   * Process send mail job
   * @param job - Job containing mail data to be sent
   * @returns A message indicating the result of the operation
   */
  async processSendMail(job: Job<SendMailJob | SendMailJob[]>) {
    const { data } = job;

    let emails: SendMailJob[];

    if (Array.isArray(data)) {
      emails = data;
    } else {
      emails = [data];
    }

    const sendResult = await this.mailjetService.sendMail(emails);
    await this.recordSentEmails(emails, sendResult);

    return `Mail sent to '${JSON.stringify(
      emails.map(({ toEmail }) => {
        return toEmail;
      })
    )}' with template '${emails.map(({ templateId }) => {
      return templateId;
    })}'`;
  }

  /**
   * Process newsletter subscription job (landing-page flow, minimal contact data)
   * @param job - Job containing contact data to subscribe to newsletter
   * @returns A message indicating the result of the operation
   */
  async processNewsletterSubscription(job: Job<NewsletterSubscriptionJob>) {
    const { data } = job;

    await this.mailjetService.createContact(data);

    return `Contact '${data.email}' subscribed to newsletter`;
  }

  /**
   * Process user newsletter subscription job (registration flow, full user data)
   * @param job - Job containing userId and source to create a rich Mailjet contact
   * @returns A message indicating the result of the operation
   */
  async processUserNewsletterSubscription(
    job: Job<UserNewsletterSubscriptionJob>
  ) {
    const { data } = job;

    await this.mailjetService.createContactForUser(data.userId, data.source);

    return `User '${data.userId}' contact created in Mailjet newsletter`;
  }

  /**
   * Create or update a user in Salesforce
   * If companyId is provided:
   * - and the user is the company admin (creating it), create or update the Company account
   *   through a separate job (CREATE_OR_UPDATE_SALESFORCE_COMPANY), unchanged
   * - otherwise, enqueue UPDATE_SALESFORCE_USER_COMPANY directly so the coach goes through the
   *   same gated Company account lookup/fallback logic as `PUT /users/me/company`
   * @param job - Job containing user data to create or update in Salesforce
   * @returns A message indicating the result of the operation
   */
  async processCreateOrUpdateSalesforceUser(
    job: Job<CreateOrUpdateSalesforceUserJob>
  ) {
    const { data } = job;

    if (process.env.ENABLE_SF === 'true') {
      await this.salesforceService.createOrUpdateSalesforceUser(data.userId, {
        campaign: data.campaign,
        birthDate: data.birthDate,
        nationality: data.nationality,
        accommodation: data.accommodation,
        hasSocialWorker: data.hasSocialWorker,
        resources: data.resources,
        studiesLevel: data.studiesLevel,
        workingExperience: data.workingExperience,
        jobSearchDuration: data.jobSearchDuration,
        workingRight: data.workingRight,
        gender: data.gender,
        refererId: data.refererId,
        structure: data.structure,
        isCompanyAdmin: data.isCompanyAdmin,
        // The "Position" field in Salesforce corresponds to the user's role in the company
        position: data.companyRole,
      });
      if (data.companyId) {
        if (data.isCompanyAdmin) {
          const company = await this.companiesService.findOne(data.companyId);
          if (!company) throw new Error('Company not found');
          await this.workQueue.add(Jobs.CREATE_OR_UPDATE_SALESFORCE_COMPANY, {
            name: company.name,
            userId: data.userId,
          });
        } else {
          await this.workQueue.add(Jobs.UPDATE_SALESFORCE_USER_COMPANY, {
            userId: data.userId,
            companyId: data.companyId,
          });
        }
      }
      return `Salesforce : created or updated user '${data.userId}'`;
    }

    return `Salesforce job ignored : creation or update of user '${data.userId}'`;
  }

  /**
   * Create or update a company in Salesforce
   * If userId is provided, also update the user's company in Salesforce through a separate job (UPDATE_SALESFORCE_USER_COMPANY)
   * @param job
   * @returns
   */
  async processCreateOrUpdateSalesforceCompany(
    job: Job<CreateOrUpdateSalesforceCompanyJob>
  ) {
    const { data } = job;
    if (process.env.ENABLE_SF === 'true') {
      await this.salesforceService.createOrUpdateSalesforceCompany(data.name, {
        department: data.department,
        phone: data.phone,
      });
      // If userId is provided, update the user's company in Salesforce
      if (data.userId) {
        const company = await this.companiesService.findOneByName(data.name);
        if (!company) throw new Error('Company not found');
        await this.workQueue.add(Jobs.UPDATE_SALESFORCE_USER_COMPANY, {
          userId: data.userId,
          companyId: company.id,
        });
      }
      return `Salesforce : created or updated company '${data.name}'`;
    }

    return `Salesforce job ignored : creation or update of company '${data.name}'`;
  }

  /**
   * Update a user's company in Salesforce
   * If data.companyId is null (coach removing their company), this is a nominal case that falls back
   * to a household account - it does not throw
   * @param job - Job containing userId and companyId to update the user's company in Salesforce
   * @returns A message indicating the result of the operation
   */
  async processUpdateSalesforceUserCompany(
    job: Job<UpdateSalesforceUserCompanyJob>
  ) {
    const { data } = job;
    if (process.env.ENABLE_SF === 'true') {
      const company = data.companyId
        ? await this.companiesService.findOne(data.companyId)
        : null;
      if (data.companyId && !company) throw new Error('Company not found');

      // hasAdmin: does the declared company have any admin at all (gates Company account lookup)
      const hasAdmin = company?.admin != null;
      // isThisUserTheAdmin: is this specific user the admin (only affects Contact RecordType)
      const isThisUserTheAdmin = company?.admin?.id === data.userId;

      const { companyAccountNotFound } =
        await this.salesforceService.updateSalesforceUserCompany(
          data.userId,
          company ? company.name : null,
          isThisUserTheAdmin,
          hasAdmin
        );

      if (companyAccountNotFound) {
        this.logger.warn(
          `Salesforce Company account not found for company '${company?.name}' (id ${data.companyId}) despite an existing admin - user '${data.userId}' falls back to household account`
        );
      }

      return `Salesforce : updated user '${data.userId}' company to '${data.companyId}'`;
    }
    return `Salesforce job ignored : update of user '${data.userId}' company to '${data.companyId}'`;
  }

  /**
   * Process onboarding completion for a user (can be all user roles)
   * @param job
   * @returns
   */
  async processOnOnboardingCompleted(job: Job) {
    const { data } = job;
    const { userId, skipWelcomeMessage } = data as OnOnboardingCompletedJob;

    this.logger.log(
      `Processing onboarding completion for user with id ${userId}`
    );
    const user = await this.usersService.findOneWithRelations(userId);
    if (!user) {
      this.logger.error(`User with id ${userId} not found`);
      throw new Error(`User with id ${userId} not found`);
    }

    const userProfile = await this.userProfilesService.findOneByUserId(userId);
    if (!userProfile) {
      this.logger.error(`UserProfile not found for user with id ${userId}`);
      throw new Error(`UserProfile not found for user with id ${userId}`);
    }

    // Send a welcome message from a staff member in the messaging system,
    // except for accounts caught up by the backfill (possibly old accounts, for
    // which a welcome message does not fit)
    const welcomeMessageToSend = skipWelcomeMessage
      ? null
      : await this.usersService.generatePostOnboardingWelcomeMessage(user);
    if (welcomeMessageToSend) {
      await this.workQueue.add(
        Jobs.SEND_STAFF_MESSAGING_MESSAGE,
        {
          addresseeEmail: user.email,
          message: welcomeMessageToSend,
        },
        {
          delay: 60 * 60 * 1000, // 1 hour
          // Stable id: if this job is retried after this point, the message is
          // not queued twice while the delayed one is still waiting
          jobId: getStaffWelcomeMessageJobId(userId),
        }
      );
    }

    try {
      const recommendations =
        await this.userProfileRecommendationsService.retrieveOrComputeRecommendationsForUserIdIA(
          user,
          userProfile,
          3
        );
      if (recommendations.length >= 3) {
        await this.usersService.sendOnboardingCompletedMail(
          user,
          recommendations
        );
      } else {
        this.logger.log(
          `Skipping onboarding email for user ${userId}: only ${recommendations.length} recommendations found (need 3)`
        );
        await this.slackService.sendTechnicalMonitoringMessage(
          false,
          `📩 Onboarding email skipped - not enough recommendations`,
          [
            { title: 'User ID', content: userId },
            {
              title: 'Recommendations',
              content: `${recommendations.length}/3`,
            },
          ],
          `Email non envoyé : l'utilisateur ${userId} n'a que ${recommendations.length} recommandation(s) (minimum requis : 3).`
        );
      }
    } catch (err) {
      this.logger.error(
        `Failed to prepare recommendations for user with id ${user.id} after onboarding completion`,
        err
      );
    }

    // Invite the user to a welcome session in one hour. Enqueued last, after the
    // steps that can make this job fail and be retried, so that a retry cannot
    // schedule the mail twice; the stable job id covers the rest.
    if (this.isWelcomeSessionInvitationRecipient(user)) {
      await this.workQueue.add(
        Jobs.SEND_WELCOME_SESSION_INVITATION_MAIL,
        { userId },
        {
          delay: WELCOME_SESSION_INVITATION_DELAY_MS,
          jobId: getWelcomeSessionInvitationJobId(userId),
        }
      );
    }

    return `Processed onboarding completion for user with id ${userId}`;
  }

  /**
   * Welcome session invitation mail: candidates and coaches, except company admins
   */
  private isWelcomeSessionInvitationRecipient(user: User) {
    return (
      user.role === UserRoles.CANDIDATE ||
      (user.role === UserRoles.COACH && !user.company?.companyUser?.isAdmin)
    );
  }

  /**
   * Send the welcome session invitation mail, unless the user is already
   * registered to an upcoming welcome session or coffee.
   * Salesforce errors bubble up so that the job is retried.
   */
  async processSendWelcomeSessionInvitationMail(
    job: Job<SendWelcomeSessionInvitationMailJob>
  ) {
    const { userId } = job.data;

    const user = await this.usersService.findOneWithRelations(userId);
    if (!user) {
      // The user may have deleted their account during the delay: this is
      // expected, not an error, and retrying would never succeed.
      this.logger.warn(
        `Skipping welcome session invitation mail: user with id ${userId} not found (account probably deleted)`
      );
      return `Skipped welcome session invitation mail: user with id ${userId} not found`;
    }
    if (!this.isWelcomeSessionInvitationRecipient(user)) {
      return `Skipped welcome session invitation mail: user with id ${userId} is not a recipient`;
    }

    const userProfile = await this.userProfilesService.findOneByUserId(userId);
    const { alreadyRegistered, sessions } =
      await this.eventsService.findWelcomeSessionsForInvitation(
        { email: user.email, id: user.id },
        userProfile?.department ?? null
      );
    if (alreadyRegistered) {
      return `Skipped welcome session invitation mail: user with id ${userId} is already registered to an upcoming session`;
    }

    await this.usersService.sendWelcomeSessionInvitationMail(user, sessions);
    return `Sent welcome session invitation mail to user with id ${userId} with ${sessions.length} session(s)`;
  }

  async processSendStaffMessagingMessage(
    job: Job<SendStaffMessagingMessageJob>
  ) {
    const { data } = job;
    const { addresseeEmail, message } = data;

    const addressee =
      await this.usersService.findOneByMailWithRelations(addresseeEmail);

    if (!addressee) {
      // The addressee may have deleted their account between the time the job
      // was enqueued and its processing: this is expected, not an error, and
      // retrying would never succeed.
      this.logger.warn(
        `Skipping staff messaging message: addressee with email ${addresseeEmail} not found in the system (account probably deleted)`
      );
      return `Skipped staff messaging message: addressee with email ${addresseeEmail} not found`;
    }

    const staffContactEmail = addressee.staffContact.entourageProEmail;
    if (!staffContactEmail) {
      this.logger.error(
        `No staff contact email found for user with email ${addresseeEmail}, zone: ${addressee.zone}`
      );
      throw new Error(
        `No staff contact email found for user with email ${addresseeEmail}, zone: ${addressee.zone}`
      );
    }
    const staffContactEpUser =
      await this.usersService.findOneByMail(staffContactEmail);
    if (!staffContactEpUser) {
      this.logger.error(
        `Staff contact with email ${staffContactEmail} not found for user with email ${addresseeEmail}, zone: ${addressee.zone}`
      );
      throw new Error(
        `Staff contact with email ${staffContactEmail} not found for user with email ${addresseeEmail}, zone: ${addressee.zone}`
      );
    }

    await this.messagingService.createMessageWithConversation(
      {
        content: message,
        participantIds: [addressee.id],
      },
      staffContactEpUser.id
    );
    return `Message sent from staff member with email ${staffContactEmail} to user with email ${addresseeEmail}`;
  }

  async processBulkSendStaffMessagingMessage(
    job: Job<BulkSendStaffMessagingMessageJob>
  ) {
    const { data } = job;
    const { messages } = data;

    if (messages.length === 0) {
      this.logger.warn(
        `No messages provided for bulk sending staff messaging message`
      );
      return `No messages provided for bulk sending staff messaging message`;
    }

    await Promise.all(
      messages.map(({ addresseeEmail, message }) =>
        // Add a job for each addressee to send the message individually, to avoid blocking the queue with a long job if there are many addressees
        this.workQueue.add(Jobs.SEND_STAFF_MESSAGING_MESSAGE, {
          addresseeEmail,
          message,
        })
      )
    );
    return `Bulk message sent from staff member to users with emails ${messages
      .map((m) => m.addresseeEmail)
      .join(', ')}`;
  }

  async processSendSms(job: Job<SendSmsJob>) {
    const { to, text, userId, type, metadata } = job.data;
    const messageUuid = await this.vonageService.sendSms(to, text);

    if (userId && type) {
      await this.communicationLogsService.recordSent([
        {
          userId,
          channel: CommunicationChannels.SMS,
          type,
          metadata,
          providerMessageId: messageUuid,
        },
      ]);
    }

    return `SMS sent to ${to}`;
  }

  /**
   * Records in the communication history the emails Mailjet accepted, for the
   * messages that target a user. Never throws: recording must not fail a send.
   */
  private async recordSentEmails(emails: SendMailJob[], sendResult: unknown) {
    const entries = getAcceptedMessageIndexes(
      sendResult,
      emails.length
    ).flatMap((index): CommunicationLogEntry[] => {
      const { userId, templateId, metadata } = emails[index];
      return userId
        ? [
            {
              userId,
              channel: CommunicationChannels.EMAIL,
              type: getEmailCommunicationType(templateId),
              metadata,
              providerMessageId: getMailjetMessageId(sendResult, index),
            },
          ]
        : [];
    });

    await this.communicationLogsService.recordSent(entries);
  }
}
