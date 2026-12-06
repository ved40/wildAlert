const TOKEN_KEY = 'wildalert_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export class ApiError extends Error {
  constructor(message, status, { code, details, requestId } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details || [];
    this.requestId = requestId;
  }

  /** Field-level messages as { fieldName: message } for showing next to inputs. */
  get fieldErrors() {
    const out = {};
    for (const d of this.details) if (d.field && !out[d.field]) out[d.field] = d.message;
    return out;
  }
}

/** Build a ?a=1&b=2 string, skipping empty values. */
export const qs = (params = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.set(k, v);
  const s = q.toString();
  return s ? `?${s}` : '';
};

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = {};
  const token = getToken();
  if (auth && token) headers.Authorization = `Bearer ${token}`;

  let payload = body;
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: payload });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fallback =
      res.status >= 500 ? 'The server had a problem. Please try again in a moment.' : `Request failed (${res.status})`;
    throw new ApiError(data.error || fallback, res.status, data);
  }
  return data;
}

export const api = {
  register: (body) => request('/auth/register', { method: 'POST', body, auth: false }),
  login: (body) => request('/auth/login', { method: 'POST', body, auth: false }),
  me: () => request('/auth/me'),
  updateMe: (body) => request('/auth/me', { method: 'PATCH', body }),
  pushConfig: () => request('/public/push-config', { auth: false }),
  registerFcmToken: (body) => request('/auth/me/fcm-token', { method: 'POST', body }),
  removeFcmToken: (body) => request('/auth/me/fcm-token', { method: 'DELETE', body }),
  testPush: () => request('/auth/me/test-push', { method: 'POST' }),

  report: (formData) => request('/incidents', { method: 'POST', body: formData, auth: true }),
  analyzePhoto: (formData) => request('/incidents/analyze-photo', { method: 'POST', body: formData, auth: false }),
  track: (code) => request(`/incidents/track/${encodeURIComponent(code)}`, { auth: false }),
  sendFeedback: (code, body) =>
    request(`/incidents/track/${encodeURIComponent(code)}/feedback`, { method: 'POST', body, auth: false }),

  myCases: (params) => request(`/incidents/mine${qs(params)}`),
  myCertificate: () => request('/incidents/my-certificate'),
  accept: (id) => request(`/incidents/${id}/accept`, { method: 'POST' }),
  decline: (id) => request(`/incidents/${id}/decline`, { method: 'POST' }),
  setStatus: (id, body) => request(`/incidents/${id}/status`, { method: 'POST', body }),
  requestHandover: (id, body) => request(`/incidents/${id}/handover`, { method: 'POST', body }),

  surveyQuestions: () => request('/survey/questions', { auth: false }),
  submitSurvey: (body) => request('/survey', { method: 'POST', body, auth: false }),
  surveySummary: (group = '') => request(`/survey/summary${group ? `?group=${group}` : ''}`),
  surveyResponses: (params) => request(`/survey/responses${qs(params)}`),
  deleteSurveyResponse: (id) => request(`/survey/responses/${id}`, { method: 'DELETE' }),

  fieldLog: (params) => request(`/field-log${qs(params)}`),
  addFieldLog: (formData) => request('/field-log', { method: 'POST', body: formData }),
  deleteFieldLog: (id) => request(`/field-log/${id}`, { method: 'DELETE' }),
  impact: () => request('/public/impact', { auth: false }),
  helplines: (lat, lng) => request(`/public/helplines${qs({ lat, lng })}`, { auth: false }),
  myImpact: () => request('/auth/impact'),

  adminStats: () => request('/admin/stats'),
  adminMap: () => request('/admin/map'),
  adminIncidents: (params) => request(`/admin/incidents${qs(params)}`),
  adminResponders: (params) => request(`/admin/responders${qs(params)}`),
  adminVerify: (id, verified) => request(`/admin/responders/${id}/verify`, { method: 'PATCH', body: { verified } }),
  adminRedispatch: (id) => request(`/admin/incidents/${id}/redispatch`, { method: 'POST' }),
  adminHelplines: () => request('/admin/helplines'),
  adminSaveHelplines: (helplines) => request('/admin/helplines', { method: 'PUT', body: { helplines } }),
};

/** Download the admin-only survey CSV (needs the auth header, so not a plain link). */
export async function downloadSurveyCsv() {
  const res = await fetch('/api/survey/export.csv', { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!res.ok) throw new ApiError('Could not export the survey data', res.status);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'field-survey-responses.csv';
  a.click();
  URL.revokeObjectURL(url);
}

export function getBrowserLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Location is not supported on this device'));
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) =>
        reject(
          new Error(
            err.code === 1
              ? 'Location permission was denied. You can drop a pin on the map instead.'
              : 'Could not get your location. You can drop a pin on the map instead.'
          )
        ),
      { enableHighAccuracy: true, timeout: 10_000 }
    );
  });
}
