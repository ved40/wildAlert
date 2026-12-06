import { api } from '../api.js';

const DB_NAME = 'wildalert_offline';
const STORE_NAME = 'queued_reports';
const DB_VERSION = 1;
const QUEUE_MAX_DIM = 1280;

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('Offline storage is unavailable in this browser'));
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open offline queue'));
  });
}

function notifyChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('wildalert-queue-changed'));
  }
}

export function createClientReportId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `wa-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Compress photos before storing in IndexedDB so queued reports survive tight storage & slow links. */
export async function compressPhotoForQueue(file) {
  if (!file) return null;
  try {
    if (typeof createImageBitmap !== 'function') {
      return {
        blob: new Blob([await file.arrayBuffer()], { type: file.type || 'image/jpeg' }),
        name: file.name || 'offline-photo.jpg',
        type: file.type || 'image/jpeg',
      };
    }
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, QUEUE_MAX_DIM / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.78));
      if (!blob) throw new Error('toBlob failed');
      return {
        blob,
        name: (file.name || 'offline-photo').replace(/\.\w+$/, '') + '.jpg',
        type: 'image/jpeg',
      };
    } finally {
      bitmap.close?.();
    }
  } catch {
    return {
      blob: new Blob([await file.arrayBuffer()], { type: file.type || 'image/jpeg' }),
      name: file.name || 'offline-photo.jpg',
      type: file.type || 'image/jpeg',
    };
  }
}

export async function queueReport({ fields, photo }) {
  const clientReportId = fields?.clientReportId || createClientReportId();
  const compressed = await compressPhotoForQueue(photo);
  const db = await openDb();
  // Store exact lat/lng captured at report time so flush never re-reads GPS.
  const item = {
    id: clientReportId,
    createdAt: new Date().toISOString(),
    fields: { ...fields, clientReportId },
    photoBlob: compressed?.blob || null,
    photoName: compressed?.name || null,
    photoType: compressed?.type || null,
  };

  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  notifyChanged();
  return item;
}

export async function listQueuedReports() {
  try {
    const db = await openDb();
    const items = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  }
}

export async function removeQueuedReport(id) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  notifyChanged();
}

let flushing = null;

/** Send all queued offline reports when online using their stored location & clientReportId. */
export async function flushQueuedReports() {
  if (flushing) return flushing;
  flushing = (async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const items = await listQueuedReports();
      return { sent: [], remaining: items.length };
    }

    const items = await listQueuedReports();
    const sent = [];
    for (const item of items) {
      const fd = new FormData();
      for (const [k, v] of Object.entries(item.fields || {})) {
        if (v !== undefined && v !== null) fd.append(k, String(v));
      }
      if (!item.fields?.clientReportId) fd.append('clientReportId', item.id);
      if (item.photoBlob) {
        const file = new File([item.photoBlob], item.photoName || 'offline-photo.jpg', {
          type: item.photoType || 'image/jpeg',
        });
        fd.append('photo', file);
      }

      try {
        const res = await api.report(fd);
        try {
          const prev = JSON.parse(localStorage.getItem('wildalert_reports') || '[]');
          const next = [res.trackingCode, ...prev.filter((c) => c !== res.trackingCode)].slice(0, 10);
          localStorage.setItem('wildalert_reports', JSON.stringify(next));
        } catch {
          /* ignore */
        }
        await removeQueuedReport(item.id);
        sent.push(res);
      } catch (err) {
        if (err.status === 0) break; // still offline — keep in queue with original location & id
        await removeQueuedReport(item.id);
      }
    }

    const remaining = (await listQueuedReports()).length;
    return { sent, remaining };
  })();

  try {
    return await flushing;
  } finally {
    flushing = null;
  }
}
