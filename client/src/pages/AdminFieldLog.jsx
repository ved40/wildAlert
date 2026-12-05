import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { ErrorNote } from '../components/Badges.jsx';
import FieldError from '../components/FieldError.jsx';
import Pagination from '../components/Pagination.jsx';

const TYPES = [
  ['visit', 'Field visit'],
  ['survey', 'Survey session'],
  ['interview', 'Interview'],
  ['meeting', 'Meeting'],
  ['pilot', 'Pilot / demo'],
  ['permission', 'Permission / approval'],
  ['other', 'Other'],
];
const typeLabel = (t) => TYPES.find(([id]) => id === t)?.[1] || t;
const today = () => new Date().toISOString().slice(0, 10);
const EMPTY = { date: today(), type: 'visit', place: '', summary: '', members: '', peopleReached: '' };

export default function AdminFieldLog() {
  const [form, setForm] = useState(EMPTY);
  const [photo, setPhoto] = useState(null);
  const [fe, setFe] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [filter, setFilter] = useState({ type: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], meta: null, totals: {} });

  const load = useCallback(async () => {
    try {
      const d = await api.fieldLog({ page, limit: 10, ...filter });
      setData({ items: d.entries, meta: d.pagination, totals: d.totals });
    } catch (e) {
      setError(e.message);
    }
  }, [page, filter]);
  useEffect(() => { load(); }, [load]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setF = (k) => (e) => { setFilter((f) => ({ ...f, [k]: e.target.value })); setPage(1); };

  async function submit(e) {
    e.preventDefault();
    const errs = {};
    if (!form.date) errs.date = 'Choose the date';
    else if (form.date > today()) errs.date = 'The date cannot be in the future';
    if (form.summary.trim().length < 5) errs.summary = 'Say briefly what was done (at least a few words)';
    if (form.peopleReached !== '' && !(Number.isInteger(Number(form.peopleReached)) && Number(form.peopleReached) >= 0))
      errs.peopleReached = 'Enter a whole number, or leave blank';
    if (photo && !['image/jpeg', 'image/png', 'image/webp'].includes(photo.type)) errs.photo = 'Use a JPEG, PNG or WebP photo';
    else if (photo && photo.size > 5 * 1024 * 1024) errs.photo = 'Photo must be under 5 MB';
    setFe(errs);
    if (Object.keys(errs).length) return setError('Please fix the highlighted fields.');

    const fd = new FormData();
    for (const [k, v] of Object.entries(form)) if (v !== '') fd.append(k, v);
    if (photo) fd.append('photo', photo);
    setBusy(true);
    setError('');
    try {
      await api.addFieldLog(fd);
      setForm(EMPTY);
      setPhoto(null);
      setFe({});
      e.target.reset();
      setPage(1);
      await load();
    } catch (err) {
      setFe(err.fieldErrors || {});
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    if (!window.confirm('Delete this log entry?')) return;
    try {
      await api.deleteFieldLog(id);
      if (data.items.length === 1 && page > 1) setPage(page - 1);
      else await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-stone-900 sm:text-3xl">Field log</h1>
        <p className="mt-1 text-sm text-stone-600">
          A dated record of what the team actually did in the field: visits, surveys, interviews, meetings and pilots.
          Only enter things that really happened.
        </p>
      </div>
      <ErrorNote>{error}</ErrorNote>

      <form onSubmit={submit} noValidate className="card grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="fl-date">Date</label>
          <input id="fl-date" type="date" max={today()} className="input" value={form.date} onChange={set('date')} aria-invalid={Boolean(fe.date)} />
          <FieldError message={fe.date} />
        </div>
        <div>
          <label className="label" htmlFor="fl-type">Type</label>
          <select id="fl-type" className="input" value={form.type} onChange={set('type')}>
            {TYPES.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
          </select>
          <FieldError message={fe.type} />
        </div>
        <div>
          <label className="label" htmlFor="fl-place">Place</label>
          <input id="fl-place" maxLength={120} className="input" value={form.place} onChange={set('place')} />
          <FieldError message={fe.place} />
        </div>
        <div>
          <label className="label" htmlFor="fl-people">People reached (optional)</label>
          <input id="fl-people" type="number" min={0} className="input" value={form.peopleReached} onChange={set('peopleReached')} aria-invalid={Boolean(fe.peopleReached)} />
          <FieldError message={fe.peopleReached} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="fl-sum">What was done</label>
          <textarea id="fl-sum" rows={3} maxLength={1000} className="input" value={form.summary} onChange={set('summary')} aria-invalid={Boolean(fe.summary)} />
          <FieldError message={fe.summary} />
        </div>
        <div>
          <label className="label" htmlFor="fl-members">Team members present (comma-separated)</label>
          <input id="fl-members" className="input" value={form.members} onChange={set('members')} />
          <FieldError message={fe.members} />
        </div>
        <div>
          <label className="label" htmlFor="fl-photo">Photo (optional)</label>
          <input id="fl-photo" type="file" accept="image/jpeg,image/png,image/webp" className="block w-full text-sm" onChange={(e) => setPhoto(e.target.files?.[0] || null)} />
          <FieldError message={fe.photo} />
        </div>
        <div className="sm:col-span-2">
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Add to log'}</button>
        </div>
      </form>

      <section>
        <div className="mb-3 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-end">
          <select aria-label="Type" className="input sm:!w-auto" value={filter.type} onChange={setF('type')}>
            <option value="">All types</option>{TYPES.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
          </select>
          <label className="text-xs text-stone-500">From <input type="date" className="input mt-1 sm:mt-0 sm:!w-auto" value={filter.from} onChange={setF('from')} /></label>
          <label className="text-xs text-stone-500">To <input type="date" className="input mt-1 sm:mt-0 sm:!w-auto" value={filter.to} onChange={setF('to')} /></label>
        </div>
        {Object.keys(data.totals).length > 0 && (
          <p className="mb-3 text-sm text-stone-600">
            Totals: {Object.entries(data.totals).map(([t, v]) => `${typeLabel(t)} ${v.entries}`).join(' · ')}
          </p>
        )}
        <div className="card divide-y divide-stone-100 !p-0">
          {data.items.map((en) => (
            <div key={en._id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3 text-sm">
              <div>
                <p className="font-medium">
                  {new Date(en.date).toLocaleDateString()} · {typeLabel(en.type)}{en.place ? ` · ${en.place}` : ''}
                </p>
                <p className="mt-0.5 text-stone-700">{en.summary}</p>
                <p className="text-xs text-stone-500">
                  {en.members?.length ? `Team: ${en.members.join(', ')}` : ''}
                  {en.peopleReached != null ? ` · ${en.peopleReached} people reached` : ''}
                </p>
                {en.photoUrl && <a href={en.photoUrl} target="_blank" rel="noreferrer" className="text-xs underline">View photo</a>}
              </div>
              <button className="btn-secondary !px-3 !py-1.5" onClick={() => remove(en._id)}>Delete</button>
            </div>
          ))}
          {data.items.length === 0 && <p className="px-5 py-6 text-center text-stone-500">{data.meta ? 'No entries yet.' : 'Loading…'}</p>}
        </div>
        <Pagination meta={data.meta} onPage={setPage} label="entries" />
      </section>
    </div>
  );
}
