import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { BrandMark, CloseIcon, DownloadIcon, MenuIcon } from './Icons.jsx';

const navLink = ({ isActive }) =>
  `block rounded-lg px-3 py-2 text-sm font-medium transition md:inline-flex md:items-center md:py-1.5 ${
    isActive
      ? 'bg-forest-50 text-forest-800 ring-1 ring-inset ring-forest-200/80'
      : 'text-stone-600 hover:bg-stone-100/80 hover:text-stone-900'
  }`;

export default function Layout() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  async function triggerInstall() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice.catch(() => ({ outcome: 'dismissed' }));
    if (choice?.outcome === 'accepted') setInstallPrompt(null);
  }

  const isResponder = user?.role === 'rescuer' || user?.role === 'vet';
  const isAdmin = user?.role === 'admin';
  const homePath = isAdmin ? '/admin' : isResponder ? '/dashboard' : '/';
  const roleLabel = isAdmin ? 'Coordinator' : user?.role === 'vet' ? 'Vet' : 'Rescuer';

  function renderLinks() {
    if (isResponder) {
      return (
        <>
          <NavLink to="/dashboard" className={navLink}>My cases</NavLink>
          <NavLink to="/impact" className={navLink}>Impact</NavLink>
        </>
      );
    }
    if (isAdmin) {
      return (
        <>
          <NavLink to="/admin" end className={navLink}>Dispatch</NavLink>
          <NavLink to="/admin/survey" className={navLink}>Survey results</NavLink>
          <NavLink to="/admin/field-log" className={navLink}>Field log</NavLink>
          <NavLink to="/impact" className={navLink}>Impact</NavLink>
        </>
      );
    }
    return (
      <>
        <NavLink to="/" end className={navLink}>Report</NavLink>
        <NavLink to="/track" className={navLink}>Track report</NavLink>
        <NavLink to="/impact" className={navLink}>Impact</NavLink>
        <NavLink to="/survey" className={navLink}>Field survey</NavLink>
      </>
    );
  }

  function handleSignOut() {
    setMenuOpen(false);
    signOut();
    navigate(isResponder || isAdmin ? '/login' : '/');
  }

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip">
      <header className="sticky top-0 z-[1100] border-b border-[#E5E0D5] bg-[#FAF9F5]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to={homePath} className="flex items-center gap-2.5">
            <BrandMark className="h-8 w-8" />
            <span className="font-display text-lg font-bold tracking-tight text-stone-900">
              WildAlert
            </span>
            {user && (
              <span className="rounded-md bg-forest-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-forest-800 ring-1 ring-inset ring-forest-200">
                {roleLabel}
              </span>
            )}
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
            {renderLinks()}
            {installPrompt && (
              <button
                type="button"
                onClick={triggerInstall}
                className="btn-secondary ml-1 !min-h-[34px] !px-2.5 !py-1 text-xs"
                title="Install WildAlert app"
              >
                <DownloadIcon className="h-3.5 w-3.5 text-forest-700" />
                Install app
              </button>
            )}
            {user ? (
              <div className="ml-2 flex items-center gap-2.5 border-l border-stone-200 pl-3">
                <span className="max-w-[10rem] truncate text-xs font-medium text-stone-500" title={user.name}>
                  {user.name}
                </span>
                <button className="btn-secondary !min-h-[34px] !px-3 !py-1 text-xs" onClick={handleSignOut}>
                  Sign out
                </button>
              </div>
            ) : (
              <div className="ml-2 flex items-center gap-1.5 border-l border-stone-200 pl-3">
                <NavLink to="/login" className={navLink}>Responder login</NavLink>
                <Link to="/register" className="btn-primary !min-h-[36px] !px-3.5 !py-1.5 text-xs">
                  Join network
                </Link>
              </div>
            )}
          </nav>

          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 md:hidden"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <CloseIcon className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}
          </button>
        </div>

        {menuOpen && (
          <nav
            id="mobile-nav"
            aria-label="Mobile navigation"
            className="border-t border-[#E5E0D5] bg-white px-4 pb-4 pt-3 md:hidden"
          >
            <div className="flex flex-col gap-1">
              {renderLinks()}
              {installPrompt && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    triggerInstall();
                  }}
                  className="btn-secondary mt-1 w-full !justify-start text-xs"
                >
                  <DownloadIcon className="h-4 w-4 text-forest-700" />
                  Install WildAlert app
                </button>
              )}
              {user ? (
                <div className="mt-2 flex items-center justify-between border-t border-stone-100 pt-3">
                  <span className="truncate text-sm font-medium text-stone-700">{user.name}</span>
                  <button className="btn-secondary !min-h-[36px] !px-3 !py-1.5 text-xs" onClick={handleSignOut}>
                    Sign out
                  </button>
                </div>
              ) : (
                <div className="mt-2 grid grid-cols-1 gap-2 border-t border-stone-100 pt-3">
                  <NavLink to="/login" className={navLink}>Responder login</NavLink>
                  <Link to="/register" className="btn-primary w-full">Join responder network</Link>
                </div>
              )}
            </div>
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-9">
        <Outlet />
      </main>

      <footer className="border-t border-[#E5E0D5] bg-white/80 px-4 py-5 text-center text-xs text-stone-500">
        <div className="mx-auto max-w-4xl">
          WildAlert connects citizens with verified wildlife rescuers and veterinarians. For
          life-threatening human emergencies, call local emergency services first.{' '}
          <Link to="/privacy" className="font-medium text-stone-700 underline underline-offset-2">
            Privacy & ethics
          </Link>
        </div>
      </footer>
    </div>
  );
}
