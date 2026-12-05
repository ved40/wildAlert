import { useCallback, useEffect, useState } from 'react';
import { api, downloadSurveyCsv } from '../api.js';
import { ErrorNote } from '../components/Badges.jsx';
import Pagination from '../components/Pagination.jsx';

const GROUP_LABELS = { public: 'Residents', vet: 'Veterinarians', rescuer: 'Rescuers / NGOs' };

function Bars({ options }) {
  const max = Math.max(1, ...options.map((o) => o.count));
  return (
    <ul className="space-y-2.5 sm:space-y-1.5">
      {options.map((o) => (
        <li key={o.id} className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-[minmax(0,13rem)_1fr_5.5rem] sm:items-center sm:gap-3">
          <div className="flex items-center justify-between gap-2 sm:block">
            <span className="truncate text-stone-700" title={o.label}>{o.label}</span>
            <span className="shrink-0 tabular-nums text-xs text-stone-600 sm:hidden">{o.count} · {o.percent}%</span>
          </div>
          <span className="h-3 overflow-hidden rounded-full bg-stone-100">
            <span className="block h-full rounded-full bg-forest-500" style={{ width: `${(o.count / max) * 100}%` }} />
          </span>
          <span className="hidden text-right tabular-nums text-stone-600 sm:inline">{o.count} · {o.percent}%</span>
        </li>
      ))}
    </ul>
  );
}

function ResponsesTable({ group, onChanged }) {
  const [page, setPage] = useState(1);
  const [d, setD] = useState({ items: [], meta: null });
  const [err, setErr] = useState('');

  useEffect(() => setPage(1), [group]);

  const load = useCallback(async () => {
    try {
      const r = await api.surveyResponses({ page, limit: 10, group });
      setD({ items: r.responses, meta: r.pagination });
      setErr('');
    } catch (e) {
      setErr(e.message);
    }
  }, [page, group]);
  useEffect(() => { load(); }, [load]);

  async function remove(id) {
    if (!window.confirm('Delete this response? Use this only to remove a data-entry mistake.')) return;
    try {
      await api.deleteSurveyResponse(id);
      // Step back a page if we just emptied the last one.
      if (d.items.length === 1 && page > 1) setPage(page - 1);
      else await load();
      onChanged();
    } catch (e) {
      setErr(e.message);
    }
  }

  return (
    <section>
      <h2 className="mb-2 font-semibold">Individual responses</h2>
      <ErrorNote>{err}</ErrorNote>
      {/* Mobile cards */}
      <div className="space-y-2.5 md:hidden">
        {d.items.map((r) => (
          <div key={r._id} className="card flex items-center justify-between gap-3 text-sm">
            <div>
              <p className="font-medium">{GROUP_LABELS[r.group] || r.group} · {new Date(r.surveyDate).toLocaleDateString()}</p>
              <p className="text-xs text-stone-500">{r.area || 'No area'} · {r.collectedBy || 'No collector'} · {r.answered} answers</p>
            </div>
            <button className="btn-secondary !min-h-[36px] !px-3 !py-1.5 text-xs" onClick={() => remove(r._id)}>Delete</button>
          </div>
        ))}
        {d.items.length === 0 && <p className="card text-center text-sm text-stone-500">{d.meta ? 'No responses.' : 'Loading…'}</p>}
      </div>

      {/* Desktop table */}
      <div className="card hidden overflow-x-auto !p-0 md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
            <tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Group</th><th className="px-4 py-3">Area</th><th className="px-4 py-3">Collected by</th><th className="px-4 py-3">Answers</th><th className="px-4 py-3" /></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {d.items.map((r) => (
              <tr key={r._id}>
                <td className="whitespace-nowrap px-4 py-3">{new Date(r.surveyDate).toLocaleDateString()}</td>
                <td className="px-4 py-3">{GROUP_LABELS[r.group] || r.group}</td>
                <td className="px-4 py-3">{r.area || '—'}</td>
                <td className="px-4 py-3">{r.collectedBy || '—'}</td>
                <td className="px-4 py-3">{r.answered}</td>
                <td className="px-4 py-3 text-right"><button className="btn-secondary !px-3 !py-1.5" onClick={() => remove(r._id)}>Delete</button></td>
              </tr>
            ))}
            {d.items.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-stone-500">{d.meta ? 'No responses.' : 'Loading…'}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination meta={d.meta} onPage={setPage} label="responses" />
    </section>
  );
}

export default function AdminSurvey() {
  const [group, setGroup] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await api.surveySummary(group));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [group]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="font-display text-2xl font-bold text-stone-900 sm:text-3xl">Field survey results</h1>
        <div className="flex flex-col gap-2 sm:flex-row">
          <select aria-label="Filter by respondent group" className="input sm:!w-auto" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">All respondents</option>
            {Object.entries(GROUP_LABELS).map(([id, l]) => <option key={id} value={id}>{l}</option>)}
          </select>
          <button className="btn-secondary w-full sm:w-auto" onClick={() => downloadSurveyCsv().catch((e) => setError(e.message))}>Download CSV</button>
        </div>
      </div>
      <ErrorNote>{error}</ErrorNote>

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="card !p-4"><p className="text-3xl font-bold text-forest-700">{data.total}</p><p className="text-xs font-medium uppercase tracking-wide text-stone-500">Responses</p></div>
            {Object.entries(GROUP_LABELS).map(([id, l]) => (
              <div key={id} className="card !p-4"><p className="text-3xl font-bold text-forest-700">{data.byGroup[id]}</p><p className="text-xs font-medium uppercase tracking-wide text-stone-500">{l}</p></div>
            ))}
          </div>

          {data.total === 0 && (
            <p className="card text-sm text-stone-600">
              No responses yet. Share the <strong>/survey</strong> page with your team and enter each filled
              paper form there. Only real responses collected in the field should appear here.
            </p>
          )}

          {Object.keys(data.byArea).length > 0 && (
            <section className="card">
              <h2 className="mb-3 font-semibold">Where responses came from</h2>
              <Bars options={Object.entries(data.byArea).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ id: k, label: k, count: v, percent: Math.round((v / data.total) * 1000) / 10 }))} />
            </section>
          )}

          {data.questions.filter((q) => q.n > 0).map((q) => (
            <section key={q.id} className="card">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">{q.text}</h2>
                <span className="text-xs text-stone-500">n = {q.n}</span>
              </div>
              {q.type === 'number' ? (
                <p className="text-sm text-stone-700">Mean <strong>{q.mean}</strong> · median <strong>{q.median}</strong> · range {q.min}–{q.max} · total <strong>{q.total}</strong></p>
              ) : (
                <Bars options={q.options} />
              )}
            </section>
          ))}

          <ResponsesTable group={group} onChanged={load} />

          {data.quotes.length > 0 && (
            <section className="card">
              <h2 className="mb-3 font-semibold">What people told us</h2>
              <ul className="space-y-3">
                {data.quotes.map((c, i) => (
                  <li key={i} className="border-l-4 border-forest-200 pl-3 text-sm text-stone-800">
                    “{c.text}” <span className="text-stone-500">— {GROUP_LABELS[c.group]}{c.area ? `, ${c.area}` : ''}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
