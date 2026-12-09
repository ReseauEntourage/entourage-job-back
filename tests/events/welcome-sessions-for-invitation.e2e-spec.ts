import { EventType } from 'src/events/event.types';
import { EventsService } from 'src/events/events.service';

// The conversion of Salesforce campaigns is covered elsewhere: here a campaign
// is converted to the little the service reads, and 'no-date' has no start date.
jest.mock('src/events/events.utils', () => ({
  ...jest.requireActual('src/events/events.utils'),
  convertSalesforceCampaignToEvent: (campaign: { Id: string }) => ({
    salesForceId: campaign.Id,
    startDate: campaign.Id === 'no-date' ? null : '2026-12-14T18:30:00+01:00',
  }),
}));

describe('EventsService.findWelcomeSessionsForInvitation', () => {
  const user = { id: 'u1', email: 'u1@example.org' };
  const eventTypes = [EventType.WELCOME_SESSION, EventType.COFFEE_SESSION];

  const build = () => {
    const salesforceService = {
      findContact: jest.fn().mockResolvedValue({ Id: 'contact-1' }),
      findAllEventCampaigns: jest.fn().mockResolvedValue([]),
    };
    const departmentsService = {
      findAll: jest.fn().mockResolvedValue([]),
      mapDepartmentsIdsToFormattedNames: jest.fn().mockResolvedValue([]),
    };
    const usersService = {};
    const service = new EventsService(
      salesforceService as never,
      departmentsService as never,
      usersService as never
    );
    return { service, salesforceService, departmentsService };
  };

  it('resolves the Salesforce contact by user id first', async () => {
    const { service, salesforceService } = build();

    await service.findWelcomeSessionsForInvitation(user, null);

    expect(salesforceService.findContact).toHaveBeenCalledWith(
      'u1@example.org',
      undefined,
      'u1'
    );
  });

  it('does not offer sessions to a user already registered to an upcoming welcome session or coffee', async () => {
    const { service, salesforceService } = build();
    salesforceService.findAllEventCampaigns.mockResolvedValueOnce([
      { Id: 'registered' },
    ]);

    const result = await service.findWelcomeSessionsForInvitation(user, null);

    expect(result).toEqual({ alreadyRegistered: true, sessions: [] });
    expect(salesforceService.findAllEventCampaigns).toHaveBeenCalledTimes(1);
    expect(salesforceService.findAllEventCampaigns).toHaveBeenCalledWith(
      'u1@example.org',
      1,
      0,
      false, // upcoming sessions only
      true, // sessions the contact is registered to
      '',
      undefined,
      eventTypes,
      expect.any(Array),
      undefined,
      'u1'
    );
  });

  it('offers up to 6 upcoming sessions, without participation filter, once nothing is registered', async () => {
    const { service, salesforceService } = build();
    salesforceService.findAllEventCampaigns
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ Id: 's1' }, { Id: 's2' }]);

    const result = await service.findWelcomeSessionsForInvitation(user, null);

    expect(result.alreadyRegistered).toBe(false);
    expect(result.sessions.map((s) => s.salesForceId)).toEqual(['s1', 's2']);
    expect(salesforceService.findAllEventCampaigns).toHaveBeenLastCalledWith(
      'u1@example.org',
      6,
      0,
      false,
      null,
      '',
      undefined,
      eventTypes,
      expect.any(Array),
      undefined,
      'u1'
    );
  });

  it('skips the registration check when the user has no Salesforce contact, which would otherwise return every session', async () => {
    const { service, salesforceService } = build();
    salesforceService.findContact.mockResolvedValue(null);
    salesforceService.findAllEventCampaigns.mockResolvedValue([{ Id: 's1' }]);

    const result = await service.findWelcomeSessionsForInvitation(user, null);

    expect(result.alreadyRegistered).toBe(false);
    expect(salesforceService.findAllEventCampaigns).toHaveBeenCalledTimes(1);
    expect(result.sessions).toHaveLength(1);
  });

  it('filters the sessions on the department of the profile, like the onboarding wizard', async () => {
    const { service, departmentsService } = build();
    departmentsService.findAll.mockResolvedValue([
      { id: 'dep-750', value: '750' },
      { id: 'dep-75', value: '75' },
    ]);

    await service.findWelcomeSessionsForInvitation(user, 'Paris (75)');

    expect(departmentsService.findAll).toHaveBeenCalledWith('75');
    expect(
      departmentsService.mapDepartmentsIdsToFormattedNames
    ).toHaveBeenCalledWith(['dep-75']);
  });

  it.each([
    ['has no department', null],
    ['has a department without code', 'Paris'],
  ])(
    'does not filter on a department when the profile %s',
    async (_, department) => {
      const { service, departmentsService } = build();

      await service.findWelcomeSessionsForInvitation(user, department);

      expect(departmentsService.findAll).not.toHaveBeenCalled();
      expect(
        departmentsService.mapDepartmentsIdsToFormattedNames
      ).toHaveBeenCalledWith([]);
    }
  );

  it('does not offer a session without start date', async () => {
    const { service, salesforceService } = build();
    salesforceService.findAllEventCampaigns
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ Id: 'no-date' }, { Id: 's1' }]);

    const result = await service.findWelcomeSessionsForInvitation(user, null);

    expect(result.sessions.map((s) => s.salesForceId)).toEqual(['s1']);
  });

  it('lets a Salesforce failure bubble up', async () => {
    const { service, salesforceService } = build();
    salesforceService.findContact.mockRejectedValue(
      new Error('Salesforce down')
    );

    await expect(
      service.findWelcomeSessionsForInvitation(user, null)
    ).rejects.toThrow('Salesforce down');
  });
});
