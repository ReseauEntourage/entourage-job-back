import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AuthController } from 'src/auth/auth.controller';
import { MailsService } from 'src/mails/mails.service';
import { QueuesService } from 'src/queues/producers/queues.service';
import { User } from 'src/users/models';
import { UserRoles } from 'src/users/users.types';
import { APIResponse } from 'src/utils/types';
import { CustomTestingModule } from 'tests/custom-testing.module';
import { DatabaseHelper } from 'tests/database.helper';
import { MailsServiceMock } from 'tests/mails/mails.service.mock';
import { QueuesServiceMock } from 'tests/queues/queues.service.mock';
import { UserFactory } from 'tests/users/user.factory';
import { LoggedInUser, UsersHelper } from 'tests/users/users.helper';
import { AuthHelper } from './auth.helper';
import { BREACHED_TEST_PASSWORD } from './pwned-passwords.client.mock';

describe('Auth', () => {
  let app: INestApplication;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let server: any;

  let databaseHelper: DatabaseHelper;
  let authHelper: AuthHelper;
  let userFactory: UserFactory;
  let usersHelper: UsersHelper;

  const route = '/auth';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [CustomTestingModule],
    })
      .overrideProvider(QueuesService)
      .useValue(QueuesServiceMock)
      .overrideProvider(MailsService)
      .useClass(MailsServiceMock)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    server = app.getHttpServer();

    databaseHelper = moduleFixture.get<DatabaseHelper>(DatabaseHelper);
    authHelper = moduleFixture.get<AuthHelper>(AuthHelper);
    usersHelper = moduleFixture.get<UsersHelper>(UsersHelper);
    userFactory = moduleFixture.get<UserFactory>(UserFactory);
  });

  afterAll(async () => {
    await databaseHelper.resetTestDB();
    await app.close();
    server.close();
  });

  beforeEach(async () => {
    await databaseHelper.resetTestDB();
  });

  const invalidToken =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJlbWFpbCI6ImxheW5lX2JhaHJpbmdlckBob3RtYWlsLmNvbSIsImlkIjoiMWM0NzI0MzEtZTg4NS00MGVhLWI0MWEtMjA1M2RlODJhZDJlIiwiZmlyc3ROYW1lIjoiT2N0YXZpYSIsImxhc3ROYW1lIjoiWXVuZHQiLCJwaG9uZSI6IjI2Mi0wMzItOTY2NCB4NzY5NCIsImdlbmRlciI6MCwicm9sZSI6IkNhbmRpZGF0IiwiZXhwIjoxNjAzNDM3OTE4LCJjYW5kaWRhdElkIjpudWxsLCJjb2FjaElkIjpudWxsLCJpYXQiOjE1OTgyNTM5MTh9.TrUmF20O7TJR2NwqjyyJJvEoBjs59Q3ClqX6PEHUsOw';

  describe('/login - Login', () => {
    let loggedInCandidat: LoggedInUser;

    const password = 'Candidat123!';

    beforeEach(async () => {
      loggedInCandidat = await usersHelper.createLoggedInUser({
        role: UserRoles.CANDIDATE,
        password: password,
      });
    });

    it('Should return 201 and token, if valid email and password', async () => {
      const response: APIResponse<AuthController['login']> = await request(
        server
      )
        .post(`${route}/login`)
        .send({
          email: loggedInCandidat.user.email,
          password,
        });
      expect(response.status).toBe(201);
      expect(response.body.token).toBeTruthy();
    });
    it('Should return 400, if invalid email', async () => {
      const response: APIResponse<AuthController['login']> = await request(
        server
      )
        .post(`${route}/login`)
        .send({
          email: 'invalidEmail',
          password: 'candidate',
        });
      expect(response.status).toBe(400);
    });
    it('Should return 401, if invalid password', async () => {
      const response: APIResponse<AuthController['login']> = await request(
        server
      )
        .post(`${route}/login`)
        .send({
          email: loggedInCandidat.user.email,
          password: 'invalidPassword',
        });
      expect(response.status).toBe(401);
    });
    it('Should return 401, if no email', async () => {
      const response: APIResponse<AuthController['login']> = await request(
        server
      )
        .post(`${route}/login`)
        .send({
          password: 'candidate',
        });
      expect(response.status).toBe(401);
    });
    it('Should return 401, if no password', async () => {
      const response: APIResponse<AuthController['login']> = await request(
        server
      )
        .post(`${route}/login`)
        .send({
          email: loggedInCandidat.user.email,
        });
      expect(response.status).toBe(401);
    });
    it('Should return 401, if user is deleted', async () => {
      await userFactory.delete(loggedInCandidat.user.id);
      const response: APIResponse<AuthController['login']> = await request(
        app.getHttpServer()
      )
        .post(`${route}/login`)
        .send({
          email: loggedInCandidat.user.email,
          password,
        });
      expect(response.status).toBe(401);
    });
  });
  describe('/logout - Logout', () => {
    it(`Should logout the user`, async () => {
      const loggedInCandidat = await usersHelper.createLoggedInUser({
        role: UserRoles.CANDIDATE,
        password: 'loggedInCandidat',
      });

      const response: APIResponse<AuthController['logout']> = await request(
        server
      )
        .post(`${route}/logout`)
        .set('authorization', `Bearer ${loggedInCandidat.token}`);

      expect(response.status).toBe(302);
    });
  });
  describe('/forgot - Forgot', () => {
    it('Should return 400; if no user email provided', async () => {
      const response: APIResponse<AuthController['forgot']> = await request(
        server
      ).post(`${route}/forgot`);
      expect(response.status).toBe(400);
    });
    it('Should return 404; if invalid user email provided', async () => {
      const response: APIResponse<AuthController['forgot']> = await request(
        server
      )
        .post(`${route}/forgot`)
        .send({
          email: 'invalid@nowhere.nothing',
        });
      expect(response.status).toBe(404);
    });
    it('Should return 201 and send email, if valid user email provided', async () => {
      const candidate = await userFactory.create({
        role: UserRoles.CANDIDATE,
      });

      const response: APIResponse<AuthController['forgot']> = await request(
        server
      )
        .post(`${route}/forgot`)
        .send({
          email: candidate.email,
        });
      expect(response.status).toBe(201);
    });
  });
  describe('/reset/:userId/:token - Reset', () => {
    describe("Verify password's reset link", () => {
      let candidate: User;
      beforeEach(async () => {
        candidate = await userFactory.create({
          role: UserRoles.CANDIDATE,
        });
      });

      it('Should return 200, if valid link', async () => {
        const token = await authHelper.getResetToken(candidate.id);
        const response: APIResponse<AuthController['checkReset']> =
          await request(server).get(`${route}/reset/${candidate.id}/${token}`);
        expect(response.status).toBe(200);
      });
      it('Should return 400, if invalid user id', async () => {
        const invalidUserId = '1111-invalid-99999';
        const token = await authHelper.getResetToken(candidate.id);
        const response: APIResponse<AuthController['checkReset']> =
          await request(server).get(`${route}/reset/${invalidUserId}/${token}`);
        expect(response.status).toBe(400);
      });
      it('Should return 401 if invalid user token', async () => {
        await authHelper.getResetToken(candidate.id);
        const response: APIResponse<AuthController['checkReset']> =
          await request(server).get(
            `${route}/reset/${candidate.id}/${invalidToken}`
          );
        expect(response.status).toBe(401);
      });
    });
    describe('Reset password', () => {
      let candidate: User;
      beforeEach(async () => {
        candidate = await userFactory.create({
          role: UserRoles.CANDIDATE,
        });
      });

      it('Should return 200 and updated user, if valid link', async () => {
        const token = await authHelper.getResetToken(candidate.id);
        const response: APIResponse<AuthController['resetPassword']> =
          await request(server)
            .post(`${route}/reset/${candidate.id}/${token}`)
            .send({
              newPassword: 'newPassword123!',
              confirmPassword: 'newPassword123!',
            });
        expect(response.status).toBe(201);
        expect(response.body).toStrictEqual({
          ...candidate,
          organization: null,
          lastConnection: response.body.lastConnection,
          createdAt: response.body.createdAt,
          onboardingCompletedAt: response.body.onboardingCompletedAt,
          elearningCompletedAt: response.body.elearningCompletedAt,
        });
      });
      it('Should return 400, if not matching passwords', async () => {
        const token = await authHelper.getResetToken(candidate.id);
        const response: APIResponse<AuthController['resetPassword']> =
          await request(server)
            .post(`${route}/reset/${candidate.id}/${token}`)
            .send({
              newPassword: 'newPassword123!',
              confirmPassword: 'Password123!',
            });

        expect(response.status).toBe(400);
      });
      it.each([
        ['Abcdef1!xyz', 'PASSWORD_TOO_SHORT'],
        ['  Ensemble  on ouvre des Portes ', 'PASSWORD_IS_EXAMPLE'],
        [BREACHED_TEST_PASSWORD, 'PASSWORD_BREACHED'],
      ])(
        'Should return 400 with the reason and keep the password, if %p is refused',
        async (newPassword, message) => {
          const token = await authHelper.getResetToken(candidate.id);
          const response: APIResponse<AuthController['resetPassword']> =
            await request(server)
              .post(`${route}/reset/${candidate.id}/${token}`)
              .send({ newPassword, confirmPassword: newPassword });

          expect(response.status).toBe(400);
          expect(response.body.message).toBe(message);
          // The link was not consumed: the password did not change
          const check = await request(server).get(
            `${route}/reset/${candidate.id}/${token}`
          );
          expect(check.status).toBe(200);
        }
      );
      it('Should accept a passphrase without uppercase, digit nor special character', async () => {
        const token = await authHelper.getResetToken(candidate.id);
        const newPassword = "mon chat aime le soleil d'hiver";
        const response: APIResponse<AuthController['resetPassword']> =
          await request(server)
            .post(`${route}/reset/${candidate.id}/${token}`)
            .send({ newPassword, confirmPassword: newPassword });
        expect(response.status).toBe(201);

        const login = await request(server)
          .post(`${route}/login`)
          .send({ email: candidate.email, password: newPassword });
        expect(login.status).toBe(201);
      });
      it('Should return 400, if invalid user id', async () => {
        const invalidUserId = '1111-invalid-99999';

        const token = await authHelper.getResetToken(candidate.id);
        const response: APIResponse<AuthController['resetPassword']> =
          await request(server)
            .post(`${route}/reset/${invalidUserId}/${token}`)
            .send({
              newPassword: 'newPassword123!',
              confirmPassword: 'newPassword123!',
            });
        expect(response.status).toBe(400);
      });
      it('Should return 401 if invalid user token', async () => {
        await authHelper.getResetToken(candidate.id);
        const response: APIResponse<AuthController['resetPassword']> =
          await request(server)
            .post(`${route}/reset/${candidate.id}/${invalidToken}`)
            .send({
              newPassword: 'newPassword123!',
              confirmPassword: 'newPassword123!',
            });
        expect(response.status).toBe(401);
      });
    });
  });
  describe('/password-policy - Password policy', () => {
    it('Should return 200 and the rule in force, without being logged in', async () => {
      const response: APIResponse<AuthController['getPasswordPolicy']> =
        await request(server).get(`${route}/password-policy`);
      expect(response.status).toBe(200);
      expect(response.body).toStrictEqual({
        minLength: 12,
        maxLength: 128,
        requiredCharacterTypes: [],
        rejectsBreachedPasswords: true,
        examplePassphrase: 'ensemble on ouvre des portes',
      });
      expect(response.headers['cache-control']).toBe('public, max-age=300');
    });
  });
  describe('/autologin - Autologin', () => {
    let candidate: User;
    beforeEach(async () => {
      candidate = await userFactory.create({
        role: UserRoles.CANDIDATE,
      });
    });

    it('Should return 201 and token, if the autologin token is valid, non expired and never used', async () => {
      const token = await authHelper.getAutologinToken(candidate.id);
      const response: APIResponse<AuthController['autologin']> = await request(
        server
      )
        .post(`${route}/autologin`)
        .send({ token });
      expect(response.status).toBe(201);
      expect(response.body.token).toBeTruthy();
    });
    it('Should return 401, if the autologin token has already been used', async () => {
      const token = await authHelper.getAutologinToken(candidate.id);
      await request(server).post(`${route}/autologin`).send({ token });

      const response: APIResponse<AuthController['autologin']> = await request(
        server
      )
        .post(`${route}/autologin`)
        .send({ token });
      expect(response.status).toBe(401);
    });
    it('Should return 401, if the autologin token is expired', async () => {
      const token = await authHelper.getExpiredAutologinToken(candidate.id);
      const response: APIResponse<AuthController['autologin']> = await request(
        server
      )
        .post(`${route}/autologin`)
        .send({ token });
      expect(response.status).toBe(401);
    });
    it('Should return 401, if the autologin token is invalid', async () => {
      const response: APIResponse<AuthController['autologin']> = await request(
        server
      )
        .post(`${route}/autologin`)
        .send({ token: `${candidate.id}.not-a-real-secret` });
      expect(response.status).toBe(401);
    });
    it('Should return 400, if no token provided', async () => {
      const response: APIResponse<AuthController['autologin']> = await request(
        server
      )
        .post(`${route}/autologin`)
        .send({});
      expect(response.status).toBe(400);
    });
    it('Should consume the token and return 201, even if the user is already authenticated', async () => {
      const loggedInCandidat = await usersHelper.createLoggedInUser({
        role: UserRoles.CANDIDATE,
        password: 'loggedInCandidat',
      });
      const token = await authHelper.getAutologinToken(
        loggedInCandidat.user.id
      );

      const firstResponse: APIResponse<AuthController['autologin']> =
        await request(server)
          .post(`${route}/autologin`)
          .set('authorization', `Bearer ${loggedInCandidat.token}`)
          .send({ token });
      expect(firstResponse.status).toBe(201);

      const secondResponse: APIResponse<AuthController['autologin']> =
        await request(server).post(`${route}/autologin`).send({ token });
      expect(secondResponse.status).toBe(401);
    });
  });
});
