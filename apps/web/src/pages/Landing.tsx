import { useState, type PointerEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react';
import { api } from '../lib/api.ts';
import { useSession } from '../lib/session.tsx';
import { IconArrowRight, IconCheck, Logo } from '../components/Icons.tsx';

const ease = [0.2, 0.8, 0.2, 1] as const;

function HeroStack() {
  const reduce = useReducedMotion();
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const rotateY = useSpring(useTransform(px, [-0.5, 0.5], [-26, -6]), { stiffness: 120, damping: 18 });
  const rotateX = useSpring(useTransform(py, [-0.5, 0.5], [16, 4]), { stiffness: 120, damping: 18 });

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (reduce || e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    px.set((e.clientX - r.left) / r.width - 0.5);
    py.set((e.clientY - r.top) / r.height - 0.5);
  };
  const onLeave = () => {
    px.set(0);
    py.set(0);
  };
  const float = (y: number, x: number, duration: number) =>
    reduce ? {} : { animate: { y: [0, y, 0], x: [0, x, 0] }, transition: { duration, repeat: Infinity, ease: 'easeInOut' as const } };

  return (
    <div aria-hidden="true" onPointerMove={onMove} onPointerLeave={onLeave} style={{ flex: '1 1 420px', minWidth: 0, perspective: 1600, padding: '48px 10px 24px' }}>
      <motion.div style={{ position: 'relative', transformStyle: 'preserve-3d', rotateX, rotateY }} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1, ease, delay: 0.15 }}>
        {/* Back card: a visa page */}
        <motion.div {...float(8, -8, 9)} style={{ position: 'absolute', top: -78, left: -44, right: 90, height: 150, borderRadius: 18, background: '#16181B', z: -140, rotate: -6, boxShadow: '0 30px 60px -30px rgba(22,24,27,.5)', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', left: 22, top: 22, width: 56, height: 70, borderRadius: 8, background: '#2A2D33' }} />
          <div style={{ position: 'absolute', left: 96, top: 28, width: '46%', height: 8, borderRadius: 4, background: '#3A3D42' }} />
          <div style={{ position: 'absolute', left: 96, top: 46, width: '30%', height: 8, borderRadius: 4, background: '#3A3D42' }} />
          <div className="mono" style={{ position: 'absolute', left: 96, top: 70, fontSize: 11, color: 'var(--mint)', letterSpacing: '0.08em' }}>
            EXP 09 12 2026
          </div>
        </motion.div>
        {/* Middle card: an ID card */}
        <motion.div {...float(-6, 10, 8)} style={{ position: 'absolute', top: -16, left: 60, right: -18, height: 130, borderRadius: 18, background: 'var(--teal)', z: -70, rotate: 4, boxShadow: '0 30px 60px -30px rgba(14,94,90,.55)' }}>
          <div style={{ position: 'absolute', right: 22, top: 22, width: 40, height: 30, borderRadius: 6, background: '#D7B56D', opacity: 0.85 }} />
          <div style={{ position: 'absolute', left: 22, top: 26, width: '38%', height: 8, borderRadius: 4, background: 'rgba(255,255,255,.28)' }} />
          <div style={{ position: 'absolute', left: 22, top: 44, width: '24%', height: 8, borderRadius: 4, background: 'rgba(255,255,255,.28)' }} />
        </motion.div>
        {/* Front: the product */}
        <motion.div {...float(-10, 0, 7)} style={{ position: 'relative', z: 40, background: '#fff', borderRadius: 20, padding: 22, boxShadow: 'var(--shadow-float)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 17, fontWeight: 600 }}>Needs attention</span>
            <span className="dot" style={{ background: 'var(--amber-dot)' }} />
          </div>
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              { t: 'Residence visa · Omar K.', s: 'In grace period · fines from day 31', p: 'Expired', cls: 'pill-expired', bg: '#FDF4F3' },
              { t: 'Residence visa · Ravi M.', s: '7-day reminder sent', p: '6 days', cls: 'pill-due_30', bg: '#FBF8F3' },
              { t: 'Trade licence', s: 'Late fees vary by authority', p: '12 days', cls: 'pill-due_30', bg: '#FBF8F3' },
              { t: 'Office tenancy (Ejari)', s: '30-day reminder scheduled', p: '46 days', cls: 'pill-due_90', bg: '#F6F5F1' },
            ].map((r, i) => (
              <motion.div
                key={r.t}
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.5 + i * 0.09, duration: 0.5, ease }}
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, background: r.bg }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 500, fontSize: 14 }}>{r.t}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{r.s}</div>
                </div>
                <span className={`pill ${r.cls}`}>{r.p}</span>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </motion.div>
    </div>
  );
}

function Reveal({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 28 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.7, ease, delay }}>
      {children}
    </motion.div>
  );
}

export function Landing() {
  const { me, signIn } = useSession();
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trySample = async () => {
    setStarting(true);
    setError(null);
    try {
      const { token } = await api.demo();
      await signIn(token);
      navigate('/app');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open the sample');
      setStarting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', overflowX: 'clip' }}>
      <header style={{ maxWidth: 1200, margin: '0 auto', padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <Logo />
        <nav aria-label="Site" style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
          <a href="#how" className="nav-link nav-optional">
            How it works
          </a>
          <a href="#privacy" className="nav-link nav-optional">
            Privacy
          </a>
          {me ? (
            <Link to="/app" className="btn btn-secondary">
              Open app
            </Link>
          ) : (
            <Link to="/login" className="btn btn-secondary">
              Sign in
            </Link>
          )}
        </nav>
      </header>

      <section style={{ maxWidth: 1200, margin: '0 auto', padding: '40px 24px 72px', display: 'flex', flexWrap: 'wrap', gap: 40, alignItems: 'center' }}>
        <div style={{ flex: '1 1 440px', minWidth: 0 }}>
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease }}>
            <div className="mono" style={{ fontSize: 12, letterSpacing: '0.06em', color: 'var(--teal)', fontWeight: 500 }}>
              FOR UAE SMALL BUSINESSES
            </div>
            <h1 style={{ margin: '16px 0 0', fontSize: 'clamp(40px, 6vw, 68px)', lineHeight: 1, letterSpacing: '-0.04em' }}>Every visa, licence and ID. Renewed on time.</h1>
          </motion.div>
          <motion.p initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease, delay: 0.12 }} style={{ margin: '22px 0 0', fontSize: 18, lineHeight: 1.55, color: 'var(--ink-2)', maxWidth: 520 }}>
            Snap a photo of a document. Renewly reads the expiry date, you confirm it, and Renewly flags it at 90, 30 and 7 days before expiry, long before any grace period runs out.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease, delay: 0.22 }} style={{ display: 'flex', gap: 12, marginTop: 30, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-lg" onClick={trySample} disabled={starting}>
              {starting ? 'Opening…' : 'Try the sample company'}
              <IconArrowRight size={16} />
            </button>
            <Link to="/signup" className="btn btn-secondary btn-lg">
              Create free account
            </Link>
          </motion.div>
          {error && (
            <p role="alert" className="error-text" style={{ marginTop: 12 }}>
              {error}
            </p>
          )}
          <p style={{ marginTop: 16, fontSize: 13, color: 'var(--muted)' }}>No card needed. The sample opens in one click, with no sign-up.</p>
        </div>
        <HeroStack />
      </section>

      <section id="how" style={{ background: 'var(--ink)', color: 'var(--ground)' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', padding: '72px 24px' }}>
          <Reveal>
            <h2 style={{ fontSize: 36, letterSpacing: '-0.03em' }}>Three steps. Then it runs itself.</h2>
          </Reveal>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 32, marginTop: 40 }}>
            {[
              ['01', 'Scan', 'Take a photo of a visa, Emirates ID, passport, trade licence or tenancy contract. It is read on your device.'],
              ['02', 'Confirm', 'We fill in the expiry date for you. You check it in two seconds, because a reminder is only as good as its date.'],
              ['03', 'Stay ahead', 'Your dashboard shows what is due in the next 90 days, with reminders at 90, 30 and 7 days and on the day itself.'],
            ].map(([n, t, d], i) => (
              <Reveal key={n} delay={i * 0.1}>
                <div style={{ borderTop: '1px solid #3A3D42', paddingTop: 20 }}>
                  <div className="mono" style={{ fontSize: 13, color: 'var(--mint)' }}>
                    {n}
                  </div>
                  <h3 style={{ margin: '10px 0 8px', fontSize: 20, fontFamily: 'var(--font-body)' }}>{t}</h3>
                  <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, color: '#C9C7C0' }}>{d}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section id="privacy" style={{ maxWidth: 1200, margin: '0 auto', padding: '72px 24px', display: 'flex', flexWrap: 'wrap', gap: 40, alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 320px' }}>
          <Reveal>
            <h2 style={{ fontSize: 36, letterSpacing: '-0.03em', lineHeight: 1.1 }}>Your documents don't stay with us.</h2>
          </Reveal>
        </div>
        <ul style={{ flex: '1 1 440px', listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 18, fontSize: 16, color: 'var(--ink-2)' }}>
          {['Your photo is read in your browser and never uploaded.', 'Document numbers are stored masked. Only the last four characters are kept.', 'Each company sees only its own records.'].map((t, i) => (
            <Reveal key={t} delay={i * 0.08}>
              <li style={{ display: 'flex', gap: 14 }}>
                <IconCheck size={22} style={{ color: 'var(--teal)', flex: 'none' }} />
                <span>{t}</span>
              </li>
            </Reveal>
          ))}
        </ul>
      </section>

      <footer style={{ borderTop: '1px solid var(--line)' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', padding: '24px', display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', fontSize: 13, color: 'var(--muted)' }}>
          <span>
            A portfolio project by Muhammad Awais ur Rehman Khan. Fine rules come from official UAE sources; always confirm with the issuing authority.
          </span>
          <a href="https://github.com/awaisurrehmankhan922-cmd/renewly" style={{ color: 'var(--ink-2)' }}>
            Source code on GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}
