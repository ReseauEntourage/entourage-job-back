import { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test, TestingModule } from '@nestjs/testing';
import moment from 'moment';
import request from 'supertest';
import { SlackService } from 'src/external-services/slack/slack.service';
import { MailsService } from 'src/mails/mails.service';
import { Conversation } from 'src/messaging/models/conversation.model';
import { Message } from 'src/messaging/models/message.model';
import { QueuesService } from 'src/queues/producers/queues.service';
import { CoachSupportCampaignSend } from 'src/support-campaign/models';
import {
  buildSupportCampaignDefaultMessage,
  getSupportCampaignPeriod,
  isSupportCampaignActive,
  personalizeSupportCampaignMessage,
} from 'src/support-campaign/support-campaign.utils';
import { UserProfileRecommendationsService } from 'src/user-profile-recommendations/user-profile-recommendations-ai.service';
import { UserProfile } from 'src/user-profiles/models';
import { User } from 'src/users/models';
import { UserRoles } from 'src/users/users.types';
import { ZoneName } from 'src/utils/types/zones.types';
import { CustomTestingModule } from 'tests/custom-testing.module';
import { DatabaseHelper } from 'tests/database.helper';
import { MailsServiceMock } from 'tests/mails/mails.service.mock';
import { ConversationFactory } from 'tests/messaging/conversation.factory';
import { MessagingHelper } from 'tests/messaging/messaging.helper';
import { SlackMocks } from 'tests/mocks.types';
import { QueuesServiceMock } from 'tests/queues/queues.service.mock';
import { LoggedInUser, UsersHelper } from 'tests/users/users.helper';

// Year-end support campaign of the coaches (capability
// `coach-christmas-support-campaign`, and the eLearning exception of
// `elearning-contact-gate`).
// Name of the Redis client provider: importing REDIS_CLIENT here would load
// redis.module (which imports app.module) too early
const REDIS_CLIENT = 'REDIS_CLIENT';

describe('Support campaign', () => {
  let app: INestApplication;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let server: any;
  let databaseHelper: DatabaseHelper;
  let usersHelper: UsersHelper;
  let messagingHelper: MessagingHelper;
  let conversationFactory: ConversationFactory;
  let sendModel: typeof CoachSupportCampaignSend;
  let messageModel: typeof Message;
  let conversationModel: typeof Conversation;
  let userModel: typeof User;
  let userProfileModel: typeof UserProfile;

  const recommendationsMock = {
    ensureFreshPool: jest.fn(),
    findRecommendationsByUserId: jest.fn(),
  };

  const campaignStart = moment().subtract(1, 'day');
  const campaignEnd = moment().add(30, 'days');
  const originalEnv = { ...process.env };

  const setCampaignDates = (start?: moment.Moment, end?: moment.Moment) => {
    process.env.SUPPORT_CAMPAIGN_START_AT = start?.toISOString() ?? '';
    process.env.SUPPORT_CAMPAIGN_END_AT = end?.toISOString() ?? '';
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [CustomTestingModule],
    })
      .overrideProvider(QueuesService)
      .useClass(QueuesServiceMock)
      .overrideProvider(MailsService)
      .useClass(MailsServiceMock)
      .overrideProvider(SlackService)
      .useValue(SlackMocks)
      .overrideProvider(UserProfileRecommendationsService)
      .useValue(recommendationsMock)
      .compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    server = app.getHttpServer();
    databaseHelper = moduleFixture.get(DatabaseHelper);
    usersHelper = moduleFixture.get(UsersHelper);
    messagingHelper = moduleFixture.get(MessagingHelper);
    conversationFactory = moduleFixture.get(ConversationFactory);
    sendModel = app.get(getModelToken(CoachSupportCampaignSend));
    messageModel = app.get(getModelToken(Message));
    conversationModel = app.get(getModelToken(Conversation));
    userModel = app.get(getModelToken(User));
    userProfileModel = app.get(getModelToken(UserProfile));
  });

  afterAll(async () => {
    process.env = originalEnv;
    await databaseHelper.resetTestDB();
    await app.close();
    server.close();
  });

  beforeEach(async () => {
    await databaseHelper.resetTestDB();
    setCampaignDates(campaignStart, campaignEnd);
    recommendationsMock.ensureFreshPool
      .mockReset()
      .mockResolvedValue(undefined);
    recommendationsMock.findRecommendationsByUserId
      .mockReset()
      .mockResolvedValue([]);
  });

  const createCoach = (props: Partial<User> = {}) =>
    usersHelper.createLoggedInUser({
      role: UserRoles.COACH,
      zone: ZoneName.IDF,
      ...props,
    });

  const createCandidate = (
    props: Partial<User> = {},
    profile: Partial<UserProfile> = {}
  ) =>
    usersHelper.createLoggedInUser(
      { role: UserRoles.CANDIDATE, zone: ZoneName.IDF, ...props },
      { userProfile: { unavailableAt: null, ...profile } }
    );

  /** Gives a candidate `count` conversations with other users. */
  const addConversations = async (candidate: LoggedInUser, count: number) => {
    for (let i = 0; i < count; i++) {
      const other = await usersHelper.createLoggedInUser({
        role: UserRoles.COACH,
      });
      const conversation = await conversationFactory.create({});
      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [candidate.user.id, other.user.id]
      );
    }
  };

  const writeMessageBeforeCampaign = async (coach: LoggedInUser) => {
    const other = await createCandidate();
    const conversation = await conversationFactory.create({});
    await messagingHelper.associationParticipantsToConversation(
      conversation.id,
      [coach.user.id, other.user.id]
    );
    const message = await messagingHelper.createMessage(
      conversation.id,
      coach.user.id
    );
    await messageModel.sequelize?.query(
      'UPDATE "Messages" SET "createdAt" = :date WHERE id = :id',
      {
        replacements: {
          date: moment(campaignStart).subtract(2, 'days').toDate(),
          id: message.id,
        },
      }
    );
  };

  const getCampaign = async (user: LoggedInUser) =>
    request(server)
      .get('/support-campaign')
      .set('authorization', `Bearer ${user.token}`);

  const send = async (
    user: LoggedInUser,
    candidateIds: string[],
    content = 'Bonjour {prénom}, belle année !'
  ) =>
    request(server)
      .post('/support-campaign/send')
      .set('authorization', `Bearer ${user.token}`)
      .send({ content, candidateIds });

  describe('utils', () => {
    it('reads the campaign period and tells whether it is active', () => {
      const start = new Date('2026-12-04T00:00:00Z');
      const end = new Date('2027-01-06T00:00:00Z');
      const period = getSupportCampaignPeriod({
        SUPPORT_CAMPAIGN_START_AT: start.toISOString(),
        SUPPORT_CAMPAIGN_END_AT: end.toISOString(),
      });
      expect(period).toEqual({ startAt: start, endAt: end });
      expect(
        isSupportCampaignActive(new Date('2026-12-03T23:59:59Z'), period)
      ).toBe(false);
      expect(
        isSupportCampaignActive(new Date('2026-12-20T00:00:00Z'), period)
      ).toBe(true);
      expect(isSupportCampaignActive(end, period)).toBe(false);
    });

    it('is inactive when a date is missing, invalid or inverted', () => {
      expect(
        getSupportCampaignPeriod({ SUPPORT_CAMPAIGN_START_AT: '2026-12-04' })
      ).toBeNull();
      expect(
        getSupportCampaignPeriod({
          SUPPORT_CAMPAIGN_START_AT: 'not a date',
          SUPPORT_CAMPAIGN_END_AT: '2027-01-06',
        })
      ).toBeNull();
      expect(
        getSupportCampaignPeriod({
          SUPPORT_CAMPAIGN_START_AT: '2027-01-06',
          SUPPORT_CAMPAIGN_END_AT: '2026-12-04',
        })
      ).toBeNull();
      expect(isSupportCampaignActive(new Date(), null)).toBe(false);
    });

    it('builds the default message of the spec', () => {
      expect(buildSupportCampaignDefaultMessage('Camille')).toBe(
        [
          'Bonjour {prénom},',
          '',
          "Je suis Camille, coach bénévole sur Entourage Pro. En cette fin d'année, je voulais simplement vous adresser un mot de soutien.",
          '',
          'Chercher un emploi demande du courage et de la persévérance. Je vous souhaite une belle année et plein de réussite dans vos projets professionnels.',
          '',
          'Meilleurs vœux,',
          'Camille',
        ].join('\n')
      );
    });

    it('replaces every {prénom} and leaves other braces untouched', () => {
      expect(
        personalizeSupportCampaignMessage(
          'Bonjour {prénom} ! {{firstName}} {prénom}',
          'Samir'
        )
      ).toBe('Bonjour Samir ! {{firstName}} Samir');
    });
  });

  describe('GET /support-campaign - access', () => {
    it('refuses anonymous users and non coaches', async () => {
      expect((await request(server).get('/support-campaign')).status).toBe(401);
      expect((await getCampaign(await createCandidate())).status).toBe(403);
      expect(
        (
          await getCampaign(
            await usersHelper.createLoggedInUser({ role: UserRoles.ADMIN })
          )
        ).status
      ).toBe(403);
    });

    it('is inactive outside the campaign period', async () => {
      setCampaignDates(undefined, undefined);
      const response = await getCampaign(await createCoach());
      expect(response.status).toBe(200);
      expect(response.body.status).toBe('inactive');
    });

    it('opens the campaign to a coach without campaign send, with the default message', async () => {
      const coach = await createCoach({ firstName: 'Camille' });
      const response = await getCampaign(coach);
      expect(response.status).toBe(200);
      expect(response.body.status).toBe('available');
      expect(response.body.defaultMessage).toBe(
        buildSupportCampaignDefaultMessage('Camille')
      );
    });

    it('opens the campaign to a coach who wrote before the campaign', async () => {
      const coach = await createCoach();
      await writeMessageBeforeCampaign(coach);
      expect((await getCampaign(coach)).body.status).toBe('available');
    });

    it('opens the campaign to a coach who writes elsewhere during the campaign', async () => {
      const coach = await createCoach();
      const other = await createCandidate();
      const conversation = await conversationFactory.create({});
      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [coach.user.id, other.user.id]
      );
      await messagingHelper.createMessage(conversation.id, coach.user.id);
      expect((await getCampaign(coach)).body.status).toBe('available');
    });

    it('opens the campaign to a coach registered long ago', async () => {
      const coach = await createCoach();
      await userModel.sequelize?.query(
        'UPDATE "Users" SET "createdAt" = :date WHERE id = :id',
        {
          replacements: {
            date: moment(campaignStart).subtract(3, 'years').toDate(),
            id: coach.user.id,
          },
        }
      );
      expect((await getCampaign(coach)).body.status).toBe('available');
    });

    it('opens the campaign to a coach without completed eLearning', async () => {
      const coach = await createCoach({ elearningCompletedAt: null });
      expect((await getCampaign(coach)).body.status).toBe('available');
    });
  });

  describe('GET /support-campaign - candidates', () => {
    it('offers available candidates of the zone with eLearning, least solicited first', async () => {
      const coach = await createCoach();
      const busy = await createCandidate();
      await addConversations(busy, 2);
      const quiet = await createCandidate();
      await createCandidate({}, { unavailableAt: new Date() });
      await createCandidate({ elearningCompletedAt: null });
      await createCandidate({ zone: ZoneName.AURA });

      const response = await getCampaign(coach);
      expect(response.body.isOtherZones).toBe(false);
      expect(
        response.body.candidates.map(({ id }: { id: string }) => id)
      ).toEqual([quiet.user.id, busy.user.id]);
    });

    it('treats an empty zone as the same zone', async () => {
      const coach = await createCoach({ zone: null as unknown as ZoneName });
      const noZone = await createCandidate({
        zone: null as unknown as ZoneName,
      });
      await createCandidate({ zone: ZoneName.AURA });
      const response = await getCampaign(coach);
      expect(response.body.isOtherZones).toBe(false);
      expect(
        response.body.candidates.map(({ id }: { id: string }) => id)
      ).toEqual([noZone.user.id]);
    });

    it('offers at most 7 candidates', async () => {
      const coach = await createCoach();
      for (let i = 0; i < 9; i++) {
        await createCandidate();
      }
      expect((await getCampaign(coach)).body.candidates).toHaveLength(7);
    });

    it('offers other zones, and says so, when the zone has no candidate', async () => {
      const coach = await createCoach();
      const elsewhere = await createCandidate({ zone: ZoneName.AURA });
      const response = await getCampaign(coach);
      expect(response.body.isOtherZones).toBe(true);
      expect(
        response.body.candidates.map(({ id }: { id: string }) => id)
      ).toEqual([elsewhere.user.id]);
    });

    it('takes the candidates from the recommendation pool when there is one', async () => {
      const coach = await createCoach();
      await userProfileModel.update(
        { embeddingPendingAt: null },
        { where: { userId: coach.user.id } }
      );
      const recommended = await createCandidate();
      await createCandidate(); // eligible but not recommended
      recommendationsMock.findRecommendationsByUserId.mockResolvedValue([
        { recommendedUserId: recommended.user.id },
      ]);

      const response = await getCampaign(coach);
      expect(recommendationsMock.ensureFreshPool).toHaveBeenCalled();
      expect(
        response.body.candidates.map(({ id }: { id: string }) => id)
      ).toEqual([recommended.user.id]);
    });
  });

  describe('GET /support-campaign/status', () => {
    const getStatus = async (user: LoggedInUser) =>
      request(server)
        .get('/support-campaign/status')
        .set('authorization', `Bearer ${user.token}`);

    it('gives the banner state without computing the candidates', async () => {
      const coach = await createCoach();
      await createCandidate();
      const response = await getStatus(coach);
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: 'available' });
      expect(recommendationsMock.ensureFreshPool).not.toHaveBeenCalled();
    });

    it('is sent after the send, inactive outside the period, refused to others', async () => {
      const coach = await createCoach();
      const candidate = await createCandidate();
      await send(coach, [candidate.user.id]);
      expect((await getStatus(coach)).body).toEqual({ status: 'sent' });

      setCampaignDates(undefined, undefined);
      expect((await getStatus(coach)).body).toEqual({ status: 'inactive' });

      expect((await getStatus(await createCandidate())).status).toBe(403);
    });
  });

  describe('POST /support-campaign/send', () => {
    it('creates one individual conversation per candidate, with their own first name', async () => {
      const coach = await createCoach();
      const candidates = [
        await createCandidate({ firstName: 'Samir' }),
        await createCandidate({ firstName: 'Nadia' }),
        await createCandidate({ firstName: 'Joseph' }),
      ];

      const response = await send(
        coach,
        candidates.map(({ user }) => user.id)
      );
      expect(response.status).toBe(200);
      expect(response.body.failed).toEqual([]);
      expect(
        response.body.sent.map(
          ({ firstName }: { firstName: string }) => firstName
        )
      ).toEqual(['Samir', 'Nadia', 'Joseph']);

      const conversationIds = response.body.sent.map(
        ({ conversationId }: { conversationId: string }) => conversationId
      );
      expect(new Set(conversationIds).size).toBe(3);
      const messages = await messageModel.findAll({
        where: { authorId: coach.user.id },
      });
      expect(messages.map(({ content }) => content).sort()).toEqual(
        [
          'Bonjour Joseph, belle année !',
          'Bonjour Nadia, belle année !',
          'Bonjour Samir, belle année !',
        ].sort()
      );
      const conversations = await conversationModel.findAll({
        where: { id: conversationIds },
      });
      expect(conversations.every(({ type }) => type === 'direct')).toBe(true);
      expect(await sendModel.count({ where: { coachId: coach.user.id } })).toBe(
        3
      );
    });

    it('sends the text modified by the coach', async () => {
      const coach = await createCoach();
      const candidate = await createCandidate({ firstName: 'Awa' });
      await send(coach, [candidate.user.id], 'Mon propre mot pour {prénom}');
      const message = await messageModel.findOne({
        where: { authorId: coach.user.id },
      });
      expect(message?.content).toBe('Mon propre mot pour Awa');
    });

    it('sends to 7 candidates even after other conversations the same day', async () => {
      const coach = await createCoach();
      await addConversations(coach, 5);
      const candidates = [];
      for (let i = 0; i < 7; i++) {
        candidates.push(await createCandidate());
      }
      const response = await send(
        coach,
        candidates.map(({ user }) => user.id)
      );
      expect(response.status).toBe(200);
      expect(response.body.sent).toHaveLength(7);
    });

    it('lets a coach without eLearning send', async () => {
      const coach = await createCoach({ elearningCompletedAt: null });
      const candidate = await createCandidate();
      const response = await send(coach, [candidate.user.id]);
      expect(response.status).toBe(200);
      expect(response.body.sent).toHaveLength(1);
    });

    it('still refuses a new conversation outside the campaign for a coach without eLearning', async () => {
      const coach = await createCoach({ elearningCompletedAt: null });
      const candidate = await createCandidate();
      const response = await request(server)
        .post('/messaging/messages')
        .set('authorization', `Bearer ${coach.token}`)
        .send({ content: 'Bonjour', participantIds: [candidate.user.id] });
      expect(response.status).toBe(401);
    });

    it('cites only the candidates who received the message', async () => {
      const coach = await createCoach();
      const ok = await createCandidate({ firstName: 'Élodie' });
      const noElearning = await createCandidate({ elearningCompletedAt: null });
      const response = await send(coach, [ok.user.id, noElearning.user.id]);
      expect(response.status).toBe(200);
      expect(response.body.sent).toEqual([
        expect.objectContaining({
          candidateId: ok.user.id,
          firstName: 'Élodie',
        }),
      ]);
      expect(response.body.failed).toEqual([noElearning.user.id]);
    });

    it('does not use up the campaign when nothing was sent', async () => {
      const coach = await createCoach();
      const noElearning = await createCandidate({ elearningCompletedAt: null });
      const response = await send(coach, [noElearning.user.id]);
      expect(response.body.sent).toEqual([]);
      expect((await getCampaign(coach)).body.status).toBe('available');
    });

    it('allows a single send, then shows the recipients', async () => {
      const coach = await createCoach();
      const first = await createCandidate({ firstName: 'Thomas' });
      const second = await createCandidate();
      expect((await send(coach, [first.user.id])).status).toBe(200);
      expect((await send(coach, [second.user.id])).status).toBe(409);

      const campaign = await getCampaign(coach);
      expect(campaign.body.status).toBe('sent');
      expect(campaign.body.recipients).toEqual([
        expect.objectContaining({
          candidateId: first.user.id,
          firstName: 'Thomas',
        }),
      ]);
    });

    it('sends only once when two calls arrive together', async () => {
      const coach = await createCoach();
      const first = await createCandidate();
      const second = await createCandidate();
      const responses = await Promise.all([
        send(coach, [first.user.id]),
        send(coach, [second.user.id]),
      ]);
      expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
      expect(await sendModel.count({ where: { coachId: coach.user.id } })).toBe(
        1
      );
    });

    it('lets more coaches send at once than the database pool has connections', async () => {
      // The default Sequelize pool holds 5 connections
      const coaches = [];
      for (let i = 0; i < 6; i++) {
        coaches.push({
          coach: await createCoach(),
          candidates: [await createCandidate(), await createCandidate()],
        });
      }
      const responses = await Promise.all(
        coaches.map(({ coach, candidates }) =>
          send(
            coach,
            candidates.map(({ user }) => user.id)
          )
        )
      );
      responses.forEach((response) => {
        expect(response.status).toBe(200);
        expect(response.body.sent).toHaveLength(2);
      });
    });

    it('answers 503 instead of hanging when Redis does not answer', async () => {
      const coach = await createCoach();
      const candidate = await createCandidate();
      const redis = app.get(REDIS_CLIENT);
      redis.set.mockImplementationOnce(() => new Promise(() => undefined));
      const response = await send(coach, [candidate.user.id]);
      expect(response.status).toBe(503);
      expect(await sendModel.count({ where: { coachId: coach.user.id } })).toBe(
        0
      );
    });

    it('releases the lock after a send, without touching a lock it does not own', async () => {
      const coach = await createCoach();
      const candidate = await createCandidate();
      const redis = app.get(REDIS_CLIENT);
      await send(coach, [candidate.user.id]);
      expect(await redis.get(`support-campaign:send:${coach.user.id}`)).toBe(
        null
      );
      expect(redis.eval).toHaveBeenCalled();
    });

    it('refuses a send outside the period, and invalid bodies', async () => {
      const coach = await createCoach();
      const candidate = await createCandidate();

      expect((await send(coach, [])).status).toBe(400);
      expect(
        (
          await send(
            coach,
            Array.from({ length: 8 }, () => candidate.user.id)
          )
        ).status
      ).toBe(400);

      setCampaignDates(undefined, undefined);
      expect((await send(coach, [candidate.user.id])).status).toBe(403);
    });

    it('lets a coach who already wrote before the campaign send', async () => {
      const coach = await createCoach();
      await writeMessageBeforeCampaign(coach);
      const candidate = await createCandidate();
      const response = await send(coach, [candidate.user.id]);
      expect(response.status).toBe(200);
      expect(response.body.sent).toHaveLength(1);
    });

    it('lets the candidate reply and the coach answer', async () => {
      const coach = await createCoach({ elearningCompletedAt: null });
      const candidate = await createCandidate();
      const response = await send(coach, [candidate.user.id]);
      const { conversationId } = response.body.sent[0];

      const reply = await request(server)
        .post('/messaging/messages')
        .set('authorization', `Bearer ${candidate.token}`)
        .send({ content: 'Merci beaucoup !', conversationId });
      expect(reply.status).toBe(201);

      const answer = await request(server)
        .post('/messaging/messages')
        .set('authorization', `Bearer ${coach.token}`)
        .send({ content: 'Avec plaisir', conversationId });
      expect(answer.status).toBe(201);
    });
  });
});
