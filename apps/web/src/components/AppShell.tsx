import { NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { useSession } from '../lib/session.tsx';
import { IconDocuments, IconOverview, IconScan, IconSignOut, Logo } from './Icons.tsx';
import { Skeleton } from './ui.tsx';

const NAV = [
  { to: '/app', label: 'Overview', icon: IconOverview, end: true },
  { to: '/app/documents', label: 'Documents', icon: IconDocuments, end: false },
  { to: '/app/add', label: 'Add document', icon: IconScan, end: false },
];

export function AppShell() {
  const { me, loading, signOut } = useSession();
  const location = useLocation();
  const navigate = useNavigate();

  if (loading) {
    return (
      <div style={{ padding: 32, maxWidth: 900, margin: '0 auto', display: 'grid', gap: 16 }} aria-busy="true">
        <Skeleton height={40} width={240} />
        <Skeleton height={120} />
        <Skeleton height={320} />
      </div>
    );
  }
  if (!me) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  const leave = () => {
    signOut();
    navigate('/');
  };

  return (
    <div className="shell">
      <header className="topbar">
        <Logo />
        <button type="button" className="btn btn-secondary" onClick={leave} style={{ minHeight: 40 }}>
          {me.company.isDemo ? 'Exit sample' : 'Sign out'}
        </button>
      </header>

      <nav aria-label="Main" className="sidebar">
        <div style={{ padding: '0 8px' }}>
          <Logo />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              <Icon />
              {label}
            </NavLink>
          ))}
        </div>
        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {me.company.isDemo && (
            <div style={{ padding: 14, borderRadius: 12, background: 'var(--ground-2)', fontSize: 13, lineHeight: 1.45, color: 'var(--ink-2)' }}>
              <div style={{ fontWeight: 600, color: 'var(--ink)', marginBottom: 4 }}>Sample company</div>
              Everything here really works: scanning, dates and reminders. This copy is private to you and is deleted after 24 hours.
            </div>
          )}
          <div style={{ fontSize: 13, color: 'var(--muted)', padding: '0 8px' }}>{me.company.name}</div>
          <button type="button" className="nav-link" onClick={leave} style={{ border: 0, background: 'transparent', cursor: 'pointer', font: 'inherit', fontSize: 14 }}>
            <IconSignOut />
            {me.company.isDemo ? 'Exit sample' : 'Sign out'}
          </button>
        </div>
      </nav>

      <main className="main" id="main">
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
            style={{ display: 'flex', flexDirection: 'column', gap: 24 }}
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </main>

      <nav aria-label="Main" className="tabbar">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => (isActive ? 'active' : '')}>
            <Icon size={20} />
            {label === 'Add document' ? 'Add' : label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
