# University Technology Festival

## Project Overview

University Technology Festival is a web application for publishing festival events and managing participant registrations. It provides public event pages, role-protected dashboards, festival scheduling controls, and database-backed registration workflows.

The project is split into a React frontend and a Node.js/Express backend. The backend uses MongoDB through Mongoose and exposes JSON APIs consumed by the frontend.

## Project Objectives

- Publish a searchable catalog of workshops and competitions.
- Coordinate festival dates and a controllable festival clock.
- Support role-specific administration for administrators, organizers, and participants.
- Apply capacity, eligibility, team, and waiting-list rules consistently on the server.
- Keep account authentication and festival records in MongoDB.

## Main Features

- Public home page, event catalog, event details, participant registration, and sign-in views.
- Admin, organizer, and participant dashboards with role-protected API access.
- Judge dashboard limited to assigned competitions and the judge's own evaluation progress.
- Festival configuration and clock advancement using Pakistan time rules.
- Event creation, editing, publication, search, filters, sorting, and pagination.
- Three-day program scheduling with venues, seat demand, session conflict checks, and stale-version protection.
- Individual workshop entries and team-based competition entries.
- Team invitations, waiting lists, withdrawals, automatic promotion, and in-app notifications.
- Participant statements, simulated payments, admin payment decisions, refund installments, and financial reports.
- Frozen attendance, judge drafts and score submissions, versioned public rankings, and competition appeals.
- Event cancellation with entry, invitation, schedule, payment, notification, and audit updates.
- Password hashing and JWT-based authentication.

## User Roles

### Admin

Administrators can configure festival dates and the festival clock, review overall dashboard counts, manage events and venues, create organizer and judge accounts, review payments, record refund installments, decide appeals, and view financial reports. Published events may be cancelled before attendance opens.

### Organizer

Organizers can create and manage their own events, publish or unpublish them, assign and move schedules, open and finalize attendance after registration closes, inspect registration claims, and publish results for their own competitions.

### Participant

Participants can browse events, register for workshops, create and join competition teams, respond to invitations, view their registrations and financial statements, make simulated payment submissions, withdraw eligible entries, read notifications, and see their competition eligibility and published results. A ranked team's recorded captain may submit one timely appeal.

### Judge

Judges can review only competitions assigned to them, save private drafts, and submit or revise their own evaluations until results are published.

### Public Visitor

Public visitors can browse published event details, view public schedules and remaining capacity, and view published competition rankings and their prior versions.

## Admin Dashboard

The admin dashboard provides festival configuration and clock controls, event and user counts, event and venue management, payment decisions, refund recording, appeal decisions, and financial reports. Festival dates are validated against event schedules; after the first event is published, the festival dates are locked.

## Organizer Dashboard

The organizer dashboard summarizes that organizer's events by status and provides attendance and competition-result workflows. Organizers can create and manage their own events and inspect registration claims, occupancy, vacancies, and waiting-list entries for those events.

## Participant Dashboard

The participant dashboard shows open published events, confirmed and unscheduled sessions, waiting commitments, participant information, entry allowance, invoices, attendance-based competition eligibility, and results.

## Event Management

Events have an immutable event code, title, description, format, capacity, fee, opening and closing times, organizer, and publication status. Supported formats are **Workshop** and **Competition**.

The backend validates event data and festival dates. Event catalog queries support title search, format and state filters, fee or closing-time sorting, and pagination. An organizer may have at most two overlapping published workshops.

Published events can be browsed by festival day and venue; unallocated events remain visible as unscheduled. A workshop reserves one seat per advertised place, while a competition reserves five seats per team the event can admit. Sessions use half-hour boundaries between 09:00 and 18:00 Pakistan time. Venue, confirmed participant, and judge overlaps are rejected, but back-to-back sessions are allowed. Schedule changes use a version number and preserve the existing allocation when a proposed move fails.

## Workshop and Competition Scheduling

Administrators manage venues with unique codes and names and positive seat capacities. Organizers can schedule and move their own published events. Confirmed participants are notified after initial allocation and successful moves. A schedule is locked when attendance opens; judge assignments are fixed after the first submitted evaluation.

## Attendance and Judging

After registration closes, an organizer opens attendance, which snapshots the session and confirmed roster. Every roster member must be marked Present or Absent before attendance can be finalized. Only members of fully settled entries may be marked present. Final attendance is immutable.

Teams qualify for competition scoring only when their captain is present and at least 75% of their submitted roster is present. Judges submit whole-number Design, Execution, and Impact scores from 0 to 100. Drafts are private to the judge; each submitted version is retained.

Results use the average of the three judges' current submissions, weighted 35% Design, 20% Execution, and 45% Impact. Rankings are versioned and immutable. Public visitors can select a published ranking version. A captain may appeal one criterion within 18 festival-clock hours of the first publication; administrators decide appeals with written reasons. An accepted appeal creates a new ranking version.

## Fees, Payments, Refunds, and Reports

Confirmed entries receive individual invoices. A 15% discount applies only when confirmation occurs strictly before the registration-window midpoint; currency amounts use whole-rupee halves-up rounding. Payment is simulated: an eligible participant submits the full outstanding balance and a unique reference, and an administrator verifies or rejects it. No payment gateway is connected.

Voluntary withdrawals entitle participants to 80% of verified payments; organizer withdrawals and event cancellations entitle them to 100%. Administrators can record refunds in installments with unique transaction IDs. Participant statements preserve payment and refund history, and admin reports show entry counts, receipts, refunds, and net cash retained.

## Event Cancellation and Audit History

An administrator may cancel a published event until attendance opens. Cancellation preserves a public reason, removes the active session, withdraws active entries, expires pending invitations, voids balances and pending payments, updates refund entitlements, and notifies affected entrants. Audit records capture the actor, festival timestamp, action, and before-and-after values; automated wait-list promotions are recorded as System.

## Workshop and Competition Registration

- Workshop registration is individual.
- Competition registration is submitted by a team captain for a team with 3–5 accepted participant members.
- Registrations respect event capacity and participant eligibility limits.
- Registration operations use MongoDB transactions.

## Team Management

Participants can create competition teams, invite members, accept or decline invitations, and manage membership. Team invitations can be revoked while pending. A team's roster is locked while it has an active competition entry; withdrawing an eligible entry unlocks the team.

## Waiting List and Entry Management

When an event is full, an eligible entry can be placed on its waiting list. Waiting-list order uses academic-division priority (A, C, then B), submission time, and a stable identifier tie-breaker. When a vacancy becomes available, eligible entries can be promoted automatically, subject to participant limits.

Participants or authorized event managers can withdraw active entries before registration closes. A withdrawal reason is required. Waiting-list entries and invitations are expired when applicable event deadlines pass.

## Notification System

The application stores in-app notifications for registration, invitation, withdrawal, promotion, and related team actions. Participants can view notifications and mark one or all as read. Notifications are stored in MongoDB; the project does not implement email or push delivery.

## API Reference

The Express API is mounted at `/api`. Protected endpoints require `Authorization: Bearer <JWT>`. Successful responses are JSON; validation and permission failures return a JSON `message`.

### Public and account endpoints

| Method | Endpoint | Permission | Purpose / important input |
|---|---|---|---|
| `GET` | `/api/home` | Public | Festival summary, stored clock, and public event totals. |
| `GET` | `/api/events` | Public | Event catalog; supports `search`, `format`, `state`, `day`, `venue`, `sortBy`, `order`, and `page` query parameters. |
| `GET` | `/api/events/code/:code` | Public | Event details and remaining capacity. |
| `GET` | `/api/festival` | Public | Read festival configuration and stored clock. |
| `GET` | `/api/venues` | Public | List venue code, name, and seat capacity. |
| `GET` | `/api/events/:eventId/schedule` | Public for published events | Read current allocation; an organizer can also read their own unpublished event. |
| `POST` | `/api/auth/register` | Public | Create a participant account only. |
| `POST` | `/api/auth/login` | Public | Accepts `{ "email": "...", "password": "..." }`; returns a JWT and role-bearing user. |

### Dashboards, profiles, and users

| Method | Endpoint | Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/dashboard/participant` | Participant | Participant dashboard data. |
| `GET` | `/api/dashboard/organizer` | Organizer | Owned event counts and festival clock. |
| `GET` | `/api/dashboard/admin` | Admin | Account/event counts and festival summary. |
| `GET` / `PUT` | `/api/users/profile` | Participant | Read or update the participant's permitted profile fields. |
| `GET` | `/api/users` | Admin | List user accounts. |
| `POST` | `/api/users/create` | Admin | Create an organizer or judge account. |
| `GET` | `/api/judge/identity` | Judge | Read the signed-in judge's identity. |
| `GET` | `/api/judge/list` | Organizer | List judges available for event scheduling. |

### Festival and event administration

| Method | Endpoint | Permission | Purpose / important input |
|---|---|---|---|
| `POST` | `/api/festival/configure` | Admin | Configure festival title, first date, and initial clock. |
| `PUT` | `/api/festival/advance-clock` | Admin | Advance the stored clock; backward movement is rejected. |
| `POST` | `/api/events` | Organizer | Create an owned draft event. |
| `GET` | `/api/events/my-events` | Organizer | List only the organizer's events. |
| `GET` | `/api/events/admin/all` | Admin | List all events, including drafts. |
| `PUT` | `/api/events/:id` | Owner or Admin | Edit an event; published results lock ordinary edits. |
| `PUT` | `/api/events/:id/publish` | Owner or Admin | Publish an event. |
| `PUT` | `/api/events/:id/unpublish` | Owner or Admin | Unpublish an event unless results are published. |
| `PUT` | `/api/events/:id/cancel` | Admin | Cancel a published event before attendance opens; requires a written `reason`. |
| `POST` / `PUT` / `DELETE` | `/api/venues` and `/api/venues/:venueId` | Admin | Create, update, and delete venues. |
| `PUT` | `/api/events/:eventId/schedule` | Event Organizer | Allocate or move a published event. Body includes `day`, `venueId`, `startsAt`, `endsAt`, `judgeIds`, and `expectedVersion`. Conflicts return sanitized records; stale versions are rejected. |

### Registration, teams, and notifications

| Method | Endpoint | Permission | Purpose |
|---|---|---|---|
| `POST` | `/api/registrations` | Participant | Submit an individual workshop entry or competition team entry. |
| `GET` | `/api/registrations/my-registrations` | Participant | Read the participant's entry history. |
| `GET` | `/api/registrations/events/:eventId/status` | Participant | Read the participant's status for one event. |
| `POST` / `GET` | `/api/registrations/teams` | Participant | Create a competition team or list the participant's teams. |
| `POST` | `/api/registrations/teams/:teamId/invitations` | Participant | Invite a participant by email. |
| `GET` | `/api/registrations/invitations` | Participant | List received and sent invitations. |
| `PUT` | `/api/registrations/invitations/:invitationId/{accept,decline,revoke}` | Participant | Resolve an invitation or revoke it while pending. |
| `PUT` | `/api/registrations/teams/:teamId/:action` | Participant | Perform an allowed team action, such as leaving or transferring captaincy. |
| `PUT` | `/api/registrations/:entryId/withdraw` | Participant, Organizer, or Admin | Withdraw an eligible entry; requires a reason. |
| `GET` | `/api/registrations/organizer/events/:eventId/claims` | Event Organizer or Admin | Inspect event capacity, entries, queue, and participant-limit blocks. |
| `GET` / `PUT` | `/api/registrations/notifications` and `/api/registrations/notifications/:notificationId/read` | Participant | List notifications and mark one as read. |
| `PUT` | `/api/registrations/notifications/read-all` | Participant | Mark all notifications as read. |

### Audit trail and safe retries

| Method | Endpoint | Permission | Purpose / important input |
|---|---|---|---|
| `GET` | `/api/audit` | Admin | Trace allocations, payments, cancellations and rulings. Query: `eventId` or `eventCode`, `action`, `entityType`, `actorRole` (`system` for automated actions), `page`. Each row has the actor (automated actions show `System`), festival time, and `before` / `after` values. Event filtering also covers the event's entries, invoices, payments, refund installments and appeals. |

**Idempotency.** Every `POST`, `PUT`, `PATCH` and `DELETE` under `/api` (except `/api/auth`) accepts an `Idempotency-Key` header (8 to 128 characters). The first request runs and its response is stored. An identical retry with the same key, for example after a lost response, returns the stored response with `Idempotency-Replayed: true` and does not repeat any financial, allocation or notification effect. The same key sent for a different method, path or body is rejected with `409`. A retry that arrives while the first is still running gets `409` with `Retry-After`. Server errors (5xx) are not stored, so they can be retried. The React client sends one key per action and resends it if the network drops. Refund installments additionally reject a reused `transactionId` for a different operation.

**Scheduling status.** Event responses include `schedulingStatus` (`scheduled` or `unscheduled`). A published event awaiting allocation stays open for registration and is reported as `unscheduled`.

### Attendance, finance, and competition results

| Method | Endpoint | Permission | Purpose / important input |
|---|---|---|---|
| `POST` | `/api/events/:eventId/attendance` | Event Organizer or Admin | Open attendance after registration closes; fixes the session and roster snapshot. |
| `GET` | `/api/events/:eventId/attendance` | Event Organizer or Admin | Read the attendance snapshot and current decisions. |
| `PUT` | `/api/events/:eventId/attendance` | Event Organizer or Admin | Save a `decisions` array; set `finalize: true` only after every member has a decision. |
| `GET` | `/api/finance/statements` | Participant | Read invoices, payment history, refunds, and outstanding refund balances. |
| `POST` | `/api/finance/entries/:entryId/payments` | Participant | Submit the full outstanding balance and a unique payment `reference`. |
| `GET` / `PUT` | `/api/finance/admin/payments/pending` and `/api/finance/admin/payments/:paymentId/decision` | Admin | List pending submissions and verify or reject; rejection requires a reason. |
| `POST` | `/api/finance/admin/entries/:entryId/refunds` | Admin | Record a refund installment using `amount` and a unique `transactionId`. |
| `GET` | `/api/finance/admin/history` | Admin | Retrieve history by `entryId` or payment `reference`. |
| `GET` | `/api/finance/admin/report` | Admin | Jointly filter the financial report using `eventId` and `organizerId`. |
| `GET` | `/api/competitions/judge/assignments` | Judge | List only competitions assigned to the signed-in judge. |
| `GET` | `/api/competitions/:eventId/judging` | Assigned Judge | Read session, eligible teams, and the judge's own drafts/submissions. |
| `PUT` | `/api/competitions/:eventId/entries/:entryId/draft` | Assigned Judge | Save a private partial score draft. |
| `PUT` | `/api/competitions/:eventId/entries/:entryId/submission` | Assigned Judge | Submit all three whole-number scores with a retry `requestId`. |
| `POST` | `/api/competitions/:eventId/publish` | Event Organizer | Publish results after all eligible teams have three submitted evaluations. |
| `GET` | `/api/competitions/:eventId/results` | Public | Read latest published rankings or request a `version` query parameter. |
| `GET` | `/api/competitions/:eventId/results/versions` | Public | List published ranking versions. |
| `GET` | `/api/competitions/:eventId/my-status` | Participant | Read the participant's eligibility, appeal status, and result. |
| `POST` | `/api/competitions/:eventId/appeals` | Participant Captain | Submit one criterion appeal with written `grounds`. |
| `GET` / `PUT` | `/api/competitions/appeals/pending` and `/api/competitions/appeals/:appealId/decision` | Admin | Review pending appeals against `reviewedVersion`; written decision reasons are required, and acceptance also requires a certified score. |

## Technologies Used

### Frontend

- React 19
- React Router 7
- Vite 6
- CSS

### Backend

- Node.js with ECMAScript modules
- Express 4
- MongoDB and Mongoose 8
- `bcryptjs` for password hashing
- `jsonwebtoken` for JWT authentication
- `cors` for cross-origin access control
- `dotenv` for local backend environment loading

## Project Folder Structure

```text
.
├── backend/
│   ├── config/          # MongoDB connection
│   ├── controller/      # API request handlers
│   ├── middleware/      # Authentication and role checks
│   ├── models/          # Mongoose schemas
│   ├── routes/          # Express API routes
│   ├── scripts/         # Demo seed and schema migration
│   ├── services/        # Registration, scheduling, attendance, finance, and competition workflows
│   ├── test/            # Backend unit tests
│   ├── utils/           # Validation, event, and festival rules
│   ├── SEEDING.md       # Seed and migration guidance
│   ├── server.js        # API server and startup account checks
│   ├── package.json
│   ├── package-lock.json
│   ├── .gitignore
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── App.jsx      # Routes, pages, forms, and dashboards
│   │   ├── api.js       # Backend API client
│   │   ├── main.jsx     # React entry point
│   │   └── styles.css
│   ├── index.html
│   ├── vercel.json      # SPA route fallback
│   ├── package.json
│   ├── package-lock.json
│   └── .env.example
├── .gitignore
├── COMPLETION_REPORT.md
└── README.md
```

## Database Configuration

MongoDB stores users, festivals, events, venues, registrations, teams, invitations, notifications, attendance snapshots, invoices, payment submissions, refund installments, competition evaluations, ranking versions, appeals, and audit records. Set `MONGO_URI` to the intended MongoDB database connection string.

Registration, scheduling, attendance, finance, cancellation, and competition workflows use transactions. Use a MongoDB replica set, such as a replica-set-enabled MongoDB Atlas deployment, for these workflows.

When the backend starts, it checks for the configured admin and organizer accounts. It creates a missing account from the environment variables without changing an existing account. Passwords are hashed by the User model before being stored. If an account already exists with a different password, startup warns and leaves that account unchanged.

The demo seed command is for an isolated development or grading database only. It also upserts demo users, events, and festival data; do not run it against production. See [`backend/SEEDING.md`](backend/SEEDING.md) for seed and migration details.

## Environment Variables Setup

Create local environment files from the example files only if they do not already exist. Replace every placeholder with values for your own environment. Never commit real `.env` files or share secrets in the frontend.

### Backend

The backend loads `backend/.env` when started from the `backend/` directory. The example file lists the expected configuration keys:

```dotenv
PORT=5001
NODE_ENV=development
MONGO_URI=<your-mongodb-connection-string>
JWT_SECRET=<long-random-secret>
CORS_ORIGIN=http://localhost:5173
ADMIN_EMAIL=<admin-email>
ADMIN_PASSWORD=<strong-admin-password>
ORGANIZER_EMAIL=<organizer-email>
ORGANIZER_PASSWORD=<strong-organizer-password>
```

For deployment, set these values in the backend host's private environment settings. A local `.env` file is not deployed with the application.

### Frontend

The frontend reads `VITE_API_URL` at build time:

```dotenv
VITE_API_URL=http://localhost:5001
```

For production, set `VITE_API_URL` in the frontend hosting provider to the backend API's base URL. Configure the backend's `CORS_ORIGIN` to allow the deployed frontend origin.

## Installation Instructions

Install dependencies separately in each application directory:

```sh
cd backend
npm install
```

In another terminal:

```sh
cd frontend
npm install
```

Before starting the backend, configure `backend/.env` and make sure MongoDB is reachable. If using an existing database with older registration data, review the migration instructions in [`backend/SEEDING.md`](backend/SEEDING.md) before running the migration.

## How to Run Frontend and Backend

Start the backend from the `backend/` directory:

```sh
npm start
```

For backend development with automatic restarts:

```sh
npm run dev
```

Start the frontend from the `frontend/` directory:

```sh
npm run dev
```

Vite prints the local frontend URL when it starts (normally `http://localhost:5173`). In development, the API client defaults to `http://localhost:5001` unless `VITE_API_URL` is set.

Run backend tests and build the frontend with:

```sh
cd backend
npm test
```

```sh
cd frontend
npm run build
```

The backend also provides `npm run seed` and `npm run migrate:task2`; review [`backend/SEEDING.md`](backend/SEEDING.md) before using either command.

## Deployment Information

### Frontend on Vercel

- Set the Vercel project root directory to `frontend`.
- Use `npm run build` as the build command and `dist` as the output directory.
- Set `VITE_API_URL` to the deployed backend API base URL.
- `frontend/vercel.json` provides a rewrite so client-side routes can load directly.

### Backend on Render

- Set the service root directory to `backend`.
- Use `npm install` as the build command and `npm start` as the start command.
- Configure `MONGO_URI`, `JWT_SECRET`, `CORS_ORIGIN`, and the admin/organizer environment variables in the Render service's private environment settings.
- The backend reads the host-provided `PORT`; do not commit deployment secrets.

## Security Features

- Passwords are hashed with `bcryptjs` before being saved; login uses bcrypt comparison.
- Successful login returns a signed JWT with a one-day expiry.
- Authentication middleware verifies JWTs, and role middleware restricts protected API routes.
- Email addresses are normalized and unique in the user schema.
- Input, event, festival, registration, and role checks are performed on the backend.
- Production CORS requires configured allowed origins.
- Real environment files are ignored by Git; keep passwords, MongoDB URIs, and JWT secrets out of source control.
