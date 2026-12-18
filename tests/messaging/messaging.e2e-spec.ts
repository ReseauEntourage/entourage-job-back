import { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { UsersHelper, LoggedInUser } from '../users/users.helper';
import { SlackService } from 'src/external-services/slack/slack.service';
import { MessagingController } from 'src/messaging/messaging.controller';
import { MessagingService } from 'src/messaging/messaging.service';
import { encodeMessageCursor } from 'src/messaging/messaging.utils';
import {
  ConversationActivityStatus,
  ConversationStage,
  ConversationType,
} from 'src/messaging/models/conversation.model';
import { QueuesService } from 'src/queues/producers/queues.service';
import { Jobs } from 'src/queues/queues.types';
import { Report } from 'src/reports/models';
import { ReportStatuses, ReportTargetTypes } from 'src/reports/reports.types';
import { User } from 'src/users/models';
import { UserRoles } from 'src/users/users.types';
import { APIResponse } from 'src/utils/types';
import { StaffContactGroup, ZoneName } from 'src/utils/types/zones.types';
import { CustomTestingModule } from 'tests/custom-testing.module';
import { DatabaseHelper } from 'tests/database.helper';
import { SlackMocks } from 'tests/mocks.types';
import { QueuesServiceMock } from 'tests/queues/queues.service.mock';
import { UserFactory } from 'tests/users/user.factory';
import {
  createZoneReferentLines,
  getZoneReferentKey,
  getZoneReferentsHelperDeps,
  ZoneReferentsHelperDeps,
} from 'tests/zone-referents/zone-referents.helper';
import { ConversationFactory } from './conversation.factory';
import { MessagingHelper } from './messaging.helper';

// Configuration
const NB_CONVERSATIONS = 3;

describe('MESSAGING', () => {
  let app: INestApplication;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let server: any;

  let databaseHelper: DatabaseHelper;
  let messagingHelper: MessagingHelper;
  let usersHelper: UsersHelper;
  let zoneReferentsDeps: ZoneReferentsHelperDeps;
  let conversationFactory: ConversationFactory;
  let userFactory: UserFactory;
  let loggedInCandidate: LoggedInUser;
  let loggedInCoach: LoggedInUser;
  let loggedInReferer: LoggedInUser;
  let loggedInOtherCandidate: LoggedInUser;
  let messagingService: MessagingService;
  let queuesService: QueuesService;
  let reportModel: typeof Report;
  let userModel: typeof User;

  const setZone = (loggedInUser: LoggedInUser, zone: ZoneName) =>
    userModel.update({ zone }, { where: { id: loggedInUser.user.id } });

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [CustomTestingModule],
    })
      .overrideProvider(QueuesService)
      .useClass(QueuesServiceMock)
      .overrideProvider(SlackService)
      .useValue(SlackMocks)
      .compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    server = app.getHttpServer();

    messagingService = app.get(MessagingService);
    queuesService = app.get(QueuesService);
    reportModel = app.get(getModelToken(Report));
    userModel = app.get(getModelToken(User));

    databaseHelper = moduleFixture.get<DatabaseHelper>(DatabaseHelper);
    usersHelper = moduleFixture.get<UsersHelper>(UsersHelper);
    zoneReferentsDeps = getZoneReferentsHelperDeps(moduleFixture);
    messagingHelper = moduleFixture.get<MessagingHelper>(MessagingHelper);
    conversationFactory =
      moduleFixture.get<ConversationFactory>(ConversationFactory);
    userFactory = moduleFixture.get<UserFactory>(UserFactory);
  });

  afterAll(async () => {
    await app.close();
    server.close();
  });

  beforeEach(async () => {
    // Create the logged in candidate
    loggedInCandidate = await usersHelper.createLoggedInUser({
      role: UserRoles.CANDIDATE,
    });
    loggedInCoach = await usersHelper.createLoggedInUser({
      role: UserRoles.COACH,
    });
    loggedInReferer = await usersHelper.createLoggedInUser({
      role: UserRoles.REFERER,
    });

    loggedInOtherCandidate = await usersHelper.createLoggedInUser({
      role: UserRoles.CANDIDATE,
    });
  });

  afterEach(async () => {
    await databaseHelper.resetTestDB();
  });

  /**
   * CRUD Messages
   */
  describe('CRUD Messages', () => {
    describe('C - Create Messages - /messaging/messages', () => {
      it('should return 201 and not create a new conversation when posting with participantIds if an exact conversation already exists', async () => {
        // Create the conversation
        let conversation = await conversationFactory.create();

        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCandidate.user.id, loggedInCoach.user.id]
        );
        const nbConversationBefore = await messagingHelper.countConversation();

        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              participantIds: [loggedInCoach.user.id],
            })
            .set('authorization', `Bearer ${loggedInCandidate.token}`);

        const nbConversationAfter = await messagingHelper.countConversation();
        conversation = await messagingHelper.findConversation(conversation.id);

        expect(response.status).toBe(201);
        expect(nbConversationAfter).toBe(nbConversationBefore);
        expect(conversation.messages.length).toBe(1);
      });

      it('should return 201 but not create a conversation if a conversation between coach and candidate already exists', async () => {
        // Create the conversation
        const conversation = await conversationFactory.create();

        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCandidate.user.id, loggedInCoach.user.id]
        );
        const nbConversationBefore = await messagingHelper.countConversation();

        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              conversationId: conversation.id,
            })
            .set('authorization', `Bearer ${loggedInCandidate.token}`);
        const nbConversation = await messagingHelper.countConversation();
        expect(response.status).toBe(201);
        expect(nbConversation).toBe(nbConversationBefore);
        expect(nbConversation).toBe(1);
      });

      it('should return 201 but not create a conversation if a conversation between referer and candidate already exists', async () => {
        // Create the conversation
        const conversation = await conversationFactory.create();

        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCandidate.user.id, loggedInReferer.user.id]
        );
        const nbConversationBefore = await messagingHelper.countConversation();

        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              conversationId: conversation.id,
            })
            .set('authorization', `Bearer ${loggedInCandidate.token}`);
        const nbConversation = await messagingHelper.countConversation();
        expect(response.status).toBe(201);
        expect(nbConversation).toBe(nbConversationBefore);
        expect(nbConversation).toBe(1);
      });

      it('should return 201 and create a message in the conversation between candidate and coach (sent by candidate)', async () => {
        // Create the conversation
        let conversation = await conversationFactory.create();

        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCandidate.user.id, loggedInCoach.user.id]
        );

        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              conversationId: conversation.id,
            })
            .set('authorization', `Bearer ${loggedInCandidate.token}`);

        conversation = await messagingHelper.findConversation(conversation.id);

        expect(response.status).toBe(201);
        expect(conversation.messages.length).toBe(1);
      });

      it('should return 201 and create a message in the conversation between candidate and coach (sent by coach)', async () => {
        // Create the conversation
        let conversation = await conversationFactory.create();

        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCandidate.user.id, loggedInCoach.user.id]
        );

        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              conversationId: conversation.id,
            })
            .set('authorization', `Bearer ${loggedInCoach.token}`);

        conversation = await messagingHelper.findConversation(conversation.id);
        expect(response.status).toBe(201);
        expect(conversation.messages.length).toBe(1);
      });

      it('should return 201 and create a message in the conversation between candidate and referer (sent by candidate)', async () => {
        // Create the conversation
        let conversation = await conversationFactory.create();

        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCandidate.user.id, loggedInReferer.user.id]
        );

        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              conversationId: conversation.id,
            })
            .set('authorization', `Bearer ${loggedInCandidate.token}`);

        conversation = await messagingHelper.findConversation(conversation.id);
        expect(response.status).toBe(201);
        expect(conversation.messages.length).toBe(1);
      });

      it('should return 201 and create a message in the conversation between candidate and referer (sent by referer)', async () => {
        // Create the conversation
        let conversation = await conversationFactory.create();

        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCandidate.user.id, loggedInReferer.user.id]
        );

        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              conversationId: conversation.id,
            })
            .set('authorization', `Bearer ${loggedInReferer.token}`);

        conversation = await messagingHelper.findConversation(conversation.id);
        expect(response.status).toBe(201);
        expect(conversation.messages.length).toBe(1);
      });

      it('should return 201 and create a message in the conversation between coach and referer (sent by coach)', async () => {
        // Create the conversation
        let conversation = await conversationFactory.create();

        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCoach.user.id, loggedInReferer.user.id]
        );

        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              conversationId: conversation.id,
            })
            .set('authorization', `Bearer ${loggedInCoach.token}`);

        conversation = await messagingHelper.findConversation(conversation.id);
        expect(response.status).toBe(201);
        expect(conversation.messages.length).toBe(1);
      });

      it('should return 201 and create a message in the conversation between coach and referer (sent by referer)', async () => {
        // Create the conversation
        let conversation = await conversationFactory.create();

        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCoach.user.id, loggedInReferer.user.id]
        );

        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              conversationId: conversation.id,
            })
            .set('authorization', `Bearer ${loggedInReferer.token}`);

        conversation = await messagingHelper.findConversation(conversation.id);
        expect(response.status).toBe(201);
        expect(conversation.messages.length).toBe(1);
      });

      it('should return 401 if the user is not a participant of the conversation', async () => {
        // Create the conversation
        const conversation = await conversationFactory.create();

        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInOtherCandidate.user.id, loggedInCoach.user.id]
        );

        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              conversationId: conversation.id,
            })
            .set('authorization', `Bearer ${loggedInCandidate.token}`);

        expect(response.status).toBe(401);
      });

      describe('Elearning completion gate', () => {
        it('should return 401 and not create a conversation when the author has not completed elearning', async () => {
          const loggedInIneligibleCandidate =
            await usersHelper.createLoggedInUser({
              role: UserRoles.CANDIDATE,
              elearningCompletedAt: null,
            });
          const nbConversationBefore =
            await messagingHelper.countConversation();

          const response: APIResponse<MessagingController['postMessage']> =
            await request(server)
              .post(`/messaging/messages`)
              .send({
                content: 'Super message',
                participantIds: [loggedInCoach.user.id],
              })
              .set(
                'authorization',
                `Bearer ${loggedInIneligibleCandidate.token}`
              );

          const nbConversationAfter = await messagingHelper.countConversation();

          expect(response.status).toBe(401);
          expect(
            (response.body as unknown as { message: string }).message
          ).toMatch(/formation/i);
          expect(nbConversationAfter).toBe(nbConversationBefore);
        });

        it('should return 401 and not create a conversation when the recipient has not completed elearning, without revealing the reason', async () => {
          const loggedInIneligibleCoach = await usersHelper.createLoggedInUser({
            role: UserRoles.COACH,
            elearningCompletedAt: null,
          });
          const nbConversationBefore =
            await messagingHelper.countConversation();

          const response: APIResponse<MessagingController['postMessage']> =
            await request(server)
              .post(`/messaging/messages`)
              .send({
                content: 'Super message',
                participantIds: [loggedInIneligibleCoach.user.id],
              })
              .set('authorization', `Bearer ${loggedInCandidate.token}`);

          const nbConversationAfter = await messagingHelper.countConversation();

          expect(response.status).toBe(401);
          expect(
            (response.body as unknown as { message: string }).message
          ).not.toMatch(/formation/i);
          expect(nbConversationAfter).toBe(nbConversationBefore);
        });

        it('should return 201 and create a conversation when both the author and the recipient have completed elearning', async () => {
          const response: APIResponse<MessagingController['postMessage']> =
            await request(server)
              .post(`/messaging/messages`)
              .send({
                content: 'Super message',
                participantIds: [loggedInCoach.user.id],
              })
              .set('authorization', `Bearer ${loggedInCandidate.token}`);

          expect(response.status).toBe(201);
        });

        it('should return 201 when replying to an existing conversation, regardless of elearning completion', async () => {
          const loggedInIneligibleCandidate =
            await usersHelper.createLoggedInUser({
              role: UserRoles.CANDIDATE,
              elearningCompletedAt: null,
            });
          const conversation = await conversationFactory.create();
          await messagingHelper.associationParticipantsToConversation(
            conversation.id,
            [loggedInIneligibleCandidate.user.id, loggedInCoach.user.id]
          );

          const response: APIResponse<MessagingController['postMessage']> =
            await request(server)
              .post(`/messaging/messages`)
              .send({
                content: 'Super message',
                conversationId: conversation.id,
              })
              .set(
                'authorization',
                `Bearer ${loggedInIneligibleCandidate.token}`
              );

          expect(response.status).toBe(201);
        });

        it('should return 201 and create a conversation when the author is Admin, even if the recipient has not completed elearning', async () => {
          const loggedInAdmin = await usersHelper.createLoggedInUser({
            role: UserRoles.ADMIN,
          });
          const loggedInIneligibleCoach = await usersHelper.createLoggedInUser({
            role: UserRoles.COACH,
            elearningCompletedAt: null,
          });

          const response: APIResponse<MessagingController['postMessage']> =
            await request(server)
              .post(`/messaging/messages`)
              .send({
                content: 'Super message',
                participantIds: [loggedInIneligibleCoach.user.id],
              })
              .set('authorization', `Bearer ${loggedInAdmin.token}`);

          expect(response.status).toBe(201);
        });

        it('should not throw when a message is sent by an Admin author to an ineligible recipient, matching the staff welcome message job path', async () => {
          const admin = await usersHelper.createLoggedInUser({
            role: UserRoles.ADMIN,
          });
          const ineligibleCandidate = await usersHelper.createLoggedInUser({
            role: UserRoles.CANDIDATE,
            elearningCompletedAt: null,
          });

          // Mirrors the call made by processSendStaffMessagingMessage
          // (work-queue.processor.ts): a staff account creates a new
          // conversation with a recipient that has not completed elearning.
          await expect(
            messagingService.createMessageWithConversation(
              {
                content: 'Message de bienvenue',
                participantIds: [ineligibleCandidate.user.id],
              },
              admin.user.id
            )
          ).resolves.toBeDefined();
        });
      });

      it('should return 400 if neither the participantIds nor the conversationId is provided', async () => {
        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
            })
            .set('authorization', `Bearer ${loggedInCandidate.token}`);
        expect(response.status).toBe(400);
      });

      it('should return 400 when the message is empty', async () => {
        // Create the conversation
        const conversation = await conversationFactory.create();

        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCandidate.user.id, loggedInCoach.user.id]
        );

        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              conversationId: conversation.id,
              content: '',
            })
            .set('authorization', `Bearer ${loggedInCandidate.token}`);
        expect(response.status).toBe(400);
      });

      it('should return 429 when create an 8th conversation', async () => {
        // Create the coachs
        const coachs = await databaseHelper.createEntities(userFactory, 7, {
          role: UserRoles.COACH,
        });

        // Create the conversations
        const conversations = await databaseHelper.createEntities(
          conversationFactory,
          7
        );
        // And link the conversations to the coachs and the logged in candidate
        const linkPromises = conversations.map((conversation, idx) =>
          messagingHelper.associationParticipantsToConversation(
            conversation.id,
            [loggedInCandidate.user.id, coachs[idx].id]
          )
        );
        await Promise.all(linkPromises);

        // Add messages to the conversations
        const messagePromises = conversations.map((conversation) =>
          messagingHelper.addMessagesToConversation(
            2,
            conversation.id,
            loggedInCandidate.user.id
          )
        );

        await Promise.all(messagePromises);

        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              participantIds: [loggedInCoach.user.id],
            })
            .set('authorization', `Bearer ${loggedInCandidate.token}`);
        expect(response.status).toBe(429);
      });

      it('should return 201 when create a 7th conversation', async () => {
        // Create the coachs
        const coachs = await databaseHelper.createEntities(userFactory, 6, {
          role: UserRoles.COACH,
        });

        // Create the conversations
        const conversations = await databaseHelper.createEntities(
          conversationFactory,
          6
        );
        // And link the conversations to the coachs and the logged in candidate
        const linkPromises = conversations.map((conversation, idx) =>
          messagingHelper.associationParticipantsToConversation(
            conversation.id,
            [loggedInCandidate.user.id, coachs[idx].id]
          )
        );
        await Promise.all(linkPromises);

        // Add messages to the conversations
        const messagePromises = conversations.map((conversation) =>
          messagingHelper.addMessagesToConversation(
            2,
            conversation.id,
            loggedInCandidate.user.id
          )
        );

        await Promise.all(messagePromises);

        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              participantIds: [loggedInCoach.user.id],
            })
            .set('authorization', `Bearer ${loggedInCandidate.token}`);
        expect(response.status).toBe(201);
      });
    });
  });

  /**
   * CRUD Conversations
   */
  describe('CRUD Conversations', () => {
    describe('C - Create conversations - /messaging/messages', () => {
      it('should return 201 and create a conversation if no conversation between coach and candidate doesn t exists (initiated by Candidate)', async () => {
        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              participantIds: [loggedInCoach.user.id],
            })
            .set('authorization', `Bearer ${loggedInCandidate.token}`);
        const nbConversation = await messagingHelper.countConversation();
        expect(response.status).toBe(201);
        expect(nbConversation).toBe(1);
      });

      it('should return 201 and create a conversation if no conversation between coach and candidate doesn t exists (initiated by Coach)', async () => {
        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              participantIds: [loggedInCandidate.user.id],
            })
            .set('authorization', `Bearer ${loggedInCoach.token}`);
        const nbConversation = await messagingHelper.countConversation();
        expect(response.status).toBe(201);
        expect(nbConversation).toBe(1);
      });

      it('should return 201 and create a conversation if no conversation between coach and referer doesn t exists (initiated by Referer)', async () => {
        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              participantIds: [loggedInCoach.user.id],
            })
            .set('authorization', `Bearer ${loggedInReferer.token}`);
        const nbConversation = await messagingHelper.countConversation();
        expect(response.status).toBe(201);
        expect(nbConversation).toBe(1);
      });

      it('should return 201 and create a conversation if no conversation between coach and referer doesn t exists (initiated by Coach)', async () => {
        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              participantIds: [loggedInReferer.user.id],
            })
            .set('authorization', `Bearer ${loggedInCoach.token}`);
        const nbConversation = await messagingHelper.countConversation();
        expect(response.status).toBe(201);
        expect(nbConversation).toBe(1);
      });

      it('should return 201 and create a conversation if no conversation between candidate and referer doesn t exists (initiated by Candidate)', async () => {
        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              participantIds: [loggedInCandidate.user.id],
            })
            .set('authorization', `Bearer ${loggedInReferer.token}`);
        const nbConversation = await messagingHelper.countConversation();
        expect(response.status).toBe(201);
        expect(nbConversation).toBe(1);
      });

      it('should return 201 and create a conversation if no conversation between candidate and referer doesn t exists (initiated by Referer)', async () => {
        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              participantIds: [loggedInCandidate.user.id],
            })
            .set('authorization', `Bearer ${loggedInReferer.token}`);
        const nbConversation = await messagingHelper.countConversation();
        expect(response.status).toBe(201);
        expect(nbConversation).toBe(1);
      });

      it('should return 201 and create a conversation if no conversation between candidate and referer doesn t exists (initiated by Candidate)', async () => {
        const response: APIResponse<MessagingController['postMessage']> =
          await request(server)
            .post(`/messaging/messages`)
            .send({
              content: 'Super message',
              participantIds: [loggedInReferer.user.id],
            })
            .set('authorization', `Bearer ${loggedInCandidate.token}`);
        const nbConversation = await messagingHelper.countConversation();
        expect(response.status).toBe(201);
        expect(nbConversation).toBe(1);
      });
    });

    describe('R - Read conversations', () => {
      let coachs: User[];
      beforeEach(async () => {
        coachs = await databaseHelper.createEntities(
          userFactory,
          NB_CONVERSATIONS,
          {
            role: UserRoles.COACH,
          }
        );
      });

      describe('R - Read conversations - /messaging/conversations', () => {
        it('should return 401 if no token provided', async () => {
          const response = await request(server).get(
            `/messaging/conversations`
          );
          expect(response.status).toBe(401);
        });

        describe('Contexte : 1 Candidate -> Coach (x NB_CONVERSATIONS)', () => {
          beforeEach(async () => {
            // Create the conversations
            const conversations = await databaseHelper.createEntities(
              conversationFactory,
              NB_CONVERSATIONS
            );
            // And link the conversations to the coachs and the logged in candidate
            const linkPromises = conversations.map((conversation, idx) =>
              messagingHelper.associationParticipantsToConversation(
                conversation.id,
                [loggedInCandidate.user.id, coachs[idx].id]
              )
            );
            await Promise.all(linkPromises);

            // Add messages to the conversations
            const messagePromises = conversations.map((conversation) =>
              messagingHelper.addMessagesToConversation(
                2,
                conversation.id,
                loggedInCandidate.user.id
              )
            );

            await Promise.all(messagePromises);
          });

          it('should return 200 and all conversations when logged as candidate', async () => {
            const response: APIResponse<
              MessagingController['getConversations']
            > = await request(server)
              .get(`/messaging/conversations`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`);

            expect(response.status).toBe(200);
            expect(response.body.length).toBe(NB_CONVERSATIONS);
          });

          it('should not return conversation from other users', async () => {
            const response: APIResponse<
              MessagingController['getConversations']
            > = await request(server)
              .get(`/messaging/conversations`)
              .set('authorization', `Bearer ${loggedInOtherCandidate.token}`);

            expect(response.status).toBe(200);
            expect(response.body.length).toBe(0);
          });
        });

        describe('Contexte : 1 Candidate -> 1 Coach', () => {
          it('should return 200 and all conversations when logged as coach', async () => {
            const conversation = await conversationFactory.create();
            await messagingHelper.associationParticipantsToConversation(
              conversation.id,
              [loggedInCandidate.user.id, loggedInCoach.user.id]
            );

            const response: APIResponse<
              MessagingController['getConversations']
            > = await request(server)
              .get(`/messaging/conversations`)
              .set('authorization', `Bearer ${loggedInCoach.token}`);

            expect(response.status).toBe(200);
            expect(response.body.length).toBe(1);
          });
        });

        describe('Contexte : 1 Candidate -> 1 Referer', () => {
          it('should return 200 and all conversations when logged as referer', async () => {
            const conversation = await conversationFactory.create();
            await messagingHelper.associationParticipantsToConversation(
              conversation.id,
              [loggedInCandidate.user.id, loggedInReferer.user.id]
            );

            const response: APIResponse<
              MessagingController['getConversations']
            > = await request(server)
              .get(`/messaging/conversations`)
              .set('authorization', `Bearer ${loggedInReferer.token}`);

            expect(response.status).toBe(200);
            expect(response.body.length).toBe(1);
          });
        });
      });

      describe('R - Read conversation - /messaging/conversations/:id', () => {
        it('should return the conversation (conversation without message)', async () => {
          const conversation = await conversationFactory.create();

          await messagingHelper.associationParticipantsToConversation(
            conversation.id,
            [loggedInCandidate.user.id, loggedInCoach.user.id]
          );

          const response: APIResponse<MessagingController['getConversation']> =
            await request(server)
              .get(`/messaging/conversations/${conversation.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`);

          expect(response.status).toBe(200);
          expect(response.body.id).toBe(conversation.id);
          expect(response.body.messages.length).toBe(0);
        });

        it('should return the conversation (conversation with messages)', async () => {
          const conversation = await conversationFactory.create();

          await messagingHelper.associationParticipantsToConversation(
            conversation.id,
            [loggedInCandidate.user.id, loggedInCoach.user.id]
          );

          await messagingHelper.addMessagesToConversation(
            2,
            conversation.id,
            loggedInCandidate.user.id
          );

          const response: APIResponse<MessagingController['getConversation']> =
            await request(server)
              .get(`/messaging/conversations/${conversation.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`);

          expect(response.status).toBe(200);
          expect(response.body.id).toBe(conversation.id);
          expect(response.body.messages.length).toBe(2);
        });

        it('should return the conversation only with the messages in the conversation', async () => {
          const conversation = await conversationFactory.create();
          const secondConversation = await conversationFactory.create();

          await messagingHelper.associationParticipantsToConversation(
            conversation.id,
            [loggedInCandidate.user.id, coachs[0].id]
          );
          await messagingHelper.associationParticipantsToConversation(
            secondConversation.id,
            [loggedInCandidate.user.id, coachs[1].id]
          );

          await messagingHelper.addMessagesToConversation(
            2,
            conversation.id,
            loggedInCandidate.user.id
          );
          await messagingHelper.addMessagesToConversation(
            5,
            secondConversation.id,
            coachs[1].id
          );

          const response: APIResponse<MessagingController['getConversation']> =
            await request(server)
              .get(`/messaging/conversations/${conversation.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`);

          expect(response.status).toBe(200);
          expect(response.body.id).toBe(conversation.id);
          expect(response.body.messages.length).toBe(2);
        });

        it('should return 401 if the user is not a participant of the conversation', async () => {
          const conversation = await conversationFactory.create();

          await messagingHelper.associationParticipantsToConversation(
            conversation.id,
            [loggedInOtherCandidate.user.id, loggedInCoach.user.id]
          );

          const response: APIResponse<MessagingController['getConversation']> =
            await request(server)
              .get(`/messaging/conversations/${conversation.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`);

          expect(response.status).toBe(401);
        });

        it('should return 401 if the user is not logged in', async () => {
          const conversation = await conversationFactory.create();

          await messagingHelper.associationParticipantsToConversation(
            conversation.id,
            [loggedInCandidate.user.id, loggedInCoach.user.id]
          );

          const response = await request(server).get(
            `/messaging/conversations/${conversation.id}`
          );

          expect(response.status).toBe(401);
        });

        describe('Pagination', () => {
          // Oldest first, spaced one minute apart, to control ordering deterministically.
          const createSequentialMessages = async (
            conversationId: string,
            authorId: string,
            count: number
          ) => {
            const messages = [];
            for (let i = 0; i < count; i++) {
              messages.push(
                await messagingHelper.createMessage(conversationId, authorId, {
                  createdAt: new Date(Date.now() - (count - i) * 60000),
                  updatedAt: new Date(Date.now() - (count - i) * 60000),
                })
              );
            }
            return messages;
          };

          it('should return only the 30 most recent messages when no cursor is provided', async () => {
            const conversation = await conversationFactory.create();
            await messagingHelper.associationParticipantsToConversation(
              conversation.id,
              [loggedInCandidate.user.id, loggedInCoach.user.id]
            );
            const messages = await createSequentialMessages(
              conversation.id,
              loggedInCandidate.user.id,
              35
            );

            const response: APIResponse<
              MessagingController['getConversation']
            > = await request(server)
              .get(`/messaging/conversations/${conversation.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`);

            expect(response.status).toBe(200);
            expect(response.body.messages.length).toBe(30);
            // Messages are returned newest-first.
            expect(response.body.messages[0].id).toBe(messages[34].id);
            expect(response.body.messages[29].id).toBe(messages[5].id);
          });

          it('should return the 30 messages preceding the given `before` cursor', async () => {
            const conversation = await conversationFactory.create();
            await messagingHelper.associationParticipantsToConversation(
              conversation.id,
              [loggedInCandidate.user.id, loggedInCoach.user.id]
            );
            const messages = await createSequentialMessages(
              conversation.id,
              loggedInCandidate.user.id,
              35
            );
            const oldestLoadedMessage = messages[5]; // 30th (index 5..34) message currently loaded
            const cursor = encodeMessageCursor({
              createdAt: new Date(oldestLoadedMessage.createdAt),
              id: oldestLoadedMessage.id,
            });

            const response: APIResponse<
              MessagingController['getConversation']
            > = await request(server)
              .get(
                `/messaging/conversations/${conversation.id}?before=${cursor}`
              )
              .set('authorization', `Bearer ${loggedInCandidate.token}`);

            expect(response.status).toBe(200);
            expect(response.body.messages.length).toBe(5);
            expect(response.body.messages[0].id).toBe(messages[4].id);
            expect(response.body.messages[4].id).toBe(messages[0].id);
          });

          it('should return every message after the given `after` cursor, unbounded', async () => {
            const conversation = await conversationFactory.create();
            await messagingHelper.associationParticipantsToConversation(
              conversation.id,
              [loggedInCandidate.user.id, loggedInCoach.user.id]
            );
            const messages = await createSequentialMessages(
              conversation.id,
              loggedInCandidate.user.id,
              35
            );
            const lastKnownMessage = messages[4];
            const cursor = encodeMessageCursor({
              createdAt: new Date(lastKnownMessage.createdAt),
              id: lastKnownMessage.id,
            });

            const response: APIResponse<
              MessagingController['getConversation']
            > = await request(server)
              .get(
                `/messaging/conversations/${conversation.id}?after=${cursor}`
              )
              .set('authorization', `Bearer ${loggedInCandidate.token}`);

            expect(response.status).toBe(200);
            expect(response.body.messages.length).toBe(30);
            expect(response.body.messages[0].id).toBe(messages[34].id);
            expect(response.body.messages[29].id).toBe(messages[5].id);
          });

          it('should return 400 for an invalid cursor', async () => {
            const conversation = await conversationFactory.create();
            await messagingHelper.associationParticipantsToConversation(
              conversation.id,
              [loggedInCandidate.user.id, loggedInCoach.user.id]
            );

            const response = await request(server)
              .get(
                `/messaging/conversations/${conversation.id}?before=not-a-cursor`
              )
              .set('authorization', `Bearer ${loggedInCandidate.token}`);

            expect(response.status).toBe(400);
          });

          it('should return 400 when both before and after are provided', async () => {
            const conversation = await conversationFactory.create();
            await messagingHelper.associationParticipantsToConversation(
              conversation.id,
              [loggedInCandidate.user.id, loggedInCoach.user.id]
            );
            const message = await messagingHelper.createMessage(
              conversation.id,
              loggedInCandidate.user.id
            );
            const cursor = encodeMessageCursor({
              createdAt: new Date(message.createdAt),
              id: message.id,
            });

            const response = await request(server)
              .get(
                `/messaging/conversations/${conversation.id}?before=${cursor}&after=${cursor}`
              )
              .set('authorization', `Bearer ${loggedInCandidate.token}`);

            expect(response.status).toBe(400);
          });

          it('should cap `after` results to the messages nearest the cursor, not the newest ones, once the cap is exceeded', async () => {
            const conversation = await conversationFactory.create();
            await messagingHelper.associationParticipantsToConversation(
              conversation.id,
              [loggedInCandidate.user.id, loggedInCoach.user.id]
            );
            const messages = await createSequentialMessages(
              conversation.id,
              loggedInCandidate.user.id,
              210
            );
            const lastKnownMessage = messages[4];
            const cursor = encodeMessageCursor({
              createdAt: new Date(lastKnownMessage.createdAt),
              id: lastKnownMessage.id,
            });

            const response: APIResponse<
              MessagingController['getConversation']
            > = await request(server)
              .get(
                `/messaging/conversations/${conversation.id}?after=${cursor}`
              )
              .set('authorization', `Bearer ${loggedInCandidate.token}`);

            expect(response.status).toBe(200);
            expect(response.body.messages.length).toBe(200);
            // Newest-first: the 200 messages nearest the cursor are
            // [5..204], not the 200 most recent ones ([10..209]) — a
            // naive DESC-ordered query with a limit would instead return
            // the latter, silently dropping everything right after the
            // cursor.
            expect(response.body.messages[0].id).toBe(messages[204].id);
            expect(response.body.messages[199].id).toBe(messages[5].id);
          });

          it('should not mark the conversation as seen', async () => {
            const conversation = await conversationFactory.create();
            await messagingHelper.associationParticipantsToConversation(
              conversation.id,
              [loggedInCandidate.user.id, loggedInCoach.user.id]
            );
            await messagingHelper.createMessage(
              conversation.id,
              loggedInCoach.user.id
            );

            await request(server)
              .get(`/messaging/conversations/${conversation.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`);

            const participant =
              await messagingHelper.findConversationParticipant(
                conversation.id,
                loggedInCandidate.user.id
              );
            expect(participant.seenAt).toBeNull();
          });
        });
      });

      describe('U - Mark conversation as seen - /messaging/conversations/:id/seen', () => {
        it('should return 201 and set seenAt to now', async () => {
          const conversation = await conversationFactory.create();
          await messagingHelper.associationParticipantsToConversation(
            conversation.id,
            [loggedInCandidate.user.id, loggedInCoach.user.id]
          );

          const response = await request(server)
            .post(`/messaging/conversations/${conversation.id}/seen`)
            .set('authorization', `Bearer ${loggedInCandidate.token}`);

          expect(response.status).toBe(201);
          const participant = await messagingHelper.findConversationParticipant(
            conversation.id,
            loggedInCandidate.user.id
          );
          expect(participant.seenAt).not.toBeNull();
        });

        it('should return 201 and update seenAt again when called with no new message', async () => {
          const conversation = await conversationFactory.create();
          await messagingHelper.associationParticipantsToConversation(
            conversation.id,
            [loggedInCandidate.user.id, loggedInCoach.user.id]
          );

          await request(server)
            .post(`/messaging/conversations/${conversation.id}/seen`)
            .set('authorization', `Bearer ${loggedInCandidate.token}`);
          const firstSeenAt = (
            await messagingHelper.findConversationParticipant(
              conversation.id,
              loggedInCandidate.user.id
            )
          ).seenAt;

          const response = await request(server)
            .post(`/messaging/conversations/${conversation.id}/seen`)
            .set('authorization', `Bearer ${loggedInCandidate.token}`);

          expect(response.status).toBe(201);
          const secondSeenAt = (
            await messagingHelper.findConversationParticipant(
              conversation.id,
              loggedInCandidate.user.id
            )
          ).seenAt;
          expect(secondSeenAt.getTime()).toBeGreaterThanOrEqual(
            firstSeenAt.getTime()
          );
        });

        it('should return 401 if the user is not a participant of the conversation', async () => {
          const conversation = await conversationFactory.create();
          await messagingHelper.associationParticipantsToConversation(
            conversation.id,
            [loggedInOtherCandidate.user.id, loggedInCoach.user.id]
          );

          const response = await request(server)
            .post(`/messaging/conversations/${conversation.id}/seen`)
            .set('authorization', `Bearer ${loggedInCandidate.token}`);

          expect(response.status).toBe(401);
        });

        it('should return 401 if the user is not logged in', async () => {
          const conversation = await conversationFactory.create();
          await messagingHelper.associationParticipantsToConversation(
            conversation.id,
            [loggedInCandidate.user.id, loggedInCoach.user.id]
          );

          const response = await request(server).post(
            `/messaging/conversations/${conversation.id}/seen`
          );

          expect(response.status).toBe(401);
        });
      });
    });
  });

  describe('getAllMutuallyRepliedConversations', () => {
    const daysAgo = (days: number, hours = 0) =>
      new Date(Date.now() - (days * 24 + hours) * 60 * 60 * 1000);

    it('should return the conversation when every participant has sent at least one message and the mutual-reply date is in the window', async () => {
      const conversation = await conversationFactory.create();

      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );

      await messagingHelper.createMessage(
        conversation.id,
        loggedInCandidate.user.id,
        {
          createdAt: daysAgo(20),
          updatedAt: daysAgo(20),
        }
      );
      await messagingHelper.createMessage(
        conversation.id,
        loggedInCoach.user.id,
        {
          createdAt: daysAgo(15, 12),
          updatedAt: daysAgo(15, 12),
        }
      );

      const results =
        await messagingService.getAllMutuallyRepliedConversations(15);
      const resultIds = results.map((c) => c.id);

      expect(resultIds).toContain(conversation.id);
      const returnedConversation = results.find(
        (c) => c.id === conversation.id
      );
      expect(returnedConversation?.participants?.length).toBe(2);
    });

    it('should not return the conversation when at least one participant has never sent a message', async () => {
      const conversation = await conversationFactory.create();

      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );

      await messagingHelper.createMessage(
        conversation.id,
        loggedInCandidate.user.id,
        {
          createdAt: daysAgo(15, 12),
          updatedAt: daysAgo(15, 12),
        }
      );

      const results =
        await messagingService.getAllMutuallyRepliedConversations(15);
      const resultIds = results.map((c) => c.id);

      expect(resultIds).not.toContain(conversation.id);
    });

    it('should respect daysSinceMutualReply parameter (different windows return different conversations)', async () => {
      const conversation10Days = await conversationFactory.create();
      await messagingHelper.associationParticipantsToConversation(
        conversation10Days.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );
      await messagingHelper.createMessage(
        conversation10Days.id,
        loggedInCandidate.user.id,
        {
          createdAt: daysAgo(30),
          updatedAt: daysAgo(30),
        }
      );
      await messagingHelper.createMessage(
        conversation10Days.id,
        loggedInCoach.user.id,
        {
          createdAt: daysAgo(10, 12),
          updatedAt: daysAgo(10, 12),
        }
      );

      const conversation15Days = await conversationFactory.create();
      await messagingHelper.associationParticipantsToConversation(
        conversation15Days.id,
        [loggedInCandidate.user.id, loggedInReferer.user.id]
      );
      await messagingHelper.createMessage(
        conversation15Days.id,
        loggedInCandidate.user.id,
        {
          createdAt: daysAgo(40),
          updatedAt: daysAgo(40),
        }
      );
      await messagingHelper.createMessage(
        conversation15Days.id,
        loggedInReferer.user.id,
        {
          createdAt: daysAgo(15, 12),
          updatedAt: daysAgo(15, 12),
        }
      );

      const results10 =
        await messagingService.getAllMutuallyRepliedConversations(10);
      expect(results10.map((c) => c.id)).toContain(conversation10Days.id);
      expect(results10.map((c) => c.id)).not.toContain(conversation15Days.id);

      const results15 =
        await messagingService.getAllMutuallyRepliedConversations(15);
      expect(results15.map((c) => c.id)).toContain(conversation15Days.id);
      expect(results15.map((c) => c.id)).not.toContain(conversation10Days.id);
    });

    it('should exclude conversations with admins by default, but include them when excludeConversationsWithAdmin=false', async () => {
      const loggedInAdmin = await usersHelper.createLoggedInUser({
        role: UserRoles.ADMIN,
      });

      const conversationWithAdmin = await conversationFactory.create();
      await messagingHelper.associationParticipantsToConversation(
        conversationWithAdmin.id,
        [loggedInCandidate.user.id, loggedInAdmin.user.id]
      );

      await messagingHelper.createMessage(
        conversationWithAdmin.id,
        loggedInCandidate.user.id,
        {
          createdAt: daysAgo(20),
          updatedAt: daysAgo(20),
        }
      );
      await messagingHelper.createMessage(
        conversationWithAdmin.id,
        loggedInAdmin.user.id,
        {
          createdAt: daysAgo(15, 12),
          updatedAt: daysAgo(15, 12),
        }
      );

      const resultsExcluded =
        await messagingService.getAllMutuallyRepliedConversations(15);
      expect(resultsExcluded.map((c) => c.id)).not.toContain(
        conversationWithAdmin.id
      );

      const resultsIncluded =
        await messagingService.getAllMutuallyRepliedConversations(15, false);
      expect(resultsIncluded.map((c) => c.id)).toContain(
        conversationWithAdmin.id
      );
    });
  });

  /**
   * CRUD - Report
   */
  describe('CRUD - Report', () => {
    it('should 201 when a candidate report a conversation', async () => {
      const conversation = await conversationFactory.create();

      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );

      const response: APIResponse<MessagingController['reportMessageAbuse']> =
        await request(server)
          .post(`/messaging/conversations/${conversation.id}/report`)
          .set('authorization', `Bearer ${loggedInCandidate.token}`)
          .send({
            reason: 'SPAM',
            comment: 'Cette personne fait du spam',
          });

      expect(response.status).toBe(201);
    });

    it('should 201 when a coach report a conversation', async () => {
      const conversation = await conversationFactory.create();

      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );

      const response: APIResponse<MessagingController['reportMessageAbuse']> =
        await request(server)
          .post(`/messaging/conversations/${conversation.id}/report`)
          .set('authorization', `Bearer ${loggedInCoach.token}`)
          .send({
            reason: 'SPAM',
            comment: 'Cette personne fait du spam',
          });

      expect(response.status).toBe(201);
    });

    it('should 201 when a referer report a conversation', async () => {
      const conversation = await conversationFactory.create();

      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInReferer.user.id]
      );

      const response: APIResponse<MessagingController['reportMessageAbuse']> =
        await request(server)
          .post(`/messaging/conversations/${conversation.id}/report`)
          .set('authorization', `Bearer ${loggedInReferer.token}`)
          .send({
            reason: 'SPAM',
            comment: 'Cette personne fait du spam',
          });

      expect(response.status).toBe(201);
    });

    it('should return 401 if the user is not a participant of the conversation', async () => {
      const conversation = await conversationFactory.create();

      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInOtherCandidate.user.id, loggedInCoach.user.id]
      );

      const response: APIResponse<MessagingController['reportMessageAbuse']> =
        await request(server)
          .post(`/messaging/conversations/${conversation.id}/report`)
          .set('authorization', `Bearer ${loggedInCandidate.token}`)
          .send({
            reason: 'SPAM',
            comment: 'Cette personne fait du spam',
          });

      expect(response.status).toBe(401);
    });

    it('should 201 when the comment is not provided', async () => {
      const conversation = await conversationFactory.create();

      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );

      const response: APIResponse<MessagingController['reportMessageAbuse']> =
        await request(server)
          .post(`/messaging/conversations/${conversation.id}/report`)
          .set('authorization', `Bearer ${loggedInCandidate.token}`)
          .send({
            reason: 'SPAM',
          });

      expect(response.status).toBe(201);
    });

    it('should return 400 if the reason is missing or not in the list', async () => {
      const conversation = await conversationFactory.create();
      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );
      const report = (body: object) =>
        request(server)
          .post(`/messaging/conversations/${conversation.id}/report`)
          .set('authorization', `Bearer ${loggedInCandidate.token}`)
          .send(body);

      expect((await report({ comment: 'Sans motif' })).status).toBe(400);
      expect((await report({ reason: 'Motif libre' })).status).toBe(400);
      expect(
        (await report({ reason: 'SPAM', comment: 'a'.repeat(1001) })).status
      ).toBe(400);
      expect(await reportModel.count()).toBe(0);
    });

    describe('Storage', () => {
      it('should save the report with the zone of the other participant of a conversation between two people', async () => {
        await setZone(loggedInCandidate, ZoneName.IDF);
        await setZone(loggedInCoach, ZoneName.AURA);
        const conversation = await conversationFactory.create();
        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCandidate.user.id, loggedInCoach.user.id]
        );

        const response = await request(server)
          .post(`/messaging/conversations/${conversation.id}/report`)
          .set('authorization', `Bearer ${loggedInCandidate.token}`)
          .send({ reason: 'INSULTS', comment: '  Propos insultants  ' });

        expect(response.status).toBe(201);
        const reports = await reportModel.findAll();
        expect(reports).toHaveLength(1);
        expect(reports[0]).toMatchObject({
          targetType: ReportTargetTypes.CONVERSATION,
          targetId: conversation.id,
          reporterId: loggedInCandidate.user.id,
          reason: 'INSULTS',
          comment: 'Propos insultants',
          status: ReportStatuses.PENDING,
          zone: ZoneName.AURA,
        });
        expect(response.body).toEqual({ id: reports[0].id });
      });

      it('should save the report of a group conversation with the zone of the reporter', async () => {
        await setZone(loggedInCandidate, ZoneName.NORD);
        await setZone(loggedInCoach, ZoneName.AURA);
        const conversation = await conversationFactory.create({
          type: ConversationType.GROUP,
        });
        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [
            loggedInCandidate.user.id,
            loggedInCoach.user.id,
            loggedInOtherCandidate.user.id,
          ]
        );

        const response = await request(server)
          .post(`/messaging/conversations/${conversation.id}/report`)
          .set('authorization', `Bearer ${loggedInCandidate.token}`)
          .send({ reason: 'SPAM' });

        expect(response.status).toBe(201);
        const [report] = await reportModel.findAll();
        expect(report.zone).toBe(ZoneName.NORD);
      });

      it('should refuse a second report while the first is still to handle with a 409, then accept it once handled', async () => {
        const conversation = await conversationFactory.create();
        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCandidate.user.id, loggedInCoach.user.id]
        );
        const report = () =>
          request(server)
            .post(`/messaging/conversations/${conversation.id}/report`)
            .set('authorization', `Bearer ${loggedInCandidate.token}`)
            .send({ reason: 'SPAM' });

        expect((await report()).status).toBe(201);
        jest.clearAllMocks();
        expect((await report()).status).toBe(409);
        expect(await reportModel.count()).toBe(1);
        expect(SlackMocks.postModerationAlert).not.toHaveBeenCalled();

        await reportModel.update(
          { status: ReportStatuses.RESOLVED },
          { where: {} }
        );
        expect((await report()).status).toBe(201);
        expect(await reportModel.count()).toBe(2);
      });

      it('should send no email, and alert Slack with a link to the page of the report', async () => {
        const addToWorkQueue = jest.spyOn(queuesService, 'addToWorkQueue');
        jest.clearAllMocks();
        const conversation = await conversationFactory.create();
        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCandidate.user.id, loggedInCoach.user.id]
        );

        const response = await request(server)
          .post(`/messaging/conversations/${conversation.id}/report`)
          .set('authorization', `Bearer ${loggedInCandidate.token}`)
          .send({ reason: 'FRAUD', comment: 'Offre frauduleuse' });

        expect(response.status).toBe(201);
        expect(addToWorkQueue).not.toHaveBeenCalledWith(
          Jobs.SEND_MAIL,
          expect.anything()
        );
        const [slackMsgConfig] = (SlackMocks.generateSlackBlockMsg as jest.Mock)
          .mock.calls[0];
        expect(slackMsgConfig.actions).toEqual([
          expect.objectContaining({
            label: 'Marquer comme traité',
            url: `${process.env.FRONT_URL}/backoffice/admin/signalements/CONVERSATION/${conversation.id}?action=resolve`,
            style: 'primary',
          }),
          expect.objectContaining({
            label: 'Voir la fiche',
            url: `${process.env.FRONT_URL}/backoffice/admin/signalements/CONVERSATION/${conversation.id}`,
          }),
        ]);
        const contents = slackMsgConfig.msgParts.map(
          ({ content }: { content: string }) => content
        );
        expect(contents).toContain('Raison du signalement : Arnaque');
        expect(contents).toContain('Commentaire : Offre frauduleuse');
        expect(SlackMocks.postModerationAlert).toHaveBeenCalledTimes(1);
        addToWorkQueue.mockRestore();
      });

      it('should save the report even when Slack fails', async () => {
        (SlackMocks.postModerationAlert as jest.Mock).mockRejectedValueOnce(
          new Error('Slack down')
        );
        const conversation = await conversationFactory.create();
        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCandidate.user.id, loggedInCoach.user.id]
        );

        const response = await request(server)
          .post(`/messaging/conversations/${conversation.id}/report`)
          .set('authorization', `Bearer ${loggedInCandidate.token}`)
          .send({ reason: 'SPAM' });

        expect(response.status).toBe(201);
        expect(await reportModel.count()).toBe(1);
      });
    });

    describe('Slack referents tagging', () => {
      const CANDIDATE_REFERENT_SLACK_EMAIL = 'candidate-referent@slack.test';
      const COACH_REFERENT_SLACK_EMAIL = 'coach-referent@slack.test';

      const reportAs = (token: string, conversationId: string) =>
        request(server)
          .post(`/messaging/conversations/${conversationId}/report`)
          .set('authorization', `Bearer ${token}`)
          .send({
            reason: 'FRAUD',
            comment: 'Offre frauduleuse',
          });

      const getTaggedReferents = (): string | undefined => {
        const [slackMsgConfig] = (SlackMocks.generateSlackBlockMsg as jest.Mock)
          .mock.calls[0];
        return slackMsgConfig.context.find(
          (item: { title: string }) => item.title === '👮 Référent(s)'
        )?.content;
      };

      beforeEach(async () => {
        jest.clearAllMocks();
        (SlackMocks.getUserIdByEmail as jest.Mock).mockImplementation(
          async (email: string) => `U-${email}`
        );
        await createZoneReferentLines(zoneReferentsDeps, {
          onlyLines: [
            getZoneReferentKey(ZoneName.IDF, StaffContactGroup.CANDIDATE),
            getZoneReferentKey(ZoneName.IDF, StaffContactGroup.COACH),
          ],
          accountEmails: {
            [getZoneReferentKey(ZoneName.IDF, StaffContactGroup.CANDIDATE)]:
              CANDIDATE_REFERENT_SLACK_EMAIL,
            [getZoneReferentKey(ZoneName.IDF, StaffContactGroup.COACH)]:
              COACH_REFERENT_SLACK_EMAIL,
          },
        });
      });

      afterEach(async () => {
        (SlackMocks.getUserIdByEmail as jest.Mock).mockReset();
        // The lines are emptied by the next reset of the DB: the registry
        // must not keep serving them to the other tests
        await zoneReferentsDeps.zoneReferentModel.destroy({ where: {} });
        await zoneReferentsDeps.registry.reload();
      });

      it('should tag the referents of every participant, reporter included', async () => {
        const conversation = await conversationFactory.create();
        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCandidate.user.id, loggedInCoach.user.id]
        );

        const response = await reportAs(
          loggedInCandidate.token,
          conversation.id
        );

        expect(response.status).toBe(201);
        expect(getTaggedReferents()?.split(', ').sort()).toEqual(
          [
            `<@U-${CANDIDATE_REFERENT_SLACK_EMAIL}>`,
            `<@U-${COACH_REFERENT_SLACK_EMAIL}>`,
          ].sort()
        );
      });

      it('should tag the referent of a participant whose account was deleted', async () => {
        const conversation = await conversationFactory.create();
        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCandidate.user.id, loggedInCoach.user.id]
        );
        await userFactory.delete(loggedInCoach.user.id);

        const response = await reportAs(
          loggedInCandidate.token,
          conversation.id
        );

        expect(response.status).toBe(201);
        expect(getTaggedReferents()).toContain(
          `<@U-${COACH_REFERENT_SLACK_EMAIL}>`
        );
      });

      it('should tag a referent shared by several participants only once', async () => {
        const conversation = await conversationFactory.create();
        await messagingHelper.associationParticipantsToConversation(
          conversation.id,
          [loggedInCandidate.user.id, loggedInOtherCandidate.user.id]
        );

        const response = await reportAs(
          loggedInCandidate.token,
          conversation.id
        );

        expect(response.status).toBe(201);
        expect(getTaggedReferents()).toBe(
          `<@U-${CANDIDATE_REFERENT_SLACK_EMAIL}>`
        );
        expect(SlackMocks.getUserIdByEmail).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('getMirrorRoleConversationCount', () => {
    it('should not count a group conversation with mutual exchange and a mirror role participant', async () => {
      const conversation = await conversationFactory.create({
        type: ConversationType.GROUP,
      });

      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [
          loggedInCandidate.user.id,
          loggedInCoach.user.id,
          loggedInOtherCandidate.user.id,
        ]
      );
      await messagingHelper.createMessage(
        conversation.id,
        loggedInCandidate.user.id
      );
      await messagingHelper.createMessage(
        conversation.id,
        loggedInCoach.user.id
      );
      await messagingHelper.createMessage(
        conversation.id,
        loggedInOtherCandidate.user.id
      );

      const count = await messagingService.getMirrorRoleConversationCount(
        loggedInCandidate.user.id,
        UserRoles.CANDIDATE
      );

      expect(count).toBe(0);
    });

    it('should count a direct conversation with mutual exchange and a mirror role participant', async () => {
      const conversation = await conversationFactory.create({
        type: ConversationType.DIRECT,
      });

      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );
      await messagingHelper.createMessage(
        conversation.id,
        loggedInCandidate.user.id
      );
      await messagingHelper.createMessage(
        conversation.id,
        loggedInCoach.user.id
      );

      const count = await messagingService.getMirrorRoleConversationCount(
        loggedInCandidate.user.id,
        UserRoles.CANDIDATE
      );

      expect(count).toBe(1);
    });

    it('should count an available mirror role participant when onlyAvailableMirrorParticipant is true', async () => {
      const availableCoach = await usersHelper.createLoggedInUser(
        { role: UserRoles.COACH },
        { userProfile: { unavailableAt: null } }
      );
      const conversation = await conversationFactory.create({
        type: ConversationType.DIRECT,
      });

      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, availableCoach.user.id]
      );
      await messagingHelper.createMessage(
        conversation.id,
        loggedInCandidate.user.id
      );
      await messagingHelper.createMessage(
        conversation.id,
        availableCoach.user.id
      );

      const count = await messagingService.getMirrorRoleConversationCount(
        loggedInCandidate.user.id,
        UserRoles.CANDIDATE,
        undefined,
        { onlyAvailableMirrorParticipant: true }
      );

      expect(count).toBe(1);
    });

    it('should exclude an unavailable mirror role participant when onlyAvailableMirrorParticipant is true', async () => {
      const unavailableCoach = await usersHelper.createLoggedInUser(
        { role: UserRoles.COACH },
        { userProfile: { unavailableAt: new Date() } }
      );
      const conversation = await conversationFactory.create({
        type: ConversationType.DIRECT,
      });

      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, unavailableCoach.user.id]
      );
      await messagingHelper.createMessage(
        conversation.id,
        loggedInCandidate.user.id
      );
      await messagingHelper.createMessage(
        conversation.id,
        unavailableCoach.user.id
      );

      const count = await messagingService.getMirrorRoleConversationCount(
        loggedInCandidate.user.id,
        UserRoles.CANDIDATE,
        undefined,
        { onlyAvailableMirrorParticipant: true }
      );

      expect(count).toBe(0);
    });
  });

  describe('getMirrorRoleConversationCount with onlyLongTermSupport', () => {
    const createMutualConversation = async (
      candidateId: string,
      coachId: string,
      stage: ConversationStage
    ) => {
      const conversation = await conversationFactory.create({
        type: ConversationType.DIRECT,
        stage,
      });
      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [candidateId, coachId]
      );
      await messagingHelper.createMessage(conversation.id, candidateId);
      await messagingHelper.createMessage(conversation.id, coachId);
      return conversation;
    };

    it('should count a LONG_TERM_SUPPORT conversation', async () => {
      await createMutualConversation(
        loggedInCandidate.user.id,
        loggedInCoach.user.id,
        ConversationStage.LONG_TERM_SUPPORT
      );

      const count = await messagingService.getMirrorRoleConversationCount(
        loggedInCandidate.user.id,
        UserRoles.CANDIDATE,
        undefined,
        { onlyLongTermSupport: true }
      );

      expect(count).toBe(1);
    });

    it.each([
      ConversationStage.CONTACT_ESTABLISHED,
      ConversationStage.FIRST_CONTACT_INITIATED,
    ])('should exclude a %s conversation', async (stage) => {
      await createMutualConversation(
        loggedInCandidate.user.id,
        loggedInCoach.user.id,
        stage
      );

      const count = await messagingService.getMirrorRoleConversationCount(
        loggedInCandidate.user.id,
        UserRoles.CANDIDATE,
        undefined,
        { onlyLongTermSupport: true }
      );

      expect(count).toBe(0);
    });

    it('should still count a mutual CONTACT_ESTABLISHED conversation without the option (achievement behavior)', async () => {
      await createMutualConversation(
        loggedInCandidate.user.id,
        loggedInCoach.user.id,
        ConversationStage.CONTACT_ESTABLISHED
      );

      const count = await messagingService.getMirrorRoleConversationCount(
        loggedInCandidate.user.id,
        UserRoles.CANDIDATE,
        6
      );

      expect(count).toBe(1);
    });

    it('should combine with onlyAvailableMirrorParticipant', async () => {
      const unavailableCoach = await usersHelper.createLoggedInUser(
        { role: UserRoles.COACH },
        { userProfile: { unavailableAt: new Date() } }
      );
      const availableCoach = await usersHelper.createLoggedInUser(
        { role: UserRoles.COACH },
        { userProfile: { unavailableAt: null } }
      );
      await createMutualConversation(
        loggedInCandidate.user.id,
        unavailableCoach.user.id,
        ConversationStage.LONG_TERM_SUPPORT
      );
      await createMutualConversation(
        loggedInCandidate.user.id,
        availableCoach.user.id,
        ConversationStage.LONG_TERM_SUPPORT
      );

      const count = await messagingService.getMirrorRoleConversationCount(
        loggedInCandidate.user.id,
        UserRoles.CANDIDATE,
        undefined,
        { onlyAvailableMirrorParticipant: true, onlyLongTermSupport: true }
      );

      expect(count).toBe(1);
    });
  });

  describe('Conversation pipeline recompute on new message', () => {
    // The pipeline recompute is triggered fire-and-forget from
    // transaction.afterCommit() (see MessagingService.createMessage), so it
    // may still be in flight when the HTTP response comes back. Poll for it.
    const waitForStage = async (
      conversationId: string,
      expectedStage: ConversationStage
    ) => {
      const maxAttempts = 20;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const conversation =
          await messagingHelper.findConversation(conversationId);
        if (conversation.stage === expectedStage) {
          return conversation;
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error(
        `Conversation ${conversationId} never reached stage ${expectedStage}`
      );
    };

    it('should update stage and activityStatus of the conversation after a new message', async () => {
      const conversation = await conversationFactory.create();
      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );

      await request(server)
        .post(`/messaging/messages`)
        .send({
          content: 'Bonjour',
          conversationId: conversation.id,
        })
        .set('authorization', `Bearer ${loggedInCandidate.token}`);

      const firstUpdate = await waitForStage(
        conversation.id,
        ConversationStage.FIRST_CONTACT_INITIATED
      );
      expect(firstUpdate.activityStatus).toBe(
        ConversationActivityStatus.ACTIVE
      );

      await request(server)
        .post(`/messaging/messages`)
        .send({
          content: 'Bonjour à vous',
          conversationId: conversation.id,
        })
        .set('authorization', `Bearer ${loggedInCoach.token}`);

      await waitForStage(
        conversation.id,
        ConversationStage.CONTACT_ESTABLISHED
      );
    });
  });

  describe('Archivage - /messaging/conversations/:conversationId/archive|unarchive', () => {
    it('should archive the conversation for the requesting participant only', async () => {
      const conversation = await conversationFactory.create();
      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );

      const response = await request(server)
        .post(`/messaging/conversations/${conversation.id}/archive`)
        .set('authorization', `Bearer ${loggedInCandidate.token}`);

      expect(response.status).toBe(201);

      const conversationsForCandidate =
        await messagingService.getConversationsForUser(
          loggedInCandidate.user.id
        );
      const conversationsForCoach =
        await messagingService.getConversationsForUser(loggedInCoach.user.id);

      expect(
        conversationsForCandidate.find((c) => c.id === conversation.id)
          ?.archivedAt
      ).not.toBeNull();
      expect(
        conversationsForCoach.find((c) => c.id === conversation.id)?.archivedAt
      ).toBeNull();
    });

    it('should unarchive a conversation previously archived by the requesting participant', async () => {
      const conversation = await conversationFactory.create();
      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );

      await request(server)
        .post(`/messaging/conversations/${conversation.id}/archive`)
        .set('authorization', `Bearer ${loggedInCandidate.token}`);

      const response = await request(server)
        .post(`/messaging/conversations/${conversation.id}/unarchive`)
        .set('authorization', `Bearer ${loggedInCandidate.token}`);

      expect(response.status).toBe(201);

      const conversationsForCandidate =
        await messagingService.getConversationsForUser(
          loggedInCandidate.user.id
        );
      expect(
        conversationsForCandidate.find((c) => c.id === conversation.id)
          ?.archivedAt
      ).toBeNull();
    });

    it('should return 401 when the requesting user is not a participant of the conversation', async () => {
      const conversation = await conversationFactory.create();
      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInOtherCandidate.user.id, loggedInCoach.user.id]
      );

      const response = await request(server)
        .post(`/messaging/conversations/${conversation.id}/archive`)
        .set('authorization', `Bearer ${loggedInCandidate.token}`);

      expect(response.status).toBe(401);
    });

    it('should still allow both participants to send and receive messages in an archived conversation', async () => {
      const conversation = await conversationFactory.create();
      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );

      await request(server)
        .post(`/messaging/conversations/${conversation.id}/archive`)
        .set('authorization', `Bearer ${loggedInCandidate.token}`);

      const candidateMessageResponse = await request(server)
        .post(`/messaging/messages`)
        .send({
          content: 'Toujours là malgré l’archivage',
          conversationId: conversation.id,
        })
        .set('authorization', `Bearer ${loggedInCandidate.token}`);
      expect(candidateMessageResponse.status).toBe(201);

      const coachMessageResponse = await request(server)
        .post(`/messaging/messages`)
        .send({
          content: 'Bien reçu !',
          conversationId: conversation.id,
        })
        .set('authorization', `Bearer ${loggedInCoach.token}`);
      expect(coachMessageResponse.status).toBe(201);

      const updatedConversation = await messagingHelper.findConversation(
        conversation.id
      );
      expect(updatedConversation.messages.length).toBe(2);
    });

    it('should count an archived conversation as unseen once it receives a new message', async () => {
      const conversation = await conversationFactory.create();
      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );

      // Sending this message also marks the conversation as seen for the
      // candidate (see setConversationHasSeen in createMessage), giving a
      // clean "seen" baseline before archiving.
      await request(server)
        .post(`/messaging/messages`)
        .send({
          content: 'Premier message',
          conversationId: conversation.id,
        })
        .set('authorization', `Bearer ${loggedInCandidate.token}`);

      await request(server)
        .post(`/messaging/conversations/${conversation.id}/archive`)
        .set('authorization', `Bearer ${loggedInCandidate.token}`);

      const countBefore = await messagingService.getUnseenConversationsCount(
        loggedInCandidate.user.id
      );
      expect(countBefore).toBe(0);

      await request(server)
        .post(`/messaging/messages`)
        .send({
          content: 'Nouveau message dans une conversation archivée',
          conversationId: conversation.id,
        })
        .set('authorization', `Bearer ${loggedInCoach.token}`);

      const countAfter = await messagingService.getUnseenConversationsCount(
        loggedInCandidate.user.id
      );
      expect(countAfter).toBe(1);

      // Still archived: unaffected by the new message.
      const conversationsForCandidate =
        await messagingService.getConversationsForUser(
          loggedInCandidate.user.id
        );
      expect(
        conversationsForCandidate.find((c) => c.id === conversation.id)
          ?.archivedAt
      ).not.toBeNull();
    });

    it('should not count a conversation as unseen because of a service message', async () => {
      const conversation = await conversationFactory.create();
      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );

      await request(server)
        .post(`/messaging/messages`)
        .send({
          content: 'Premier message',
          conversationId: conversation.id,
        })
        .set('authorization', `Bearer ${loggedInCandidate.token}`);

      // The coach reads the conversation, so both sides start from a clean
      // "seen" baseline.
      await request(server)
        .post(`/messaging/conversations/${conversation.id}/seen`)
        .set('authorization', `Bearer ${loggedInCoach.token}`);

      await messagingService.createServiceMessage(
        conversation.id,
        'Message de service'
      );

      // A service message is never shown as an incoming message, so it must not
      // make the conversation unread for either participant.
      expect(
        await messagingService.getUnseenConversationsCount(
          loggedInCandidate.user.id
        )
      ).toBe(0);
      expect(
        await messagingService.getUnseenConversationsCount(
          loggedInCoach.user.id
        )
      ).toBe(0);
    });

    it('should not count a conversation as unseen for the author of its last message', async () => {
      const conversation = await conversationFactory.create();
      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );

      // Written straight through the model rather than the endpoint: posting
      // would call setConversationHasSeen and push the author's seenAt past
      // their own message, which would hide whether the author is filtered out
      // at all. Here the author's seenAt stays null, so only the filter on the
      // message author can keep this conversation out of their count.
      await messagingHelper.createMessage(
        conversation.id,
        loggedInCandidate.user.id,
        { content: 'Message sans réponse' }
      );

      expect(
        await messagingService.getUnseenConversationsCount(
          loggedInCandidate.user.id
        )
      ).toBe(0);
      // The recipient, on the other hand, does have something to read.
      expect(
        await messagingService.getUnseenConversationsCount(
          loggedInCoach.user.id
        )
      ).toBe(1);
    });

    it('should count a conversation as unseen when seenAt equals the message date', async () => {
      const conversation = await conversationFactory.create();
      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );

      const message = await messagingHelper.createMessage(
        conversation.id,
        loggedInCoach.user.id,
        { content: 'Message reçu' }
      );

      // Exactly equal, not merely close: the frontend treats a message dated at
      // the very instant of seenAt as unread (isSameOrAfter), so the server has
      // to agree on that boundary rather than only on what is strictly newer.
      const participant = await messagingHelper.findConversationParticipant(
        conversation.id,
        loggedInCandidate.user.id
      );
      participant.seenAt = message.createdAt;
      await participant.save();

      expect(
        await messagingService.getUnseenConversationsCount(
          loggedInCandidate.user.id
        )
      ).toBe(1);
    });
  });

  describe('Masquage du bandeau assistant IA - /messaging/conversations/:conversationId/dismiss-ai-assistant-banner', () => {
    it('should dismiss the banner for the requesting participant only, and persist it', async () => {
      const conversation = await conversationFactory.create();
      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInCandidate.user.id, loggedInCoach.user.id]
      );

      const response = await request(server)
        .post(
          `/messaging/conversations/${conversation.id}/dismiss-ai-assistant-banner`
        )
        .set('authorization', `Bearer ${loggedInCoach.token}`);

      expect(response.status).toBe(201);

      const conversationForCoach = await messagingService.getConversationById(
        conversation.id,
        loggedInCoach.user.id
      );
      const conversationForCandidate =
        await messagingService.getConversationById(
          conversation.id,
          loggedInCandidate.user.id
        );

      expect(conversationForCoach?.assistantBannerDismissedAt).not.toBeNull();
      expect(conversationForCandidate?.assistantBannerDismissedAt).toBeNull();
    });

    it('should return 401 when the requesting user is not a participant of the conversation', async () => {
      const conversation = await conversationFactory.create();
      await messagingHelper.associationParticipantsToConversation(
        conversation.id,
        [loggedInOtherCandidate.user.id, loggedInCoach.user.id]
      );

      const response = await request(server)
        .post(
          `/messaging/conversations/${conversation.id}/dismiss-ai-assistant-banner`
        )
        .set('authorization', `Bearer ${loggedInCandidate.token}`);

      expect(response.status).toBe(401);
    });
  });
});
