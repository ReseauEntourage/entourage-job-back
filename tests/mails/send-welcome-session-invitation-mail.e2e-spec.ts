import { Event, EventMode, EventType } from 'src/events/event.types';
import { MailjetTemplates } from 'src/external-services/mailjet/mailjet.types';
import { MailsService } from 'src/mails/mails.service';
import { Jobs } from 'src/queues/queues.types';
import { User } from 'src/users/models';
import { UserRoles } from 'src/users/users.types';
import { ZoneName } from 'src/utils/types/zones.types';

const FRONT_URL = 'https://front.example.org';

const buildUser = (props: Partial<User> = {}): User =>
  ({
    id: 'user-1',
    email: 'user@example.org',
    firstName: 'Jean',
    role: UserRoles.CANDIDATE,
    zone: ZoneName.IDF,
    staffContact: { email: 'staff@entourage.social', name: 'Staff' },
    ...props,
  }) as User;

const buildSession = (props: Partial<Event> = {}): Event =>
  ({
    salesForceId: 'sf-1',
    eventType: EventType.WELCOME_SESSION,
    mode: EventMode.ONLINE,
    startDate: '2026-12-14T18:30:00+01:00',
    ...props,
  }) as Event;

describe('MailsService.sendWelcomeSessionInvitation', () => {
  const savedFrontUrl = process.env.FRONT_URL;

  beforeAll(() => {
    process.env.FRONT_URL = FRONT_URL;
  });

  afterAll(() => {
    if (savedFrontUrl === undefined) {
      delete process.env.FRONT_URL;
    } else {
      process.env.FRONT_URL = savedFrontUrl;
    }
  });

  const build = () => {
    const queuesService = {
      addToWorkQueue: jest.fn().mockResolvedValue(undefined),
    };
    const mailsService = new MailsService(queuesService as never);
    return { mailsService, queuesService };
  };

  it('sends the mail with the WELCOME_SESSION_INVITATION template, replying to the staff contact', async () => {
    const { mailsService, queuesService } = build();
    const user = buildUser();

    await mailsService.sendWelcomeSessionInvitation(user, [buildSession()]);

    expect(MailjetTemplates.WELCOME_SESSION_INVITATION).toBe(8585073);
    expect(queuesService.addToWorkQueue).toHaveBeenCalledWith(Jobs.SEND_MAIL, {
      toEmail: 'user@example.org',
      userId: 'user-1',
      replyTo: 'staff@entourage.social',
      templateId: MailjetTemplates.WELCOME_SESSION_INVITATION,
      variables: expect.objectContaining({
        firstName: 'Jean',
        staffContact: user.staffContact,
        eventsUrl: `${FRONT_URL}/backoffice/events`,
      }),
    });
  });

  it.each([
    [UserRoles.CANDIDATE, 'Candidat'],
    [UserRoles.COACH, 'Coach'],
  ])('words the mail for the role %s', async (role, expected) => {
    const { mailsService, queuesService } = build();

    await mailsService.sendWelcomeSessionInvitation(buildUser({ role }), []);

    expect(queuesService.addToWorkQueue.mock.calls[0][1].variables.role).toBe(
      expected
    );
  });

  it('describes each session with its date, time, format and link, in the Paris time zone', async () => {
    const { mailsService, queuesService } = build();

    await mailsService.sendWelcomeSessionInvitation(buildUser(), [
      buildSession(),
      buildSession({
        salesForceId: 'sf-2',
        mode: EventMode.IRL,
        startDate: '2026-12-15T09:05:00+01:00',
      }),
    ]);

    const { variables } = queuesService.addToWorkQueue.mock.calls[0][1];
    expect(variables.hasSessions).toBe(true);
    expect(variables.sessions).toEqual([
      {
        date: 'lundi 14 décembre',
        time: '18h30',
        mode: 'Visio',
        url: `${FRONT_URL}/backoffice/events/sf-1`,
      },
      {
        date: 'mardi 15 décembre',
        time: '09h05',
        mode: 'Présentiel',
        url: `${FRONT_URL}/backoffice/events/sf-2`,
      },
    ]);
  });

  it('flags that there is no session to offer, while still sending the mail', async () => {
    const { mailsService, queuesService } = build();

    await mailsService.sendWelcomeSessionInvitation(buildUser(), []);

    const { variables } = queuesService.addToWorkQueue.mock.calls[0][1];
    expect(variables.hasSessions).toBe(false);
    expect(variables.sessions).toEqual([]);
  });
});
