import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { QueueMocks, S3Mocks, SlackMocks } from '../mocks.types';
import { S3Service } from 'src/external-services/aws/s3.service';
import { SlackService } from 'src/external-services/slack/slack.service';
import { MailsService } from 'src/mails/mails.service';
import { QueuesService } from 'src/queues/producers/queues.service';
import { UsersService } from 'src/users/users.service';
import { UserRoles } from 'src/users/users.types';
import { StaffContactGroup, ZoneName } from 'src/utils/types/zones.types';
import { CustomTestingModule } from 'tests/custom-testing.module';
import { DatabaseHelper } from 'tests/database.helper';
import { QueuesServiceMock } from 'tests/queues/queues.service.mock';
import { UsersHelper } from 'tests/users/users.helper';
import {
  createZoneReferentLines,
  getZoneReferentKey,
  getZoneReferentsHelperDeps,
  ZoneReferentsHelperDeps,
} from './zone-referents.helper';

/**
 * Conformity scenarios of `remove-zone-referents-fallback` (capability
 * `zone-referents-administration`), played through the HTTP API and the mail
 * service: the evidence of a back scenario is the response payload.
 * Ids: S02 to S05 follow the delta spec; `-donnees` is the degraded variant
 * with missing data.
 */
describe('remove-zone-referents-fallback: conformity', () => {
  let app: INestApplication;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let server: any;
  let databaseHelper: DatabaseHelper;
  let usersHelper: UsersHelper;
  let usersService: UsersService;
  let mailsService: MailsService;
  const addToWorkQueue = jest.fn();
  let deps: ZoneReferentsHelperDeps;

  const key = getZoneReferentKey;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [CustomTestingModule],
    })
      .overrideProvider(QueuesService)
      .useClass(QueuesServiceMock)
      .overrideProvider(S3Service)
      .useValue(S3Mocks)
      .overrideProvider(SlackService)
      .useValue(SlackMocks)
      .compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    server = app.getHttpServer();
    databaseHelper = moduleFixture.get(DatabaseHelper);
    usersHelper = moduleFixture.get(UsersHelper);
    usersService = moduleFixture.get(UsersService);
    // The real service (the testing module mocks it), on a recording queue
    mailsService = new MailsService({ addToWorkQueue } as never);
    deps = getZoneReferentsHelperDeps(moduleFixture);
  });

  afterAll(async () => {
    await app.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (QueueMocks.close) {
      await QueueMocks.close();
    }
  });

  beforeEach(async () => {
    await databaseHelper.resetTestDB();
    await deps.registry.reload();
  });

  const staffContactOf = (token: string) =>
    request(server)
      .get('/current/staff-contact')
      .set('authorization', `Bearer ${token}`);

  describe('S01 : plus de statut (API)', () => {
    it('serves the 28 lines without status once all are saved', async () => {
      await createZoneReferentLines(deps);
      const admin = await usersHelper.createLoggedInUser({
        role: UserRoles.ADMIN,
      });
      const response = await request(server)
        .get('/zone-referents')
        .set('authorization', `Bearer ${admin.token}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveLength(28);
      for (const line of response.body) {
        expect(line).not.toHaveProperty('status');
        expect(line.referent).not.toBeNull();
      }
    });
  });

  describe('S02 : prescripteur sans ligne propre', () => {
    it('gives no coach referent to a referer of Lyon without referer line', async () => {
      await createZoneReferentLines(deps, {
        skippedLines: [key(ZoneName.AURA, StaffContactGroup.REFERER)],
      });
      const referer = await usersHelper.createLoggedInUser({
        role: UserRoles.REFERER,
        zone: ZoneName.AURA,
      });

      expect((await staffContactOf(referer.token)).status).toBe(404);
    });

    it('S02-donnees : same with no line saved at all', async () => {
      const referer = await usersHelper.createLoggedInUser({
        role: UserRoles.REFERER,
        zone: ZoneName.AURA,
      });

      expect((await staffContactOf(referer.token)).status).toBe(404);
    });
  });

  describe('S03 : ligne absente dans la page', () => {
    it('shows Lille coach as not filled, the others filled', async () => {
      await createZoneReferentLines(deps, {
        skippedLines: [key(ZoneName.NORD, StaffContactGroup.COACH)],
      });
      const admin = await usersHelper.createLoggedInUser({
        role: UserRoles.ADMIN,
      });
      const response = await request(server)
        .get('/zone-referents')
        .set('authorization', `Bearer ${admin.token}`);

      const missing = response.body.filter(
        (line: { referent: unknown }) => line.referent === null
      );
      expect(missing).toHaveLength(1);
      expect(missing[0]).toMatchObject({
        zone: ZoneName.NORD,
        group: StaffContactGroup.COACH,
        contactEmail: null,
        updatedBy: null,
        updatedAt: null,
      });
      expect(missing[0]).not.toHaveProperty('status');
    });

    it('S03-donnees : a table without any line still answers the 28 lines', async () => {
      const admin = await usersHelper.createLoggedInUser({
        role: UserRoles.ADMIN,
      });
      const response = await request(server)
        .get('/zone-referents')
        .set('authorization', `Bearer ${admin.token}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveLength(28);
    });
  });

  describe('S04 : espace d’un membre d’une ligne absente', () => {
    it('serves the space of a coach of Lille without referent, not the HORS ZONE one', async () => {
      await createZoneReferentLines(deps, {
        skippedLines: [key(ZoneName.NORD, StaffContactGroup.COACH)],
      });
      const coach = await usersHelper.createLoggedInUser({
        role: UserRoles.COACH,
        zone: ZoneName.NORD,
      });

      const space = await request(server)
        .get('/current')
        .set('authorization', `Bearer ${coach.token}`);
      expect(space.status).toBe(200);
      // No referent, and not the one of « HORS ZONE — coach »
      expect((await staffContactOf(coach.token)).status).toBe(404);
      expect(
        (await usersService.findOneWithRelations(coach.user.id)).staffContact
      ).toBeUndefined();
    });

    it('S04-donnees : a coach without zone falls on the HORS ZONE line, which is missing', async () => {
      await createZoneReferentLines(deps, {
        skippedLines: [key(ZoneName.HZ, StaffContactGroup.COACH)],
      });
      const coach = await usersHelper.createLoggedInUser({
        role: UserRoles.COACH,
        zone: null,
      });

      const space = await request(server)
        .get('/current')
        .set('authorization', `Bearer ${coach.token}`);
      expect(space.status).toBe(200);
      expect((await staffContactOf(coach.token)).status).toBe(404);
    });
  });

  describe('S05 : mail vers un membre d’une ligne absente', () => {
    it('queues the mail without reply-to of a referent', async () => {
      await createZoneReferentLines(deps, {
        skippedLines: [key(ZoneName.NORD, StaffContactGroup.CANDIDATE)],
      });
      const candidate = await usersHelper.createLoggedInUser({
        role: UserRoles.CANDIDATE,
        zone: ZoneName.NORD,
      });
      const user = await usersService.findOneWithRelations(candidate.user.id);
      addToWorkQueue.mockClear();

      await mailsService.sendPasswordResetLinkMail(user, 'token');

      expect(addToWorkQueue).toHaveBeenCalledTimes(1);
      const mail = addToWorkQueue.mock.calls[0][1] as { replyTo?: string };
      expect(mail.replyTo).toBeUndefined();
    });

    it('S05-donnees : sendNewAccountMail goes out too with no line saved', async () => {
      const candidate = await usersHelper.createLoggedInUser({
        role: UserRoles.CANDIDATE,
        zone: ZoneName.NORD,
      });
      const user = await usersService.findOneWithRelations(candidate.user.id);
      addToWorkQueue.mockClear();

      await mailsService.sendNewAccountMail(user, 'token');

      expect(addToWorkQueue).toHaveBeenCalledTimes(1);
      const mail = addToWorkQueue.mock.calls[0][1] as { replyTo?: string };
      expect(mail.replyTo).toBeUndefined();
    });
  });
});
