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
- Festival configuration and clock advancement using Pakistan time rules.
- Event creation, editing, publication, search, filters, sorting, and pagination.
- Individual workshop entries and team-based competition entries.
- Team invitations, waiting lists, withdrawals, automatic promotion, and in-app notifications.
- Password hashing and JWT-based authentication.

## User Roles

### Admin

Administrators can configure festival dates and the festival clock, review overall dashboard counts, manage events, and manage user accounts. The admin user-management endpoint can create organizer and judge accounts.

### Organizer

Organizers can create and manage their own events, publish or unpublish events, review event and registration information, and inspect waiting-list claims for events they manage.

### Participant

Participants can browse events, register for workshops, create and join competition teams, respond to invitations, view their registrations, manage their profile, withdraw eligible entries, and read notifications.

The backend also includes a **Judge** role and a judge identity endpoint.

## Admin Dashboard

The admin dashboard provides festival configuration and clock controls, event and user counts, event management, and user management. Festival dates are validated against event schedules; after the first event is published, the festival dates are locked.

## Organizer Dashboard

The organizer dashboard summarizes that organizer's events by status. Organizers can create and manage their own events and inspect registration claims, occupancy, vacancies, and waiting-list entries for those events.

## Participant Dashboard

The participant dashboard shows open published events and participant information. Participants can also access their registrations, teams, invitations, profile, and notification list.

## Event Management

Events have an immutable event code, title, description, format, capacity, fee, opening and closing times, organizer, and publication status. Supported formats are **Workshop** and **Competition**.

The backend validates event data and festival dates. Event catalog queries support title search, format and state filters, fee or closing-time sorting, and pagination. An organizer may have at most two overlapping published workshops.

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
│   ├── services/        # Transactional registration workflows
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

MongoDB stores users, festivals, events, registrations, teams, invitations, and notifications. Set `MONGO_URI` to the intended MongoDB database connection string.

Task 2 registration workflows use transactions. Use a MongoDB replica set, such as a replica-set-enabled MongoDB Atlas deployment, for those workflows.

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
