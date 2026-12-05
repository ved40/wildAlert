# Putting WildAlert into real use

## 1. Host it (pick one)

**A. One small server with Docker (recommended).** Any VPS or an always-on PC with Docker.

```bash
cp .env.example .env            # fill JWT_SECRET (openssl rand -hex 32), APP_URL, CLIENT_ORIGIN
docker compose up -d --build    # app on :5000, MongoDB and photos in named volumes
docker compose exec app node src/create-admin.js
```

Put HTTPS in front (Caddy is the simplest: `your-domain { reverse_proxy localhost:5000 }`) and set
`TRUST_PROXY=1`. Phones only share GPS over HTTPS, so **HTTPS is required** for "use my location".

**B. Without Docker.** Node 22 + MongoDB Atlas free tier: set `NODE_ENV=production`, `MONGO_URI`,
`JWT_SECRET`, `APP_URL`, `CLIENT_ORIGIN` in `server/.env`; `cd client && npm ci && npm run build`;
`cd server && npm ci --omit=dev && npm run create-admin && node src/index.js` (use pm2 or systemd to keep it running).

Run **one** app instance only: the escalation loop and rate limiter live in the process.

## 2. Go-live checklist

1. `npm run create-admin` with your real email. Never run `npm run seed` on the live database
   (it is blocked when `NODE_ENV=production`).
2. If you rehearsed on the live database: `npm run purge-demo -- --yes` (create your real admin first).
3. Turn on alerts: configure **Firebase Cloud Messaging (FCM)** (free push notifications for the installed PWA on mobile and laptop) and/or SMTP email. Without them responders only see alerts on the dashboard, so tell them to keep it open. Send a test push from the responder dashboard and confirm it arrives.
4. Onboard responders in person or by phone, then verify each licence in the admin page. **Check the licence
   with the Forest Department / issuing body yourself:** the app trusts what you click.
5. Test once from a phone, with HTTPS, with a photo: report, accept from a responder phone, close, rate.
6. Schedule `scripts/backup.sh` daily (cron) and copy `backups/` off the machine.
7. Optional: `ANTHROPIC_API_KEY` for photo triage. Rule-based triage works without it.

## 3. Know the limits

* Alerts reach responders only if FCM push and/or email is configured and working; delivery is not retried across restarts.
* The app is advice and dispatch, not emergency services: keep the "call your local forest helpline" note visible.
* Photos are stored on the server disk (volume); metadata/GPS is stripped on upload.
* Real data only: the Impact page counts everything in the database, so purge demo data first.
