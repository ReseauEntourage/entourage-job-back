import { INestApplication, Logger } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { QueueMocks, S3Mocks, SlackMocks } from '../mocks.types';
import { CompaniesService } from 'src/companies/companies.service';
import { S3Service } from 'src/external-services/aws/s3.service';
import {
  resolveReferentSlackUserIds,
  SlackService,
} from 'src/external-services/slack/slack.service';
import { QueuesService } from 'src/queues/producers/queues.service';
import { REDIS_CLIENT } from 'src/redis/redis.constants';
import { UsersService } from 'src/users/users.service';
import { UserRoles } from 'src/users/users.types';
import { StaffContactGroup, ZoneName } from 'src/utils/types/zones.types';
import { ZoneReferent } from 'src/zone-referents/models';
import { ZONE_REFERENTS_CHANGED_CHANNEL } from 'src/zone-referents/zone-referents.constants';
import { ZoneReferentsRegistry } from 'src/zone-referents/zone-referents.registry';
import { CompanyFactory } from 'tests/companies/company.factory';
import { CustomTestingModule } from 'tests/custom-testing.module';
import { DatabaseHelper } from 'tests/database.helper';
import { QueuesServiceMock } from 'tests/queues/queues.service.mock';
import { UserProfilesHelper } from 'tests/user-profiles/user-profiles.helper';
import { UserFactory } from 'tests/users/user.factory';
import { LoggedInUser, UsersHelper } from 'tests/users/users.helper';

const PLACEHOLDER = 'profile-placeholder.png';

const lineRoute = (zone: ZoneName, group: StaffContactGroup) =>
  `/zone-referents/${encodeURIComponent(zone)}/${group}`;

describe('ZoneReferents', () => {
  let app: INestApplication;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let server: any;

  let databaseHelper: DatabaseHelper;
  let usersHelper: UsersHelper;
  let userFactory: UserFactory;
  let usersService: UsersService;
  let registry: ZoneReferentsRegistry;
  let zoneReferentModel: typeof ZoneReferent;
  let companyFactory: CompanyFactory;
  let companiesService: CompaniesService;
  let userProfilesHelper: UserProfilesHelper;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let redisClient: any;

  let admin: LoggedInUser;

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
    userFactory = moduleFixture.get(UserFactory);
    usersService = moduleFixture.get(UsersService);
    registry = moduleFixture.get(ZoneReferentsRegistry);
    zoneReferentModel = moduleFixture.get(getModelToken(ZoneReferent));
    companyFactory = moduleFixture.get(CompanyFactory);
    companiesService = moduleFixture.get(CompaniesService);
    userProfilesHelper = moduleFixture.get(UserProfilesHelper);
    redisClient = moduleFixture.get(REDIS_CLIENT);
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
    await registry.reload();
    admin = await usersHelper.createLoggedInUser({ role: UserRoles.ADMIN });
  });

  const createAdmin = (props = {}, hasPicture = false) =>
    userFactory.create(
      { role: UserRoles.ADMIN, ...props },
      { userProfile: { hasPicture } }
    );

  const saveLine = (
    zone: ZoneName,
    group: StaffContactGroup,
    userId: string,
    contactEmail = 'lyon@entourage-pro.fr'
  ) =>
    request(server)
      .put(lineRoute(zone, group))
      .set('authorization', `Bearer ${admin.token}`)
      .send({ userId, contactEmail });

  describe('GET /zone-referents', () => {
    it('returns the 28 lines, not filled until saved, without any status', async () => {
      const response = await request(server)
        .get('/zone-referents')
        .set('authorization', `Bearer ${admin.token}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveLength(28);
      expect(
        response.body.every(
          (line: { referent: unknown; contactEmail: unknown }) =>
            line.referent === null && line.contactEmail === null
        )
      ).toBe(true);
      expect(response.body[0]).not.toHaveProperty('status');
    });

    it('returns a line never saved as missing among saved ones', async () => {
      const referent = await createAdmin({ firstName: 'Camille' });
      await saveLine(ZoneName.NORD, StaffContactGroup.COACH, referent.id);

      const response = await request(server)
        .get('/zone-referents')
        .set('authorization', `Bearer ${admin.token}`);

      const lines = response.body as {
        zone: string;
        group: string;
        referent: { firstName: string } | null;
      }[];
      expect(
        lines.find((l) => l.zone === ZoneName.NORD && l.group === 'coach')
          ?.referent?.firstName
      ).toBe('Camille');
      expect(
        lines.find((l) => l.zone === ZoneName.NORD && l.group === 'candidate')
          ?.referent
      ).toBeNull();
    });

    it('refuses a non admin user', async () => {
      const coach = await usersHelper.createLoggedInUser({
        role: UserRoles.COACH,
      });
      const response = await request(server)
        .get('/zone-referents')
        .set('authorization', `Bearer ${coach.token}`);

      expect(response.status).toBe(403);
    });
  });

  describe('PUT /zone-referents/:zone/:group', () => {
    it('saves a line and serves it at once to the users of the zone', async () => {
      const referent = await createAdmin({ firstName: 'Camille' }, true);

      const response = await saveLine(
        ZoneName.AURA,
        StaffContactGroup.COACH,
        referent.id,
        'Lyon@Entourage-Pro.fr'
      );

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        zone: ZoneName.AURA,
        group: StaffContactGroup.COACH,
        contactEmail: 'lyon@entourage-pro.fr',
        referent: { userId: referent.id, firstName: 'Camille' },
        updatedBy: { firstName: admin.user.firstName },
      });

      const coach = await userFactory.create({
        role: UserRoles.COACH,
        zone: ZoneName.AURA,
      });
      const coachWithRelations = await usersService.findOneWithRelations(
        coach.id
      );
      expect(coachWithRelations.staffContact).toMatchObject({
        userId: referent.id,
        name: 'Camille',
        email: 'lyon@entourage-pro.fr',
        accountEmail: referent.email,
        hasPicture: true,
      });
      expect(coachWithRelations.staffContact.img).toContain(
        `${referent.id}.profile.jpg`
      );
    });

    it('serves the referer line to the referers of the zone', async () => {
      const coachReferent = await createAdmin({ firstName: 'Coach' });
      const refererReferent = await createAdmin({ firstName: 'Referer' });
      await saveLine(ZoneName.NORD, StaffContactGroup.COACH, coachReferent.id);
      await saveLine(
        ZoneName.NORD,
        StaffContactGroup.REFERER,
        refererReferent.id
      );

      const referer = await userFactory.create({
        role: UserRoles.REFERER,
        zone: ZoneName.NORD,
      });
      const refererWithRelations = await usersService.findOneWithRelations(
        referer.id
      );

      expect(refererWithRelations.staffContact.userId).toBe(refererReferent.id);
    });

    it('uses the default picture for a referent without one', async () => {
      const referent = await createAdmin({}, false);
      const response = await saveLine(
        ZoneName.IDF,
        StaffContactGroup.CANDIDATE,
        referent.id
      );

      expect(response.body.referent.hasPicture).toBe(false);
      expect(response.body.referent.img).toContain(PLACEHOLDER);
    });

    it('refuses an account that is not an admin', async () => {
      const coach = await userFactory.create({ role: UserRoles.COACH });
      const response = await saveLine(
        ZoneName.IDF,
        StaffContactGroup.COACH,
        coach.id
      );

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_REFERENT');
    });

    it('refuses an unknown zone or group and an invalid email', async () => {
      const referent = await createAdmin();

      const unknownZone = await request(server)
        .put('/zone-referents/ATLANTIS/coach')
        .set('authorization', `Bearer ${admin.token}`)
        .send({ userId: referent.id, contactEmail: 'a@entourage-pro.fr' });
      const unknownGroup = await request(server)
        .put(`/zone-referents/${encodeURIComponent(ZoneName.IDF)}/mentor`)
        .set('authorization', `Bearer ${admin.token}`)
        .send({ userId: referent.id, contactEmail: 'a@entourage-pro.fr' });
      const invalidEmail = await saveLine(
        ZoneName.IDF,
        StaffContactGroup.COACH,
        referent.id,
        'not-an-email'
      );

      expect(unknownZone.status).toBe(400);
      expect(unknownZone.body.error).toBe('UNKNOWN_LINE');
      expect(unknownGroup.status).toBe(400);
      expect(unknownGroup.body.error).toBe('UNKNOWN_LINE');
      expect(invalidEmail.status).toBe(400);
      expect(invalidEmail.body.error).toBe('INVALID_CONTACT_EMAIL');
    });

    it('names the faulty field of an invalid body', async () => {
      const referent = await createAdmin();
      const send = (body: object) =>
        request(server)
          .put(`/zone-referents/${encodeURIComponent(ZoneName.IDF)}/coach`)
          .set('authorization', `Bearer ${admin.token}`)
          .send(body);

      const invalidUserId = await send({
        userId: 'not-a-uuid',
        contactEmail: 'a@entourage-pro.fr',
      });
      const extraProperty = await send({
        userId: referent.id,
        contactEmail: 'a@entourage-pro.fr',
        zone: ZoneName.AURA,
      });

      expect(invalidUserId.status).toBe(400);
      expect(invalidUserId.body.error).toBe('INVALID_REFERENT');
      expect(extraProperty.status).toBe(400);
      expect(extraProperty.body.error).toBe('INVALID_BODY');
    });
  });

  describe('User.staffContact', () => {
    const contactOf = async (userId: string) =>
      (await usersService.findOneWithRelations(userId)).staffContact;

    it('serves the line of the profile of the user', async () => {
      const candidateReferent = await createAdmin({ firstName: 'Cand' });
      const companyReferent = await createAdmin({ firstName: 'Comp' });
      const nationalReferent = await createAdmin({ firstName: 'Nat' });
      await saveLine(
        ZoneName.AURA,
        StaffContactGroup.CANDIDATE,
        candidateReferent.id
      );
      await saveLine(
        ZoneName.AURA,
        StaffContactGroup.COMPANY,
        companyReferent.id
      );
      await saveLine(ZoneName.HZ, StaffContactGroup.COACH, nationalReferent.id);

      const candidate = await userFactory.create({
        role: UserRoles.CANDIDATE,
        zone: ZoneName.AURA,
      });
      const companyAdmin = await userFactory.create({
        role: UserRoles.COACH,
        zone: ZoneName.AURA,
      });
      const company = await companyFactory.create();
      await companyFactory.linkAdminToCompany(company, companyAdmin.id, {
        isAdmin: true,
        role: 'assistant',
      } as never);
      const withoutZone = await userFactory.create({
        role: UserRoles.COACH,
        zone: null,
      });

      expect((await contactOf(candidate.id)).userId).toBe(candidateReferent.id);
      expect((await contactOf(companyAdmin.id)).userId).toBe(
        companyReferent.id
      );
      expect((await contactOf(withoutZone.id)).userId).toBe(
        nationalReferent.id
      );
    });

    it('follows a change of the first name of the referent account', async () => {
      const referent = await createAdmin({ firstName: 'Avant' });
      await saveLine(ZoneName.AURA, StaffContactGroup.COACH, referent.id);

      const update = await request(server)
        .put(`/users/${referent.id}`)
        .set('authorization', `Bearer ${admin.token}`)
        .send({ firstName: 'Apres' });

      expect(update.status).toBe(200);
      expect(
        registry.resolve(ZoneName.AURA, StaffContactGroup.COACH)?.name
      ).toBe('Apres');
    });
  });

  describe('PUT /zone-referents/:zone/:group (more cases)', () => {
    it('accepts two simultaneous saves of the same new line', async () => {
      const first = await createAdmin({ firstName: 'Premier' });
      const second = await createAdmin({ firstName: 'Second' });

      const responses = await Promise.all([
        saveLine(ZoneName.IDF, StaffContactGroup.COMPANY, first.id),
        saveLine(ZoneName.IDF, StaffContactGroup.COMPANY, second.id),
      ]);

      expect(responses.map(({ status }) => status)).toEqual([200, 200]);
      expect(
        await zoneReferentModel.count({
          where: { zone: ZoneName.IDF, group: StaffContactGroup.COMPANY },
        })
      ).toBe(1);
    });

    it('follows a new picture of the referent account', async () => {
      const referent = await usersHelper.createLoggedInUser({
        role: UserRoles.ADMIN,
      });
      await saveLine(ZoneName.AURA, StaffContactGroup.COACH, referent.user.id);
      expect(
        registry.resolve(ZoneName.AURA, StaffContactGroup.COACH)?.hasPicture
      ).toBe(false);

      const upload = await request(server)
        .post('/users/me/profile/image')
        .set('authorization', `Bearer ${referent.token}`)
        .set('Content-Type', 'multipart/form-data')
        .attach('profileImage', userProfilesHelper.getTestImagePath());

      expect(upload.status).toBe(201);
      const contact = registry.resolve(ZoneName.AURA, StaffContactGroup.COACH);
      expect(contact?.hasPicture).toBe(true);
      expect(contact?.img).not.toContain(PLACEHOLDER);
    });

    it('refuses an empty contact email', async () => {
      const referent = await createAdmin();
      const response = await saveLine(
        ZoneName.IDF,
        StaffContactGroup.COACH,
        referent.id,
        ''
      );

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('INVALID_CONTACT_EMAIL');
    });

    it('accepts the same person on two lines', async () => {
      const referent = await createAdmin();
      const first = await saveLine(
        ZoneName.IDF,
        StaffContactGroup.COACH,
        referent.id
      );
      const second = await saveLine(
        ZoneName.IDF,
        StaffContactGroup.CANDIDATE,
        referent.id
      );

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
    });
  });

  describe('GET /zone-referents/admins', () => {
    it('only lists admin accounts matching the search', async () => {
      await createAdmin({ firstName: 'Dominique', lastName: 'Martin' });
      await userFactory.create({
        role: UserRoles.COACH,
        firstName: 'Dominique',
      });

      const response = await request(server)
        .get('/zone-referents/admins?search=domin')
        .set('authorization', `Bearer ${admin.token}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveLength(1);
      expect(response.body[0]).toMatchObject({
        firstName: 'Dominique',
        lastName: 'Martin',
      });
    });

    it('excludes the deleted admin accounts', async () => {
      const deleted = await createAdmin({ firstName: 'Ezechiel' });
      await userFactory.delete(deleted.id);

      const response = await request(server)
        .get('/zone-referents/admins?search=ezech')
        .set('authorization', `Bearer ${admin.token}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveLength(0);
    });

    it('refuses a non admin user', async () => {
      const coach = await usersHelper.createLoggedInUser({
        role: UserRoles.COACH,
      });
      const response = await request(server)
        .get('/zone-referents/admins?search=a')
        .set('authorization', `Bearer ${coach.token}`);

      expect(response.status).toBe(403);
    });
  });

  describe('registry synchronisation', () => {
    it('reloads on a message of the zone-referents channel', async () => {
      const referent = await createAdmin({ firstName: 'Sasha' });
      await zoneReferentModel.create({
        zone: ZoneName.BRETAGNE,
        group: StaffContactGroup.COMPANY,
        userId: referent.id,
        contactEmail: 'rennes@entourage-pro.fr',
      });
      expect(
        registry.resolve(ZoneName.BRETAGNE, StaffContactGroup.COMPANY)
      ).toBeUndefined();

      // Published by another process of the API or the worker
      await redisClient.publish(
        ZONE_REFERENTS_CHANGED_CHANNEL,
        'another-process'
      );
      await new Promise((resolve) => setTimeout(resolve, 200));

      expect(
        registry.resolve(ZoneName.BRETAGNE, StaffContactGroup.COMPANY)
      ).toMatchObject({ userId: referent.id, name: 'Sasha' });
    });

    it('reloads its own process before publishing a change', async () => {
      const referent = await createAdmin({ firstName: 'Noa' });
      await zoneReferentModel.create({
        zone: ZoneName.BRETAGNE,
        group: StaffContactGroup.COACH,
        userId: referent.id,
        contactEmail: 'rennes@entourage-pro.fr',
      });

      await registry.publishChange();

      expect(
        registry.resolve(ZoneName.BRETAGNE, StaffContactGroup.COACH)
      ).toMatchObject({ userId: referent.id, name: 'Noa' });
    });

    it('returns no contact for a line never saved, without substitution', async () => {
      const horsZoneReferent = await createAdmin({ firstName: 'National' });
      await saveLine(ZoneName.HZ, StaffContactGroup.COACH, horsZoneReferent.id);

      expect(
        registry.resolve(ZoneName.AURA, StaffContactGroup.COACH)
      ).toBeUndefined();
    });

    it('gives no coach referent to a referer without a line of their own', async () => {
      const coachReferent = await createAdmin({ firstName: 'Coach' });
      await saveLine(ZoneName.AURA, StaffContactGroup.COACH, coachReferent.id);

      const referer = await userFactory.create({
        role: UserRoles.REFERER,
        zone: ZoneName.AURA,
      });
      const refererWithRelations = await usersService.findOneWithRelations(
        referer.id
      );

      expect(refererWithRelations.staffContact).toBeUndefined();
    });

    it('logs a missing line as an error, once per process and line', () => {
      const errorLog = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      registry.resolve(ZoneName.SUDOUEST, StaffContactGroup.CANDIDATE);
      registry.resolve(ZoneName.SUDOUEST, StaffContactGroup.CANDIDATE);
      registry.resolve(ZoneName.SUDOUEST, StaffContactGroup.COACH);

      const missing = errorLog.mock.calls.filter(([message]) =>
        String(message).includes('missing')
      );
      expect(missing).toHaveLength(2);
      expect(String(missing[0][0])).toContain(
        `Zone referent ${ZoneName.SUDOUEST} / ${StaffContactGroup.CANDIDATE} missing`
      );
      errorLog.mockRestore();
    });
  });

  describe('consumers of a saved line', () => {
    beforeEach(() => {
      (SlackMocks.getUserIdByEmail as jest.Mock).mockReset();
      (SlackMocks.getUserIdByEmail as jest.Mock).mockImplementation(
        async (email: string) => `U-${email}`
      );
    });

    it('tags the account of the referent in the moderation alerts', async () => {
      const referent = await createAdmin({ email: 'referente@example.org' });
      await saveLine(ZoneName.IDF, StaffContactGroup.CANDIDATE, referent.id);
      const candidate = await userFactory.create({
        role: UserRoles.CANDIDATE,
        zone: ZoneName.IDF,
      });

      const ids = await resolveReferentSlackUserIds(
        [await usersService.findOneWithRelations(candidate.id)],
        SlackMocks.getUserIdByEmail as (email: string) => Promise<string>
      );

      expect(ids).toEqual(['U-referente@example.org']);
    });

    it('tags the company referent when a company is created (EN-9699)', async () => {
      const referent = await createAdmin({ email: 'entreprises@example.org' });
      await saveLine(ZoneName.IDF, StaffContactGroup.COMPANY, referent.id);
      const creator = await userFactory.create({
        role: UserRoles.COACH,
        zone: ZoneName.IDF,
      });

      await companiesService.create({ name: 'Boulangerie Test' }, creator);

      expect(SlackMocks.getUserIdByEmail).toHaveBeenCalledWith(
        'entreprises@example.org'
      );
    });
  });

  describe('GET /current/staff-contact', () => {
    it('exposes the account id and never the account email', async () => {
      const referent = await createAdmin({ firstName: 'Noa' });
      await saveLine(ZoneName.AURA, StaffContactGroup.CANDIDATE, referent.id);
      const candidate = await usersHelper.createLoggedInUser({
        role: UserRoles.CANDIDATE,
        zone: ZoneName.AURA,
      });

      const response = await request(server)
        .get('/current/staff-contact')
        .set('authorization', `Bearer ${candidate.token}`);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        userId: referent.id,
        name: 'Noa',
        email: 'lyon@entourage-pro.fr',
      });
      expect(response.body).not.toHaveProperty('accountEmail');
    });
  });

  describe('protection of the referent accounts', () => {
    it('refuses to delete a referent account, listing its lines', async () => {
      const referent = await createAdmin();
      await saveLine(ZoneName.AURA, StaffContactGroup.COACH, referent.id);
      await saveLine(ZoneName.NORD, StaffContactGroup.REFERER, referent.id);

      const response = await request(server)
        .delete(`/users/${referent.id}`)
        .set('authorization', `Bearer ${admin.token}`);

      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({
        error: 'REFERENT_ACCOUNT',
        assignments: expect.arrayContaining([
          'Lyon — coach',
          'Lille — prescripteur',
        ]),
      });
    });

    it('refuses a referent deleting its own account', async () => {
      await saveLine(ZoneName.AURA, StaffContactGroup.COACH, admin.user.id);

      const response = await request(server)
        .delete('/users/me')
        .set('authorization', `Bearer ${admin.token}`);

      expect(response.status).toBe(409);
    });

    it('refuses to remove the Admin role of a referent', async () => {
      const referent = await createAdmin();
      await saveLine(ZoneName.AURA, StaffContactGroup.COACH, referent.id);

      const response = await request(server)
        .put(`/users/${referent.id}`)
        .set('authorization', `Bearer ${admin.token}`)
        .send({ role: UserRoles.COACH });

      expect(response.status).toBe(409);
      expect(response.body.assignments).toEqual(['Lyon — coach']);
    });

    it('still deletes an admin who is not a referent', async () => {
      const other = await createAdmin();

      const response = await request(server)
        .delete(`/users/${other.id}`)
        .set('authorization', `Bearer ${admin.token}`);

      expect(response.status).toBe(200);
    });
  });
});
