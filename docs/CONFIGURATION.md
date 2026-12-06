# Configuration Guide

WildAlert loads configuration from `server/.env` (when running Node directly) or the root `.env` (via `docker-compose.yml`). See [server/.env.example](../server/.env.example) and [.env.example](../.env.example).

---

## Core Server Settings

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `5000` | HTTP port bound by Express. |
| `NODE_ENV` | — | Set to `production` when live. Enforces strong `JWT_SECRET` validation and blocks `npm run seed` from inserting demo credentials. |
| `MONGO_URI` | `mongodb://127.0.0.1:27017/wildlife_rescue` | MongoDB connection string. |
| `JWT_SECRET` | `dev-only-secret-change-me` | HMAC secret for signing 7-day JWT tokens. **Required in production:** at least `32` characters (for example, `openssl rand -hex 32`). |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed CORS origin for browser API requests. Set to your public `https://` origin in production. |
| `APP_URL` | `CLIENT_ORIGIN` | Public base URL embedded in push notification and email links (trailing slash stripped automatically). |
| `TRUST_PROXY` | `1` | Express `trust proxy` hop count. Set to `1` behind Caddy, nginx, Railway, or Render so rate limiting reads client IPs accurately; set `0` if exposed directly. |

---

## AI Triage Settings (Optional)

WildAlert runs deterministic keyword & species-rule triage by default. Configuring an AI provider enables photo-based species recognition and visual injury assessment, cross-checked against the rule engine so critical findings are never downgraded.

| Variable | Default | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | `""` | Google AI Studio / Gemini API key (checked first when present). |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model used for `/api/incidents/analyze-photo` and submission triage. |
| `ANTHROPIC_API_KEY` | `""` | Optional Anthropic Claude API key (used as AI fallback if `GEMINI_API_KEY` is unset). |
| `TRIAGE_MODEL` | `claude-sonnet-5-5` | Claude model identifier when using Anthropic. |

> Requests to AI providers time out after `15s` and fall back cleanly to rule-based triage.

---

## Dispatch & Escalation Tuning

All dispatch variables are optional and live in `server/src/config.js`:

| Variable | Default | Description |
| --- | --- | --- |
| `DISPATCH_INITIAL_RADIUS_KM` | `15` | Search radius (km) for round `0`. |
| `DISPATCH_MAX_RADIUS_KM` | `100` | Maximum search radius ceiling (km) for both initial dispatch and vet handover. |
| `DISPATCH_BATCH_SIZE` | `3` | Maximum responders alerted per dispatch round. |
| `DISPATCH_ESCALATE_AFTER_MIN` | `5` | Minutes to wait before escalating an unaccepted case to the next radius round. |
| `DISPATCH_MAX_ROUNDS` | `6` | Maximum escalation rounds before setting `needsAdmin = true`. |
| `DISPATCH_STALE_ACTIVE_HOURS` | `72` | Inactivity window (hours). Responders whose `lastActiveAt` (falling back to `locationUpdatedAt` / `updatedAt`) is older than this threshold are skipped (`0` disables). |

The escalation worker polls every `30` seconds in the API process.

---

## Notification Channels (Optional)

If neither FCM nor SMTP is configured, new alerts remain visible in the Responder Dashboard (which polls every `15` seconds).

### 1. Firebase Cloud Messaging (FCM Web Push)

The server uses a Firebase service account to mint RS256 OAuth2 access tokens for the FCM v1 HTTP API, while the React PWA subscribes browsers using the Firebase Web SDK configuration and VAPID public key.

**Server service account (choose one method):**

1. `FIREBASE_SERVICE_ACCOUNT_JSON` — Full service account JSON (raw JSON string or base64-encoded).
2. `FIREBASE_SERVICE_ACCOUNT_PATH` — Path to the downloaded Firebase service account JSON file on disk.
3. Individual fields: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` (`\n` escapes are normalized automatically).

**Client Web Push config (exposed via `GET /api/public/push-config`):**

- `FIREBASE_WEB_API_KEY`
- `FIREBASE_WEB_AUTH_DOMAIN`
- `FIREBASE_PROJECT_ID`
- `FIREBASE_WEB_MESSAGING_SENDER_ID`
- `FIREBASE_WEB_APP_ID`
- `FIREBASE_VAPID_KEY`

Responders can manage device tokens and send a self-test alert from the Responder Dashboard (`POST /api/auth/me/test-push`).

### 2. SMTP Email Alerts

| Variable | Default | Description |
| --- | --- | --- |
| `SMTP_HOST` | `""` | SMTP server hostname (enables email notifications when non-empty). |
| `SMTP_PORT` | `587` | SMTP port (`465` uses TLS/secure mode automatically; `587` uses STARTTLS). |
| `SMTP_USER` | `""` | SMTP username. |
| `SMTP_PASS` | `""` | SMTP password or app password. |
| `SMTP_FROM` | `SMTP_USER` | Sender header (e.g., `"WildAlert <alerts@example.org>"`). |

---

## Regional Emergency Helplines

Default helpline definitions live in [server/src/config/helplines.json](../server/src/config/helplines.json).

- Only entries with `"verified": true` are returned to citizens on `GET /api/public/helplines`.
- Entries can define optional geographic bounding boxes (`bounds: { minLat, maxLat, minLng, maxLng }`) or `null` for nationwide numbers.
- Admins can inspect and update up to `30` helpline entries directly from the Admin UI (`PUT /api/admin/helplines`), which persists overrides into MongoDB (`HelplineConfig` collection) without restarting the server.
