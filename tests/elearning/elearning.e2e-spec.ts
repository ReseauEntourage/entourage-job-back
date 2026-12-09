import { randomUUID } from 'crypto';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import Redis from 'ioredis';
import request from 'supertest';
import { MailsService } from 'src/mails/mails.service';
import { QueuesService } from 'src/queues/producers/queues.service';
import { REDIS_CLIENT } from 'src/redis/redis.constants';
import { UserRoles } from 'src/users/users.types';
import { CustomTestingModule } from 'tests/custom-testing.module';
import { DatabaseHelper } from 'tests/database.helper';
import { MailsServiceMock } from 'tests/mails/mails.service.mock';
import { QueuesServiceMock } from 'tests/queues/queues.service.mock';
import { clearThrottlerStorage } from 'tests/throttler.helper';
import { UsersHelper } from 'tests/users/users.helper';
import { ElearningUnitFactory } from './elearning-unit.factory';

describe('Elearning', () => {
  let app: INestApplication;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let server: any;

  let databaseHelper: DatabaseHelper;
  let usersHelper: UsersHelper;
  let elearningUnitFactory: ElearningUnitFactory;
  let redisClient: Redis;

  const route = '/elearning';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [CustomTestingModule],
    })
      .overrideProvider(MailsService)
      .useClass(MailsServiceMock)
      .overrideProvider(QueuesService)
      .useClass(QueuesServiceMock)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    server = app.getHttpServer();

    databaseHelper = moduleFixture.get<DatabaseHelper>(DatabaseHelper);
    usersHelper = moduleFixture.get<UsersHelper>(UsersHelper);
    elearningUnitFactory =
      moduleFixture.get<ElearningUnitFactory>(ElearningUnitFactory);
    redisClient = moduleFixture.get<Redis>(REDIS_CLIENT);
  });

  afterAll(async () => {
    await databaseHelper.resetTestDB();
    await app.close();

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  beforeEach(async () => {
    await databaseHelper.resetTestDB();
    await clearThrottlerStorage(redisClient);
  });

  describe('GET /units', () => {
    it('Should return 401 when not logged in', async () => {
      const response = await request(server).get(`${route}/units`);
      expect(response.status).toBe(401);
    });

    it('Should return 200 and an empty array when no units exist', async () => {
      const loggedIn = await usersHelper.createLoggedInUser({
        role: UserRoles.CANDIDATE,
      });

      const response = await request(server)
        .get(`${route}/units`)
        .set('authorization', `Bearer ${loggedIn.token}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual([]);
    });

    it('Should return 200 and order units by order ASC (with pagination)', async () => {
      const loggedIn = await usersHelper.createLoggedInUser({
        role: UserRoles.CANDIDATE,
      });

      await elearningUnitFactory.create({ order: 2 }, { roles: [] });
      const unit1 = await elearningUnitFactory.create(
        { order: 1 },
        { roles: [] }
      );

      const response = await request(server)
        .get(`${route}/units?limit=1&offset=0`)
        .set('authorization', `Bearer ${loggedIn.token}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveLength(1);
      expect(response.body[0].id).toBe(unit1.id);
      expect(response.body[0].order).toBe(1);

      const responseOffset = await request(server)
        .get(`${route}/units?limit=1&offset=1`)
        .set('authorization', `Bearer ${loggedIn.token}`);

      expect(responseOffset.status).toBe(200);
      expect(responseOffset.body).toHaveLength(1);
      expect(responseOffset.body[0].order).toBe(2);
    });

    it('Should return 200 and filter units by role', async () => {
      const loggedIn = await usersHelper.createLoggedInUser({
        role: UserRoles.ADMIN,
      });

      const candidateUnit = await elearningUnitFactory.create(
        { order: 1 },
        { roles: [UserRoles.CANDIDATE] }
      );
      await elearningUnitFactory.create(
        { order: 2 },
        { roles: [UserRoles.COACH] }
      );

      const response = await request(server)
        .get(`${route}/units?role=${encodeURIComponent(UserRoles.CANDIDATE)}`)
        .set('authorization', `Bearer ${loggedIn.token}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveLength(1);
      expect(response.body[0].id).toBe(candidateUnit.id);
      expect(response.body[0].roles).toHaveLength(1);
      expect(response.body[0].roles[0].role).toBe(UserRoles.CANDIDATE);
    });

    it('Should include userCompletions for the logged in user', async () => {
      const loggedIn = await usersHelper.createLoggedInUser({
        role: UserRoles.CANDIDATE,
      });

      const unit = await elearningUnitFactory.create({ order: 1 });

      const createCompletionResponse = await request(server)
        .post(`${route}/units/${unit.id}/completions`)
        .set('authorization', `Bearer ${loggedIn.token}`);

      expect(createCompletionResponse.status).toBe(201);

      const response = await request(server)
        .get(`${route}/units`)
        .set('authorization', `Bearer ${loggedIn.token}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveLength(1);
      expect(response.body[0].id).toBe(unit.id);
      expect(response.body[0].userCompletions).toHaveLength(1);
      expect(response.body[0].userCompletions[0].userId).toBe(loggedIn.user.id);
      expect(response.body[0].userCompletions[0].validatedAt).toBeTruthy();
    });
  });

  describe('POST /units/:unitId/completions', () => {
    it('Should return 401 when not logged in', async () => {
      const response = await request(server).post(
        `${route}/units/${randomUUID()}/completions`
      );
      expect(response.status).toBe(401);
    });

    it('Should return 404 when unit does not exist', async () => {
      const loggedIn = await usersHelper.createLoggedInUser({
        role: UserRoles.CANDIDATE,
      });

      const response = await request(server)
        .post(`${route}/units/${randomUUID()}/completions`)
        .set('authorization', `Bearer ${loggedIn.token}`);

      expect(response.status).toBe(404);
    });

    it('Should return 201 and create a completion', async () => {
      const loggedIn = await usersHelper.createLoggedInUser({
        role: UserRoles.CANDIDATE,
      });

      const unit = await elearningUnitFactory.create({ order: 1 });

      const response = await request(server)
        .post(`${route}/units/${unit.id}/completions`)
        .set('authorization', `Bearer ${loggedIn.token}`);

      expect(response.status).toBe(201);
      expect(response.body.id).toBeTruthy();
      expect(response.body.userId).toBe(loggedIn.user.id);
      expect(response.body.unitId).toBe(unit.id);
      expect(response.body.validatedAt).toBeTruthy();
    });

    it('Should return the existing completion unchanged when replayed, without resending the congratulation mail', async () => {
      const loggedIn = await usersHelper.createLoggedInUser({
        role: UserRoles.CANDIDATE,
      });

      const unit = await elearningUnitFactory.create({ order: 1 });

      const mailSpy = jest.spyOn(
        MailsServiceMock.prototype,
        'sendAllElearningUnitsCompletedMail'
      );

      try {
        const first = await request(server)
          .post(`${route}/units/${unit.id}/completions`)
          .set('authorization', `Bearer ${loggedIn.token}`);
        expect(first.status).toBe(201);
        expect(mailSpy).toHaveBeenCalledTimes(1);

        const second = await request(server)
          .post(`${route}/units/${unit.id}/completions`)
          .set('authorization', `Bearer ${loggedIn.token}`);

        expect(second.status).toBe(201);
        expect(second.body.id).toBe(first.body.id);
        expect(second.body.validatedAt).toBe(first.body.validatedAt);
        expect(mailSpy).toHaveBeenCalledTimes(1);

        const unitsResponse = await request(server)
          .get(`${route}/units`)
          .set('authorization', `Bearer ${loggedIn.token}`);
        expect(unitsResponse.body[0].userCompletions).toHaveLength(1);
      } finally {
        mailSpy.mockRestore();
      }
    });

    it('Should set elearningCompletedAt only when the last unit of the role is completed', async () => {
      const loggedIn = await usersHelper.createLoggedInUser({
        role: UserRoles.CANDIDATE,
        elearningCompletedAt: null,
      });

      const unit1 = await elearningUnitFactory.create(
        { order: 1 },
        { roles: [UserRoles.CANDIDATE] }
      );
      const unit2 = await elearningUnitFactory.create(
        { order: 2 },
        { roles: [UserRoles.CANDIDATE] }
      );

      const firstCompletion = await request(server)
        .post(`${route}/units/${unit1.id}/completions`)
        .set('authorization', `Bearer ${loggedIn.token}`);
      expect(firstCompletion.status).toBe(201);

      // Complétion non-finale : le champ reste null
      const identityAfterFirst = await request(server)
        .get('/current')
        .set('authorization', `Bearer ${loggedIn.token}`);
      expect(identityAfterFirst.status).toBe(200);
      expect(identityAfterFirst.body.elearningCompletedAt).toBeNull();

      const lastCompletion = await request(server)
        .post(`${route}/units/${unit2.id}/completions`)
        .set('authorization', `Bearer ${loggedIn.token}`);
      expect(lastCompletion.status).toBe(201);

      // Complétion finale : le champ est horodaté
      const identityAfterLast = await request(server)
        .get('/current')
        .set('authorization', `Bearer ${loggedIn.token}`);
      expect(identityAfterLast.status).toBe(200);
      expect(identityAfterLast.body.elearningCompletedAt).not.toBeNull();
    });

    it('Should ignore units assigned to other roles when checking completion', async () => {
      const loggedIn = await usersHelper.createLoggedInUser({
        role: UserRoles.CANDIDATE,
      });

      const candidateUnit = await elearningUnitFactory.create(
        { order: 1 },
        { roles: [UserRoles.CANDIDATE] }
      );
      await elearningUnitFactory.create(
        { order: 2 },
        { roles: [UserRoles.COACH] }
      );

      const completion = await request(server)
        .post(`${route}/units/${candidateUnit.id}/completions`)
        .set('authorization', `Bearer ${loggedIn.token}`);
      expect(completion.status).toBe(201);

      // La seule unité du rôle candidat est complétée : l'unité coach ne compte pas
      const identity = await request(server)
        .get('/current')
        .set('authorization', `Bearer ${loggedIn.token}`);
      expect(identity.status).toBe(200);
      expect(identity.body.elearningCompletedAt).not.toBeNull();
    });

    it('Should return 403 and create no completion when the unit does not belong to the user role', async () => {
      const loggedIn = await usersHelper.createLoggedInUser({
        role: UserRoles.CANDIDATE,
      });

      const coachUnit = await elearningUnitFactory.create(
        { order: 1 },
        { roles: [UserRoles.COACH] }
      );

      const response = await request(server)
        .post(`${route}/units/${coachUnit.id}/completions`)
        .set('authorization', `Bearer ${loggedIn.token}`);

      expect(response.status).toBe(403);

      const unitsResponse = await request(server)
        .get(`${route}/units`)
        .set('authorization', `Bearer ${loggedIn.token}`);
      expect(unitsResponse.body[0].userCompletions).toHaveLength(0);
    });

    it('Should return 429 when the completion route is called past the throttle limit', async () => {
      const loggedIn = await usersHelper.createLoggedInUser({
        role: UserRoles.CANDIDATE,
      });

      const unit = await elearningUnitFactory.create({ order: 1 });

      let lastResponse: request.Response;
      for (let i = 0; i < 61; i += 1) {
        lastResponse = await request(server)
          .post(`${route}/units/${unit.id}/completions`)
          .set('authorization', `Bearer ${loggedIn.token}`);
      }

      expect(lastResponse.status).toBe(429);
    });
  });
});
