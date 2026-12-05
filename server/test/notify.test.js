import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { config } from '../src/config.js';
import { buildMessage, notifyResponder, sendTestPush, _internals } from '../src/services/notify.js';

const { privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const incident = {
  _id: '507f1f77bcf86cd799439011',
  species: 'bird',
  address: 'Near Bus Stand, Tumakuru',
  trackingCode: 'ABCDEF0123',
  triage: { severity: 'critical', summary: 'Bird bleeding.' },
  reporter: { name: 'SECRET NAME', phone: '+91 98450 12345' },
  location: { coordinates: [77.1, 13.34] },
};

const responder = {
  name: 'Meera',
  email: 'meera@x.test',
  fcmTokens: [{ token: 'fcm-device-token-1234567890abcdef' }],
};

test('alert text carries severity, species, distance and dashboard link, never reporter details', () => {
  const m = buildMessage(incident, 3.26);
  assert.match(m.title, /CRITICAL bird rescue · 3\.3 km/);
  assert.match(m.subject, /CRITICAL bird case 3\.3 km/);
  assert.match(m.text, /Near Bus Stand/);
  assert.match(m.text, /\/dashboard/);
  assert.ok(!/SECRET NAME|98450|ABCDEF0123/.test(m.title + m.pushBody + m.subject + m.text));
});

test('with nothing configured, notify sends nothing and does not throw', async () => {
  const origSa = config.notify.fcm.serviceAccount;
  config.notify.fcm.serviceAccount = null;
  try {
    assert.deepEqual(await notifyResponder(responder, incident, 2), []);
  } finally {
    config.notify.fcm.serviceAccount = origSa;
  }
});

test('email and FCM push go out when configured; a failing channel does not block the other', async () => {
  const mails = [];
  _internals.setTransport({ sendMail: async (m) => { mails.push(m); } });
  _internals.clearTokenCache();
  Object.assign(config.notify.smtp, { host: 'smtp.test', from: 'alerts@wildalert.test' });
  const origSa = config.notify.fcm.serviceAccount;
  config.notify.fcm.serviceAccount = {
    project_id: 'wildalert-demo',
    client_email: 'fcm@wildalert-demo.iam.gserviceaccount.com',
    private_key: privateKey,
  };

  const fcmCalls = [];
  const realFetch = _internals.fetch;
  _internals.fetch = async (url, opts) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      return {
        ok: true,
        async json() {
          return { access_token: 'oauth-access-token', expires_in: 3600 };
        },
      };
    }
    fcmCalls.push({ url, auth: opts.headers.authorization, body: JSON.parse(opts.body) });
    return { ok: true, async json() { return { name: 'projects/wildalert-demo/messages/1' }; } };
  };

  try {
    const sent = await notifyResponder(responder, incident, 2);
    assert.deepEqual(sent.sort(), ['email', 'fcm']);
    assert.equal(mails.length, 1);
    assert.equal(mails[0].to, 'meera@x.test');
    assert.equal(fcmCalls.length, 1);
    assert.match(fcmCalls[0].url, /fcm\.googleapis\.com\/v1\/projects\/wildalert-demo\/messages:send/);
    assert.equal(fcmCalls[0].auth, 'Bearer oauth-access-token');
    assert.equal(fcmCalls[0].body.message.token, 'fcm-device-token-1234567890abcdef');
    assert.equal(fcmCalls[0].body.message.data.severity, 'critical');
    assert.equal(fcmCalls[0].body.message.data.url, '/dashboard');

    // Now simulate FCM failure while email succeeds
    const failResponder = { ...responder, fcmTokens: [{ token: 'bad-token-1234567890abcdef' }] };
    _internals.fetch = async (url) => {
      if (url === 'https://oauth2.googleapis.com/token') {
        return { ok: true, async json() { return { access_token: 'oauth-access-token', expires_in: 3600 }; } };
      }
      return { ok: false, status: 500, async json() { return { error: { status: 'INTERNAL' } }; } };
    };
    const sent2 = await notifyResponder(failResponder, incident, 2);
    assert.deepEqual(sent2, ['email']);
  } finally {
    _internals.fetch = realFetch;
    _internals.setTransport(undefined);
    _internals.clearTokenCache();
    Object.assign(config.notify.smtp, { host: '', from: '' });
    config.notify.fcm.serviceAccount = origSa;
  }
});

test('sendTestPush reports clear status when unconfigured or missing tokens', async () => {
  const origSa = config.notify.fcm.serviceAccount;
  config.notify.fcm.serviceAccount = null;
  try {
    const r1 = await sendTestPush(responder);
    assert.equal(r1.ok, false);
    assert.match(r1.reason, /not configured/);

    config.notify.fcm.serviceAccount = {
      project_id: 'wildalert-demo',
      client_email: 'fcm@wildalert-demo.iam.gserviceaccount.com',
      private_key: privateKey,
    };
    const r2 = await sendTestPush({ name: 'Meera', fcmTokens: [] });
    assert.equal(r2.ok, false);
    assert.match(r2.reason, /No push device/);
  } finally {
    config.notify.fcm.serviceAccount = origSa;
  }
});
