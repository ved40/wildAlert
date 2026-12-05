# WildAlert — injured wildlife rescue platform

When someone finds an injured bird or animal they rarely know who to call. WildAlert lets
anyone report an animal in under a minute, triages how urgent it is, and alerts the **nearest
verified rescuers and vets who handle that species**. Responders keep a record of every animal
they rescue.

## How it works

```
Public reporter ──► POST /api/incidents (species, photo, location)
                         │
                         ├─► Triage      vision AI (optional) + rule-based safety net
                         │               → severity, first-aid advice for the bystander
                         │
                         └─► Dispatch    geo query (MongoDB 2dsphere) for verified, available
                                         responders who handle the species and whose own
                                         service radius covers the spot; nearest 3 are alerted
                                              │
                         no one accepts in 5 min / everyone declines
                                              ▼
                                         next batch, radius doubles (15 → 30 → 60 → 100 km)
                                              │
                         nobody in range ─────► flagged for admin, who can re-dispatch
```

* **First responder to accept wins** — the claim is an atomic Mongo update, so two people can
  never take the same case.
* **Rescue record** — when a case is closed the responder's counters (`attended`, `rescued`,
  `treated` for vets) are updated; shown on their dashboard and in the admin overview.
* **Privacy** — the reporter's phone number is shown only to the responder who accepted. The
  public tracking page shows an approximate (~1 km) location only.
* **Safety** — when AI triage is on, the result is merged with the keyword rules and the *more
  urgent* of the two wins, so a model miss can never downgrade an obviously critical report.
  Advice never tells bystanders to handle snakes or large/rabies-risk animals.

## Roles

| Role | Can do |
|------|--------|
| Public (no login) | Report an animal, track a report by code |
| Rescuer / Vet | Register with license no. and species, set location + availability, accept/decline alerts, update case status, close with outcome |
| Admin | Verify licenses, see live map + stats, re-dispatch stuck cases |

Responders are **not dispatched until an admin verifies their license**.

## Phase II evaluation additions

| Need (from the circular) | What was added |
|---|---|
| Field survey (25 marks) | `/survey` form for residents, vets and rescuers (consent first, anonymous, same questions as the printable paper form); admin **Survey results** page with charts, quotes and **CSV export** |
| Ethics, consent, privacy (slide 14) | Reporter contact is stored only if they tick consent; `/privacy` page; survey stores no names or phones |
| Outcomes and impact (slide 13) | Public **/impact** page: reports, rescued, rescue rate, minutes to responder, monthly trend (aggregate only) |
| Honest evidence | `npm run purge-demo` removes seeded demo accounts and their cases so real numbers are not mixed with demo data |

The survey wording lives in one file, `server/src/survey/questions.js`. Edit it to match the questionnaire your team really uses; the form, validation, charts and CSV follow automatically. If you change it, regenerate the paper form from it (see `docs/forms`).

**Keep real and demo data apart.** Use a separate database name in `MONGO_URI` for rehearsals and the live demo (with `npm run seed`), and your real database for pilot data. Never present seeded numbers as field results.

## Documents (`docs/`)

* `report/main.tex` — the project report for your Guide (compile with `latexmk -pdf main.tex`). Anything in terracotta `[brackets]` must be filled from real field work.
* `forms/survey_form.pdf` — printable survey form, one page per respondent group, with a read-aloud consent script.
* `forms/project_diary.pdf` — project diary template for the 20 marks awarded by your Guide.
* `prep/prep_pack.pdf` — mark-by-mark checklist, timeline to 25 Nov, demo script and viva questions with answers that match this code.

## Stack

React 18 + Vite + Tailwind + Leaflet (OpenStreetMap) · Node.js + Express · MongoDB + Mongoose ·
JWT auth.

## Run it

You need Node 18+ and a MongoDB instance (local, or a free MongoDB Atlas cluster).

```bash
# 1. API
cd server
cp .env.example .env          # set MONGO_URI and a long random JWT_SECRET
npm install
npm run seed                  # demo admin + responders around Tumakuru & Bengaluru
npm run dev                   # http://localhost:5000

# 2. Web app (second terminal)
cd client
npm install
npm run dev                   # http://localhost:5173
```

Demo logins created by the seed script:

* Admin — `admin@demo.test` / `Admin@123`
* Responders — e.g. `meera@demo.test`, `ananya.vet@demo.test`, `farhan@demo.test` / `Rescue@123`

**Try the full flow:** open the site → report a "bird" near Tumakuru (13.34, 77.10) → sign in as
`meera@demo.test` in another browser → the alert appears on her dashboard → accept → update
status → close with an outcome → watch the tracking page update and her "rescued" count go up.

Run tests: `cd server && npm test`.

## Going live

See **[DEPLOYMENT.md](DEPLOYMENT.md)**: Docker/compose setup, `npm run create-admin`, responder alerts by
FCM push notifications / email (`services/notify.js`), photo GPS stripping, backups and a go-live checklist.
Database tests: `MONGO_URI_TEST=mongodb://127.0.0.1:27017 npm run test:db`.

## Vision triage & AI species detection (optional)

Set `GEMINI_API_KEY` in `server/.env` (default model `GEMINI_MODEL=gemini-3.5-flash-lite`) — or
`ANTHROPIC_API_KEY` — to enable photo species detection (`POST /api/incidents/analyze-photo`) and
vision-based triage. Without a key, the app uses the built-in rule-based triage and everything else
works the same.

## Project layout

```
server/src
  models/       User (responders/admin, GeoJSON location), Incident (case + timeline)
  services/     triage.js, dispatch.js (geo search + escalation loop), notify.js (SMS/push hook)
  routes/       auth.js, incidents.js, admin.js
client/src
  pages/        Report, Track, Login, Register, Dashboard (responder), Admin
```

## Ideas for next steps

* Add delivery confirmation / retries to `services/notify.js` (FCM push notifications and email are supported).
* Move photos to object storage (S3/Cloudinary) instead of local disk.
* Replace polling with WebSockets / SSE for live admin map updates.
* Multilingual UI (Kannada / Hindi) for reporters.

## Error handling, validation and pagination

- **Error format.** Every API error is `{ "error": "<readable message>", "code": "VALIDATION_ERROR", "details": [{ "field", "message" }], "requestId": "…" }`. `details` appears for field problems; `X-Request-Id` is also a response header so a failure can be traced in the server log.
- **Status codes.** 400 validation / bad JSON / bad id, 401 not signed in or bad/expired token, 403 wrong role, 404 unknown route or record, 409 conflicts (case already taken, duplicate email, feedback already sent), 413 body or photo too large, 429 rate limited (with `Retry-After`), 503 database unreachable, 500 anything else (no internals leaked).
- **Validation.** `server/src/utils/validate.js` collects every field error in one response (email, phone, password rules and the bcrypt 72-byte limit, licence number, enums, coordinates incl. the (0,0) GPS failure value, dates not in the future). Objects in string fields are rejected (NoSQL-injection guard). Uploads are checked by real file signature, not just the claimed type, and rejected files are deleted from disk. The client repeats the same rules for instant feedback and shows server field errors under the inputs.
- **Pagination.** Admin cases, admin responders, survey responses, field log and a responder's history use `?page=&limit=` (default 20, max 100) and return `pagination: { page, limit, total, pages, hasPrev, hasNext }`. The live map uses a separate capped `/api/admin/map`.
- **404 pages.** API: JSON 404. Browser: a styled 404 page in the app, a 403 page for the wrong role, a "no report with that code" page, and an error boundary for crashes.
- **New features from the circular review.** Reporter feedback (1–5 + comment) on closed cases, shown as an average on the Impact page; an admin-only dated **Field log** (`/admin/field-log`) for visits, surveys, interviews and meetings.
- **Tests.** `cd server && npm test` (64 tests: validators, error mapping, pagination, upload signatures, and HTTP tests for routing/validation/auth gates that need no database).
