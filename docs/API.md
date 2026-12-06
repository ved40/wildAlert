# API Reference

All endpoints are rooted at `/api` unless noted otherwise. JSON error responses use a consistent structure:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable error summary",
    "fields": [{ "field": "email", "message": "Enter a valid email address" }],
    "requestId": "req-uuid"
  }
}
```

Authenticated endpoints require a Bearer JWT token issued by `/api/auth/register` or `/api/auth/login`:

```http
Authorization: Bearer <token>
```

---

## Health & Public Endpoints

### `GET /api/health`
Returns service and MongoDB connection readiness (`200` when connected, `503` otherwise).

### `GET /api/public/impact`
Returns anonymized, aggregate impact statistics across incidents and responders (no PII or coordinates).

### `GET /api/public/helplines`
Returns regional emergency helplines marked `verified: true`.

- **Query parameters**: optional `lat`, `lng` to filter location-bounded regional entries alongside national entries (`bounds: null`).

### `GET /api/public/push-config`
Returns `{ configured, firebaseConfig, vapidKey }` indicating whether Firebase Cloud Messaging (FCM) Web Push is enabled for PWA clients.

---

## Authentication & Responder Profile (`/api/auth`)

Rate-limited on `/register` and `/login` (`30` requests per `15 minutes` per IP).

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register a `reporter`, `rescuer`, or `vet` account. Responders require `phone`, `licenseNumber`, and `species` and begin with `verified: false` until admin approval. Returns `{ token, user }`. |
| `POST` | `/api/auth/login` | Public | Authenticate with `email` and `password`. Returns `{ token, user }`. |
| `GET` | `/api/auth/me` | Required | Fetch the signed-in user's profile and refresh `lastActiveAt`. |
| `PATCH` | `/api/auth/me` | Required | Update `available`, `phone`, `organization`, `species`, `serviceRadiusKm` (`1–500`), coordinates (`lat`, `lng`), and IST `schedule` (`enabled`, `startHour`, `endHour`, `allowCriticalOverride`). Updates `lastActiveAt`. |
| `GET` | `/api/auth/impact` | Required | Return personal impact metrics scoped to the signed-in user (`reporter`, `rescuer`/`vet`, or `admin`). Reporters also receive up to 15 recent own reports. |
| `POST` | `/api/auth/me/fcm-token` | Required | Register or refresh an FCM device token (`{ token, deviceLabel }`, keeps up to 10 most recent devices). |
| `DELETE` | `/api/auth/me/fcm-token` | Required | Remove a specific FCM `token` (or all tokens if omitted). |
| `POST` | `/api/auth/me/test-push` | Required | Send a diagnostic FCM push notification to the signed-in user's registered devices. |

---

## Incident Reporting, Tracking & Dispatch (`/api/incidents`)

### Public Reporting & Tracking

| Method | Path | Auth | Rate Limit | Description |
| --- | --- | --- | --- | --- |
| `POST` | `/api/incidents/analyze-photo` | Public | `30 / hour` | Multipart upload (`photo`, optional `description`). Validates file signature, strips EXIF/GPS, runs vision AI detection (when configured), discards the temporary upload, and returns suggested species, severity, danger flags, and advice. |
| `POST` | `/api/incidents` | Optional JWT | `15 / hour` | Submit an emergency report (`multipart/form-data` with optional `photo`, `species`, `description`, `lat`, `lng`, `address`, `clientReportId`, `shareContact`, `reporterName`, `reporterPhone`). Returns `201 { trackingCode, triage, respondersAlerted }` — or `200 { trackingCode, triage, respondersAlerted: 0, duplicate: true }` if `clientReportId` already exists. |
| `GET` | `/api/incidents/track/:code` | Public | — | Fetch public status by 10-character hex `trackingCode`. Returns rounded `approxLocation`, sanitized `photoUrl`, triage guidance, assigned responder name/org/role (if accepted), `handoverRequested`, and `timeline`. Never exposes phone numbers or exact coordinates. |
| `POST` | `/api/incidents/track/:code/feedback` | Public | `20 / hour` | Submit a one-time `rating` (`1–5`) and optional `comment` once an incident reaches status `closed`. |

### Responder Case Operations (`rescuer`, `vet`)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/incidents/mine` | Returns `{ alerts, active, history, historyPagination }`. Alerts include unassigned pending dispatches plus pending vet handover requests (for `vet` accounts). Refreshes `lastActiveAt`. |
| `GET` | `/api/incidents/my-certificate` | Returns the authenticated responder's profile, cumulative stats, and up to 200 own `closed` cases for printable PDF certificate generation (zero reporter PII). |
| `POST` | `/api/incidents/:id/accept` | Requires `verified: true`. Atomically claims a pending unassigned dispatch (`status -> accepted`) or a pending vet handover (`status -> in_treatment`, clearing `handover.requested`). |
| `POST` | `/api/incidents/:id/handover` | Callable by the currently assigned responder on `accepted` or `in_treatment` cases. Sets `handover` metadata with optional clinical `note` and alerts nearby verified veterinarians via `dispatchVetHandover`. |
| `POST` | `/api/incidents/:id/decline` | Marks the responder's dispatch entry as `declined` and increments `stats.declined`. If all pending alerts for an unassigned case were declined, immediately triggers `dispatchRound`; if it was a handover request, resets `handover.requested: false` while leaving the case with the assigned responder. |
| `POST` | `/api/incidents/:id/status` | Transitions an assigned case to `in_treatment` (from `accepted`) or `closed` (from `accepted`/`in_treatment`) with `outcome` and `note`. Updates responder rescue statistics on closure. |

---

## Admin Endpoints (`/api/admin`)

All `/api/admin/*` routes require `admin` role authentication.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/admin/stats` | Aggregate counts by status, severity, species, average response latency, total rescued, responder verification/duty counts, and `needsAttention` count. |
| `GET` | `/api/admin/map` | Unpaginated snapshot (up to 500 open incidents and 500 verified geolocated responders) for the live operations map. |
| `GET` | `/api/admin/incidents` | Paginated incident search/filter (`status`, `severity`, `species`, `needsAdmin`, `q`). |
| `POST` | `/api/admin/incidents/:id/redispatch` | Resets `dispatchRound` and `dispatches` on an unassigned open incident (`reported`/`dispatched`), clears `needsAdmin`, and triggers a fresh `dispatchRound`. |
| `GET` | `/api/admin/responders` | Paginated responder listing sorted unverified-first (`verified`, `available`, `role`, `q`). |
| `PATCH` | `/api/admin/responders/:id/verify` | Approve or revoke responder verification (`{ verified: boolean }`). |
| `GET` | `/api/admin/helplines` | Return all helpline configurations (including unverified entries). |
| `PUT` | `/api/admin/helplines` | Validate and persist up to 30 regional helpline records to `HelplineConfig` (`{ helplines: [...] }`). |

---

## Auxiliary Modules

- **Questionnaire Endpoints (`/api/survey`)**:
  - `GET /api/survey/questions`: Public schema of respondent groups and questions.
  - `POST /api/survey`: Submit an anonymous questionnaire response (rate-limited: `30 / hour`).
  - `GET /api/survey/summary`, `GET /api/survey/responses`, `DELETE /api/survey/responses/:id`, `GET /api/survey/export.csv`: Admin-only aggregation, inspection, deletion, and CSV export.
- **Operations Log Endpoints (`/api/field-log`)**:
  - `GET /api/field-log`, `POST /api/field-log`, `DELETE /api/field-log/:id`: Admin-only chronological log of operational field activities with optional sanitized photo attachments.
