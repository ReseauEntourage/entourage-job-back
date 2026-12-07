import { Injectable, Logger } from '@nestjs/common';
import { DepartmentsService } from 'src/departments/departments.service';
import { SalesforceService } from 'src/external-services/salesforce/salesforce.service';
import { SalesforceCampaignStatus } from 'src/external-services/salesforce/salesforce.types';
import { Departments } from 'src/locations/locations.types';
import { UsersService } from 'src/users/users.service';
import { Zones } from 'src/utils/constants/zones';
import { SfLocalBranchName } from 'src/utils/types/local-branches.types';
import {
  Event,
  EventMode,
  EventPublicAudience,
  Events,
  EventType,
  EventWithParticipants,
} from './event.types';
import { convertSalesforceCampaignToEvent } from './events.utils';

@Injectable()
export class EventsService {
  readonly logger = new Logger(EventsService.name);
  constructor(
    private salesforceService: SalesforceService,
    private departmentsService: DepartmentsService,
    private usersService: UsersService
  ) {}

  /**
   * Find all events
   * @param limit Number of events to retrieve
   * @param offset Number of events to skip
   * @param search Search term to filter events
   * @param userId id of the user making the request, used to resolve their Salesforce
   * contact resiliently to email drift (see salesforce-contact-identity-resolution capability)
   * @returns List of events
   */
  async findAllEvents(
    userEmail: string,
    limit: number,
    offset: number,
    includePastEvents: boolean,
    isParticipating: boolean | null,
    search = '',
    modes?: EventMode[],
    eventTypes?: EventType[],
    departmentIds?: string[],
    publicSensibilise?: EventPublicAudience[],
    userId?: string
  ): Promise<Events> {
    const departmentNames =
      await this.departmentsService.mapDepartmentsIdsToFormattedNames(
        departmentIds || []
      );

    // Convert department names to Zones
    const zones = Departments.filter((dept) =>
      departmentNames.includes(dept.name)
    ).map((dept) => dept.zone);

    // Retrieve local branches from zones
    const localBranches = zones.flatMap((zone) =>
      Zones[zone].sfLocalBranchNames.concat([SfLocalBranchName.NATIONAL])
    );

    const sfCampaigns = await this.salesforceService.findAllEventCampaigns(
      userEmail,
      limit,
      offset,
      includePastEvents,
      isParticipating,
      search,
      modes,
      eventTypes,
      localBranches,
      publicSensibilise,
      userId
    );

    return sfCampaigns
      .map((campaign) => convertSalesforceCampaignToEvent(campaign))
      .filter((event) => event !== null) as Events;
  }

  /**
   * Welcome sessions to offer to a user who has finished their onboarding.
   * Follows the "Webinaire" step of the onboarding wizard: welcome sessions and
   * Entourage Pro coffees, upcoming only, filtered on the department of the
   * user profile (plus national sessions), 6 at most.
   *
   * The Salesforce contact is resolved first: without a contact, `isParticipating`
   * has no effect on the Salesforce query and would return every session, so the
   * user is then considered as not registered.
   * Salesforce errors are not caught, so that the calling job is retried.
   * @param user user the sessions are offered to
   * @param department department of the user profile, formatted as `Paris (75)`
   * @returns whether the user is already registered to an upcoming session, and
   * the sessions to offer otherwise
   */
  async findWelcomeSessionsForInvitation(
    user: { email: string; id: string },
    department: string | null
  ): Promise<{ alreadyRegistered: boolean; sessions: Event[] }> {
    const eventTypes = [EventType.WELCOME_SESSION, EventType.COFFEE_SESSION];

    const contact = await this.salesforceService.findContact(
      user.email,
      undefined,
      user.id
    );
    if (contact) {
      const registeredSessions = await this.findAllEvents(
        user.email,
        1,
        0,
        false,
        true,
        '',
        undefined,
        eventTypes,
        [],
        undefined,
        user.id
      );
      if (registeredSessions.length > 0) {
        return { alreadyRegistered: true, sessions: [] };
      }
    }

    const departmentCode = department?.match(/\(([^)]+)\)/)?.[1];
    const userDepartment = departmentCode
      ? (await this.departmentsService.findAll(departmentCode)).find(
          ({ value }) => value === departmentCode
        )
      : undefined;

    const sessions = await this.findAllEvents(
      user.email,
      6,
      0,
      false,
      null,
      '',
      undefined,
      eventTypes,
      userDepartment ? [userDepartment.id] : [],
      undefined,
      user.id
    );
    return {
      alreadyRegistered: false,
      sessions: sessions.filter((session) => session.startDate),
    };
  }

  /**
   * Find event by ID
   * @param userEmail email of the user making the request
   * @param eventId Salesforce Campaign ID of the event
   * @param userId id of the user making the request, used to resolve their Salesforce
   * contact resiliently to email drift (see salesforce-contact-identity-resolution capability)
   * @returns Event or null if not found
   */
  async findEventById(
    userEmail: string,
    eventId: string,
    userId?: string
  ): Promise<Event | null> {
    const sfCampaign = await this.salesforceService.findEventCampaignById(
      userEmail,
      eventId,
      userId
    );
    if (!sfCampaign) {
      return null;
    }
    return convertSalesforceCampaignToEvent(sfCampaign);
  }

  /**
   * Find event with participants by ID
   * @param userEmail email of the user making the request
   * @param eventId Salesforce Campaign ID of the event
   * @param userId id of the user making the request, used to resolve their Salesforce
   * contact resiliently to email drift (see salesforce-contact-identity-resolution capability)
   * @returns Event with participants or null if not found
   */
  async findEventWithMembersById(
    userEmail: string,
    eventId: string,
    userId?: string
  ): Promise<EventWithParticipants | null> {
    const sfCampaign = await this.findEventById(userEmail, eventId, userId);
    if (!sfCampaign) {
      return null;
    }
    // Retrieve SF Campaign Members for the given Campaign ID
    const members =
      await this.salesforceService.findAllCampaignMembersByCampaignId(
        eventId,
        SalesforceCampaignStatus.REGISTERED
      );

    // Extract emails from Campaign Members
    const membersEmails = members
      .filter((member) => member.Email)
      .map((member) => member.Email);

    // Retrieve Users from CampaignMembers where Email is defined
    const participantUsers =
      await this.usersService.findAllByMail(membersEmails);

    const participants = participantUsers.map((user) => ({
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      userProfile: {
        id: user.userProfile?.id,
        hasPicture: user.userProfile?.hasPicture,
      },
    }));

    // Return the event along with its participants
    return {
      ...sfCampaign,
      participants: participants,
    } as EventWithParticipants;
  }

  /**
   * Update event participation status for a user
   * @param userEmail email of the user making the request
   * @param eventId Salesforce Campaign ID of the event
   * @param isParticipating boolean indicating participation status
   * @param userId id of the user making the request, used to resolve their Salesforce contact
   * by `ID_App_Entourage_Pro__c` rather than email alone (see
   * salesforce-contact-identity-resolution capability) - an email-only lookup can wrongly
   * report "Contact not found" for a user whose Salesforce email has drifted even though
   * they're correctly linked.
   */
  async updateEventParticipation(
    userEmail: string,
    eventId: string,
    isParticipating: boolean,
    userId: string
  ): Promise<void> {
    const sfCampaign = await this.salesforceService.findEventCampaignById(
      userEmail,
      eventId,
      userId
    );
    const sfContact = await this.salesforceService.findContact(
      userEmail,
      undefined,
      userId
    );

    // Error handling if campaign or contact not found
    if (!sfCampaign) {
      this.logger.error(
        `Event with ID ${eventId} not found in Salesforce, cannot update participation.`
      );
      throw new Error(`Event with ID ${eventId} not found in Salesforce`);
    }
    if (!sfContact) {
      this.logger.error(
        `Contact with email ${userEmail} not found in Salesforce, cannot update event participation.`
      );
      throw new Error(
        `Contact with email ${userEmail} not found in Salesforce`
      );
    }

    // Update or create Campaign Member with the appropriate status
    try {
      await this.salesforceService.createOrUpdateCampaignMember(
        { contactId: sfContact.Id },
        sfCampaign.Id,
        isParticipating
          ? SalesforceCampaignStatus.REGISTERED
          : SalesforceCampaignStatus.RESPONDED
      );
    } catch (error) {
      this.logger.error(
        `Failed to update participation for contact ${sfContact.Id} in campaign ${sfCampaign.Id}:`,
        error
      );
      throw new Error('Failed to update event participation');
    }
  }
}
