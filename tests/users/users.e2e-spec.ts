/* eslint-disable no-console */
import { randomUUID as uuid } from 'crypto';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { QueueMocks, S3Mocks } from '../mocks.types';
import { BusinessSector } from 'src/business-sectors/models';
import { S3Service } from 'src/external-services/aws/s3.service';
import { QueuesService } from 'src/queues/producers/queues.service';
import { Jobs } from 'src/queues/queues.types';
import { Revision, RevisionChange } from 'src/revisions/models';
import { UsersByIdController } from 'src/users/users-by-id.controller';
import { UsersController } from 'src/users/users.controller';
import { UsersService } from 'src/users/users.service';
import { OnboardingStatus, UserRole, UserRoles } from 'src/users/users.types';
import { APIResponse } from 'src/utils/types';
import { ZoneName } from 'src/utils/types/zones.types';
import { BREACHED_TEST_PASSWORD } from 'tests/auth/pwned-passwords.client.mock';
import { BusinessSectorHelper } from 'tests/business-sectors/business-sector.helper';
import { CustomTestingModule } from 'tests/custom-testing.module';
import { DatabaseHelper } from 'tests/database.helper';
import { OrganizationFactory } from 'tests/organizations/organization.factory';
import { QueuesServiceMock } from 'tests/queues/queues.service.mock';
import { LoggedInUser, UsersHelper } from 'tests/users/users.helper';
import { UserFactory } from './user.factory';

describe('Users', () => {
  let app: INestApplication;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let server: any;

  let addToWorkQueueSpy: jest.SpyInstance;

  let databaseHelper: DatabaseHelper;
  let userFactory: UserFactory;
  let usersHelper: UsersHelper;
  let usersService: UsersService;
  let organizationFactory: OrganizationFactory;
  let businessSectorsHelper: BusinessSectorHelper;

  let businessSector1: BusinessSector;
  let businessSector2: BusinessSector;

  const route = '/users';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [CustomTestingModule],
    })
      .overrideProvider(QueuesService)
      .useClass(QueuesServiceMock)
      .overrideProvider(S3Service)
      .useValue(S3Mocks)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    server = app.getHttpServer();

    databaseHelper = moduleFixture.get<DatabaseHelper>(DatabaseHelper);
    usersHelper = moduleFixture.get<UsersHelper>(UsersHelper);
    usersService = moduleFixture.get<UsersService>(UsersService);
    businessSectorsHelper =
      moduleFixture.get<BusinessSectorHelper>(BusinessSectorHelper);
    userFactory = moduleFixture.get<UserFactory>(UserFactory);
    organizationFactory =
      moduleFixture.get<OrganizationFactory>(OrganizationFactory);

    addToWorkQueueSpy = jest.spyOn(
      QueuesServiceMock.prototype,
      'addToWorkQueue'
    );
  });

  beforeAll(async () => {
    // Reset the test database
    await databaseHelper.resetTestDB();

    // Initialize the business sectors
    await businessSectorsHelper.deleteAllBusinessSectors();
    await businessSectorsHelper.seedBusinessSectors();

    businessSector1 = await businessSectorsHelper.findOne({
      name: 'Sector 1',
    });
    businessSector2 = await businessSectorsHelper.findOne({
      name: 'Sector 2',
    });
  });

  afterAll(async () => {
    // Fermeture de l'application NestJS
    await app.close();

    // Fermeture du serveur HTTP avec une Promise
    await new Promise<void>((resolve) => {
      server.close(() => {
        console.log('Serveur HTTP fermé');
        resolve();
      });
    });

    // Fermeture des files d'attente
    if (QueueMocks.close) {
      await QueueMocks.close();
      console.log("Files d'attente fermées");
    }

    console.log('Toutes les connexions ont été fermées');
  });

  beforeEach(async () => {
    try {
      await databaseHelper.resetTestDB();
      addToWorkQueueSpy?.mockClear();
    } catch (error) {
      console.error(
        'Erreur lors de la réinitialisation de la base de données:',
        error
      );
      throw error;
    }
  });

  describe('CRUD User', () => {
    describe('R - Read 1 User', () => {
      describe('/:id - Get a user by id or email', () => {
        let loggedInAdmin: LoggedInUser;
        let loggedInCandidate: LoggedInUser;
        let loggedInCoach: LoggedInUser;
        let loggedInReferer: LoggedInUser;

        beforeEach(async () => {
          loggedInAdmin = await usersHelper.createLoggedInUser({
            role: UserRoles.ADMIN,
          });
          loggedInCandidate = await usersHelper.createLoggedInUser({
            role: UserRoles.CANDIDATE,
          });
          loggedInCoach = await usersHelper.createLoggedInUser({
            role: UserRoles.COACH,
          });
          loggedInReferer = await usersHelper.createLoggedInUser({
            role: UserRoles.REFERER,
          });
        });
        it('Should return 401 when the user is not logged in', async () => {
          const candidate = await userFactory.create(
            {
              role: UserRoles.CANDIDATE,
            },
            {},
            true
          );
          const response: APIResponse<UsersByIdController['findUser']> =
            await request(server).get(`${route}/${candidate.email}`);
          expect(response.status).toBe(401);
        });
        it('Should return 200 when logged in candidate gets himself', async () => {
          const response: APIResponse<UsersByIdController['findUser']> =
            await request(server)
              .get(`${route}/${loggedInCandidate.user.email}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`);
          expect(response.status).toBe(200);
          expect(response.body.email).toEqual(loggedInCandidate.user.email);
        });
        it('Should return 200 when logged in coach get himself', async () => {
          const response: APIResponse<UsersByIdController['findUser']> =
            await request(server)
              .get(`${route}/${loggedInCoach.user.email}`)
              .set('authorization', `Bearer ${loggedInCoach.token}`);
          expect(response.status).toBe(200);
          expect(response.body.email).toEqual(loggedInCoach.user.email);
        });
        it('Should return 200 when logged in referer gets himself', async () => {
          const response: APIResponse<UsersByIdController['findUser']> =
            await request(server)
              .get(`${route}/${loggedInReferer.user.email}`)
              .set('authorization', `Bearer ${loggedInReferer.token}`);
          expect(response.status).toBe(200);
          expect(response.body.email).toEqual(loggedInReferer.user.email);
        });
        it('Should return 403 when logged in coach get a candidate', async () => {
          const response: APIResponse<UsersByIdController['findUser']> =
            await request(server)
              .get(`${route}/${loggedInCandidate.user.email}`)
              .set('authorization', `Bearer ${loggedInCoach.token}`);
          expect(response.status).toBe(403);
        });
        it('Should return 403 when logged in referer get a candidate', async () => {
          const response: APIResponse<UsersByIdController['findUser']> =
            await request(server)
              .get(`${route}/${loggedInCandidate.user.email}`)
              .set('authorization', `Bearer ${loggedInReferer.token}`);
          expect(response.status).toBe(403);
        });
        it('Should return 200 and get a user by email when logged in as admin', async () => {
          const response: APIResponse<UsersByIdController['findUser']> =
            await request(server)
              .get(`${route}/${loggedInCandidate.user.email}`)
              .set('authorization', `Bearer ${loggedInAdmin.token}`);
          expect(response.status).toBe(200);
          const receivedUser = response.body;
          expect(receivedUser.email).toEqual(loggedInCandidate.user.email);
        });
        it('Should return 200 and get a user by id when logged in as admin', async () => {
          const response: APIResponse<UsersByIdController['findUser']> =
            await request(server)
              .get(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInAdmin.token}`);
          expect(response.status).toBe(200);
          expect(response.body.id).toEqual(loggedInCandidate.user.id);
        });
        it('Should return 404 if user not found', async () => {
          const response: APIResponse<UsersByIdController['findUser']> =
            await request(server)
              .get(`${route}/${uuid()}`)
              .set('authorization', `Bearer ${loggedInAdmin.token}`);
          expect(response.status).toBe(404);
        });
      });
    });

    describe('R - Read many Users', () => {
      describe('/members - Read all members', () => {
        it('Should return 401 if user is not logged in', async () => {
          const response: APIResponse<UsersController['findMembers']> =
            await request(server).get(`${route}/members`);
          expect(response.status).toBe(401);
        });
        it('Should return 403 if user is not a logged in admin', async () => {
          const loggedInCandidate = await usersHelper.createLoggedInUser({
            role: UserRoles.CANDIDATE,
          });

          const response: APIResponse<UsersController['findMembers']> =
            await request(server)
              .get(`${route}/members`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`);
          expect(response.status).toBe(403);
        });
        describe('/members?limit=&offset=&role= - Get paginated and alphabetically sorted users filtered by role', () => {
          let loggedInAdmin: LoggedInUser;

          beforeEach(async () => {
            loggedInAdmin = await usersHelper.createLoggedInUser({
              role: UserRoles.ADMIN,
            });
            await userFactory.create({
              role: UserRoles.CANDIDATE,
              firstName: 'A',
            });
            await userFactory.create({
              role: UserRoles.CANDIDATE,
              firstName: 'B',
            });
            await userFactory.create({
              role: UserRoles.CANDIDATE,
              firstName: 'C',
            });
            await userFactory.create({
              role: UserRoles.CANDIDATE,
              firstName: 'D',
            });
            await userFactory.create({
              role: UserRoles.CANDIDATE,
              firstName: 'E',
            });
            await userFactory.create({
              role: UserRoles.COACH,
              firstName: 'A',
            });
            await userFactory.create({
              role: UserRoles.COACH,
              firstName: 'B',
            });
            await userFactory.create({
              role: UserRoles.COACH,
              firstName: 'C',
            });
            await userFactory.create({
              role: UserRoles.COACH,
              firstName: 'D',
            });
            await userFactory.create({
              role: UserRoles.COACH,
              firstName: 'E',
            });
          });
          it('Should return 200 and 2 first candidates', async () => {
            const response: APIResponse<UsersController['findMembers']> =
              await request(server)
                .get(
                  `${route}/members?limit=2&offset=0&role=${UserRoles.CANDIDATE}`
                )
                .set('authorization', `Bearer ${loggedInAdmin.token}`);
            expect(response.status).toBe(200);
            expect(response.body.length).toBe(2);
            expect(response.body.map(({ role }) => role)).toStrictEqual([
              UserRoles.CANDIDATE,
              UserRoles.CANDIDATE,
            ]);
            expect(response.body[0].firstName).toMatch('A');
            expect(response.body[1].firstName).toMatch('B');
          });
          it('Should return 200 and 3 first coaches', async () => {
            const response: APIResponse<UsersController['findMembers']> =
              await request(server)
                .get(
                  `${route}/members?limit=3&offset=0&role=${UserRoles.COACH}`
                )
                .set('authorization', `Bearer ${loggedInAdmin.token}`);
            expect(response.status).toBe(200);
            expect(response.body.length).toBe(3);
            expect(response.body.map(({ role }) => role)).toStrictEqual([
              UserRoles.COACH,
              UserRoles.COACH,
              UserRoles.COACH,
            ]);
            expect(response.body[0].firstName).toMatch('A');
            expect(response.body[1].firstName).toMatch('B');
            expect(response.body[2].firstName).toMatch('C');
          });
          it('Should return 200 and the 3rd and 4th candidate', async () => {
            const response: APIResponse<UsersController['findMembers']> =
              await request(server)
                .get(
                  `${route}/members?limit=2&offset=2&role=${UserRoles.CANDIDATE}`
                )
                .set('authorization', `Bearer ${loggedInAdmin.token}`);
            expect(response.status).toBe(200);
            expect(response.body.length).toBe(2);
            expect(response.body.map(({ role }) => role)).toStrictEqual([
              UserRoles.CANDIDATE,
              UserRoles.CANDIDATE,
            ]);
            expect(response.body[0].firstName).toMatch('C');
            expect(response.body[1].firstName).toMatch('D');
          });
          it('Should return 200 and the 3rd and 4th coach', async () => {
            const response: APIResponse<UsersController['findMembers']> =
              await request(server)
                .get(
                  `${route}/members?limit=2&offset=2&role=${UserRoles.COACH}`
                )
                .set('authorization', `Bearer ${loggedInAdmin.token}`);
            expect(response.status).toBe(200);
            expect(response.body.length).toBe(2);
            expect(response.body.map(({ role }) => role)).toStrictEqual([
              UserRoles.COACH,
              UserRoles.COACH,
            ]);
            expect(response.body[0].firstName).toMatch('C');
            expect(response.body[1].firstName).toMatch('D');
          });
        });
        describe('/members?query= - Read all members with search query', () => {
          let loggedInAdmin: LoggedInUser;

          beforeEach(async () => {
            loggedInAdmin = await usersHelper.createLoggedInUser({
              role: UserRoles.ADMIN,
            });
          });

          it('Should return 200 and candidates matching search query', async () => {
            const candidate1 = await userFactory.create({
              role: UserRoles.CANDIDATE,
              firstName: 'XXX',
            });
            await userFactory.create({
              role: UserRoles.CANDIDATE,
              firstName: 'YYYY',
            });
            const candidate2 = await userFactory.create({
              role: UserRoles.CANDIDATE,
              firstName: 'XXX',
            });
            await userFactory.create({
              role: UserRoles.CANDIDATE,
              firstName: 'YYY',
            });

            const expectedCandidates = [candidate1, candidate2];

            const response: APIResponse<UsersController['findMembers']> =
              await request(server)
                .get(
                  `${route}/members?limit=50&offset=0&role=${UserRoles.CANDIDATE}&query=XXX`
                )
                .set('authorization', `Bearer ${loggedInAdmin.token}`);
            expect(response.status).toBe(200);
            expect(response.body.length).toBe(2);
            expect(expectedCandidates.map(({ id }) => id)).toEqual(
              expect.arrayContaining(response.body.map(({ id }) => id))
            );
          });
          it('Should return 200 and coaches matching search query', async () => {
            const coaches1 = await userFactory.create({
              role: UserRoles.COACH,
              firstName: 'XXX',
            });
            await userFactory.create({
              role: UserRoles.COACH,
              firstName: 'YYY',
            });
            const coaches2 = await userFactory.create({
              role: UserRoles.COACH,
              firstName: 'XXX',
            });
            await userFactory.create({
              role: UserRoles.COACH,
              firstName: 'YYY',
            });
            const expectedCoaches = [coaches1, coaches2];

            const response: APIResponse<UsersController['findMembers']> =
              await request(server)
                .get(
                  `${route}/members?limit=50&offset=0&role=${UserRoles.COACH}&query=XXX`
                )
                .set('authorization', `Bearer ${loggedInAdmin.token}`);
            expect(response.status).toBe(200);
            expect(response.body.length).toBe(2);
            expect(expectedCoaches.map(({ id }) => id)).toEqual(
              expect.arrayContaining(response.body.map(({ id }) => id))
            );
          });

          describe('multi-word query', () => {
            const membersRoute = (role: UserRole, query: string) =>
              `${route}/members?limit=50&offset=0&role=${role}&query=${encodeURIComponent(
                query
              )}`;

            const search = async (role: UserRole, query: string) => {
              const response: APIResponse<UsersController['findMembers']> =
                await request(server)
                  .get(membersRoute(role, query))
                  .set('authorization', `Bearer ${loggedInAdmin.token}`);
              expect(response.status).toBe(200);
              return response.body.map(({ id }) => id);
            };

            it.each([UserRoles.CANDIDATE, UserRoles.COACH])(
              'Should return the %s matching first name and last name together, in any order',
              async (role) => {
                const jeanDupont = await userFactory.create({
                  role,
                  firstName: 'Jean',
                  lastName: 'Dupont',
                });
                await userFactory.create({
                  role,
                  firstName: 'Jean',
                  lastName: 'Martin',
                });
                await userFactory.create({
                  role,
                  firstName: 'Paul',
                  lastName: 'Dupont',
                });

                expect(await search(role, 'Jean Dupont')).toEqual([
                  jeanDupont.id,
                ]);
                expect(await search(role, 'Dupont Jean')).toEqual([
                  jeanDupont.id,
                ]);
                expect(await search(role, '  Jean   Dupont  ')).toEqual([
                  jeanDupont.id,
                ]);
              }
            );

            it('Should return no member when one word matches no searched field', async () => {
              await userFactory.create({
                role: UserRoles.CANDIDATE,
                firstName: 'Jean',
                lastName: 'Dupont',
              });

              expect(await search(UserRoles.CANDIDATE, 'Jean Inconnu')).toEqual(
                []
              );
            });

            it('Should match a first name and the organization name', async () => {
              const organization = await organizationFactory.create(
                { name: 'Emmaus Solidarite' },
                {},
                true
              );
              const candidate = await userFactory.create({
                role: UserRoles.CANDIDATE,
                firstName: 'Jean',
                lastName: 'Dupont',
                OrganizationId: organization.id,
              });
              await userFactory.create({
                role: UserRoles.CANDIDATE,
                firstName: 'Jean',
                lastName: 'Martin',
              });

              expect(await search(UserRoles.CANDIDATE, 'Jean Emmaus')).toEqual([
                candidate.id,
              ]);
            });

            it('Should still match a single word on the email', async () => {
              const candidate = await userFactory.create({
                role: UserRoles.CANDIDATE,
                firstName: 'Zed',
                lastName: 'Quux',
                email: 'zed.quux@example.org',
              });

              expect(
                await search(UserRoles.CANDIDATE, 'zed.quux@example.org')
              ).toEqual([candidate.id]);
            });

            it('Should return the referer matching first name and last name together', async () => {
              const organization = await organizationFactory.create(
                {},
                {},
                true
              );
              const referer = await userFactory.create({
                role: UserRoles.REFERER,
                firstName: 'Jean',
                lastName: 'Dupont',
                OrganizationId: organization.id,
              });

              expect(await search(UserRoles.REFERER, 'Dupont Jean')).toEqual([
                referer.id,
              ]);
            });
          });
        });
        describe('/members?zone=&hidden=&businessSectors= - Read all members as admin with filters', () => {
          let loggedInAdmin: LoggedInUser;
          beforeEach(async () => {
            loggedInAdmin = await usersHelper.createLoggedInUser({
              role: UserRoles.ADMIN,
            });
          });
          it('Should return 200, and all the candidates that matches the zone filter', async () => {
            const lyonCandidates = await databaseHelper.createEntities(
              userFactory,
              2,
              {
                role: UserRoles.CANDIDATE,
                zone: ZoneName.AURA,
              }
            );
            const parisCandidates = await databaseHelper.createEntities(
              userFactory,
              2,
              {
                role: UserRoles.CANDIDATE,
                zone: ZoneName.IDF,
              }
            );
            await databaseHelper.createEntities(userFactory, 2, {
              role: UserRoles.CANDIDATE,
              zone: ZoneName.NORD,
            });

            await databaseHelper.createEntities(userFactory, 2, {
              role: UserRoles.COACH,
              zone: ZoneName.AURA,
            });

            const expectedCandidatesIds = [
              ...lyonCandidates.map(({ id }) => id),
              ...parisCandidates.map(({ id }) => id),
            ];

            const response: APIResponse<UsersController['findMembers']> =
              await request(server)
                .get(
                  `${route}/members?limit=50&offset=0&role=${UserRoles.CANDIDATE}&zone=${ZoneName.AURA}&zone=${ZoneName.IDF}`
                )
                .set('authorization', `Bearer ${loggedInAdmin.token}`);
            expect(response.status).toBe(200);
            expect(response.body.length).toBe(4);
            expect(expectedCandidatesIds).toEqual(
              expect.arrayContaining(response.body.map(({ id }) => id))
            );
          });
          it('Should return 200, and all the coaches that matches the zone filter', async () => {
            const lyonCoaches = await databaseHelper.createEntities(
              userFactory,
              2,
              {
                role: UserRoles.COACH,
                zone: ZoneName.AURA,
              }
            );
            const parisCoaches = await databaseHelper.createEntities(
              userFactory,
              2,
              {
                role: UserRoles.COACH,
                zone: ZoneName.IDF,
              }
            );
            await databaseHelper.createEntities(userFactory, 2, {
              role: UserRoles.COACH,
              zone: ZoneName.NORD,
            });

            await databaseHelper.createEntities(userFactory, 2, {
              role: UserRoles.CANDIDATE,
              zone: ZoneName.AURA,
            });

            const expectedCoachesIds = [
              ...lyonCoaches.map(({ id }) => id),
              ...parisCoaches.map(({ id }) => id),
            ];

            const response: APIResponse<UsersController['findMembers']> =
              await request(server)
                .get(
                  `${route}/members?limit=50&offset=0&role=${UserRoles.COACH}&zone=${ZoneName.AURA}&zone=${ZoneName.IDF}`
                )
                .set('authorization', `Bearer ${loggedInAdmin.token}`);
            expect(response.status).toBe(200);
            expect(response.body.length).toBe(4);
            expect(expectedCoachesIds).toEqual(
              expect.arrayContaining(response.body.map(({ id }) => id))
            );
          });
        });
        describe('/members - Read all members as admin with all filters', () => {
          let loggedInAdmin: LoggedInUser;
          beforeEach(async () => {
            loggedInAdmin = await usersHelper.createLoggedInUser({
              role: UserRoles.ADMIN,
            });
          });
          it('Should return 200, and all the candidates that match all the filters', async () => {
            const organization = await organizationFactory.create({}, {}, true);

            const lyonAssociatedCandidates =
              await databaseHelper.createEntities(userFactory, 2, {
                firstName: 'XXX',
                role: UserRoles.CANDIDATE,
                zone: ZoneName.AURA,
                OrganizationId: organization.id,
              });

            const expectedCandidatesIds = [
              ...lyonAssociatedCandidates.map(({ id }) => id),
            ];

            const response: APIResponse<UsersController['findMembers']> =
              await request(server)
                .get(
                  `${route}/members?limit=50&offset=0&role=${UserRoles.CANDIDATE}&role=${UserRoles.CANDIDATE}&query=XXX&zone=${ZoneName.AURA}`
                )
                .set('authorization', `Bearer ${loggedInAdmin.token}`);
            expect(response.status).toBe(200);
            expect(response.body.length).toBe(2);
            expect(expectedCandidatesIds).toEqual(
              expect.arrayContaining(response.body.map(({ id }) => id))
            );
          });
          it('Should return 200, and all the coaches that match all the filters', async () => {
            const organization = await organizationFactory.create({}, {}, true);

            const lyonAssociatedCoaches = await databaseHelper.createEntities(
              userFactory,
              2,
              {
                firstName: 'XXX',
                role: UserRoles.COACH,
                zone: ZoneName.AURA,
                OrganizationId: organization.id,
              }
            );

            const expectedCoachesIds = [
              ...lyonAssociatedCoaches.map(({ id }) => id),
            ];

            const response: APIResponse<UsersController['findMembers']> =
              await request(server)
                .get(
                  `${route}/members?limit=50&offset=0&role=${UserRoles.COACH}&query=XXX&zone=${ZoneName.AURA}`
                )
                .set('authorization', `Bearer ${loggedInAdmin.token}`);
            expect(response.status).toBe(200);
            expect(response.body.length).toBe(2);
            expect(expectedCoachesIds).toEqual(
              expect.arrayContaining(response.body.map(({ id }) => id))
            );
          });

          it('Should return 200, and all the referers that match all the filters', async () => {
            const organization = await organizationFactory.create({}, {}, true);

            const referers = await databaseHelper.createEntities(
              userFactory,
              2,
              {
                firstName: 'XXX',
                role: UserRoles.REFERER,
                zone: ZoneName.AURA,
                OrganizationId: organization.id,
              }
            );

            const expectedCoachesIds = [...referers.map(({ id }) => id)];

            const response: APIResponse<UsersController['findMembers']> =
              await request(server)
                .get(
                  `${route}/members?limit=50&offset=0&role=${UserRoles.REFERER}&query=XXX&zone=${ZoneName.AURA}`
                )
                .set('authorization', `Bearer ${loggedInAdmin.token}`);
            expect(response.status).toBe(200);
            expect(response.body.length).toBe(2);
            expect(expectedCoachesIds).toEqual(
              expect.arrayContaining(response.body.map(({ id }) => id))
            );
          });
        });

        describe('/members - Read all members as admin with businessSectorIds filters', () => {
          let loggedInAdmin: LoggedInUser;
          beforeEach(async () => {
            loggedInAdmin = await usersHelper.createLoggedInUser({
              role: UserRoles.ADMIN,
            });
          });
          it('Should return 200, and all the candidates that match the businessSectorIds filter', async () => {
            const candidatesSector1 = await databaseHelper.createEntities(
              userFactory,
              2,
              {
                role: UserRoles.CANDIDATE,
              },
              {
                userProfile: {
                  sectorOccupations: [
                    {
                      businessSectorId: businessSector1.id,
                    },
                  ],
                },
              }
            );

            await databaseHelper.createEntities(
              userFactory,
              2,
              {
                role: UserRoles.CANDIDATE,
              },
              {
                userProfile: {
                  sectorOccupations: [
                    {
                      businessSectorId: businessSector2.id,
                    },
                  ],
                },
              }
            );

            const expectedCandidatesIds = [
              ...candidatesSector1.map(({ id }) => id),
            ];

            const response: APIResponse<UsersController['findMembers']> =
              await request(server)
                .get(
                  `${route}/members?limit=50&offset=0&role=${UserRoles.CANDIDATE}&businessSectorIds=${businessSector1.id}`
                )
                .set('authorization', `Bearer ${loggedInAdmin.token}`);
            expect(response.status).toBe(200);
            expect(response.body.length).toBe(2);
            expect(expectedCandidatesIds).toEqual(
              expect.arrayContaining(response.body.map(({ id }) => id))
            );
          });
        });
      });
    });

    describe('U - Update 1 User', () => {
      describe('/:id - Update user', () => {
        let loggedInAdmin: LoggedInUser;
        let loggedInCandidate: LoggedInUser;
        let loggedInCoach: LoggedInUser;
        let loggedInReferer: LoggedInUser;

        beforeEach(async () => {
          loggedInAdmin = await usersHelper.createLoggedInUser({
            role: UserRoles.ADMIN,
          });
          loggedInCandidate = await usersHelper.createLoggedInUser({
            role: UserRoles.CANDIDATE,
          });
          loggedInCoach = await usersHelper.createLoggedInUser({
            role: UserRoles.COACH,
          });
          loggedInReferer = await usersHelper.createLoggedInUser({
            role: UserRoles.REFERER,
          });
        });
        it('Should return 401 if user is not logged in', async () => {
          const updates = await userFactory.create({}, {}, false);
          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCandidate.user.id}`)
              .send({
                phone: updates.phone,
                firstName: updates.firstName,
              });
          expect(response.status).toBe(401);
        });

        it('Should return 200 and updated user when a candidate update himself', async () => {
          const updates = await userFactory.create({}, {}, false);
          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`)
              .send({
                phone: updates.phone,
                email: updates.email,
                firstName: updates.firstName,
                lastName: updates.lastName,
              });
          expect(response.status).toBe(200);
          expect(response.body.phone).toEqual(updates.phone);
        });

        it('Should return 200 and updated user when a referer update himself', async () => {
          const updates = await userFactory.create({}, {}, false);
          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInReferer.user.id}`)
              .set('authorization', `Bearer ${loggedInReferer.token}`)
              .send({
                phone: updates.phone,
                email: updates.email,
                firstName: updates.firstName,
                lastName: updates.lastName,
              });
          expect(response.status).toBe(200);
          expect(response.body.phone).toEqual(updates.phone);
        });
        it('Should return 400 when a candidate update himself with invalid phone', async () => {
          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`)
              .send({
                phone: '1234',
              });
          expect(response.status).toBe(400);
        });
        it('Should return 200 and updated user when coach update himself', async () => {
          const updates = await userFactory.create({}, {}, false);
          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCoach.user.id}`)
              .set('authorization', `Bearer ${loggedInCoach.token}`)
              .send({
                phone: updates.phone,
                email: updates.email,
                firstName: updates.firstName,
                lastName: updates.lastName,
              });
          expect(response.status).toBe(200);
          expect(response.body.phone).toEqual(updates.phone);
        });
        it('Should return 400 when coach update himself with invalid phone', async () => {
          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCoach.user.id}`)
              .set('authorization', `Bearer ${loggedInCoach.token}`)
              .send({
                phone: '1234',
              });
          expect(response.status).toBe(400);
        });
        it('Should return 200 and updated user when an admin update a user', async () => {
          const updates = await userFactory.create({}, {}, false);
          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInAdmin.token}`)
              .send({
                phone: updates.phone,
                firstName: updates.firstName,
                lastName: updates.lastName,
                email: updates.email,
              });
          expect(response.status).toBe(200);
          expect(response.body.phone).toEqual(updates.phone);
        });
        it('Should return 400 when an admin update a user with invalid phone', async () => {
          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInAdmin.token}`)
              .send({
                phone: '1234',
              });
          expect(response.status).toBe(400);
        });
        it('Should return 200 and updated user when an admin update a user role', async () => {
          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInAdmin.token}`)
              .send({
                role: UserRoles.COACH,
              });
          expect(response.status).toBe(200);
          expect(response.body.role).toEqual(UserRoles.COACH);
        });
        it('Should return 400 when the onboardingStatus is invalid', async () => {
          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`)
              .send({
                onboardingStatus: 'INVALID_STATUS',
              });
          expect(response.status).toBe(400);
        });
        it('Should return 200 when the onboardingStatus is in_progress', async () => {
          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`)
              .send({
                onboardingStatus: OnboardingStatus.IN_PROGRESS,
              });
          expect(response.status).toBe(200);
          expect(response.body.onboardingStatus).toBe(
            OnboardingStatus.IN_PROGRESS
          );
        });
        it('Should return 200 when the onboardingStatus is completed', async () => {
          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`)
              .send({
                onboardingStatus: OnboardingStatus.COMPLETED,
              });
          expect(response.status).toBe(200);
          expect(response.body.onboardingStatus).toBe(
            OnboardingStatus.COMPLETED
          );
          expect(new Date(response.body.onboardingCompletedAt)).not.toBeNull();
        });

        it('Should return 200 and set onboardingWebinarSkippedAt when a candidate skips the webinar', async () => {
          const skippedAt = new Date().toISOString();
          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`)
              .send({
                onboardingWebinarSkippedAt: skippedAt,
              });
          expect(response.status).toBe(200);
          expect(
            new Date(response.body.onboardingWebinarSkippedAt).toISOString()
          ).toBe(skippedAt);
        });

        it('Should return 400 when onboardingWebinarSkippedAt is not a valid date', async () => {
          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`)
              .send({
                onboardingWebinarSkippedAt: 'not-a-date',
              });
          expect(response.status).toBe(400);
        });

        it('Should handle onboarding transition end-to-end (status + completedAt + job)', async () => {
          loggedInCandidate = await usersHelper.createLoggedInUser({
            role: UserRoles.CANDIDATE,
            onboardingStatus: OnboardingStatus.NOT_STARTED,
            onboardingCompletedAt: null,
          });
          // Default values right after registration
          const initialResponse: APIResponse<UsersByIdController['findUser']> =
            await request(server)
              .get(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`);
          expect(initialResponse.status).toBe(200);
          expect(initialResponse.body.onboardingStatus).toBe(
            OnboardingStatus.NOT_STARTED
          );
          expect(initialResponse.body.onboardingCompletedAt).toBeNull();
          expect(addToWorkQueueSpy).not.toHaveBeenCalled();

          // Move to IN_PROGRESS: should not set completedAt, should not enqueue onboarding-completed job
          const inProgressResponse: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`)
              .send({
                onboardingStatus: OnboardingStatus.IN_PROGRESS,
              });
          expect(inProgressResponse.status).toBe(200);
          expect(inProgressResponse.body.onboardingStatus).toBe(
            OnboardingStatus.IN_PROGRESS
          );
          expect(inProgressResponse.body.onboardingCompletedAt).toBeNull();
          expect(addToWorkQueueSpy).not.toHaveBeenCalled();

          // Move to COMPLETED: should set completedAt and enqueue job exactly once
          const completedResponse: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`)
              .send({
                onboardingStatus: OnboardingStatus.COMPLETED,
              });
          expect(completedResponse.status).toBe(200);
          expect(completedResponse.body.onboardingStatus).toBe(
            OnboardingStatus.COMPLETED
          );
          expect(completedResponse.body.onboardingCompletedAt).toEqual(
            expect.any(String)
          );
          const completedAt = completedResponse.body.onboardingCompletedAt;
          expect(new Date(completedAt).toString()).not.toBe('Invalid Date');

          expect(addToWorkQueueSpy).toHaveBeenCalledTimes(1);
          expect(addToWorkQueueSpy).toHaveBeenCalledWith(
            Jobs.ON_ONBOARDING_COMPLETED,
            { userId: loggedInCandidate.user.id }
          );

          // Idempotence: setting COMPLETED again must not change completedAt and must not enqueue again
          const completedAgainResponse: APIResponse<
            UsersController['updateUser']
          > = await request(server)
            .put(`${route}/${loggedInCandidate.user.id}`)
            .set('authorization', `Bearer ${loggedInCandidate.token}`)
            .send({
              onboardingStatus: OnboardingStatus.COMPLETED,
            });
          expect(completedAgainResponse.status).toBe(200);
          expect(completedAgainResponse.body.onboardingStatus).toBe(
            OnboardingStatus.COMPLETED
          );
          expect(completedAgainResponse.body.onboardingCompletedAt).toBe(
            completedAt
          );
          expect(addToWorkQueueSpy).toHaveBeenCalledTimes(1);
        });

        it('Should enqueue the onboarding completion job only once when two calls overlap', async () => {
          loggedInCandidate = await usersHelper.createLoggedInUser({
            role: UserRoles.CANDIDATE,
            onboardingStatus: OnboardingStatus.IN_PROGRESS,
            onboardingCompletedAt: null,
          });
          addToWorkQueueSpy.mockClear();

          const responses: APIResponse<UsersController['updateUser']>[] =
            await Promise.all(
              [1, 2, 3].map(() =>
                request(server)
                  .put(`${route}/${loggedInCandidate.user.id}`)
                  .set('authorization', `Bearer ${loggedInCandidate.token}`)
                  .send({ onboardingStatus: OnboardingStatus.COMPLETED })
              )
            );

          responses.forEach((response) => {
            expect(response.status).toBe(200);
            expect(response.body.onboardingStatus).toBe(
              OnboardingStatus.COMPLETED
            );
          });
          const completionJobs = addToWorkQueueSpy.mock.calls.filter(
            ([job]) => job === Jobs.ON_ONBOARDING_COMPLETED
          );
          expect(completionJobs).toHaveLength(1);
          expect(completionJobs[0][1]).toEqual({
            userId: loggedInCandidate.user.id,
          });
        });

        it('Should update the other fields sent with the completed onboardingStatus', async () => {
          loggedInCandidate = await usersHelper.createLoggedInUser({
            role: UserRoles.CANDIDATE,
            onboardingStatus: OnboardingStatus.IN_PROGRESS,
            onboardingCompletedAt: null,
          });
          addToWorkQueueSpy.mockClear();

          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`)
              .send({
                onboardingStatus: OnboardingStatus.COMPLETED,
                firstName: 'Camille',
              });

          expect(response.status).toBe(200);
          expect(response.body.onboardingStatus).toBe(
            OnboardingStatus.COMPLETED
          );
          expect(response.body.firstName).toBe('Camille');
          expect(response.body.onboardingCompletedAt).toEqual(
            expect.any(String)
          );
          expect(addToWorkQueueSpy).toHaveBeenCalledTimes(1);
        });

        it('Should keep the onboardingCompletedAt already set when completing again', async () => {
          const alreadySetAt = new Date('2026-01-15T10:00:00.000Z');
          loggedInCandidate = await usersHelper.createLoggedInUser({
            role: UserRoles.CANDIDATE,
            onboardingStatus: OnboardingStatus.IN_PROGRESS,
            onboardingCompletedAt: alreadySetAt,
          });

          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`)
              .send({ onboardingStatus: OnboardingStatus.COMPLETED });

          expect(response.status).toBe(200);
          expect(response.body.onboardingStatus).toBe(
            OnboardingStatus.COMPLETED
          );
          expect(
            new Date(response.body.onboardingCompletedAt).toISOString()
          ).toBe(alreadySetAt.toISOString());
        });

        it('Should neither complete the onboarding nor queue the job when another field of the request cannot be updated', async () => {
          loggedInCandidate = await usersHelper.createLoggedInUser({
            role: UserRoles.CANDIDATE,
            onboardingStatus: OnboardingStatus.IN_PROGRESS,
            onboardingCompletedAt: null,
          });
          const otherUser = await usersHelper.createLoggedInUser({
            role: UserRoles.COACH,
          });
          addToWorkQueueSpy.mockClear();

          const response: APIResponse<UsersController['updateUser']> =
            await request(server)
              .put(`${route}/${loggedInCandidate.user.id}`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`)
              .send({
                onboardingStatus: OnboardingStatus.COMPLETED,
                email: otherUser.user.email,
              });

          expect(response.status).toBe(409);
          const user = await usersHelper.findUserRaw(loggedInCandidate.user.id);
          expect(user.onboardingStatus).toBe(OnboardingStatus.IN_PROGRESS);
          expect(user.onboardingCompletedAt).toBeNull();
          expect(addToWorkQueueSpy).not.toHaveBeenCalled();
        });
      });

      describe('completeOnboarding - Complete the onboarding of a user', () => {
        let user: Awaited<
          ReturnType<UsersHelper['createLoggedInUser']>
        >['user'];

        beforeEach(async () => {
          ({ user } = await usersHelper.createLoggedInUser({
            role: UserRoles.CANDIDATE,
            onboardingStatus: OnboardingStatus.IN_PROGRESS,
            onboardingCompletedAt: null,
          }));
          addToWorkQueueSpy.mockClear();
        });

        it('Should complete the onboarding and enqueue the job for the first call only', async () => {
          await expect(usersService.completeOnboarding(user.id)).resolves.toBe(
            true
          );
          await expect(usersService.completeOnboarding(user.id)).resolves.toBe(
            false
          );

          const updated = await usersService.findOne(user.id);
          expect(updated.onboardingStatus).toBe(OnboardingStatus.COMPLETED);
          expect(updated.onboardingCompletedAt).toEqual(expect.any(Date));
          expect(addToWorkQueueSpy).toHaveBeenCalledTimes(1);
          expect(addToWorkQueueSpy).toHaveBeenCalledWith(
            Jobs.ON_ONBOARDING_COMPLETED,
            { userId: user.id }
          );
        });

        it('Should record the completion in the user history', async () => {
          const before = await usersHelper.findUserRaw(user.id);

          await usersService.completeOnboarding(user.id);

          const after = await usersHelper.findUserRaw(user.id);
          expect(after.revision).toBeGreaterThan(before.revision);
          const revisions = await Revision.findAll({
            where: { documentId: user.id, revision: after.revision },
            include: [RevisionChange],
          });
          expect(revisions).toHaveLength(1);
          expect(
            revisions[0].revisionsChanges.map((change) => change.path)
          ).toEqual(expect.arrayContaining(['onboardingStatus']));
        });

        it('Should complete only once when every call has loaded the user before any of them writes', async () => {
          // Forces the worst overlap: each call loads the user still in progress
          // (the `findAll` of the update with hooks) before any call writes.
          const userModel = (
            usersService as unknown as {
              userModel: { findAll: (...args: unknown[]) => Promise<unknown> };
            }
          ).userModel;
          const originalFindAll = userModel.findAll.bind(userModel);
          const CALLS = 4;
          let loaded = 0;
          let release: () => void = () => undefined;
          const allLoaded = new Promise<void>((resolve) => {
            release = resolve;
          });
          const findAllSpy = jest
            .spyOn(userModel, 'findAll')
            .mockImplementation(async (...args: unknown[]) => {
              const rows = await originalFindAll(...args);
              // The first CALLS loads are those of the calls: each one waits
              // here, before its hooks and its write, for all the others
              loaded += 1;
              if (loaded === CALLS) {
                release();
              }
              await allLoaded;
              return rows;
            });

          try {
            const results = await Promise.all(
              Array.from({ length: CALLS }, () =>
                usersService.completeOnboarding(user.id)
              )
            );

            expect(loaded).toBe(CALLS);
            expect(results.filter(Boolean)).toHaveLength(1);
            expect(
              addToWorkQueueSpy.mock.calls.filter(
                ([job]) => job === Jobs.ON_ONBOARDING_COMPLETED
              )
            ).toHaveLength(1);
          } finally {
            findAllSpy.mockRestore();
          }
        });

        it('Should do nothing for a user that does not exist', async () => {
          await expect(usersService.completeOnboarding(uuid())).resolves.toBe(
            false
          );
          expect(addToWorkQueueSpy).not.toHaveBeenCalled();
        });
      });
      describe('/changePwd - Update password', () => {
        let loggedInCandidate: LoggedInUser;
        const password = 'Candidat123!';

        beforeEach(async () => {
          loggedInCandidate = await usersHelper.createLoggedInUser({
            role: UserRoles.CANDIDATE,
            password,
          });
        });
        it('Should return 401 if not connected', async () => {
          const response: APIResponse<UsersController['updatePassword']> =
            await request(server).put(`${route}/me/password`).send({
              oldPassword: password,
              newPassword: 'Candidat123?',
            });
          expect(response.status).toBe(401);
        });
        it('Should return 401 if old password is invalid', async () => {
          const response: APIResponse<UsersController['updatePassword']> =
            await request(server)
              .put(`${route}/me/password`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`)
              .send({
                oldPassword: 'falsePassword123!',
                newPassword: 'Candidat123?',
              });
          expect(response.status).toBe(401);
        });
        it.each([
          ['Abcdef1!xyz', 'PASSWORD_TOO_SHORT'],
          ['ensemble on ouvre des portes', 'PASSWORD_IS_EXAMPLE'],
          [BREACHED_TEST_PASSWORD, 'PASSWORD_BREACHED'],
        ])(
          'Should return 400 with the reason, not 401, if the new password %p is refused',
          async (newPassword, message) => {
            const response: APIResponse<UsersController['updatePassword']> =
              await request(server)
                .put(`${route}/me/password`)
                .set('authorization', `Bearer ${loggedInCandidate.token}`)
                .send({ oldPassword: password, newPassword });
            expect(response.status).toBe(400);
            expect(response.body.message).toBe(message);
          }
        );
        it('Should accept a passphrase without uppercase, digit nor special character', async () => {
          const response: APIResponse<UsersController['updatePassword']> =
            await request(server)
              .put(`${route}/me/password`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`)
              .send({
                oldPassword: password,
                newPassword: "mon chat aime le soleil d'hiver",
              });
          expect(response.status).toBe(200);
        });
        it('Should return 200 and updated user', async () => {
          const response: APIResponse<UsersController['updatePassword']> =
            await request(server)
              .put(`${route}/me/password`)
              .set('authorization', `Bearer ${loggedInCandidate.token}`)
              .send({
                email: loggedInCandidate.user.email,
                oldPassword: password,
                newPassword: 'Candidat123?',
              });
          expect(response.status).toBe(200);
        });
      });
    });
  });
});
