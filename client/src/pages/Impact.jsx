import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { outcomeLabel, speciesLabel } from '../constants.js';
import { ErrorNote, SeverityBadge, StatusBadge } from '../components/Badges.jsx';
import { ShieldCheckIcon, SpeciesIcon } from '../components/Icons.jsx';

function Stat({ label, value, hint }) {
  return (
    <div className="card !p-4">
      <p className="font-mono text-2xl font-semibold tabular-nums text-stone-900 sm:text-3xl">{value ?? '—'}</p>
      <p className="mt-1 text-xs font-medium uppercase tracking-wider text-stone-500">{label}</p>
      {hint && <p className="mt-1 text-xs text-stone-400">{hint}</p>}
    </div>
  );
}

function LoggedOutImpact() {
  return (
    <div className="mx-auto max-w-xl py-6">
      <div className="card space-y-4 text-center sm:p-8">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-forest-50 text-forest-700 ring-1 ring-inset ring-forest-200">
          <ShieldCheckIcon className="h-6 w-6" />
        </span>
        <div>
          <h1 className="font-display text-2xl font-bold text-stone-900 sm:text-3xl">
            Sign in to view your impact
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-stone-600">
            Create an account or sign in to see the animals you personally reported or rescued,
            track outcomes over time, and keep a record of every save.
          </p>
        </div>
        <div className="flex flex-col justify-center gap-2.5 pt-2 sm:flex-row">
          <Link to="/login" state={{ from: '/impact' }} className="btn-primary">
            Sign in
          </Link>
          <Link to="/register?role=reporter" state={{ from: '/impact' }} className="btn-secondary">
            Create free account
          </Link>
        </div>
        <p className="border-t border-stone-100 pt-4 text-xs text-stone-500">
          Found an injured animal right now? You can{' '}
          <Link to="/" className="font-medium text-forest-800 underline underline-offset-2">
            report without an account
          </Link>{' '}
          anytime.
        </p>
      </div>
    </div>
  );
}

export default function Impact() {
  const { user, loading: authLoading } = useAuth();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (authLoading || !user) {
      setD(null);
      return;
    }
    api.myImpact().then(setD).catch((e) => setError(e.message));
  }, [user, authLoading]);

  if (authLoading) return <p className="text-center text-sm text-stone-500">Loading…</p>;
  if (!user) return <LoggedOutImpact />;
  if (error) return <div className="mx-auto max-w-xl"><ErrorNote>{error}</ErrorNote></div>;
  if (!d) return <p className="text-center text-sm text-stone-500">Loading your impact…</p>;

  const maxMonth = Math.max(1, ...(d.byMonth || []).map((m) => m.reports));
  const isReporter = d.scope === 'reporter';
  const isResponder = d.scope === 'responder';

  const heading = isReporter
    ? 'Your reporting impact'
    : isResponder
      ? 'Your rescue impact'
      : 'Platform impact overview';
  const subtitle = isReporter
    ? `Reports submitted while signed in as ${user.name}.`
    : isResponder
      ? `Cases attended and rescued by ${user.name}.`
      : 'Aggregate outcomes across all wildlife reports handled through WildAlert.';

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-stone-900 sm:text-3xl">{heading}</h1>
          <p className="mt-1.5 text-sm text-stone-600">{subtitle}</p>
        </div>
        {isReporter && (
          <Link to="/" className="btn-primary">
            Report an animal
          </Link>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={isReporter ? 'Reports submitted' : isResponder ? 'Cases handled' : 'Reports received'} value={d.reports} />
        <Stat label="Animals rescued" value={d.rescued} hint="rescued, treated or transferred" />
        <Stat label="Rescue rate" value={d.rescueRatePercent == null ? '—' : `${d.rescueRatePercent}%`} hint="of closed cases" />
        <Stat label="Avg. minutes to responder" value={d.avgMinutesToAccept} />
        <Stat label="Avg. minutes to close" value={d.avgMinutesToClose} />
        <Stat label="Critical cases" value={d.critical} />
        {!isReporter && (
          <Stat
            label="Reporter rating"
            value={d.avgRating == null ? '—' : `${d.avgRating} / 5`}
            hint={d.feedbackCount ? `from ${d.feedbackCount} reporter${d.feedbackCount > 1 ? 's' : ''}` : 'no feedback yet'}
          />
        )}
        {d.scope === 'admin' && (
          <>
            <Stat label="Verified rescuers" value={d.verifiedRescuers} />
            <Stat label="Verified vets" value={d.verifiedVets} />
          </>
        )}
      </div>

      {d.byMonth?.length > 0 && (
        <section className="card">
          <h2 className="mb-3 font-semibold text-stone-900">Activity per month</h2>
          <ul className="space-y-2">
            {d.byMonth.map((m) => (
              <li key={m.month} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-2 text-xs sm:grid-cols-[5.5rem_1fr_7.5rem] sm:gap-3 sm:text-sm">
                <span className="font-mono text-stone-600">{m.month}</span>
                <span className="h-3 overflow-hidden rounded-full bg-stone-100">
                  <span className="block h-full rounded-full bg-forest-600" style={{ width: `${(m.reports / maxMonth) * 100}%` }} />
                </span>
                <span className="text-right font-mono tabular-nums text-stone-600">{m.reports} · {m.rescued} saved</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.bySpecies?.length > 0 && (
        <section className="card">
          <h2 className="mb-3 font-semibold text-stone-900">By kind of animal</h2>
          <div className="flex flex-wrap gap-2">
            {d.bySpecies.map((s) => (
              <span key={s.species} className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-[#FAF9F5] px-3 py-1.5 text-sm">
                <SpeciesIcon species={s.species} className="h-3.5 w-3.5 text-forest-700" />
                <span>{speciesLabel(s.species)}</span>
                <strong className="font-mono">{s.count}</strong>
              </span>
            ))}
          </div>
        </section>
      )}

      {isReporter && d.recentReports?.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold text-stone-900">Your submitted reports</h2>
          <div className="card divide-y divide-stone-100 !p-0">
            {d.recentReports.map((r) => (
              <Link
                key={r.trackingCode}
                to={`/track/${r.trackingCode}`}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm transition hover:bg-stone-50 sm:px-5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <SpeciesIcon species={r.species} className="h-4 w-4 text-forest-700" />
                  <span className="font-medium text-stone-900">
                    {speciesLabel(r.species)}
                    {r.triage?.suspectedSpecies ? ` · ${r.triage.suspectedSpecies}` : ''}
                  </span>
                  <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] text-stone-600">
                    {r.trackingCode}
                  </span>
                  <span className="text-xs text-stone-400">
                    {new Date(r.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <SeverityBadge severity={r.triage?.severity} />
                  {r.outcome ? (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-inset ring-emerald-200">
                      {outcomeLabel(r.outcome)}
                    </span>
                  ) : (
                    <StatusBadge status={r.status} />
                  )}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {d.reports === 0 && (
        <div className="card text-sm text-stone-600">
          {isReporter
            ? 'You have not submitted any reports while signed in yet. Every report you send while signed in will appear here.'
            : isResponder
              ? 'You have not accepted or closed any cases yet.'
              : 'No reports have been recorded yet.'}
        </div>
      )}
    </div>
  );
}
