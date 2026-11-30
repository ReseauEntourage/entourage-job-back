# Review instructions

General conventions live in `CLAUDE.md`; this file only calibrates reviews.
Reviews are advisory: never approve or block a pull request.

## What Important means here

Reserve Important for findings that would break behavior, leak data, break an
API contract or block a rollback: incorrect logic, database queries not scoped
to the caller, personal data (emails, names, phone numbers, tokens, request
bodies) in logs or error messages, a changed route or response shape (flag it as an API contract change and ask for the matching front
change), and migrations that are not
backward compatible (cannot be rolled back, or break the previous release).
Style, naming and refactoring suggestions are Nit at most.

## Cap the nits

Report at most five Nits per review.

## Do not report

- Anything CI already enforces: lint, formatting, type errors, failing tests
- Lock files and reference documents: `pnpm-lock.yaml`, `TECH_ARCH.md`,
  `LIBRARIES.md`, `OVERVIEW.md`

## Always check

- The `forwardRef` wrappers between `UserProfilesService` and
  `UserProfileRecommendationsService` are not removed
- e2e tests and scripts never target the dev database (see `CLAUDE.md`)
- Comments and JSDoc are written in English
- Any change to a route or a response shape is called out as an API contract change, with a request
  for the matching front change (this review only sees the back)
