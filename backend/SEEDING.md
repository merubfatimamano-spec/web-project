# Seed and Task 2 migration

The seed and migration commands read only process environment variables; they do not load `.env`.

## Admin and organizer accounts

When the backend starts, `server.js` loads `backend/.env` locally and checks `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ORGANIZER_EMAIL`, and `ORGANIZER_PASSWORD`. It creates a missing account in MongoDB and leaves an existing account unchanged. The User model hashes passwords before saving. If an existing account's stored password differs from the configured password, startup logs a warning rather than changing the password.

For a deployed backend, configure the same variables in the backend host's private environment settings; local `.env` files are not deployed. Never commit real values or put them in the frontend.

## Seed data

Run this only against an isolated development or grading database. The script upserts seven accounts (administrator, two organizers, three judges, one participant) and nine published events, then configures the clock exactly seven days before the first festival day. Registration windows are placed around that clock and all close before the first festival day, so the catalog contains Closed, Open and Upcoming events of both formats (Closed: AI101, CYBER; Open: ROBO1, UX101, HACK1, DATA1; Upcoming: CLOUD1, WEB101, PITCH1). Events are left unscheduled; the organizer allocates a venue and session.

Set `MONGO_URI`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ORGANIZER_ONE_EMAIL`, `SEED_ORGANIZER_ONE_PASSWORD`, `SEED_ORGANIZER_TWO_EMAIL`, `SEED_ORGANIZER_TWO_PASSWORD`, `SEED_JUDGE_EMAIL`, `SEED_JUDGE_PASSWORD`, `SEED_JUDGE_TWO_EMAIL`, `SEED_JUDGE_TWO_PASSWORD`, `SEED_JUDGE_THREE_EMAIL`, `SEED_JUDGE_THREE_PASSWORD`, `SEED_PARTICIPANT_EMAIL`, and `SEED_PARTICIPANT_PASSWORD` in the shell. Optionally set `SEED_PARTICIPANT_UNIVERSITY` and `SEED_FIRST_DATE` (`YYYY-MM-DD`). Confirm the target database by setting `SEED_CONFIRM` to `I understand this updates the target database`.

From `backend/`, run:

```sh
npm run seed
```

The command does not create registrations or teams. Passwords are supplied at runtime and hashed through the User model.

## Existing registration data

Before deploying the Task 2 schema to a database with existing registrations, set `MONGO_URI` in the shell and run:

```sh
npm run migrate:task2
```

The migration backfills participant and division snapshots, preserves old single-participant competition registrations as `legacy` history (they do not occupy capacity or allowance), removes the obsolete participant/event unique index, checks for active duplicate event/member pairs, and creates the current registration indexes. Resolve reported duplicate pairs before rerunning.

Task 2 concurrency guarantees require MongoDB transactions, so use a replica-set deployment (including MongoDB Atlas) for application workflows.
