import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorNote } from '../components/Badges.jsx';
import FieldError from '../components/FieldError.jsx';

export default function Login() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [fieldErrors, setFieldErrors] = useState({});
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const fe = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) fe.email = 'Enter a valid email address';
    if (!password) fe.password = 'Enter your password';
    setFieldErrors(fe);
    if (Object.keys(fe).length) return;
    setBusy(true);
    setError('');
    try {
      const { token, user } = await api.login({ email, password });
      signIn(token, user);
      const home = user.role === 'admin' ? '/admin' : user.role === 'reporter' ? '/impact' : '/dashboard';
      const from = location.state?.from;
      navigate(from && from.startsWith('/') ? from : home, { replace: true });
    } catch (err) {
      setFieldErrors(err.fieldErrors || {});
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md py-4">
      <h1 className="font-display text-2xl font-bold text-stone-900 sm:text-3xl">Sign in to WildAlert</h1>
      <p className="mt-1.5 mb-5 text-sm text-stone-600">For animal supporters, licensed rescuers, veterinarians, and coordinators.</p>
      <form onSubmit={submit} noValidate className="card space-y-4">
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" className="input" aria-invalid={Boolean(fieldErrors.email)} value={email} onChange={(e) => setEmail(e.target.value)} />
          <FieldError message={fieldErrors.email} />
        </div>
        <div>
          <label className="label" htmlFor="pw">Password</label>
          <input id="pw" type="password" autoComplete="current-password" className="input" aria-invalid={Boolean(fieldErrors.password)} value={password} onChange={(e) => setPassword(e.target.value)} />
          <FieldError message={fieldErrors.password} />
        </div>
        <ErrorNote>{error}</ErrorNote>
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="text-center text-sm text-stone-600">
          New here? <Link className="font-medium text-forest-700 underline" to="/register">Create an account</Link>
        </p>
      </form>
    </div>
  );
}
