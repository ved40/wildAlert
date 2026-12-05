import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const num = (v, d) => {
  const n = Number(v);
  return Number.isFinite(n) && v !== undefined && v !== '' ? n : d;
};

function parseFirebaseServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (raw) {
    try {
      const decoded = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
      const parsed = JSON.parse(decoded);
      if (parsed.project_id && parsed.client_email && parsed.private_key) return parsed;
    } catch {
      console.warn('[config] Invalid FIREBASE_SERVICE_ACCOUNT_JSON');
    }
  }
  const filePath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
  if (filePath && fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed.project_id && parsed.client_email && parsed.private_key) return parsed;
    } catch {
      console.warn('[config] Could not read FIREBASE_SERVICE_ACCOUNT_PATH');
    }
  }
  const projectId = process.env.FIREBASE_PROJECT_ID || '';
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL || '';
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
  if (projectId && clientEmail && privateKey) {
    return { project_id: projectId, client_email: clientEmail, private_key: privateKey };
  }
  return null;
}

const serviceAccount = parseFirebaseServiceAccount();

export const config = {
  port: num(process.env.PORT, 5000),
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/wildlife_rescue',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  jwtExpires: '7d',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  // Public URL of the site (used in alert links). Falls back to the client origin.
  appUrl: (process.env.APP_URL || process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/$/, ''),
  // Number of reverse proxies in front of the app (1 for nginx/Caddy/Render/Railway, 0 if exposed directly).
  trustProxy: num(process.env.TRUST_PROXY, 1),
  notify: {
    smtp: {
      host: process.env.SMTP_HOST || '',
      port: num(process.env.SMTP_PORT, 587),
      user: process.env.SMTP_USER || '',
      pass: process.env.SMTP_PASS || '',
      from: process.env.SMTP_FROM || process.env.SMTP_USER || '',
    },
    fcm: {
      serviceAccount,
      webConfig: {
        apiKey: process.env.FIREBASE_WEB_API_KEY || '',
        authDomain: process.env.FIREBASE_WEB_AUTH_DOMAIN || '',
        projectId: process.env.FIREBASE_PROJECT_ID || serviceAccount?.project_id || '',
        messagingSenderId: process.env.FIREBASE_WEB_MESSAGING_SENDER_ID || '',
        appId: process.env.FIREBASE_WEB_APP_ID || '',
      },
      vapidKey: process.env.FIREBASE_VAPID_KEY || '',
    },
  },
  uploadDir: path.resolve(__dirname, '..', 'uploads'),
  dispatch: {
    initialRadiusKm: num(process.env.DISPATCH_INITIAL_RADIUS_KM, 15),
    maxRadiusKm: num(process.env.DISPATCH_MAX_RADIUS_KM, 100),
    batchSize: num(process.env.DISPATCH_BATCH_SIZE, 3),
    escalateAfterMinutes: num(process.env.DISPATCH_ESCALATE_AFTER_MIN, 5),
    maxRounds: num(process.env.DISPATCH_MAX_ROUNDS, 6),
    tickMs: 30_000,
  },
  triage: {
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    apiKey: process.env.ANTHROPIC_API_KEY || '',
    model: process.env.TRIAGE_MODEL || 'claude-sonnet-5-5',
    timeoutMs: 15_000,
  },
};

if (process.env.NODE_ENV === 'production') {
  const weak = config.jwtSecret === 'dev-only-secret-change-me' || /^change-?me/i.test(config.jwtSecret) || config.jwtSecret.length < 32;
  if (weak) throw new Error('JWT_SECRET must be set in production to a random string of at least 32 characters (try: openssl rand -hex 32)');
}
