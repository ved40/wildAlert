import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { LANGUAGES, useLang } from '../i18n.jsx';
import { flushQueuedReports, listQueuedReports } from '../utils/offlineQueue.js';
import { BrandMark, CheckIcon, CloseIcon, DownloadIcon, MenuIcon, WifiOffIcon } from './Icons.jsx';

const navLink = ({ isActive }) =>
  `block rounded-lg px-3 py-2 text-sm font-medium transition md:inline-flex md:items-center md:py-1.5 ${
    isActive
      ? 'bg-forest-50 text-forest-800 ring-1 ring-inset ring-forest-200/80'
      : 'text-stone-600 hover:bg-stone-100/80 hover:text-stone-900'
  }`;

export default function Layout() {
  const { user, signOut } = useAuth();
  const { lang, setLang, t } = useLang();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);

  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [queuedCount, setQueuedCount] = useState(0);
  const [syncNotice, setSyncNotice] = useState(null);
  const [syncing, setSyncing] = useState(false);

  const refreshQueue = useCallback(async () => {
    const items = await listQueuedReports();
    setQueuedCount(items.length);
  }, []);

  const syncNow = useCallback(async () => {
    setSyncing(true);
    try {
      const { sent, remaining } = await flushQueuedReports();
      setQueuedCount(remaining);
      if (sent.length > 0) {
        setSyncNotice({
          count: sent.length,
          codes: sent.map((s) => s.trackingCode),
        });
      }
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    refreshQueue();
    if (navigator.onLine) syncNow();

    const onOnline = () => {
      setOnline(true);
      syncNow();
    };
    const onOffline = () => setOnline(false);
    const onQueueChanged = () => refreshQueue();

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('wildalert-queue-changed', onQueueChanged);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('wildalert-queue-changed', onQueueChanged);
    };
  }, [refreshQueue, syncNow]);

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
  const isReporter = user?.role === 'reporter';
  const homePath = isAdmin ? '/admin' : isResponder ? '/dashboard' : '/';
  const roleLabel = isAdmin ? 'Coordinator' : user?.role === 'vet' ? 'Vet' : isResponder ? 'Rescuer' : 'Supporter';

  function renderLinks() {
    if (isResponder) {
      return (
        <>
          <NavLink to="/dashboard" className={navLink}>{t('nav_my_cases')}</NavLink>
          <NavLink to="/impact" className={navLink}>{t('nav_my_impact')}</NavLink>
        </>
      );
    }
    if (isAdmin) {
      return (
        <>
          <NavLink to="/admin" end className={navLink}>Dispatch</NavLink>
          <NavLink to="/admin/survey" className={navLink}>Survey results</NavLink>
          <NavLink to="/admin/field-log" className={navLink}>Field log</NavLink>
          <NavLink to="/impact" className={navLink}>{t('nav_impact')}</NavLink>
        </>
      );
    }
    return (
      <>
        <NavLink to="/" end className={navLink}>{t('nav_report')}</NavLink>
        <NavLink to="/track" className={navLink}>{t('nav_track')}</NavLink>
        <NavLink to="/impact" className={navLink}>{isReporter ? t('nav_my_impact') : t('nav_impact')}</NavLink>
        <NavLink to="/survey" className={navLink}>{t('nav_survey')}</NavLink>
      </>
    );
  }

  function handleSignOut() {
    setMenuOpen(false);
    signOut();
    navigate(isResponder || isAdmin ? '/login' : '/');
  }

  const langSwitcher = (
    <div className="inline-flex rounded-lg border border-stone-200 bg-white p-0.5" role="group" aria-label="Language">
      {LANGUAGES.map((l) => (
        <button
          key={l.code}
          type="button"
          onClick={() => setLang(l.code)}
          className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
            lang === l.code ? 'bg-forest-700 text-white' : 'text-stone-600 hover:bg-stone-100'
          }`}
          title={l.name}
        >
          {l.label}
        </button>
      ))}
    </div>
  );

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
            <div className="ml-1">{langSwitcher}</div>
            {installPrompt && (
              <button
                type="button"
                onClick={triggerInstall}
                className="btn-secondary ml-1 !min-h-[34px] !px-2.5 !py-1 text-xs"
                title="Install WildAlert app"
              >
                <DownloadIcon className="h-3.5 w-3.5 text-forest-700" />
                Install
              </button>
            )}
            {user ? (
              <div className="ml-2 flex items-center gap-2.5 border-l border-stone-200 pl-3">
                <span className="max-w-[8.5rem] truncate text-xs font-medium text-stone-500" title={user.name}>
                  {user.name}
                </span>
                <button className="btn-secondary !min-h-[34px] !px-3 !py-1 text-xs" onClick={handleSignOut}>
                  {t('nav_signout')}
                </button>
              </div>
            ) : (
              <div className="ml-2 flex items-center gap-1.5 border-l border-stone-200 pl-3">
                <NavLink to="/login" className={navLink}>{t('nav_signin')}</NavLink>
                <Link to="/register" className="btn-primary !min-h-[36px] !px-3.5 !py-1.5 text-xs">
                  {t('nav_signup')}
                </Link>
              </div>
            )}
          </nav>

          <div className="flex items-center gap-2 md:hidden">
            {langSwitcher}
            <button
              type="button"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              onClick={() => setMenuOpen((o) => !o)}
            >
              {menuOpen ? <CloseIcon className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}
            </button>
          </div>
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
                    {t('nav_signout')}
                  </button>
                </div>
              ) : (
                <div className="mt-2 grid grid-cols-1 gap-2 border-t border-stone-100 pt-3">
                  <NavLink to="/login" className={navLink}>{t('nav_signin')}</NavLink>
                  <Link to="/register" className="btn-primary w-full">{t('nav_signup')}</Link>
                </div>
              )}
            </div>
          </nav>
        )}
      </header>

      {(!online || queuedCount > 0) && (
        <div className="no-print border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 font-medium">
              <WifiOffIcon className="h-3.5 w-3.5 text-amber-700" />
              {!online
                ? t('offline_banner')
                : `${queuedCount} ${t('queued_banner')}.`}
            </span>
            {online && queuedCount > 0 && (
              <button
                type="button"
                disabled={syncing}
                onClick={syncNow}
                className="rounded-md bg-amber-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800"
              >
                {syncing ? 'Sending…' : t('send_now')}
              </button>
            )}
          </div>
        </div>
      )}

      {syncNotice && (
        <div className="no-print border-b border-forest-200 bg-forest-50 px-4 py-2 text-xs text-forest-950">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <CheckIcon className="h-3.5 w-3.5 text-forest-700" />
              Sent {syncNotice.count} queued offline report(s):{' '}
              {syncNotice.codes.map((c) => (
                <Link key={c} to={`/track/${c}`} className="rounded bg-white px-1.5 py-0.5 font-mono font-semibold underline">
                  {c}
                </Link>
              ))}
            </span>
            <button type="button" className="underline" onClick={() => setSyncNotice(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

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
