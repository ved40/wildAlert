import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { ErrorNote } from '../components/Badges.jsx';

const today = () => new Date().toISOString().slice(0, 10);
const MODE_LABELS = { in_person: 'In person', phone: 'Phone', online: 'Online' };

function Question({ q, value, onChange }) {
  const id = `q-${q.id}`;
  return (
    <fieldset className="space-y-2">
      <legend className="label !mb-2">
        {q.text} {q.required && <span className="text-red-600" aria-label="required">*</span>}
      </legend>

      {q.type === 'single' && (
        <div className="flex flex-wrap gap-2">
          {q.options.map((o) => (
            <label key={o.id} className={`cursor-pointer rounded-lg border px-3 py-2 text-sm ${value === o.id ? 'border-forest-500 bg-forest-50 font-medium text-forest-800' : 'border-stone-300 bg-white'}`}>
              <input type="radio" className="mr-2" name={id} checked={value === o.id} onChange={() => onChange(o.id)} />
              {o.label}
            </label>
          ))}
        </div>
      )}

      {q.type === 'multi' && (
        <div className="flex flex-wrap gap-2">
          {q.options.map((o) => {
            const on = (value || []).includes(o.id);
            return (
              <label key={o.id} className={`cursor-pointer rounded-lg border px-3 py-2 text-sm ${on ? 'border-forest-500 bg-forest-50 font-medium text-forest-800' : 'border-stone-300 bg-white'}`}>
                <input
                  type="checkbox" className="mr-2" checked={on}
                  onChange={() => onChange(on ? value.filter((x) => x !== o.id) : [...(value || []), o.id])}
                />
                {o.label}
              </label>
            );
          })}
        </div>
      )}

      {q.type === 'number' && (
        <input id={id} type="number" inputMode="numeric" min={q.min} max={q.max} className="input max-w-[10rem]" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      )}
      {q.type === 'text' && (
        <textarea id={id} rows={2} maxLength={q.maxLength} className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      )}
    </fieldset>
  );
}

export default function Survey() {
  const [meta, setMeta] = useState(null);
  const [group, setGroup] = useState('');
  const [answers, setAnswers] = useState({});
  const [consent, setConsent] = useState(false);
  // Collector details persist between responses so volunteers can enter many forms quickly.
  const [area, setArea] = useState('');
  const [collectedBy, setCollectedBy] = useState('');
  const [mode, setMode] = useState('in_person');
  const [surveyDate, setSurveyDate] = useState(today());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedCount, setSavedCount] = useState(0);

  useEffect(() => {
    api.surveyQuestions().then(setMeta).catch((e) => setError(e.message));
  }, []);

  const questions = useMemo(
    () => (meta && group ? meta.questions.filter((q) => q.groups.includes(group)) : []),
    [meta, group]
  );

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!consent) return setError('Please confirm the respondent has agreed to take part.');
    const missing = questions.find((q) => q.required && (answers[q.id] === undefined || answers[q.id] === '' || answers[q.id]?.length === 0));
    if (missing) return setError(`Please answer: ${missing.text}`);

    setBusy(true);
    try {
      await api.submitSurvey({ group, consent, area, mode, collectedBy, surveyDate, answers });
      setSavedCount((n) => n + 1);
      setAnswers({});
      setConsent(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!meta) return <div className="mx-auto max-w-2xl">{error ? <ErrorNote>{error}</ErrorNote> : <p className="text-center text-stone-500">Loading…</p>}</div>;

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-2xl font-bold text-stone-900 sm:text-3xl">Community field survey</h1>
      <p className="mt-2 text-sm text-stone-600">
        A short, anonymous survey about how injured wildlife is handled in our area. We do not ask
        for your name or phone number. Taking part is voluntary and you can stop at any time.
        Answers are used only for our college community project and are reported as totals.
      </p>

      {savedCount > 0 && (
        <p role="status" className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          Response saved — thank you. {savedCount} recorded in this session.
        </p>
      )}

      <form onSubmit={submit} className="mt-5 space-y-6" noValidate>
        <section className="card space-y-4">
          <h2 className="font-semibold">Interview details</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="sd">Date of survey</label>
              <input id="sd" type="date" max={today()} className="input" value={surveyDate} onChange={(e) => setSurveyDate(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="sa">Area / village / ward</label>
              <input id="sa" className="input" maxLength={120} value={area} onChange={(e) => setArea(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="sc">Collected by (team member)</label>
              <input id="sc" className="input" maxLength={80} value={collectedBy} onChange={(e) => setCollectedBy(e.target.value)} />
            </div>
            <div>
              <label className="label" htmlFor="sm">How was it collected?</label>
              <select id="sm" className="input" value={mode} onChange={(e) => setMode(e.target.value)}>
                {meta.modes.map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="grp">The respondent is a…</label>
            <select id="grp" className="input" value={group} onChange={(e) => { setGroup(e.target.value); setAnswers({}); }}>
              <option value="">Select…</option>
              {meta.groups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select>
          </div>
        </section>

        {group && (
          <>
            <section className="card space-y-6">
              {questions.map((q) => (
                <Question key={q.id} q={q} value={answers[q.id]} onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))} />
              ))}
            </section>

            <label className="flex items-start gap-3 rounded-lg border border-stone-200 bg-white p-4 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>
                I have explained the purpose of this survey and the respondent <strong>agrees to take part</strong>.
                No name or phone number is recorded.
              </span>
            </label>

            <ErrorNote>{error}</ErrorNote>
            <button className="btn-primary w-full !py-3" disabled={busy}>{busy ? 'Saving…' : 'Save response'}</button>
          </>
        )}
        {!group && <ErrorNote>{error}</ErrorNote>}
      </form>
    </div>
  );
}
