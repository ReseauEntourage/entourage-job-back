# entourage-job-back — Claude Code Guide

## Project overview

NestJS + Sequelize + PostgreSQL + pgvector REST API for the Entourage Pro platform — a network connecting job seekers, coaches, and companies.

**Related repos:**

- `entourage-job-front` — Next.js frontend (always update in parallel when touching API contracts)
- `entourage-landing-pages`, `entourage-tasks`, `sql-tools` — secondary repos

## Code conventions

- **Comments and JSDoc must be written in English**, regardless of the conversation or PR language.

## Architecture notes

### Embeddings & recommendations (`UserProfileRecommendationsService`)

**Model:** VoyageAI `voyage-4-lite` — 1024 dimensions, stored in `UserProfileEmbeddings` (pgvector).  
**Embedding types:** `profile` (v3.0) and `needs` (v2.0).

`findBySimilarity` uses an HNSW ANN index (`embedding <=>`). Final score formula:

```
profile(40%) + needs(20%) + activity(30%) + locationCompatibility(10%)
```

Key parameters:

| Use case                           | `annPoolSize` | `poolSize` | `filterByAvailability` |
| ---------------------------------- | ------------- | ---------- | ---------------------- |
| Recommendations                    | 200           | 200        | `true`                 |
| Network directory (relevance sort) | 500           | 500        | `isAvailable === true` |

For the relevance sort, the flow is:

1. `findBySimilarity(annPoolSize=500, poolSize=500)` → ranked IDs
2. Intersect with Sequelize filters (availability, location, etc.)
3. Slice offset/limit
4. Fetch full profiles ordered by `ARRAY_POSITION`

### Circular dependency — `UserProfilesModule`

`UserProfilesService` and `UserProfileRecommendationsService` inject each other. Always use `forwardRef` for both sides:

```typescript
// In UserProfilesService
@Inject(forwardRef(() => UserProfileRecommendationsService))

// In UserProfileRecommendationsService
@Inject(forwardRef(() => UserProfilesService))
```

This was added as part of EN-9019. Do not remove the `forwardRef` wrappers.

### Network Directory sort (EN-9019)

`user-profiles.controller.ts` reads `@Query('sort')` and branches to `findAllByRelevance` when `sort === 'RELEVANCE'`. The default path is `LAST_CONNECTION` (standard Sequelize query, no embeddings).

## Running e2e tests in Claude Code Web / remote sandboxed sessions (no Docker)

`pnpm test:e2e:docker` requires a working Docker daemon. In this remote sandbox, the
daemon cannot start at all (`service docker start` fails with
`ulimit: error setting limit (Operation not permitted)`), so this command will always
fail here — that's an environment limitation, not something to "fix" by retrying.

The disposable `db-test` container can be replaced with a locally-installed Postgres
instance:

1. `apt-get install -y postgresql-16-pgvector` — the `vector` extension isn't in the
   base `postgresql-16` package; migrations fail with `extension "vector" is not
   available` without it.
2. `service postgresql start`
3. `sudo -u postgres psql -c "CREATE USER entourage_pro WITH PASSWORD 'entourage_pro' SUPERUSER;"`
   and `sudo -u postgres psql -c "CREATE DATABASE entourage_pro_test OWNER entourage_pro;"`
4. Create a local `.env.test` (gitignored, never commit it) from `.env.dist`, with
   `DATABASE_URL=postgres://entourage_pro:entourage_pro@localhost:5432/entourage_pro_test`
   (`localhost`, not `db-test` — there's no docker-compose network here) and dummy
   values for the other secrets, mirroring what `.github/workflows/ci.yml`'s `e2e` job
   passes via GitHub secrets.
5. `NODE_ENV=dev-test pnpm db:migrate`
6. Run Jest directly, bypassing `docker-entrypoint.test.sh` entirely:
   `NODE_ENV=dev-test pnpm jest --config ./tests/jest-e2e.json --runInBand --forceExit [-t "<name>" | --testPathPatterns=<dir>]` (Jest 30 renamed `--testPathPattern`, which now errors out)

The full e2e suite takes several minutes — run it in the background (long timeout)
rather than blocking on a short foreground command.

This workaround is specific to Docker-less remote sessions. When Docker *is* available,
prefer `pnpm test:e2e:local -- --testPathPatterns=<dir>` for one file or a few: it keeps
Postgres in the `db-test` container but runs Jest on the host (no Node container, no
install, no database drop; see `scripts/test-e2e-local.sh`). `pnpm test:e2e:docker -- <path-to-spec>`
remains the full, from-scratch run.

Outside production, `getSequelizeOptions` turns Postgres JIT off (`-c jit=off`): keep it,
JIT compilation of the wide user reads made the suite several times slower.

## Cross-repo workflow

When a change touches an API endpoint, update both repos in the same session:

1. Update the controller/service here in `entourage-job-back`
2. Update the API type in `src/api/types.ts` and the consuming saga/hook in `entourage-job-front`
