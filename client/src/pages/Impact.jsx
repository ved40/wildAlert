import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { speciesLabel } from '../constants.js';
import { ErrorNote } from '../components/Badges.jsx';
import { SpeciesIcon } from '../components/Icons.jsx';

function Stat({ label, value, hint }) {
  return (
    <div className="card !p-4">
      <p className="font-mono text-2xl font-semibold tabular-nums text-stone-900 sm:text-3xl">{value ?? '—'}</p>
      <p className="mt-1 text-xs font-medium uppercase tracking-wider text-stone-500">{label}</p>
      {hint && <p className="mt-1 text-xs text-stone-400">{hint}</p>}
    </div>
  );
}

export default function Impact() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.impact().then(setD).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="mx-auto max-w-xl"><ErrorNote>{error}</ErrorNote></div>;
  if (!d) return <p className="text-center text-stone-500">Loading…</p>;

  const maxMonth = Math.max(1, ...d.byMonth.map((m) => m.reports));

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-stone-900 sm:text-3xl">Impact overview</h1>
        <p className="mt-1.5 text-sm text-stone-600">
          Aggregate outcomes from wildlife reports handled through WildAlert. No personal details or
          exact coordinates are exposed.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Reports received" value={d.reports} />
        <Stat label="Animals rescued" value={d.rescued} hint="rescued, treated or transferred" />
        <Stat label="Rescue rate" value={d.rescueRatePercent == null ? '—' : `${d.rescueRatePercent}%`} hint="of closed cases" />
        <Stat label="Avg. minutes to a responder" value={d.avgMinutesToAccept} />
        <Stat label="Avg. minutes to close a case" value={d.avgMinutesToClose} />
        <Stat label="Critical cases" value={d.critical} />
        <Stat
          label="Reporter rating"
          value={d.avgRating == null ? '—' : `${d.avgRating} / 5`}
          hint={d.feedbackCount ? `from ${d.feedbackCount} reporter${d.feedbackCount > 1 ? 's' : ''}` : 'no feedback yet'}
        />
        <Stat label="Verified rescuers" value={d.verifiedRescuers} />
        <Stat label="Verified vets" value={d.verifiedVets} />
      </div>

      {d.byMonth.length > 0 && (
        <section className="card">
          <h2 className="mb-3 font-semibold">Reports per month</h2>
          <ul className="space-y-2">
            {d.byMonth.map((m) => (
              <li key={m.month} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-2 text-xs sm:grid-cols-[5.5rem_1fr_7.5rem] sm:gap-3 sm:text-sm">
                <span className="text-stone-600">{m.month}</span>
                <span className="h-3 overflow-hidden rounded-full bg-stone-100">
                  <span className="block h-full rounded-full bg-forest-500" style={{ width: `${(m.reports / maxMonth) * 100}%` }} />
                </span>
                <span className="text-right tabular-nums text-stone-600">{m.reports} · {m.rescued} saved</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.bySpecies.length > 0 && (
        <section className="card">
          <h2 className="mb-3 font-semibold">By kind of animal</h2>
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

      {d.reports === 0 && <p className="card text-sm text-stone-600">No reports have been recorded yet.</p>}
    </div>
  );
}
