import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { outcomeLabel, speciesLabel } from '../constants.js';
import { useLang } from '../i18n.jsx';
import { ErrorNote, SeverityBadge, StatusBadge } from '../components/Badges.jsx';
import ErrorPage from '../components/ErrorPage.jsx';
import FieldError from '../components/FieldError.jsx';
import { AlertTriangleIcon, CheckIcon, PhoneIcon, ShieldCheckIcon, SpeciesIcon } from '../components/Icons.jsx';

const FINISHED = ['closed', 'cancelled'];
const STAGES = [
  { key: 'reported', label: 'Reported' },
  { key: 'dispatched', label: 'Alerted' },
  { key: 'accepted', label: 'En route' },
  { key: 'in_treatment', label: 'In care' },
  { key: 'closed', label: 'Closed' },
];

function stageIndex(status) {
  if (status === 'cancelled') return 0;
  const idx = STAGES.findIndex((s) => s.key === status);
  return idx === -1 ? 0 : idx;
}

function DispatchStepper({ status }) {
  if (status === 'cancelled') return null;
  const current = stageIndex(status);
  return (
    <div className="mt-5 border-t border-stone-100 pt-4">
      <div className="grid grid-cols-5 gap-1.5">
        {STAGES.map((stage, i) => {
          const done = i < current || status === 'closed';
          const active = i === current && status !== 'closed';
          return (
            <div key={stage.key} className="space-y-1.5">
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  done ? 'bg-forest-600' : active ? 'bg-amber-500' : 'bg-stone-200'
                }`}
              />
              <p
                className={`text-[11px] font-medium leading-tight sm:text-xs ${
                  done ? 'text-forest-800' : active ? 'font-semibold text-stone-900' : 'text-stone-400'
                }`}
              >
                {stage.label}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CodeLookup() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [codeErr, setCodeErr] = useState('');
  let recent = [];
  try {
    recent = JSON.parse(localStorage.getItem('wildalert_reports') || '[]');
  } catch {
    /* ignore */
  }

  return (
    <div className="mx-auto max-w-md py-4">
      <h1 className="font-display text-2xl font-bold text-stone-900 sm:text-3xl">Track a report</h1>
      <p className="mt-2 text-sm text-stone-600">
        Enter the 10-character tracking code shown when your wildlife report was submitted.
      </p>
      <form
        className="card mt-5 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const c = code.trim().toUpperCase();
          if (!/^[0-9A-F]{10}$/.test(c)) return setCodeErr('A tracking code is 10 letters and numbers, like A1B2C3D4E5');
          setCodeErr('');
          navigate(`/track/${c}`);
        }}
      >
        <div>
          <label className="label" htmlFor="code">Tracking code</label>
          <input
            id="code"
            className="input font-mono uppercase tracking-widest"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="A1B2C3D4E5"
            maxLength={10}
            aria-invalid={Boolean(codeErr)}
          />
          <FieldError message={codeErr} />
        </div>
        <button className="btn-primary w-full">Look up status</button>
      </form>
      {recent.length > 0 && (
        <div className="mt-6">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-stone-500">
            Recent on this device
          </p>
          <div className="flex flex-wrap gap-2">
            {recent.map((c) => (
              <button
                key={c}
                className="btn-secondary !min-h-[36px] !px-3 !py-1 font-mono text-xs"
                onClick={() => navigate(`/track/${c}`)}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Feedback({ code, data, onSaved }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (data.feedback?.rating) {
    return (
      <div className="card flex items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-forest-50 text-forest-700">
          <CheckIcon className="h-4 w-4" />
        </span>
        <div>
          <h2 className="font-semibold text-stone-900">Feedback recorded</h2>
          <p className="text-sm text-stone-600">You rated this rescue {data.feedback.rating} out of 5.</p>
        </div>
      </div>
    );
  }
  if (!data.canGiveFeedback) return null;

  async function submit(e) {
    e.preventDefault();
    if (!rating) return setErr('Choose a rating from 1 to 5');
    if (comment.length > 500) return setErr('Please keep your comment under 500 characters');
    setBusy(true);
    setErr('');
    try {
      await api.sendFeedback(code, { rating, comment: comment.trim() || undefined });
      onSaved();
    } catch (e2) {
      setErr(e2.code === 'ALREADY_SUBMITTED' ? 'Feedback was already submitted for this report.' : e2.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="card space-y-3">
      <h2 className="font-semibold text-stone-900">How did the rescue go?</h2>
      <div role="radiogroup" aria-label="Rating" className="flex gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} out of 5`}
            onClick={() => setRating(n)}
            className={`flex h-10 w-10 items-center justify-center rounded-lg border text-xl leading-none transition ${
              n <= rating
                ? 'border-amber-300 bg-amber-50 text-amber-500'
                : 'border-stone-200 bg-white text-stone-300 hover:border-stone-300'
            }`}
          >
            ★
          </button>
        ))}
      </div>
      <div>
        <label className="label" htmlFor="fb">Comment (optional)</label>
        <textarea id="fb" rows={3} maxLength={500} className="input" value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>
      <ErrorNote>{err}</ErrorNote>
      <button className="btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send feedback'}</button>
    </form>
  );
}

function Report({ code }) {
  const { t } = useLang();
  const location = useLocation();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notFoundCode, setNotFoundCode] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [helplines, setHelplines] = useState([]);

  useEffect(() => {
    let timer;
    let cancelled = false;

    async function load() {
      try {
        const d = await api.track(code);
        if (cancelled) return;
        setData(d);
        setError('');
        if (!FINISHED.includes(d.status)) timer = setTimeout(load, 10_000);
      } catch (e) {
        if (cancelled) return;
        setError(e.message);
        setNotFoundCode(e.status === 404);
        if (e.status !== 404) timer = setTimeout(load, 15_000);
      }
    }
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [code, reloadKey]);

  useEffect(() => {
    if (!data?.needsAdmin || data.assignedTo) return;
    const coords = data.approxLocation;
    const lat = Array.isArray(coords) ? coords[1] : undefined;
    const lng = Array.isArray(coords) ? coords[0] : undefined;
    api
      .helplines(lat, lng)
      .then((res) => setHelplines(res.helplines || []))
      .catch(() => setHelplines([]));
  }, [data?.needsAdmin, data?.assignedTo, data?.approxLocation]);

  if (error && !data) {
    if (notFoundCode) {
      return (
        <ErrorPage code="404" title="No report with that code">
          Check the code for typos. It is 10 letters and numbers, shown when you submitted the report.
        </ErrorPage>
      );
    }
    return <div className="mx-auto max-w-xl"><ErrorNote>{error}</ErrorNote></div>;
  }
  if (!data) return <p className="text-center text-sm text-stone-500">Loading dispatch status…</p>;

  const justReported = location.state?.justReported;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {justReported && (
        <div className="flex items-start gap-3 rounded-2xl border border-forest-200 bg-forest-50 p-4 text-forest-950">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-forest-700 text-white">
            <CheckIcon className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="font-semibold">Rescue alert sent</p>
            <p className="mt-1 text-sm text-forest-900">
              {location.state?.alerted > 0
                ? `${location.state.alerted} nearby responder${location.state.alerted > 1 ? 's have' : ' has'} been notified.`
                : 'Searching for available responders and expanding the radius automatically.'}{' '}
              Save code: <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono font-semibold">{data.trackingCode}</span>
            </p>
          </div>
        </div>
      )}

      <div className="card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-xs text-stone-500">CASE #{data.trackingCode}</p>
            <h1 className="mt-1 flex flex-wrap items-center gap-2 font-display text-2xl font-bold text-stone-900">
              <SpeciesIcon species={data.species} className="h-6 w-6 text-forest-700" />
              <span>{speciesLabel(data.species)}</span>
              {data.triage?.suspectedSpecies && (
                <span className="font-sans text-base font-normal text-stone-500">
                  · {data.triage.suspectedSpecies}
                </span>
              )}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <SeverityBadge severity={data.triage?.severity} />
            <StatusBadge status={data.status} />
          </div>
        </div>

        <DispatchStepper status={data.status} />

        {data.assignedTo ? (
          <p className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-sm text-indigo-950">
            <strong>{data.assignedTo.name}</strong>
            {data.assignedTo.organization ? ` (${data.assignedTo.organization})` : ''} —{' '}
            {data.assignedTo.role === 'vet' ? 'veterinarian' : 'licensed rescuer'} — has accepted this case.
          </p>
        ) : data.needsAdmin ? (
          <div className="mt-4 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <p>
              No nearby responder has accepted yet. Coordinators have been alerted to assist dispatch.
            </p>
            {helplines.length > 0 && (
              <div className="border-t border-amber-200/80 pt-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-900">
                  {t('helpline_title')}
                </p>
                <p className="mt-0.5 text-xs text-amber-900/90">{t('helpline_sub')}</p>
                <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
                  {helplines.map((h) => (
                    <a
                      key={`${h.region}-${h.number}`}
                      href={`tel:${h.number}`}
                      className="flex flex-col justify-between rounded-lg border border-amber-200 bg-white px-3 py-2 text-left transition hover:border-amber-400"
                    >
                      <span className="text-xs font-semibold text-stone-900">{h.name}</span>
                      <span className="mt-1 inline-flex items-center gap-1 font-mono text-sm font-bold text-forest-800">
                        <PhoneIcon className="h-3.5 w-3.5" />
                        {h.number}
                      </span>
                      {h.note && <span className="mt-0.5 text-[11px] text-stone-500">{h.note}</span>}
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}

        {data.status === 'closed' && data.outcome && (
          <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-950">
            Outcome: <strong>{outcomeLabel(data.outcome)}</strong>. Thank you for reporting.
          </p>
        )}

        {data.photoUrl && (
          <img
            src={data.photoUrl}
            alt="Reported animal"
            className="mt-4 max-h-64 rounded-xl border border-stone-200 object-cover"
          />
        )}
        {data.description && <p className="mt-4 text-sm leading-relaxed text-stone-700 sm:text-base">{data.description}</p>}
      </div>

      {data.status === 'closed' && <Feedback code={code} data={data} onSaved={() => setReloadKey((k) => k + 1)} />}

      {data.triage && !FINISHED.includes(data.status) && (
        <div className="card space-y-3">
          <div className="flex items-center gap-2 text-forest-800">
            <ShieldCheckIcon className="h-4 w-4" />
            <h2 className="font-semibold text-stone-900">While you wait</h2>
          </div>
          {data.triage.dangerNote && (
            <p className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-900">
              <AlertTriangleIcon className="mt-0.5 h-4 w-4 text-red-600" />
              <span>{data.triage.dangerNote}</span>
            </p>
          )}
          {data.triage.summary && <p className="text-sm text-stone-600">{data.triage.summary}</p>}
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-stone-800">
            {data.triage.advice?.map((a, i) => <li key={i}>{a}</li>)}
          </ul>
          <p className="text-xs text-stone-500">
            {data.triage.source === 'rules'
              ? 'Automated guidance from your description.'
              : 'Automated visual and text triage.'}{' '}
            A responder will confirm in person.
          </p>
        </div>
      )}

      <div className="card">
        <h2 className="mb-3 font-semibold text-stone-900">Case timeline</h2>
        <ol className="space-y-3.5 border-l-2 border-stone-200 pl-4">
          {[...data.timeline].reverse().map((t, i) => (
            <li key={i} className="relative">
              <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-forest-600 ring-1 ring-forest-200" />
              <p className="text-sm text-stone-800">{t.note}</p>
              <p className="font-mono text-xs text-stone-400">{new Date(t.at).toLocaleString()}</p>
            </li>
          ))}
        </ol>
        {!FINISHED.includes(data.status) && (
          <p className="mt-4 text-xs text-stone-400">Live updates every 10 seconds.</p>
        )}
      </div>
    </div>
  );
}

export default function Track() {
  const { code } = useParams();
  return code ? <Report code={code} /> : <CodeLookup />;
}
