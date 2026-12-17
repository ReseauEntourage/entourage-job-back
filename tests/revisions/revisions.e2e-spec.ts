import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { QueuesService } from 'src/queues/producers/queues.service';
import { Revision, RevisionChange } from 'src/revisions/models';
import { User } from 'src/users/models';
import { CustomTestingModule } from 'tests/custom-testing.module';
import { DatabaseHelper } from 'tests/database.helper';
import { QueuesServiceMock } from 'tests/queues/queues.service.mock';
import { UserFactory } from 'tests/users/user.factory';

// The user history (revisions and their changes) written by the hooks of the
// historized models: one revision per write, one change per modified field.
describe('Revisions', () => {
  let app: INestApplication;
  let databaseHelper: DatabaseHelper;
  let userFactory: UserFactory;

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
  });

  afterAll(async () => {
    await databaseHelper.resetTestDB();
    await app.close();
  });

  afterEach(async () => {
    await databaseHelper.resetTestDB();
  });

  const findRevisions = (documentId: string) =>
    Revision.findAll({
      where: { documentId },
      include: [RevisionChange],
      order: [['revision', 'ASC']],
    });

  it('records the creation of a user, with one change per field set', async () => {
    const user = await userFactory.create({ firstName: 'Camille' });

    const revisions = await findRevisions(user.id);

    expect(revisions).toHaveLength(1);
    const [creation] = revisions;
    expect(creation.model).toBe('User');
    expect(creation.operation).toBe('create');
    expect(creation.revision).toBe(1);
    // Technical fields (id, revision, timestamps) are left out of the history
    expect(creation.document).toEqual(
      expect.objectContaining({ firstName: 'Camille' })
    );
    expect(creation.document).not.toHaveProperty('id');

    const changes = creation.revisionsChanges;
    expect(changes.length).toBeGreaterThan(1);
    expect(new Set(changes.map((change) => change.path)).size).toBe(
      changes.length
    );
    changes.forEach((change) => {
      expect(change.revisionId).toBe(creation.id);
    });

    const firstNameChange = changes.find(
      (change) => change.path === 'firstName'
    );
    expect(firstNameChange.document).toEqual(
      expect.objectContaining({
        kind: 'E',
        path: ['firstName'],
        rhs: 'Camille',
      })
    );
    expect(firstNameChange.diff).toEqual([[1, 'Camille']]);
  });

  it('records an update of a user, with one change per modified field', async () => {
    const user = await userFactory.create({ firstName: 'Camille' });

    // Through an instance: the hooks of the update see the same instance before
    // and after the write.
    const instance = await User.findByPk(user.id);
    await instance.update({ firstName: 'Dominique' });

    const revisions = await findRevisions(user.id);

    expect(revisions.map((revision) => revision.operation)).toEqual([
      'create',
      'update',
    ]);
    const update = revisions[1];
    expect(update.revision).toBe(2);
    expect(update.document).toEqual(
      expect.objectContaining({ firstName: 'Dominique' })
    );

    expect(update.revisionsChanges).toHaveLength(1);
    const [change] = update.revisionsChanges;
    expect(change.revisionId).toBe(update.id);
    expect(change.path).toBe('firstName');
    expect(change.document).toEqual(
      expect.objectContaining({
        kind: 'E',
        path: ['firstName'],
        lhs: 'Camille',
        rhs: 'Dominique',
      })
    );
    // Character diff of the value: the kept and removed parts give the old
    // value back, the kept and inserted parts the new one
    const diff = change.diff as unknown as [number, string][];
    const rebuild = (keep: (op: number) => boolean) =>
      diff
        .filter(([op]) => keep(op))
        .map(([, text]) => text)
        .join('');
    expect(rebuild((op) => op <= 0)).toBe('Camille');
    expect(rebuild((op) => op >= 0)).toBe('Dominique');
  });

  it('records nothing when an update changes no value', async () => {
    const user = await userFactory.create({ firstName: 'Camille' });

    const instance = await User.findByPk(user.id);
    await instance.update({ firstName: 'Camille' });

    const revisions = await findRevisions(user.id);
    expect(revisions).toHaveLength(1);
  });

  it('records the deletion of a user, with its last state', async () => {
    const user = await userFactory.create({ firstName: 'Camille' });

    const instance = await User.findByPk(user.id);
    await instance.destroy();

    const revisions = await findRevisions(user.id);

    expect(revisions.map((revision) => revision.operation)).toEqual([
      'create',
      'destroy',
    ]);
    const deletion = revisions[1];
    expect(deletion.revision).toBe(2);
    // The last state of the user is kept in the history
    expect(deletion.document).toEqual(
      expect.objectContaining({ firstName: 'Camille' })
    );
    // The instance is read just before the deletion, with no previous state: each
    // field of its last state is recorded as a change of the deletion revision
    const changes = deletion.revisionsChanges;
    expect(changes.length).toBeGreaterThan(1);
    expect(new Set(changes.map((change) => change.path)).size).toBe(
      changes.length
    );
    changes.forEach((change) => {
      expect(change.revisionId).toBe(deletion.id);
    });
    expect(
      changes.find((change) => change.path === 'firstName').document
    ).toEqual(expect.objectContaining({ path: ['firstName'], rhs: 'Camille' }));
  });
});
