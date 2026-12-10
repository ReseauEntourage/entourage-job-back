import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { QueuesService } from 'src/queues/producers/queues.service';
import { Jobs } from 'src/queues/queues.types';
import { Revision } from 'src/revisions/models';
import { User } from 'src/users/models';
import { UsersService } from 'src/users/users.service';
import { OnboardingStatus } from 'src/users/users.types';
import { CustomTestingModule } from 'tests/custom-testing.module';
import { DatabaseHelper } from 'tests/database.helper';
import { QueuesServiceMock } from 'tests/queues/queues.service.mock';
import { UserFactory } from 'tests/users/user.factory';

// `updateWithoutReload` keeps the writes, hooks and onboarding transition of
// `update`, without reading the full user back.
describe('UsersService.updateWithoutReload', () => {
  let app: INestApplication;
  let databaseHelper: DatabaseHelper;
  let userFactory: UserFactory;
  let usersService: UsersService;
  let addToWorkQueueSpy: jest.SpyInstance;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [CustomTestingModule],
    })
      .overrideProvider(QueuesService)
      .useClass(QueuesServiceMock)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    databaseHelper = moduleFixture.get<DatabaseHelper>(DatabaseHelper);
    userFactory = moduleFixture.get<UserFactory>(UserFactory);
    usersService = moduleFixture.get<UsersService>(UsersService);
    // The services may hold their own instance of the mock: spy on its prototype
    addToWorkQueueSpy = jest.spyOn(
      QueuesServiceMock.prototype,
      'addToWorkQueue'
    );
  });

  afterAll(async () => {
    addToWorkQueueSpy.mockRestore();
    await databaseHelper.resetTestDB();
    await app.close();
  });

  afterEach(async () => {
    addToWorkQueueSpy.mockClear();
    await databaseHelper.resetTestDB();
  });

  const onboardingJobs = () =>
    addToWorkQueueSpy.mock.calls.filter(
      ([job]) => job === Jobs.ON_ONBOARDING_COMPLETED
    );

  it('completes the onboarding once, with the other fields written first', async () => {
    const user = await userFactory.create({
      onboardingStatus: OnboardingStatus.NOT_STARTED,
    });

    await usersService.updateWithoutReload(user.id, {
      firstName: 'Dominique',
      onboardingStatus: OnboardingStatus.COMPLETED,
    });

    const updated = await User.findByPk(user.id);
    expect(updated.firstName).toBe('Dominique');
    expect(updated.onboardingStatus).toBe(OnboardingStatus.COMPLETED);
    expect(updated.onboardingCompletedAt).toEqual(expect.any(Date));

    expect(onboardingJobs()).toEqual([
      [Jobs.ON_ONBOARDING_COMPLETED, { userId: user.id }],
    ]);

    // The transition goes through the hooks: it is kept in the user history
    const operations = (
      await Revision.findAll({
        where: { documentId: user.id },
        order: [['revision', 'ASC']],
      })
    ).map((revision) => revision.operation);
    expect(operations[operations.length - 1]).toBe('update');

    // Completing again changes nothing and queues nothing
    addToWorkQueueSpy.mockClear();
    await usersService.updateWithoutReload(user.id, {
      onboardingStatus: OnboardingStatus.COMPLETED,
    });
    const again = await User.findByPk(user.id);
    expect(again.onboardingCompletedAt).toEqual(updated.onboardingCompletedAt);
    expect(onboardingJobs()).toHaveLength(0);
  });
});
