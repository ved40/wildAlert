// Alerts a responder about a new case. Channels switch on by configuration:
//   FCM push  FIREBASE_SERVICE_ACCOUNT_JSON / PATH / (PROJECT_ID + CLIENT_EMAIL + PRIVATE_KEY)
//   email     SMTP_HOST (+ SMTP_USER / SMTP_PASS / SMTP_FROM)
// With nothing configured the alert is only logged and responders still see it
// on their dashboard (it polls every 15 s). A failing channel never blocks
// dispatch: errors are logged and the other channels still go out.
//
// Privacy: alerts never contain the reporter's name or phone. Those are shown
// only inside the app, and only to the responder who accepts.
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { User } from '../models/User.js';

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

let transport;
const getTransport = () => {
  const { host, port, user, pass } = config.notify.smtp;
  if (!host) return null;
  transport ||= nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: user ? { user, pass } : undefined,
  });
  return transport;
};

let cachedOAuth = null;

// For tests: swap the transport / fetch implementation or reset cached OAuth tokens.
export const _internals = {
  setTransport: (t) => { transport = t; },
  fetch: (...a) => fetch(...a),
  clearTokenCache: () => { cachedOAuth = null; },
};

const base64Url = (input) =>
  Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');

function createServiceAccountJwt(sa, nowSec = Math.floor(Date.now() / 1000)) {
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: FCM_SCOPE,
      aud: GOOGLE_TOKEN_URL,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const unsigned = `${header}.${claim}`;
  const signature = crypto
    .createSign('RSA-SHA256')
    .update(unsigned)
    .sign(sa.private_key);
  return `${unsigned}.${base64Url(signature)}`;
}

async function getFcmAccessToken(sa) {
  if (cachedOAuth && cachedOAuth.expiresAt > Date.now() + 60_000) {
    return cachedOAuth.token;
  }
  const assertion = createServiceAccountJwt(sa);
  const res = await _internals.fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`FCM OAuth ${res.status}${errText ? `: ${errText.slice(0, 120)}` : ''}`);
  }
  const body = await res.json();
  if (!body.access_token) throw new Error('FCM OAuth response missing access_token');
  const ttlMs = (Number(body.expires_in) || 3600) * 1000;
  cachedOAuth = { token: body.access_token, expiresAt: Date.now() + ttlMs };
  return cachedOAuth.token;
}

export function buildMessage(incident, distanceKm) {
  const where = incident.address || 'location shared on the map';
  const sev = (incident.triage?.severity || 'unrated').toUpperCase();
  const link = `${config.appUrl}/dashboard`;
  const title = `${sev} ${incident.species} rescue · ${distanceKm.toFixed(1)} km`;
  const pushBody = `${where}. ${incident.triage?.summary || 'Tap to view details and respond.'}`
    .replace(/\s+/g, ' ')
    .trim();
  const text =
    `WildAlert: ${sev} ${incident.species} case ${distanceKm.toFixed(1)} km from you. ` +
    `${where}. ${incident.triage?.summary || ''} Open ${link} to accept or decline. ` +
    `If another responder accepts first, the case closes for you.`;
  return {
    title,
    pushBody,
    subject: `[WildAlert] ${sev} ${incident.species} case ${distanceKm.toFixed(1)} km away`,
    text: text.replace(/\s+/g, ' ').trim(),
  };
}

async function sendFcmToToken(sa, accessToken, token, { title, body, data }) {
  const url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`;
  const res = await _internals.fetch(url, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      message: {
        token,
        data: {
          title: String(title || 'WildAlert'),
          body: String(body || ''),
          url: String(data?.url || '/dashboard'),
          severity: String(data?.severity || 'moderate'),
          species: String(data?.species || 'other'),
          tag: String(data?.tag || 'wildalert-dispatch'),
        },
        webpush: {
          headers: { Urgency: 'high' },
          fcm_options: { link: `${config.appUrl}${data?.url || '/dashboard'}` },
        },
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    const details = JSON.stringify(errJson);
    const msg = errJson?.error?.message || `FCM ${res.status}`;
    const err = new Error(`FCM ${res.status}: ${msg}`);
    if (res.status === 404 || /UNREGISTERED|NOT_FOUND|not a valid FCM registration token/i.test(details)) {
      err.unregistered = true;
    }
    throw err;
  }
}

async function sendFcmBatch(responder, payload) {
  const sa = config.notify.fcm.serviceAccount;
  const tokens = (responder.fcmTokens || []).map((t) => (typeof t === 'string' ? t : t?.token)).filter(Boolean);
  if (!sa || !tokens.length) return false;

  const accessToken = await getFcmAccessToken(sa);
  const results = await Promise.allSettled(
    tokens.map((token) => sendFcmToToken(sa, accessToken, token, payload))
  );

  const staleTokens = [];
  let delivered = 0;
  results.forEach((r, idx) => {
    if (r.status === 'fulfilled') {
      delivered += 1;
    } else if (r.reason?.unregistered) {
      staleTokens.push(tokens[idx]);
    } else {
      console.warn(`[notify] fcm token failed for ${responder.name}:`, r.reason?.message);
    }
  });

  if (staleTokens.length && responder._id) {
    await User.updateOne(
      { _id: responder._id },
      { $pull: { fcmTokens: { token: { $in: staleTokens } } } }
    ).catch(() => {});
  }

  if (delivered === 0) throw new Error('All registered FCM tokens failed');
  return true;
}

export async function notifyResponder(responder, incident, distanceKm) {
  const { title, pushBody, subject, text } = buildMessage(incident, distanceKm);
  console.log(`[notify] ${responder.name} — ${incident.triage?.severity || 'unrated'} ${incident.species} case ${incident.trackingCode}, ${distanceKm.toFixed(1)} km`);

  const jobs = [];
  const mail = getTransport();
  if (mail && responder.email && config.notify.smtp.from) {
    jobs.push(['email', mail.sendMail({ from: config.notify.smtp.from, to: responder.email, subject, text })]);
  }

  const sa = config.notify.fcm.serviceAccount;
  const hasTokens = Array.isArray(responder.fcmTokens) && responder.fcmTokens.length > 0;
  if (sa && hasTokens) {
    jobs.push([
      'fcm',
      sendFcmBatch(responder, {
        title,
        body: pushBody,
        data: {
          url: '/dashboard',
          severity: incident.triage?.severity || 'moderate',
          species: incident.species || 'other',
          tag: `case-${incident._id || incident.trackingCode}`,
        },
      }),
    ]);
  }

  const results = await Promise.allSettled(jobs.map(([, p]) => p));
  const sent = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') sent.push(jobs[i][0]);
    else console.error(`[notify] ${jobs[i][0]} to ${responder.name} failed: ${r.reason?.message}`);
  });
  return sent;
}

/** Send a diagnostic push notification to the signed-in responder's registered device(s). */
export async function sendTestPush(responder) {
  const sa = config.notify.fcm.serviceAccount;
  if (!sa) return { ok: false, reason: 'FCM server credentials are not configured yet.' };
  if (!responder.fcmTokens?.length) return { ok: false, reason: 'No push device is registered for this account.' };

  try {
    await sendFcmBatch(responder, {
      title: 'WildAlert test alert',
      body: 'Push notifications are active on this device. Incoming rescue alerts will appear here.',
      data: { url: '/dashboard', severity: 'low', tag: 'wildalert-test' },
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err.message || 'Push delivery failed.' };
  }
}
