import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';

export default function ErrorPage({ code = '404', title, children, action }) {
  const { user } = useAuth();
  const isResponder = user?.role === 'rescuer' || user?.role === 'vet';
  const home = user?.role === 'admin' ? '/admin' : isResponder ? '/dashboard' : '/';
  const label = user?.role === 'admin' ? 'Go to dispatch' : isResponder ? 'Go to my cases' : 'Report an animal';

  return (
    <div className="mx-auto max-w-md py-12 text-center sm:py-16">
      <p className="text-6xl font-bold text-forest-700" aria-hidden>{code}</p>
      <h1 className="mt-3 text-2xl font-bold">{title}</h1>
      <div className="mt-2 text-stone-600">{children}</div>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {action}
        <Link to={home} className="btn-primary">{label}</Link>
      </div>
    </div>
  );
}

export const NotFound = () => (
  <ErrorPage code="404" title="We couldn't find that page">
    The link may be old or mistyped.
  </ErrorPage>
);

export const Forbidden = () => (
  <ErrorPage code="403" title="You don't have access to this page">
    This area is for a different kind of account. Sign in with the right responder or coordinator account.
  </ErrorPage>
);
