# WildAlert

**WildAlert** is an open-source wildlife rescue dispatch, triage, and field coordination platform built with React, Node.js, Express, and MongoDB. It connects people who encounter injured or distressed wild animals with nearby verified rescuers and wildlife veterinarians in real time.

---

## Features

- **Frictionless Emergency Reporting (`/`)**
  - Submit reports in seconds with or without creating an account.
  - Capture a live camera photo or upload an image (`JPG`, `PNG`, `WebP`) with interactive pin-drop mapping (**Leaflet + Esri World Street Map**, no map API key required) and one-tap GPS coordinates.
  - Optional reporter contact sharing — phone number and name stay hidden until explicitly consented and only become visible to the assigned responder who accepts the case.
- **Hybrid AI + Rule-Based Triage**
  - Optional vision triage powered by **Google Gemini** (preferred) or **Anthropic Claude** detects species category, visible condition, danger flags, responder equipment needs, and first-aid guidance.
  - Always cross-checked against a deterministic **rule-based triage engine** that never allows an AI response to downgrade critical urgency keywords or danger warnings, and works standalone with zero API keys configured.
- **Automated Geospatial Dispatch & Escalation**
  - Uses MongoDB `2dsphere` geospatial queries to alert the nearest verified, available responders whose configured `serviceRadiusKm` and species capabilities cover the incident.
  - Background escalation loop (`30s` tick) widens the search radius exponentially (`15 km → 30 km → 60 km → 100 km`) across configurable rounds until accepted or flagged for admin intervention.
  - Supports **IST (`UTC+05:30`) availability schedules** (including overnight windows such as `22:00–06:00`), automatic **critical-case emergency override**, and **inactivity cutoff filtering** (default `72h`) so stale devices do not stall dispatch.
- **Veterinarian Handover Workflow**
  - Assigned field rescuers can request a medical handover (`POST /api/incidents/:id/handover`) with clinical notes while keeping the case closed to general dispatch.
  - Nearby verified veterinarians receive handover alerts and assume care directly into `in_treatment` with full timeline audit history.
- **Offline-Capable PWA & Duplicate-Safe Queue**
  - Installable Progressive Web App with cached app shell via `sw.js`.
  - When offline, reports compress photos client-side into **IndexedDB** alongside captured coordinates and replay automatically on reconnect using a client-generated UUID (`clientReportId`) for server-side idempotency.
- **Real-Time Alerts (FCM Push + SMTP Email)**
  - Supports Web Push notifications via **Firebase Cloud Messaging (FCM v1)** across mobile and desktop devices, plus **SMTP email alerts** via Nodemailer and `15s` dashboard polling fallback.
- **Case Tracking, Impact & Rescue Certificates**
  - Public tracking page (`/track/:code`) shows live timeline status, triage first-aid guidance, anonymous case photo, and post-closure feedback ratings.
  - Personal impact views (`/impact`) for registered reporters, responders, and admins.
  - Printable PDF **Rescue Record & Certificate** modal for responders listing only their own closed cases with zero reporter PII.
- **Admin Operations Console (`/admin`)**
  - Verify responder licenses, view live incident and responder locations on an interactive map, filter and manually re-dispatch stalled cases, and manage verified regional wildlife helplines (`helplines.json` / database override).
- **Multilingual Interface**
  - Built-in language switcher supporting **English (`en`)**, **Kannada (`kn`)**, and **Hindi (`hi`)**.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 18, Vite 5, Tailwind CSS 3, React Router 6, Leaflet / React-Leaflet, Firebase Web SDK (FCM) |
| **Backend** | Node.js 22 (ESM), Express 4, Mongoose 8, JWT (`jsonwebtoken`), `bcryptjs`, Multer, Nodemailer, Helmet |
| **Database** | MongoDB 7 (`2dsphere` geospatial indexing, aggregation pipelines) |
| **AI Triage (Optional)** | Google Gemini Vision API / Anthropic Messages API + deterministic rule fallback |
| **Deployment** | Multi-stage Docker (`node:22-alpine`), Docker Compose, single-origin Express static serving |

---

## Repository Structure

```text
wildalert-final/
├── client/                  # React + Vite + Tailwind PWA frontend
│   ├── public/              # Web manifest, icons, service worker (sw.js)
│   └── src/
│       ├── components/      # MapView, CameraCapture, RescueReportModal, Badges, Layout
│       ├── pages/           # Report, Track, Dashboard, Admin, Impact, Login, Register, Privacy
│       └── utils/           # IndexedDB offlineQueue.js, PWA push registration
├── server/                  # Node.js + Express + MongoDB API server
│   ├── src/
│   │   ├── config/          # Default regional helplines (helplines.json)
│   │   ├── middleware/      # JWT auth, rate limiter, Multer image upload + magic-byte validation
│   │   ├── models/          # User, Incident, HelplineConfig, constants
│   │   ├── routes/          # auth, incidents, admin, public, survey, fieldlog
│   │   ├── services/        # dispatch, triage, notify (FCM + SMTP), impact, helplines
│   │   └── utils/           # geo (Haversine), stripMetadata (EXIF/XMP/IPTC), validate, errors
│   └── test/                # Node native test runner unit, HTTP, and DB integration tests
├── docs/                    # Architecture, API, Configuration, Deployment, and Security docs
├── scripts/                 # Backup script (scripts/backup.sh)
├── Dockerfile               # Production build (client build + Express API)
├── docker-compose.yml       # App + MongoDB 7 with named persistent volumes
├── DEPLOYMENT.md            # Concise production deployment & go-live checklist
└── .env.example             # Environment template for Docker / production
```

---

## Quick Start

### Option 1: Docker Compose (Recommended)

**Prerequisites:** Docker and Docker Compose.

```bash
# 1. Create environment file and set JWT_SECRET (at least 32 characters)
cp .env.example .env
# Generate a strong secret:
openssl rand -hex 32

# 2. Build and start MongoDB + WildAlert on port 5000
docker compose up -d --build

# 3. Create your initial admin account
docker compose exec app node src/create-admin.js
```

Open `http://localhost:5000` (for GPS geolocation on mobile devices in production, serve over HTTPS via a reverse proxy and set `TRUST_PROXY=1`).

---

### Option 2: Local Development

**Prerequisites:** Node.js `>= 22`, npm, and a running MongoDB instance (`mongodb://127.0.0.1:27017`).

1. **Configure and start the backend (`server/`):**

   ```bash
   cd server
   cp .env.example .env
   npm install
   ```

   Edit `server/.env` if needed (ensure `NODE_ENV=development` for local seeding, and set `MONGO_URI` and `JWT_SECRET`). Then seed sample responders or create an admin:

   ```bash
   # Optional: populate local demo responders and sample incidents (@demo.test accounts)
   npm run seed

   # Or create a custom admin account interactively
   npm run create-admin

   # Start API in watch mode (default: http://localhost:5000)
   npm run dev
   ```

2. **Start the frontend dev server (`client/`):**

   ```bash
   cd client
   npm install
   npm run dev
   ```

   Vite runs on `http://localhost:5173` and proxies `/api` and `/uploads` requests to `http://localhost:5000`.

---

## Testing & Verification

Run the backend test suite from `server/`:

```bash
cd server

# Unit + HTTP route tests (runs with NODE_ENV=test)
npm test

# MongoDB integration tests (requires a running MongoDB instance; uses a dedicated test DB)
npm run test:db
```

Build the frontend production bundle from `client/`:

```bash
cd client
npm run build
```

---

## Key Environment Variables

| Variable | Default / Purpose |
| --- | --- |
| `PORT` | Server port (`5000`) |
| `MONGO_URI` | MongoDB connection URI (`mongodb://127.0.0.1:27017/wildlife_rescue`) |
| `JWT_SECRET` | Signing secret for JWT auth tokens (required `>= 32` chars in `production`) |
| `APP_URL` / `CLIENT_ORIGIN` | Public base URL for alert links and CORS origin |
| `TRUST_PROXY` | Reverse proxy hops (`1` behind Caddy/nginx/Railway, `0` if direct) |
| `GEMINI_API_KEY` / `ANTHROPIC_API_KEY` | Optional vision AI keys for photo analysis & triage |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional SMTP credentials for email alerts |
| `FIREBASE_*` | Optional Firebase service account + Web App / VAPID keys for FCM push alerts |

See [docs/CONFIGURATION.md](docs/CONFIGURATION.md) for the complete reference.

---

## Documentation

Full technical documentation is located in [`docs/`](docs/README.md):

- [Architecture Overview](docs/ARCHITECTURE.md) — system design, data models, triage pipeline, dispatch engine, and offline queue
- [API Reference](docs/API.md) — REST endpoints, authentication, payloads, and status codes
- [Configuration Guide](docs/CONFIGURATION.md) — environment variables, dispatch tuning, FCM push, SMTP, and regional helplines
- [Deployment Guide](docs/DEPLOYMENT.md) — Docker Compose, single-process Node hosting, HTTPS proxy, backups, and operations
- [Security & Privacy](docs/SECURITY.md) — EXIF/GPS metadata removal, consent-gated PII, RBAC, and hardening

---

## License

Specify your repository license here (for example, MIT or Apache-2.0) before publishing if you intend to distribute under open-source terms.
