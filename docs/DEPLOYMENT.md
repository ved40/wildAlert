# Deployment Guide

This guide covers deploying WildAlert to a production server using Docker Compose or a managed Node.js + MongoDB environment.

---

## Architectural Constraints

Run **one single API instance** (`replicas: 1`):

- The dispatch escalation interval (`30s` loop in `server/src/index.js`) and fixed-window IP rate limiter (`server/src/middleware/rateLimit.js`) operate in-process.
- Uploaded incident photos are saved locally in `server/uploads` (`uploads` Docker volume). Running multiple containers without shared storage and an external job/rate-limit store causes split state.

---

## Option A: Docker Compose (Recommended)

The root [`Dockerfile`](../Dockerfile) performs a two-stage `node:22-alpine` build: compiles `client/` with Vite, installs production server dependencies in `server/`, copies `client/dist`, and serves both API and SPA from port `5000` as non-root user `node`.

[`docker-compose.yml`](../docker-compose.yml) runs `mongo:7` alongside the `app` service with named volumes (`mongo-data`, `uploads`) and container healthchecks (`/api/health`).

### Steps

1. **Create production `.env`:**

   ```bash
   cp .env.example .env
   ```

   Populate at minimum:
   - `JWT_SECRET` (generate with `openssl rand -hex 32`)
   - `APP_URL=https://your-domain.example`
   - `CLIENT_ORIGIN=https://your-domain.example`
   - `TRUST_PROXY=1`

2. **Build and launch:**

   ```bash
   docker compose up -d --build
   ```

3. **Create the initial Admin account:**

   ```bash
   docker compose exec app node src/create-admin.js
   ```

   (`create-admin.js` also supports non-interactive `ADMIN_EMAIL`, `ADMIN_NAME`, and `ADMIN_PASSWORD` environment variables.)

4. **Place HTTPS in front:**

   Mobile browsers require a secure context (`HTTPS`) to grant GPS (`navigator.geolocation`) and Service Worker Web Push permissions. Terminate TLS with Caddy or nginx:

   ```caddyfile
   your-domain.example {
       reverse_proxy localhost:5000
   }
   ```

---

## Option B: Direct Node.js + MongoDB Host

Suitable for VPS hosts, systemd services, or single-instance PaaS providers (Railway, Render, Fly.io):

```bash
# 1. Build frontend assets
cd client
npm ci
npm run build

# 2. Install backend production dependencies
cd ../server
npm ci --omit=dev
```

Configure `server/.env` (or platform environment variables) with `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET`, `APP_URL`, `CLIENT_ORIGIN`, and `TRUST_PROXY=1`.

Initialize an admin user and launch the server:

```bash
npm run create-admin
npm start
```

Keep `node src/index.js` running under `systemd`, `pm2` (`instances: 1`), or your PaaS process manager.

---

## Database Management Scripts

From `server/`:

| Command | Purpose |
| --- | --- |
| `npm run create-admin` | Create an admin user or reset an existing admin's password. Disallows `@demo.test` emails. |
| `npm run seed` | Development only: seeds demo responders (`Rescue@123`) and sample incidents. Refuses to run when `NODE_ENV=production` unless `--i-know` is passed. |
| `npm run purge-demo -- --yes` | Safely removes `@demo.test` users and demo incidents before going live while keeping real accounts intact. |

---

## Backups

[`scripts/backup.sh`](../scripts/backup.sh) dumps the `wildlife_rescue` MongoDB database (`mongodump --archive --gzip`) and copies `/app/server/uploads` into `backups/YYYY-MM-DD/`, pruning backups older than `14` days:

```cron
0 2 * * * cd /path/to/wildalert && ./scripts/backup.sh
```

Store copies off-host (object storage or encrypted remote backup) for disaster recovery.

---

## Production Go-Live Checklist

1. Verify `GET /api/health` returns `200 { "ok": true, "db": "connected" }`.
2. Ensure demo data is purged (`npm run purge-demo -- --yes`) and real admin credentials exist (`npm run create-admin`).
3. Confirm HTTPS works end-to-end with `TRUST_PROXY=1` and test mobile GPS pin capture.
4. Configure FCM Web Push and/or SMTP email and test delivery via **Send test push** in the Responder Dashboard.
5. Verify regional emergency helpline numbers in `/admin` against official sources before toggling `verified: true`.
6. Manually verify responder licenses offline before approving accounts in `/admin`.
