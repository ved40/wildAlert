import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { SEVERITY_COLORS, SPECIES, speciesLabel } from '../constants.js';
import { ErrorNote, SeverityBadge, StatusBadge } from '../components/Badges.jsx';
import { OverviewMap } from '../components/MapView.jsx';
import Pagination from '../components/Pagination.jsx';

const STATUSES = ['reported', 'dispatched', 'accepted', 'in_treatment', 'closed', 'cancelled'];
const SEVERITIES = ['critical', 'high', 'moderate', 'low'];

function Stat({ label, value, tone = 'text-stone-900' }) {
  return (
    <div className="card !p-4">
      <p className={`font-mono text-2xl font-semibold tabular-nums sm:text-3xl ${tone}`}>{value ?? '—'}</p>
      <p className="mt-1 text-xs font-medium uppercase tracking-wider text-stone-500">{label}</p>
    </div>
  );
}

/** Debounce a fast-changing value (search box) so we don't hit the API on every keystroke. */
function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function Admin() {
  const [stats, setStats] = useState(null);
  const [map, setMap] = useState({ incidents: [], responders: [] });
  const [pending, setPending] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [cases, setCases] = useState({ items: [], meta: null });
  const [casePage, setCasePage] = useState(1);
  const [caseFilter, setCaseFilter] = useState({ status: '', severity: '', species: '', needsAdmin: '', q: '' });
  const caseQ = useDebounced(caseFilter.q);

  const [resp, setResp] = useState({ items: [], meta: null });
  const [respPage, setRespPage] = useState(1);
  const [respFilter, setRespFilter] = useState({ verified: '', role: '', q: '' });
  const respQ = useDebounced(respFilter.q);

  const [helplines, setHelplines] = useState([]);
  const [hlBusy, setHlBusy] = useState(false);

  const loadTop = useCallback(async () => {
    try {
      const [s, m, p] = await Promise.all([api.adminStats(), api.adminMap(), api.adminResponders({ verified: 'false', limit: 50 })]);
      setStats(s);
      setMap(m);
      setPending(p.responders);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, []);

  const loadCases = useCallback(async () => {
    try {
      const d = await api.adminIncidents({ page: casePage, limit: 15, ...caseFilter, q: caseQ });
      setCases({ items: d.incidents, meta: d.pagination });
    } catch (e) {
      setError(e.message);
    }
  }, [casePage, caseFilter, caseQ]);

  const loadResp = useCallback(async () => {
    try {
      const d = await api.adminResponders({ page: respPage, limit: 15, ...respFilter, q: respQ });
      setResp({ items: d.responders, meta: d.pagination });
    } catch (e) {
      setError(e.message);
    }
  }, [respPage, respFilter, respQ]);

  useEffect(() => {
    loadTop();
    const t = setInterval(loadTop, 20_000);
    return () => clearInterval(t);
  }, [loadTop]);
  useEffect(() => {
    api.adminHelplines().then((d) => setHelplines(d.helplines || [])).catch(() => {});
  }, []);
  useEffect(() => { loadCases(); }, [loadCases]);
  useEffect(() => { loadResp(); }, [loadResp]);

  const refreshAll = () => Promise.all([loadTop(), loadCases(), loadResp()]);

  async function verify(id, verified) {
    try {
      await api.adminVerify(id, verified);
      await refreshAll();
    } catch (e) {
      setError(e.message);
    }
  }

  async function redispatch(id) {
    try {
      const { notified } = await api.adminRedispatch(id);
      setNotice(notified ? `Alerted ${notified} responder(s).` : 'No available responders found in range.');
      await refreshAll();
    } catch (e) {
      setError(e.message);
    }
  }

  async function saveHelplines() {
    setHlBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.adminSaveHelplines(helplines);
      setHelplines(res.helplines || []);
      setNotice('Regional helpline settings saved.');
    } catch (e) {
      setError(e.message);
    } finally {
      setHlBusy(false);
    }
  }

  const updateHelpline = (idx, key, val) =>
    setHelplines((list) => list.map((h, i) => (i === idx ? { ...h, [key]: val } : h)));

  const addHelpline = () =>
    setHelplines((list) => [
      ...list,
      { region: '', name: '', number: '', note: '', verifiedSource: '', verified: false, bounds: null },
    ]);

  const removeHelpline = (idx) =>
    setHelplines((list) => list.filter((_, i) => i !== idx));

  const setCF = (k) => (e) => { setCaseFilter((f) => ({ ...f, [k]: e.target.value })); setCasePage(1); };
  const setRF = (k) => (e) => { setRespFilter((f) => ({ ...f, [k]: e.target.value })); setRespPage(1); };

  const points = [
    ...map.incidents.map((i) => ({
      id: `i-${i._id}`,
      lat: i.location.coordinates[1],
      lng: i.location.coordinates[0],
      color: SEVERITY_COLORS[i.triage?.severity],
      radius: 10,
      label: `${speciesLabel(i.species)} · ${i.triage?.severity} · ${i.status}`,
    })),
    ...map.responders.map((r) => ({
      id: `r-${r._id}`,
      lat: r.location.coordinates[1],
      lng: r.location.coordinates[0],
      color: r.available ? '#2563eb' : '#a8a29e',
      radius: 6,
      label: `${r.name} (${r.role}) — ${r.available ? 'available' : 'unavailable'}`,
    })),
  ];

  return (
    <div className="space-y-8">
      <h1 className="font-display text-2xl font-bold text-stone-900 sm:text-3xl">Dispatch overview</h1>
      <ErrorNote>{error}</ErrorNote>
      {notice && <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">{notice}</p>}

      {stats && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Open cases" value={stats.openCases} />
          <Stat label="Need attention" value={stats.needsAttention} tone={stats.needsAttention ? 'text-red-600' : 'text-forest-700'} />
          <Stat label="Avg. minutes to accept" value={stats.avgResponseMinutes} />
          <Stat label="Animals rescued" value={stats.totalRescued} />
          <Stat label="Verified responders" value={`${stats.responders.verified}/${stats.responders.total}`} />
          <Stat label="Available now" value={stats.responders.available} />
          <Stat label="Critical reports" value={stats.bySeverity.critical || 0} tone="text-red-600" />
          <Stat label="Closed cases" value={stats.byStatus.closed || 0} />
        </div>
      )}

      <section>
        <h2 className="mb-2 text-lg font-semibold">Live map</h2>
        <OverviewMap points={points} height={340} />
        <p className="mt-2 text-xs text-stone-500">
          Large dots are open cases coloured by severity; small <span className="text-blue-600">blue</span> dots are verified responders.
        </p>
      </section>

      {pending.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-semibold">Licenses awaiting verification ({pending.length})</h2>
          <div className="card divide-y divide-stone-100 !p-0">
            {pending.map((r) => (
              <div key={r._id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <div>
                  <p className="font-medium">{r.name} <span className="font-normal text-stone-500">· {r.role === 'vet' ? 'Vet' : 'Rescuer'}</span></p>
                  <p className="text-stone-600">License: <span className="font-mono">{r.licenseNumber}</span>{r.organization ? ` · ${r.organization}` : ''}</p>
                  <p className="text-stone-500">{r.email}{r.phone ? ` · ${r.phone}` : ''} · {r.species.map(speciesLabel).join(', ')}</p>
                </div>
                <button className="btn-primary" onClick={() => verify(r._id, true)}>Approve</button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-lg font-semibold">Cases</h2>
        <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <input className="input sm:col-span-2" placeholder="Search code, description or address" aria-label="Search cases" value={caseFilter.q} onChange={setCF('q')} />
          <select className="input" aria-label="Status" value={caseFilter.status} onChange={setCF('status')}>
            <option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
          </select>
          <select className="input" aria-label="Severity" value={caseFilter.severity} onChange={setCF('severity')}>
            <option value="">All severities</option>{SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select className="input" aria-label="Animal" value={caseFilter.species} onChange={setCF('species')}>
            <option value="">All animals</option>{SPECIES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm text-stone-600 sm:col-span-2 lg:col-span-5">
            <input type="checkbox" className="h-4 w-4" checked={caseFilter.needsAdmin === 'true'} onChange={(e) => { setCaseFilter((f) => ({ ...f, needsAdmin: e.target.checked ? 'true' : '' })); setCasePage(1); }} />
            Only cases that need attention
          </label>
        </div>

        {/* Mobile cards */}
        <div className="space-y-3 md:hidden">
          {cases.items.map((i) => (
            <div key={i._id} className={`card space-y-2 text-sm ${i.needsAdmin && !i.assignedTo ? 'border-red-200 bg-red-50' : ''}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-stone-700">{i.trackingCode} · {speciesLabel(i.species)}</span>
                <div className="flex flex-wrap gap-1.5">
                  <SeverityBadge severity={i.triage?.severity} />
                  <StatusBadge status={i.status} />
                  {i.handover?.requested && (
                    <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-semibold text-purple-800">Vet handover</span>
                  )}
                </div>
              </div>
              <p className="text-xs text-stone-600">
                Responder: {i.assignedTo?.name || (i.needsAdmin ? <span className="font-medium text-red-700">None in range</span> : '—')}
              </p>
              <p className="text-xs text-stone-500">{new Date(i.createdAt).toLocaleString()}</p>
              {['reported', 'dispatched'].includes(i.status) && !i.assignedTo && (
                <button className="btn-secondary w-full !py-2" onClick={() => redispatch(i._id)}>Re-dispatch</button>
              )}
            </div>
          ))}
          {cases.items.length === 0 && (
            <p className="card text-center text-sm text-stone-500">{cases.meta ? 'No cases match these filters.' : 'Loading…'}</p>
          )}
        </div>

        {/* Desktop table */}
        <div className="card hidden overflow-x-auto !p-0 md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-4 py-3">Code</th><th className="px-4 py-3">Animal</th><th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Status</th><th className="px-4 py-3">Responder</th><th className="px-4 py-3">Reported</th><th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {cases.items.map((i) => (
                <tr key={i._id} className={i.needsAdmin && !i.assignedTo ? 'bg-red-50' : ''}>
                  <td className="px-4 py-3 font-mono text-xs">{i.trackingCode}</td>
                  <td className="px-4 py-3">{speciesLabel(i.species)}</td>
                  <td className="px-4 py-3"><SeverityBadge severity={i.triage?.severity} /></td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={i.status} />
                      {i.handover?.requested && (
                        <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-semibold text-purple-800">Vet handover</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">{i.assignedTo?.name || (i.needsAdmin ? <span className="font-medium text-red-700">None in range</span> : '—')}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-stone-500">{new Date(i.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3 text-right">
                    {['reported', 'dispatched'].includes(i.status) && !i.assignedTo && (
                      <button className="btn-secondary !px-3 !py-1.5" onClick={() => redispatch(i._id)}>Re-dispatch</button>
                    )}
                  </td>
                </tr>
              ))}
              {cases.items.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-stone-500">{cases.meta ? 'No cases match these filters.' : 'Loading…'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination meta={cases.meta} onPage={setCasePage} label="cases" />
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Responders</h2>
        <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <input className="input sm:col-span-2" placeholder="Search name, email, organization or license" aria-label="Search responders" value={respFilter.q} onChange={setRF('q')} />
          <select className="input" aria-label="Role" value={respFilter.role} onChange={setRF('role')}>
            <option value="">All roles</option><option value="rescuer">Rescuers</option><option value="vet">Vets</option>
          </select>
          <select className="input" aria-label="Verification" value={respFilter.verified} onChange={setRF('verified')}>
            <option value="">Verified and not</option><option value="true">Verified only</option><option value="false">Unverified only</option>
          </select>
        </div>

        {/* Mobile cards */}
        <div className="space-y-3 md:hidden">
          {resp.items.map((r) => (
            <div key={r._id} className="card space-y-2 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{r.name} <span className="capitalize text-stone-500">· {r.role}</span></p>
                  <p className="text-xs text-stone-500">{r.organization || r.email}</p>
                </div>
                <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-700">
                  {r.stats.rescued} rescued
                </span>
              </div>
              <p className="text-xs text-stone-600">{r.species.map(speciesLabel).join(', ')}</p>
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-xs text-stone-500">
                  {r.verified ? (r.available ? 'Verified · available' : 'Verified · unavailable') : 'Unverified'}
                  {r.lastActiveAt ? ` · active ${new Date(r.lastActiveAt).toLocaleDateString()}` : ''}
                </span>
                <button className="btn-secondary !min-h-[36px] !px-3 !py-1.5 text-xs" onClick={() => verify(r._id, !r.verified)}>
                  {r.verified ? 'Revoke' : 'Approve'}
                </button>
              </div>
            </div>
          ))}
          {resp.items.length === 0 && (
            <p className="card text-center text-sm text-stone-500">{resp.meta ? 'No responders match these filters.' : 'Loading…'}</p>
          )}
        </div>

        {/* Desktop table */}
        <div className="card hidden overflow-x-auto !p-0 md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-4 py-3">Name</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Species</th>
                <th className="px-4 py-3">Rescued</th><th className="px-4 py-3">Status</th><th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {resp.items.map((r) => (
                <tr key={r._id}>
                  <td className="px-4 py-3"><p className="font-medium">{r.name}</p><p className="text-xs text-stone-500">{r.organization || r.email}</p></td>
                  <td className="px-4 py-3 capitalize">{r.role}</td>
                  <td className="px-4 py-3 text-stone-600">{r.species.map(speciesLabel).join(', ')}</td>
                  <td className="px-4 py-3 font-semibold">{r.stats.rescued}</td>
                  <td className="px-4 py-3">
                    <p>{r.verified ? (r.available ? 'Verified · available' : 'Verified · unavailable') : 'Unverified'}</p>
                    {r.lastActiveAt && (
                      <p className="text-xs text-stone-400">Active {new Date(r.lastActiveAt).toLocaleDateString()}</p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button className="btn-secondary !px-3 !py-1.5" onClick={() => verify(r._id, !r.verified)}>
                      {r.verified ? 'Revoke' : 'Approve'}
                    </button>
                  </td>
                </tr>
              ))}
              {resp.items.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-6 text-center text-stone-500">{resp.meta ? 'No responders match these filters.' : 'Loading…'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination meta={resp.meta} onPage={setRespPage} label="responders" />
      </section>

      <section className="card space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">Regional helplines (escalation fallback)</h2>
            <p className="text-xs text-stone-500">
              Only numbers marked <strong>Verified</strong> appear to reporters when no responder is in range.
              Always verify numbers against official state Forest Department directories before enabling.
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary !min-h-[36px] !px-3 !py-1.5 text-xs" onClick={addHelpline}>
              + Add helpline
            </button>
            <button type="button" className="btn-primary !min-h-[36px] !px-3.5 !py-1.5 text-xs" disabled={hlBusy} onClick={saveHelplines}>
              {hlBusy ? 'Saving…' : 'Save helplines'}
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {helplines.map((h, idx) => (
            <div key={idx} className="grid gap-2.5 rounded-xl border border-stone-200 bg-[#FAF9F5] p-3 sm:grid-cols-12 sm:items-end">
              <div className="sm:col-span-2">
                <label className="label text-xs">Region</label>
                <input className="input !min-h-[36px] !py-1.5 text-xs" value={h.region} onChange={(e) => updateHelpline(idx, 'region', e.target.value)} />
              </div>
              <div className="sm:col-span-3">
                <label className="label text-xs">Helpline name</label>
                <input className="input !min-h-[36px] !py-1.5 text-xs" value={h.name} onChange={(e) => updateHelpline(idx, 'name', e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <label className="label text-xs">Number</label>
                <input className="input !min-h-[36px] !py-1.5 font-mono text-xs" value={h.number} onChange={(e) => updateHelpline(idx, 'number', e.target.value)} />
              </div>
              <div className="sm:col-span-3">
                <label className="label text-xs">Official source / note</label>
                <input className="input !min-h-[36px] !py-1.5 text-xs" value={h.verifiedSource || ''} placeholder="e.g. aranya.gov.in" onChange={(e) => updateHelpline(idx, 'verifiedSource', e.target.value)} />
              </div>
              <div className="flex items-center justify-between gap-2 sm:col-span-2">
                <label className="flex items-center gap-1.5 text-xs font-medium text-stone-700">
                  <input type="checkbox" className="h-4 w-4 rounded" checked={Boolean(h.verified)} onChange={(e) => updateHelpline(idx, 'verified', e.target.checked)} />
                  Verified
                </label>
                <button type="button" className="text-xs font-medium text-red-700 hover:underline" onClick={() => removeHelpline(idx)}>
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
