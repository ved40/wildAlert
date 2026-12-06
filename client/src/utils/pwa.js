import { api } from '../api.js';

const TOKEN_STORAGE_KEY = 'wildalert_fcm_token';

export function getSavedFcmToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveFcmToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    /* ignore storage errors */
  }
}

export function getDeviceLabel() {
  const ua = navigator.userAgent || '';
  const form = /Mobi|Android|iPhone|iPad/i.test(ua) ? 'Mobile' : 'Desktop';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : 'Browser';
  return `${form} · ${browser}`;
}

let swPromise = null;

export function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return Promise.resolve(null);
  if (!swPromise) {
    swPromise = navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err) => {
      console.warn('[pwa] Service worker registration failed:', err.message);
      return null;
    });
  }
  return swPromise;
}

async function getActiveRegistration() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  await registerServiceWorker();
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((resolve) => setTimeout(() => resolve(null), 6000)),
    ]);
  } catch {
    return null;
  }
}

async function getFirebaseMessaging() {
  const [{ getApps, initializeApp }, { getMessaging, getToken, isSupported, onMessage }] = await Promise.all([
    import('firebase/app'),
    import('firebase/messaging'),
  ]);
  const supported = await isSupported().catch(() => false);
  if (!supported) {
    return { error: 'Push notifications are not supported on this browser (HTTPS or iOS Home Screen install may be required).' };
  }
  const cfg = await api.pushConfig();
  if (!cfg.configured || !cfg.firebaseConfig || !cfg.vapidKey) {
    return { unconfigured: true, error: 'Push alerts are not configured on the server yet.' };
  }
  const app = getApps().length ? getApps()[0] : initializeApp(cfg.firebaseConfig);
  return { messaging: getMessaging(app), vapidKey: cfg.vapidKey, getToken, onMessage };
}

export async function enablePushAlerts() {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    return { ok: false, reason: 'This browser does not support web push notifications.' };
  }
  const setup = await getFirebaseMessaging();
  if (setup.error) return { ok: false, unconfigured: setup.unconfigured, reason: setup.error };

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      reason: 'Notification permission was denied. Allow notifications in browser site settings to receive alerts.',
    };
  }

  const reg = await getActiveRegistration();
  if (!reg) return { ok: false, reason: 'Service worker did not activate. Reload the page and try again.' };

  const token = await setup.getToken(setup.messaging, {
    vapidKey: setup.vapidKey,
    serviceWorkerRegistration: reg,
  });
  if (!token) return { ok: false, reason: 'Could not obtain a push token from Firebase.' };

  const res = await api.registerFcmToken({ token, deviceLabel: getDeviceLabel() });
  saveFcmToken(token);
  return { ok: true, token, pushDeviceCount: res.pushDeviceCount };
}

export async function disablePushAlerts() {
  const token = getSavedFcmToken();
  const res = await api.removeFcmToken(token ? { token } : {});
  saveFcmToken('');
  return res;
}

export async function showForegroundNotification({ title, body, url = '/dashboard', severity = 'moderate', tag = 'wildalert-fg' }) {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await getActiveRegistration();
    if (reg?.showNotification) {
      await reg.showNotification(title, {
        body,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag,
        renotify: true,
        requireInteraction: severity === 'critical',
        data: { url },
      });
      return;
    }
    new Notification(title, { body, icon: '/icons/icon-192.png', tag });
  } catch {
    /* foreground OS popup optional; in-app banner still shows */
  }
}

export async function listenForegroundPush(onAlert) {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
    return () => {};
  }
  const setup = await getFirebaseMessaging().catch(() => ({}));
  if (!setup?.messaging) return () => {};
  return setup.onMessage(setup.messaging, (payload) => {
    onAlert(payload);
  });
}
