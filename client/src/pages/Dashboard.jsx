import { useCallback, useEffect, useState } from 'react';
import { api, getBrowserLocation } from '../api.js';
import { useAuth } from '../auth.jsx';
import { OUTCOMES, SEVERITY_COLORS, SPECIES, outcomeLabel, speciesLabel } from '../constants.js';
import { ErrorNote, SeverityBadge, StatusBadge } from '../components/Badges.jsx';
import { OverviewMap } from '../components/MapView.jsx';
import Pagination from '../components/Pagination.jsx';
import FieldError from '../components/FieldError.jsx';
import {
  AlertTriangleIcon,
  BellIcon,
  CrosshairIcon,
  ExternalLinkIcon,
  PhoneIcon,
  PrinterIcon,
  SlidersIcon,
  SpeciesIcon,
} from '../components/Icons.jsx';
import RescueReportModal from '../components/RescueReportModal.jsx';
import {
  disablePushAlerts,
  enablePushAlerts,
  getSavedFcmToken,
  listenForegroundPush,
  saveFcmToken,
  showForegroundNotification,
} from '../utils/pwa.js';

const mapsLink = (loc) => `https://www.google.com/maps?q=${loc.coordinates[1]},${loc.coordinates[0]}`;

function Stat({ label, value }) {
  return (
    <div className="card !p-4">
      <p className="font-mono text-2xl font-semibold tabular-nums text-stone-900 sm:text-3xl">{value}</p>
      <p className="mt-1 text-xs font-medium uppercase tracking-wider text-stone-500">{label}</p>
    </div>
  );
}

function CaseBody({ c }) {
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold text-stone-900 sm:text-lg">
          <SpeciesIcon species={c.species} className="h-5 w-5 text-forest-700" />
          <span>{speciesLabel(c.species)}</span>
          {c.triage?.suspectedSpecies ? (
            <span className="font-normal text-stone-500">· {c.triage.suspectedSpecies}</span>
          ) : null}
        </h3>
        <div className="flex flex-wrap gap-1.5">
          <SeverityBadge severity={c.triage?.severity} />
          <StatusBadge status={c.status} />
          {c.handover?.requested && (
            <span className="inline-flex items-center rounded-full bg-purple-50 px-2.5 py-0.5 text-xs font-medium text-purple-800 ring-1 ring-inset ring-purple-200">
              Vet handover
            </span>
          )}
        </div>
      </div>

      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500 sm:text-sm">
        <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-stone-700">
          {c.trackingCode}
        </span>
        {c.distanceKm != null && <span className="font-medium text-stone-700">{c.distanceKm} km away</span>}
        <span>· {new Date(c.createdAt).toLocaleString()}</span>
        {c.address && <span>· {c.address}</span>}
      </p>

      {c.triage?.dangerNote && (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-900 sm:text-sm">
          <AlertTriangleIcon className="mt-0.5 h-4 w-4 text-red-600" />
          <span>{c.triage.dangerNote}</span>
        </p>
      )}

      {c.description && <p className="mt-3 break-words text-sm leading-relaxed text-stone-800">{c.description}</p>}
      {c.triage?.summary && <p className="mt-2 text-xs text-stone-600 sm:text-sm">Triage: {c.triage.summary}</p>}

      {c.triage?.responderNeeds?.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-stone-500">Gear:</span>
          {c.triage.responderNeeds.map((need, idx) => (
            <span key={idx} className="rounded-md bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-700">
              {need}
            </span>
          ))}
        </div>
      )}

      {c.photoUrl && (
        <img
          src={c.photoUrl}
          alt="Reported animal"
          className="mt-3 max-h-56 w-full rounded-xl border border-stone-200 object-cover sm:w-auto"
        />
      )}
      <a
        className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-[#FAF9F5] px-3 py-1.5 text-xs font-semibold text-forest-800 transition hover:border-forest-300 hover:bg-forest-50"
        href={mapsLink(c.location)}
        target="_blank"
        rel="noreferrer"
      >
        Open in Maps
        <ExternalLinkIcon className="h-3.5 w-3.5" />
      </a>
    </>
  );
}

function ActiveCase({ c, userRole, onChanged }) {
  const [closing, setClosing] = useState(false);
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [handoverNote, setHandoverNote] = useState('');
  const [handoverMsg, setHandoverMsg] = useState('');
  const [outcome, setOutcome] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run(body) {
    setBusy(true);
    setError('');
    try {
      await api.setStatus(c._id, body);
      setClosing(false);
      await onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendHandover() {
    setBusy(true);
    setError('');
    setHandoverMsg('');
    try {
      const res = await api.requestHandover(c._id, { note: handoverNote });
      setHandoverOpen(false);
      setHandoverNote('');
      setHandoverMsg(
        res.vetsAlerted > 0
          ? `Handover request sent to ${res.vetsAlerted} nearby vet(s).`
          : 'Handover flagged, though no available vet was found in range right now.'
      );
      await onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card border-indigo-200/80">
      <CaseBody c={c} />
      {c.reporter && (c.reporter.name || c.reporter.phone) && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-[#FAF9F5] px-3.5 py-2.5 text-sm">
          <span className="text-stone-500">Reporter:</span>
          <strong className="text-stone-900">{c.reporter.name || 'Anonymous'}</strong>
          {c.reporter.phone && (
            <a
              className="ml-auto inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-forest-800 underline underline-offset-2"
              href={`tel:${c.reporter.phone}`}
            >
              <PhoneIcon className="h-3.5 w-3.5" />
              {c.reporter.phone}
            </a>
          )}
        </div>
      )}

      {handoverMsg && (
        <p className="mt-3 rounded-lg border border-purple-200 bg-purple-50 px-3 py-2 text-xs font-medium text-purple-900">
          {handoverMsg}
        </p>
      )}

      <div className="mt-4 space-y-3">
        <ErrorNote>{error}</ErrorNote>
        {!closing && !handoverOpen ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {c.status === 'accepted' && (
              <button className="btn-primary w-full sm:w-auto" disabled={busy} onClick={() => run({ status: 'in_treatment' })}>
                Animal secured — begin care
              </button>
            )}
            {userRole !== 'vet' && !c.handover?.requested && (
              <button className="btn-secondary w-full sm:w-auto" disabled={busy} onClick={() => setHandoverOpen(true)}>
                Hand over to vet…
              </button>
            )}
            <button className="btn-secondary w-full sm:w-auto" disabled={busy} onClick={() => setClosing(true)}>
              Close case…
            </button>
          </div>
        ) : handoverOpen ? (
          <div className="space-y-3 rounded-xl border border-purple-200 bg-purple-50/40 p-3.5">
            <div>
              <label className="label" htmlFor={`h-${c._id}`}>Note for the receiving veterinarian (optional)</label>
              <textarea
                id={`h-${c._id}`}
                rows={2}
                maxLength={500}
                className="input"
                placeholder="e.g. Bird stabilized in box, suspected wing fracture, ready for clinic transfer."
                value={handoverNote}
                onChange={(e) => setHandoverNote(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button className="btn-primary w-full sm:w-auto" disabled={busy} onClick={sendHandover}>
                Alert nearby vets
              </button>
              <button className="btn-secondary w-full sm:w-auto" onClick={() => setHandoverOpen(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-stone-200 bg-[#FAF9F5] p-3.5">
            <div>
              <label className="label" htmlFor={`o-${c._id}`}>Outcome</label>
              <select id={`o-${c._id}`} className="input" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                <option value="">Select an outcome…</option>
                {OUTCOMES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor={`n-${c._id}`}>Notes (optional)</label>
              <textarea id={`n-${c._id}`} rows={2} maxLength={1000} className="input" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                className="btn-primary w-full sm:w-auto"
                disabled={!outcome || busy}
                onClick={() => run({ status: 'closed', outcome, note })}
              >
                Confirm and close
              </button>
              <button className="btn-secondary w-full sm:w-auto" onClick={() => setClosing(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);

function CoverageEditor({ user, onSaved, onClose }) {
  const [form, setForm] = useState({
    serviceRadiusKm: user.serviceRadiusKm ?? 25,
    species: user.species || [],
    phone: user.phone || '',
    organization: user.organization || '',
    scheduleEnabled: Boolean(user.schedule?.enabled),
    startHour: user.schedule?.startHour ?? 7,
    endHour: user.schedule?.endHour ?? 21,
    allowCriticalOverride: user.schedule?.allowCriticalOverride !== false,
  });
  const [fe, setFe] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const toggleSpecies = (id) =>
    setForm((f) => ({
      ...f,
      species: f.species.includes(id) ? f.species.filter((s) => s !== id) : [...f.species, id],
    }));

  async function submit(e) {
    e.preventDefault();
    const errs = {};
    const rad = Number(form.serviceRadiusKm);
    if (!Number.isFinite(rad) || rad < 1 || rad > 500) errs.serviceRadiusKm = 'Enter a distance from 1 to 500 km';
    if (!form.species.length) errs.species = 'Select at least one animal type';
    const digits = form.phone.replace(/\D/g, '');
    if (form.phone && (digits.length < 7 || digits.length > 15)) errs.phone = 'Enter 7 to 15 digits';
    setFe(errs);
    if (Object.keys(errs).length) return;

    setBusy(true);
    setError('');
    try {
      const { user: updated } = await api.updateMe({
        serviceRadiusKm: rad,
        species: form.species,
        phone: form.phone,
        organization: form.organization,
        schedule: {
          enabled: form.scheduleEnabled,
          startHour: Number(form.startHour),
          endHour: Number(form.endHour),
          allowCriticalOverride: form.allowCriticalOverride,
        },
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      setFe(err.fieldErrors || {});
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-4 border-forest-200 bg-[#FAF9F5]" noValidate>
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-stone-900">Coverage & profile settings</h2>
        <button type="button" className="text-xs font-medium text-stone-500 hover:underline" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="cov-rad">Travel radius (km)</label>
          <input
            id="cov-rad"
            type="number"
            min={1}
            max={500}
            className="input"
            value={form.serviceRadiusKm}
            onChange={(e) => setForm((f) => ({ ...f, serviceRadiusKm: e.target.value }))}
            aria-invalid={Boolean(fe.serviceRadiusKm)}
          />
          <FieldError message={fe.serviceRadiusKm} />
        </div>
        <div>
          <label className="label" htmlFor="cov-phone">Phone</label>
          <input
            id="cov-phone"
            type="tel"
            className="input"
            value={form.phone}
            onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
            aria-invalid={Boolean(fe.phone)}
          />
          <FieldError message={fe.phone} />
        </div>
        <div>
          <label className="label" htmlFor="cov-org">Organization / clinic</label>
          <input
            id="cov-org"
            className="input"
            value={form.organization}
            onChange={(e) => setForm((f) => ({ ...f, organization: e.target.value }))}
          />
        </div>
      </div>
      <fieldset>
        <legend className="label">Animals you handle</legend>
        <div className="flex flex-wrap gap-2">
          {SPECIES.map((s) => {
            const on = form.species.includes(s.id);
            return (
              <button
                type="button"
                key={s.id}
                aria-pressed={on}
                onClick={() => toggleSpecies(s.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                  on
                    ? 'border-forest-600 bg-forest-50 text-forest-900 ring-1 ring-forest-600/20'
                    : 'border-stone-300 bg-white text-stone-600 hover:bg-stone-50'
                }`}
              >
                <SpeciesIcon species={s.id} className="h-3.5 w-3.5" />
                {s.label}
              </button>
            );
          })}
        </div>
        <FieldError message={fe.species} />
      </fieldset>
      <div className="rounded-xl border border-stone-200 bg-white p-3.5 space-y-3">
        <label className="flex items-center gap-2.5 text-sm font-medium text-stone-800">
          <input
            type="checkbox"
            className="h-4 w-4 rounded"
            checked={form.scheduleEnabled}
            onChange={(e) => setForm((f) => ({ ...f, scheduleEnabled: e.target.checked }))}
          />
          Only alert me during active hours (IST · supports midnight-crossing windows like 22:00–06:00)
        </label>
        {form.scheduleEnabled && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:max-w-xs">
              <div>
                <label className="label" htmlFor="sch-start">From (IST)</label>
                <select
                  id="sch-start"
                  className="input"
                  value={form.startHour}
                  onChange={(e) => setForm((f) => ({ ...f, startHour: e.target.value }))}
                >
                  {HOURS.map((lbl, h) => <option key={h} value={h}>{lbl}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="sch-end">Until (IST)</label>
                <select
                  id="sch-end"
                  className="input"
                  value={form.endHour}
                  onChange={(e) => setForm((f) => ({ ...f, endHour: e.target.value }))}
                >
                  {HOURS.map((lbl, h) => <option key={h} value={h}>{lbl}</option>)}
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2.5 text-xs text-stone-700">
              <input
                type="checkbox"
                className="h-4 w-4 rounded"
                checked={form.allowCriticalOverride}
                onChange={(e) => setForm((f) => ({ ...f, allowCriticalOverride: e.target.checked }))}
              />
              Emergency override: still alert me for critical life-threatening cases during quiet hours
            </label>
          </div>
        )}
        <p className="text-[11px] text-stone-500">
          Dispatch automatically skips responders inactive for more than 72 hours (opening your dashboard refreshes your active status).
        </p>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button className="btn-primary w-full sm:w-auto" disabled={busy}>
          {busy ? 'Saving…' : 'Save settings'}
        </button>
        <button type="button" className="btn-secondary w-full sm:w-auto" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function Dashboard() {
  const { user, setUser } = useAuth();
  const [cases, setCases] = useState({ alerts: [], active: [], history: [], historyPagination: null });
  const [historyPage, setHistoryPage] = useState(1);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [locating, setLocating] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);

  const [pushServerReady, setPushServerReady] = useState(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMsg, setPushMsg] = useState('');
  const [localPushToken, setLocalPushToken] = useState(() => getSavedFcmToken());
  const [liveAlert, setLiveAlert] = useState(null);

  const load = useCallback(async () => {
    try {
      setCases(await api.myCases({ historyPage, historyLimit: 10 }));
      const me = await api.me();
      setUser(me.user);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [setUser, historyPage]);

  useEffect(() => {
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    api
      .pushConfig()
      .then((c) => setPushServerReady(Boolean(c.configured)))
      .catch(() => setPushServerReady(false));
  }, []);

  useEffect(() => {
    if (user && user.pushDeviceCount === 0 && localPushToken) {
      saveFcmToken('');
      setLocalPushToken('');
    }
  }, [user, localPushToken]);

  useEffect(() => {
    let unsub = () => {};
    let active = true;
    listenForegroundPush((payload) => {
      if (!active) return;
      const title = payload?.data?.title || payload?.notification?.title || 'New wildlife alert';
      const body = payload?.data?.body || payload?.notification?.body || '';
      const severity = payload?.data?.severity || 'moderate';
      const url = payload?.data?.url || '/dashboard';
      const tag = payload?.data?.tag || 'wildalert-fg';
      setLiveAlert({ title, body });
      showForegroundNotification({ title, body, url, severity, tag });
      load();
    }).then((fn) => {
      if (active) unsub = fn;
      else fn?.();
    });
    return () => {
      active = false;
      unsub?.();
    };
  }, [load]);

  async function onEnablePush() {
    setPushBusy(true);
    setPushMsg('');
    try {
      const res = await enablePushAlerts();
      if (!res.ok) {
        setPushMsg(res.reason);
      } else {
        setLocalPushToken(res.token);
        setUser((u) => (u ? { ...u, pushDeviceCount: res.pushDeviceCount } : u));
        setPushMsg('Push alerts enabled on this device.');
      }
    } catch (e) {
      setPushMsg(e.message || 'Could not enable push alerts.');
    } finally {
      setPushBusy(false);
    }
  }

  async function onDisablePush() {
    setPushBusy(true);
    setPushMsg('');
    try {
      const res = await disablePushAlerts();
      setLocalPushToken('');
      setUser((u) => (u ? { ...u, pushDeviceCount: res.pushDeviceCount } : u));
      setPushMsg('Push alerts disabled on this device.');
    } catch (e) {
      setPushMsg(e.message);
    } finally {
      setPushBusy(false);
    }
  }

  async function onTestPush() {
    setPushBusy(true);
    setPushMsg('');
    try {
      const res = await api.testPush();
      setPushMsg(res.ok ? 'Test push sent — check your device notifications.' : res.reason);
    } catch (e) {
      setPushMsg(e.message);
    } finally {
      setPushBusy(false);
    }
  }

  async function respond(id, action) {
    setBusyId(id);
    setError('');
    try {
      await api[action](id);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId('');
      await load();
    }
  }

  async function toggleAvailable() {
    try {
      const { user: u } = await api.updateMe({ available: !user.available });
      setUser(u);
    } catch (e) {
      setError(e.message);
    }
  }

  async function updateLocation() {
    setLocating(true);
    setError('');
    try {
      const pos = await getBrowserLocation();
      const { user: u } = await api.updateMe(pos);
      setUser(u);
    } catch (e) {
      setError(e.message);
    } finally {
      setLocating(false);
    }
  }

  if (!user) return null;
  const hasLocation = Boolean(user.location?.coordinates);
  const canReceive = user.verified && user.available && hasLocation;

  const mapPoints = [
    ...cases.alerts.map((c) => ({
      id: `a-${c._id}`,
      lat: c.location.coordinates[1],
      lng: c.location.coordinates[0],
      color: SEVERITY_COLORS[c.triage?.severity],
      radius: 10,
      label: `Alert · ${speciesLabel(c.species)} (${c.triage?.severity})`,
    })),
    ...cases.active.map((c) => ({
      id: `act-${c._id}`,
      lat: c.location.coordinates[1],
      lng: c.location.coordinates[0],
      color: '#4f46e5',
      radius: 10,
      label: `Active · ${speciesLabel(c.species)}`,
    })),
    ...(hasLocation
      ? [
          {
            id: 'me',
            lat: user.location.coordinates[1],
            lng: user.location.coordinates[0],
            color: '#2563eb',
            radius: 7,
            label: 'Your base location',
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold text-stone-900 sm:text-3xl">{user.name}</h1>
            {canReceive && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-600" />
                Live · {user.serviceRadiusKm} km
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-stone-600">
            {user.role === 'vet' ? 'Veterinarian' : 'Licensed rescuer'}
            {user.organization ? ` · ${user.organization}` : ''} · {user.species.map(speciesLabel).join(', ')}
            {user.schedule?.enabled ? ` · Active ${String(user.schedule.startHour).padStart(2, '0')}:00–${String(user.schedule.endHour).padStart(2, '0')}:00` : ''}
          </p>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
          <button className="btn-secondary w-full sm:w-auto" onClick={updateLocation} disabled={locating}>
            <CrosshairIcon className="h-4 w-4 text-forest-700" />
            {locating ? 'Locating…' : hasLocation ? 'Update location' : 'Set location'}
          </button>
          <button
            className={`${user.available ? 'btn-primary' : 'btn-secondary'} w-full sm:w-auto`}
            onClick={toggleAvailable}
            aria-pressed={user.available}
          >
            <span className={`h-2 w-2 rounded-full ${user.available ? 'bg-emerald-300' : 'bg-stone-400'}`} />
            {user.available ? 'Available' : 'Unavailable'}
          </button>
          <button
            className="btn-secondary w-full sm:w-auto"
            onClick={() => setEditingProfile((v) => !v)}
          >
            <SlidersIcon className="h-4 w-4" />
            Coverage
          </button>
          <button
            className="btn-secondary w-full sm:w-auto"
            onClick={() => setPrintOpen(true)}
          >
            <PrinterIcon className="h-4 w-4 text-forest-700" />
            PDF record
          </button>
        </div>
      </div>

      {printOpen && (
        <RescueReportModal onClose={() => setPrintOpen(false)} />
      )}

      {editingProfile && (
        <CoverageEditor
          user={user}
          onSaved={setUser}
          onClose={() => setEditingProfile(false)}
        />
      )}

      {!user.verified && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <strong>Awaiting verification.</strong> An administrator is checking your license. You will start receiving alerts once approved.
        </div>
      )}
      {user.verified && !hasLocation && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <strong>Set your location</strong> — alerts can only be routed to you once your base coordinates are saved.
        </div>
      )}

      {liveAlert && (
        <div role="status" className="flex items-start justify-between gap-3 rounded-xl border border-forest-300 bg-forest-50 p-4 text-sm text-forest-950">
          <div>
            <p className="font-semibold">{liveAlert.title}</p>
            {liveAlert.body && <p className="mt-0.5 text-forest-900">{liveAlert.body}</p>}
          </div>
          <button type="button" className="text-xs font-medium text-forest-800 underline" onClick={() => setLiveAlert(null)}>
            Dismiss
          </button>
        </div>
      )}

      <div className="card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-forest-50 text-forest-700 ring-1 ring-inset ring-forest-200">
            <BellIcon className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-stone-900">
              Instant push alerts (FCM)
              {user.pushDeviceCount > 0 && (
                <span className="ml-2 rounded-full bg-forest-50 px-2 py-0.5 font-mono text-[11px] font-medium text-forest-800">
                  {user.pushDeviceCount} device{user.pushDeviceCount > 1 ? 's' : ''}
                </span>
              )}
            </p>
            <p className="text-xs text-stone-600">
              {pushServerReady === false
                ? 'Firebase push credentials are not configured on the server yet; dashboard auto-refreshes every 15s.'
                : localPushToken
                  ? 'Active on this device — you will be notified even when the browser is closed.'
                  : 'Receive lock-screen rescue alerts on your phone or laptop even when the dashboard is closed.'}
            </p>
            {pushMsg && <p className="mt-1 text-xs font-medium text-forest-800">{pushMsg}</p>}
          </div>
        </div>
        {pushServerReady && (
          <div className="flex flex-col gap-2 sm:flex-row sm:shrink-0">
            {!localPushToken ? (
              <button type="button" className="btn-primary w-full sm:w-auto" disabled={pushBusy} onClick={onEnablePush}>
                {pushBusy ? 'Enabling…' : 'Enable push alerts'}
              </button>
            ) : (
              <>
                <button type="button" className="btn-secondary w-full sm:w-auto" disabled={pushBusy} onClick={onTestPush}>
                  Send test alert
                </button>
                <button type="button" className="btn-secondary w-full sm:w-auto" disabled={pushBusy} onClick={onDisablePush}>
                  Disable
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <div className={`grid grid-cols-2 gap-3 ${user.role === 'vet' ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
        <Stat label="Animals rescued" value={user.stats.rescued} />
        <Stat label="Cases attended" value={user.stats.attended} />
        {user.role === 'vet' && <Stat label="Treated" value={user.stats.treated} />}
        <Stat label="Declined" value={user.stats.declined} />
      </div>

      <ErrorNote>{error}</ErrorNote>

      <section>
        <div className="mb-3 flex items-center gap-2">
          <h2 className="text-lg font-semibold text-stone-900">Incoming alerts</h2>
          {cases.alerts.length > 0 && (
            <span className="rounded-full bg-red-600 px-2 py-0.5 font-mono text-xs font-semibold text-white">
              {cases.alerts.length}
            </span>
          )}
        </div>
        {cases.alerts.length === 0 ? (
          <p className="card text-sm text-stone-500">No open alerts right now. Refreshes automatically every 15 seconds.</p>
        ) : (
          <div className="space-y-3">
            {cases.alerts.map((c) => (
              <article
                key={c._id}
                className={`card ${c.triage?.severity === 'critical' ? 'border-red-300 ring-1 ring-red-200' : ''}`}
              >
                <CaseBody c={c} />
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <button
                    className="btn-primary w-full sm:w-auto"
                    disabled={busyId === c._id || !user.verified}
                    onClick={() => respond(c._id, 'accept')}
                  >
                    Accept case
                  </button>
                  <button
                    className="btn-secondary w-full sm:w-auto"
                    disabled={busyId === c._id}
                    onClick={() => respond(c._id, 'decline')}
                  >
                    Decline
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-stone-900">Active cases</h2>
        {cases.active.length === 0 ? (
          <p className="card text-sm text-stone-500">You have no active cases.</p>
        ) : (
          <div className="space-y-3">
            {cases.active.map((c) => <ActiveCase key={c._id} c={c} userRole={user.role} onChanged={load} />)}
          </div>
        )}
      </section>

      {(cases.alerts.length > 0 || cases.active.length > 0) && (
        <section>
          <h2 className="mb-2 text-lg font-semibold text-stone-900">Case map</h2>
          <OverviewMap
            points={mapPoints}
            height={260}
            center={hasLocation ? [user.location.coordinates[1], user.location.coordinates[0]] : undefined}
          />
          <p className="mt-1.5 text-xs text-stone-500">
            <span className="font-medium text-blue-600">Blue</span> marker is your base location; larger pins are incoming alerts and active cases.
          </p>
        </section>
      )}

      {(cases.history.length > 0 || historyPage > 1) && (
        <section>
          <h2 className="mb-3 text-lg font-semibold text-stone-900">Rescue history</h2>
          <div className="card divide-y divide-stone-100 !p-0">
            {cases.history.map((c) => (
              <div key={c._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm sm:px-5">
                <span className="inline-flex items-center gap-2 font-medium text-stone-800">
                  <SpeciesIcon species={c.species} className="h-4 w-4 text-forest-700" />
                  {speciesLabel(c.species)}
                  <span className="font-mono text-xs font-normal text-stone-400">
                    · {new Date(c.createdAt).toLocaleDateString()}
                  </span>
                </span>
                <span className="text-stone-600">{c.outcome ? outcomeLabel(c.outcome) : c.status}</span>
              </div>
            ))}
          </div>
          <Pagination meta={cases.historyPagination} onPage={setHistoryPage} label="cases" />
        </section>
      )}
    </div>
  );
}
