import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { api } from '../lib/api.ts';
import { useSession } from '../lib/session.tsx';
import { Logo } from '../components/Icons.tsx';

function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }} style={{ width: '100%', maxWidth: 420 }}>
        <Link to="/" aria-label="Renewly home" style={{ textDecoration: 'none' }}>
          <Logo />
        </Link>
        <h1 style={{ fontSize: 32, letterSpacing: '-0.03em', marginTop: 28 }}>{title}</h1>
        <p style={{ color: 'var(--ink-2)', margin: '8px 0 24px' }}>{subtitle}</p>
        <div className="card" style={{ padding: 24 }}>
          {children}
        </div>
      </motion.div>
    </div>
  );
}

export function Login() {
  const { signIn } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const { token } = await api.login({ email: String(form.get('email')), password: String(form.get('password')) });
      await signIn(token);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from?.startsWith('/app') ? from : '/app', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to see what's due.">
      <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }} noValidate={false}>
        <div className="field">
          <label htmlFor="email">Work email</label>
          <input id="email" name="email" type="email" autoComplete="email" required className="input" />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required className="input" />
        </div>
        {error && (
          <p role="alert" className="error-text" style={{ margin: 0 }}>
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-2)', textAlign: 'center' }}>
          New here? <Link to="/signup">Create an account</Link>
        </p>
      </form>
    </AuthLayout>
  );
}

export function Signup() {
  const { signIn } = useSession();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const { token } = await api.signup({
        name: String(form.get('name')),
        companyName: String(form.get('companyName')),
        email: String(form.get('email')),
        password: String(form.get('password')),
      });
      await signIn(token);
      navigate('/app/add', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign up failed');
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Create your account" subtitle="Free. Add your first document in under a minute.">
      <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="field">
          <label htmlFor="name">Your name</label>
          <input id="name" name="name" autoComplete="name" required maxLength={100} className="input" />
        </div>
        <div className="field">
          <label htmlFor="companyName">Company name</label>
          <input id="companyName" name="companyName" autoComplete="organization" required maxLength={120} className="input" />
        </div>
        <div className="field">
          <label htmlFor="email">Work email</label>
          <input id="email" name="email" type="email" autoComplete="email" required className="input" />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete="new-password" required minLength={10} className="input" aria-describedby="pw-hint" />
          <span id="pw-hint" className="hint">
            At least 10 characters.
          </span>
        </div>
        {error && (
          <p role="alert" className="error-text" style={{ margin: 0 }}>
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
        <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-2)', textAlign: 'center' }}>
          Already have one? <Link to="/login">Sign in</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
