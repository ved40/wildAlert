import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api, getBrowserLocation } from '../api.js';
import { useAuth } from '../auth.jsx';
import { SPECIES } from '../constants.js';
import { ErrorNote } from '../components/Badges.jsx';
import FieldError from '../components/FieldError.jsx';
import { CheckIcon, CrosshairIcon, SpeciesIcon } from '../components/Icons.jsx';

const ACCOUNT_TYPES = [
  ['reporter', 'Animal supporter', 'Report injured wildlife & track your personal impact'],
  ['rescuer', 'Licensed rescuer / NGO', 'Receive nearby dispatch alerts and respond to cases'],
  ['vet', 'Veterinarian', 'Receive emergency wildlife treatment alerts'],
];

export default function Register() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const initialRole = ['reporter', 'rescuer', 'vet'].includes(params.get('role'))
    ? params.get('role')
    : 'reporter';

  const [form, setForm] = useState({
    role: initialRole,
    name: '',
    email: '',
    password: '',
    phone: '',
    organization: '',
    licenseNumber: '',
    serviceRadiusKm: 25,
    species: [],
  });
  const [coords, setCoords] = useState(null);
  const [error, setError] = useState('');
  const [fe, setFe] = useState({});
  const [busy, setBusy] = useState(false);

  const isReporter = form.role === 'reporter';

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const toggleSpecies = (id) =>
    setForm((f) => ({
      ...f,
      species: f.species.includes(id) ? f.species.filter((s) => s !== id) : [...f.species, id],
    }));

  async function locate() {
    setError('');
    try {
      setCoords(await getBrowserLocation());
    } catch (e) {
      setError(e.message);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    const errs = {};
    if (form.name.trim().length < 2) errs.name = 'Enter your full name';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = 'Enter a valid email address';
    if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) {
      errs.password = 'At least 8 characters, with a letter and a number';
    }

    const digits = form.phone.replace(/\D/g, '');
    if (!isReporter) {
      if (digits.length < 7 || digits.length > 15) errs.phone = 'Enter a phone number with 7 to 15 digits';
      if (form.licenseNumber.trim().length < 3) errs.licenseNumber = 'Enter your registration number';
      const rad = Number(form.serviceRadiusKm);
      if (!Number.isFinite(rad) || rad < 1 || rad > 500) errs.serviceRadiusKm = 'Enter a distance from 1 to 500 km';
      if (!form.species.length) errs.species = 'Select at least one species you can handle';
    } else if (form.phone.trim() && (digits.length < 7 || digits.length > 15)) {
      errs.phone = 'Enter a phone number with 7 to 15 digits';
    }

    setFe(errs);
    if (Object.keys(errs).length) return setError('Please fix the highlighted fields.');

    setBusy(true);
    try {
      const payload = isReporter
        ? {
            role: 'reporter',
            name: form.name,
            email: form.email,
            password: form.password,
            ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
          }
        : { ...form, ...(coords || {}) };
      const { token, user } = await api.register(payload);
      signIn(token, user);
      const from = location.state?.from;
      navigate(from && from.startsWith('/') ? from : isReporter ? '/impact' : '/dashboard', { replace: true });
    } catch (err) {
      setFe(err.fieldErrors || {});
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-2xl font-bold text-stone-900 sm:text-3xl">Create an account</h1>
      <p className="mt-1.5 mb-5 text-sm text-stone-600">
        {isReporter
          ? 'Track the wildlife reports you submit and see how many animals you helped save. You can still report emergencies without an account.'
          : 'Licensed rescuers and veterinarians receive alerts for animals nearby. An administrator verifies your license before you are dispatched.'}
      </p>

      <form onSubmit={submit} noValidate className="card space-y-5">
        <fieldset>
          <legend className="label">Account type</legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {ACCOUNT_TYPES.map(([id, label, desc]) => {
              const active = form.role === id;
              return (
                <label
                  key={id}
                  className={`cursor-pointer rounded-xl border p-3 transition ${
                    active
                      ? 'border-forest-600 bg-forest-50 text-forest-950 ring-2 ring-forest-600/20'
                      : 'border-stone-200 bg-white hover:border-stone-300'
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <input
                      type="radio"
                      name="role"
                      checked={active}
                      onChange={() => {
                        setForm((f) => ({ ...f, role: id }));
                        setFe({});
                        setError('');
                      }}
                    />
                    <span>{label}</span>
                  </div>
                  <p className="mt-1 text-xs text-stone-500">{desc}</p>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="name">Full name</label>
            <input id="name" className="input" value={form.name} onChange={set('name')} aria-invalid={Boolean(fe.name)} />
            <FieldError message={fe.name} />
          </div>
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" type="email" required autoComplete="email" className="input" value={form.email} onChange={set('email')} aria-invalid={Boolean(fe.email)} />
            <FieldError message={fe.email} />
          </div>
          <div>
            <label className="label" htmlFor="phone">
              {isReporter ? 'Phone (optional)' : 'Phone (shared after accepting a case)'}
            </label>
            <input id="phone" type="tel" className="input" value={form.phone} onChange={set('phone')} aria-invalid={Boolean(fe.phone)} />
            <FieldError message={fe.phone} />
          </div>
          <div>
            <label className="label" htmlFor="pw">Password (8+ characters, letter and number)</label>
            <input id="pw" type="password" autoComplete="new-password" className="input" value={form.password} onChange={set('password')} aria-invalid={Boolean(fe.password)} />
            <FieldError message={fe.password} />
          </div>

          {!isReporter && (
            <>
              <div>
                <label className="label" htmlFor="org">Organization / clinic</label>
                <input id="org" className="input" value={form.organization} onChange={set('organization')} />
              </div>
              <div>
                <label className="label" htmlFor="lic">
                  {form.role === 'vet' ? 'Vet council registration no.' : 'Rescue license / registration no.'}
                </label>
                <input id="lic" className="input" value={form.licenseNumber} onChange={set('licenseNumber')} aria-invalid={Boolean(fe.licenseNumber)} />
                <FieldError message={fe.licenseNumber} />
              </div>
            </>
          )}
        </div>

        {!isReporter && (
          <>
            <fieldset>
              <legend className="label">Animals you can handle</legend>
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

            <div className="grid items-end gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="rad">How far will you travel? (km)</label>
                <input id="rad" type="number" min={1} max={500} className="input" value={form.serviceRadiusKm} onChange={set('serviceRadiusKm')} aria-invalid={Boolean(fe.serviceRadiusKm)} />
                <FieldError message={fe.serviceRadiusKm} />
              </div>
              <div>
                <button type="button" className="btn-secondary w-full" onClick={locate}>
                  {coords ? <CheckIcon className="h-4 w-4 text-forest-700" /> : <CrosshairIcon className="h-4 w-4 text-forest-700" />}
                  {coords ? 'Base location saved' : 'Set my base location'}
                </button>
              </div>
            </div>
            <p className="-mt-2 text-xs text-stone-500">
              You can set or update your location later from your dashboard — you will not be dispatched without one.
            </p>
          </>
        )}

        <ErrorNote>{error}</ErrorNote>
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
        <p className="text-center text-sm text-stone-600">
          Already have an account? <Link className="font-medium text-forest-700 underline" to="/login">Sign in</Link>
        </p>
      </form>
    </div>
  );
}
