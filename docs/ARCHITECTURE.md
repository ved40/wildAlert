# Architecture Overview

WildAlert is structured as a single-repository web application with a React Progressive Web App (PWA) client and a Node.js/Express REST API backed by MongoDB. In production, the Express server serves both `/api/*` endpoints and the compiled Vite bundle (`client/dist`) from one origin.

```text
+-------------------------------------------------------------------+
|                        Browser / Mobile PWA                       |
|  React 18 + Tailwind + Leaflet + IndexedDB Offline Queue + sw.js  |
+---------------------------------+---------------------------------+
                                  | HTTPS (REST + Multipart Uploads)
                                  v
+-------------------------------------------------------------------+
|                     Express API (Node.js 22)                      |
|  - Auth & RBAC (JWT)      - Hybrid Triage (Gemini/Claude + Rules) |
|  - Upload & EXIF Stripper - Dispatch & Escalation Loop (30s tick) |
|  - FCM Push + SMTP Mailer - Helpline & Impact Aggregators         |
+---------------------------------+---------------------------------+
                                  | Mongoose 8 (2dsphere Indexes)
                                  v
+-------------------------------------------------------------------+
|                           MongoDB 7                               |
|  Collections: users, incidents, helplineconfigs, ...              |
+-------------------------------------------------------------------+
```

---

## Core Data Models

### `User` (`server/src/models/User.js`)

Represents all platform accounts across four roles (`reporter`, `rescuer`, `vet`, `admin`):

- **Identity & Credentials**: `name`, unique lowercase `email`, `passwordHash` (`select: false`), `role`, `phone`, `organization`, `licenseNumber`.
- **Responder Readiness**:
  - `verified` (`Boolean`): Reporters are verified automatically; `rescuer` and `vet` accounts default to `verified: false` until approved by an admin.
  - `available` (`Boolean`): Toggleable duty status.
  - `species` (`[String]`): Handled wildlife categories (`bird`, `mammal`, `reptile`, `amphibian`, `marine`, `other`).
  - `serviceRadiusKm` (`Number`, `1–500`, default `25`): Maximum travel distance from the responder's saved GeoJSON `Point` (`location`).
- **Active Hours & Activity Tracking**:
  - `schedule`: `{ enabled, startHour, endHour, allowCriticalOverride }` evaluated in IST (`UTC+05:30`), supporting windows that cross midnight (e.g. `22:00–06:00`).
  - `lastActiveAt`: Updated on profile checks (`/api/auth/me`) and profile updates (`PATCH /api/auth/me`).
- **Push Devices & Stats**:
  - `fcmTokens`: Up to 10 registered Web Push device tokens (`{ token, deviceLabel, updatedAt }`).
  - `stats`: `{ attended, rescued, treated, declined }`.

### `Incident` (`server/src/models/Incident.js`)

Represents a wildlife rescue report from submission to closure:

- **Identifiers**:
  - `trackingCode`: 10-character uppercase hex token (`crypto.randomBytes(5).toString('hex').toUpperCase()`).
  - `clientReportId`: Optional unique sparse UUID generated on the client so retried offline submissions do not create duplicate incidents.
- **Submission & Location**:
  - `species`, `description`, `photoUrl`, `address`, GeoJSON `Point` `location` (`2dsphere` indexed), optional `reporterUser`.
  - `reporter`: `{ name, phone, consentToShare }` — reporter contact details are stored only when `consentToShare` is `true` and exposed exclusively to the currently assigned responder.
- **Triage & Lifecycle**:
  - `triage`: `{ severity, summary, suspectedSpecies, advice, isDangerous, dangerNote, responderNeeds, confidence, source }`.
  - `status`: `reported` → `dispatched` → `accepted` → `in_treatment` → `closed` (or `cancelled`).
  - `assignedTo`, `acceptedAt`, `closedAt`, `outcome` (`rescued_released`, `treated_recovering`, `transferred`, `deceased`, `not_found`), `outcomeNote`.
- **Dispatch & Handover**:
  - `dispatches`: Array of `{ responder, round, distanceKm, notifiedAt, response: 'pending' | 'declined', respondedAt }`.
  - `dispatchRound`, `lastDispatchAt`, `needsAdmin`.
  - `handover`: `{ requested, requestedBy, requestedByName, requestedAt, note }`.
  - `timeline`: Chronological audit entries (`{ at, status, note }`).
  - `feedback`: `{ rating (1..5), comment, at }` submitted on closed cases.

### `HelplineConfig` (`server/src/models/HelplineConfig.js`)

Stores admin-editable regional emergency helpline records (`key: 'default'`), falling back to `server/src/config/helplines.json` when no database override exists.

---

## Hybrid Triage Pipeline

Located in `server/src/services/triage.js`, triage runs in two contexts:

1. **Pre-submit photo analysis (`POST /api/incidents/analyze-photo`)**: When an AI key is configured, returns suspected species, category, visible condition, severity, danger warning, suggested description, advice, and responder equipment needs to prefill the report form.
2. **Authoritative submission triage (`POST /api/incidents`)**:
   - Always computes `ruleBasedTriage({ species, description })` from keyword lists (`CRITICAL`, `HIGH`, `LOW`, `DANGEROUS`) and species-specific first-aid templates.
   - If `GEMINI_API_KEY` is configured (or `ANTHROPIC_API_KEY` when Gemini is unset), calls the vision model with the sanitized photo and description.
   - Merges results conservatively: keeps `max(rules.severity, ai.severity)` and `rules.isDangerous || ai.isDangerous`, guaranteeing that model uncertainty or errors (`15s` timeout) never downgrade critical trauma keywords.

---

## Geospatial Dispatch & Escalation Engine

Implemented in `server/src/services/dispatch.js`:

1. **Candidate Selection (`findCandidates`)**:
   - Queries MongoDB `$nearSphere` on `User.location` filtered by `verified: true`, `available: true`, matching `role` and `species` (unless species is `other`), and excluding already notified responder IDs.
   - Filters results in application logic by:
     - **Responder Schedule (`isWithinSchedule`)**: Checks IST hour against `[startHour, endHour]` (including midnight wraparound). When `severity === 'critical'` and `allowCriticalOverride !== false`, responders outside active hours remain eligible.
     - **Recency (`isRecentlyActive`)**: Skips responders inactive longer than `DISPATCH_STALE_ACTIVE_HOURS` (default `72h`) using `lastActiveAt || locationUpdatedAt || updatedAt`.
     - **Personal Service Radius**: Verifies `haversineKm(incident, responder) <= responder.serviceRadiusKm`.
   - Returns up to `DISPATCH_BATCH_SIZE` (default `3`) nearest eligible responders.

2. **Expanding Radius & Auto-Escalation**:
   - Radius per round follows `min(initialRadiusKm * 2 ** round, maxRadiusKm)` (defaults: `15 km`, `30 km`, `60 km`, capped at `100 km`).
   - If a round yields `0` candidates, `dispatchRound()` immediately widens through subsequent rounds up to `maxRounds` (`6`) or `maxRadiusKm`.
   - When max radius/rounds are exhausted with no acceptance, `needsAdmin` is set to `true` and logged to `timeline`.
   - A background `setInterval` (`tickMs = 30_000`) invokes `escalateStale()` for unaccepted cases whose `lastDispatchAt` exceeds `DISPATCH_ESCALATE_AFTER_MIN` (default `5` minutes).

3. **Veterinarian Handover Flow**:
   - An assigned responder triggers `POST /api/incidents/:id/handover` with an optional clinical note.
   - `handover.requested` becomes `true` without releasing `assignedTo` back to general dispatch.
   - `dispatchVetHandover()` searches verified `vet` accounts within `maxRadiusKm` (excluding previously dispatched users and the requesting responder) and sends push/email alerts.
   - When a notified vet calls `POST /api/incidents/:id/accept`, ownership transfers atomically to that vet, status moves to `in_treatment`, `handover.requested` resets to `false`, and the timeline records both responder names and the handover reason.

---

## Offline-First PWA & Photo Queue

Implemented in `client/src/utils/offlineQueue.js` and `client/public/sw.js`:

- **Service Worker (`sw.js`)**: Caches core app shell assets (`CACHE_NAME = 'wildalert-shell-v1'`) using network-first navigation fallback and stale-while-revalidate for `/assets/` and `/icons/`. Excludes `/api/` and `/uploads/` from caching.
- **Offline Reporting Queue (IndexedDB)**:
  - Stores queued reports under database `wildalert_offline`, store `queued_reports`.
  - Captures GPS/pin coordinates **at queue time** (never re-read at sync time).
  - Resizes/compresses attached photos client-side onto a `<canvas>` (max dimension `1280px`, JPEG quality `0.78`) before saving to IndexedDB.
  - Assigns a unique `clientReportId` UUID (`createClientReportId()`) sent on submission; `Incident.clientReportId` has a unique sparse MongoDB index so network retries return the existing `trackingCode` with `{ duplicate: true }` instead of creating duplicate cases.
  - Automatically drains when the browser fires the `online` event or via manual **Send now** action.

---

## Notification Channels

Implemented in `server/src/services/notify.js`:

- **Firebase Cloud Messaging (FCM v1)**: Signs RS256 OAuth2 JWT assertions directly via Node's `crypto` module using the Firebase service account (no heavy `firebase-admin` dependency required) and dispatches push payloads to each responder's registered `fcmTokens`. Automatically prunes unregistered/invalid tokens (`UNREGISTERED`, `INVALID_ARGUMENT`).
- **SMTP Email**: Sends alert emails via `nodemailer` when `SMTP_HOST` is configured.
- **Non-blocking Isolation**: Channel errors are logged without failing incident creation or dispatch state updates.
