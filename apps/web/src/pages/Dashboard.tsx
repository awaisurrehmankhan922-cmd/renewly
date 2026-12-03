import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { motion } from 'motion/react';
import { addDays, diffDays, formatDisplayDate, type StatusBand } from '@renewly/core';
import { api, type Dashboard as DashboardData } from '../lib/api.ts';
import { useSession } from '../lib/session.tsx';
import { DocumentList } from '../components/DocumentList.tsx';
import { IconPlus, IconScan } from '../components/Icons.tsx';
import { BAND_COLOR, CountUp, ErrorBox, Skeleton } from '../components/ui.tsx';

const TILES: { band: StatusBand; label: string; note: (n: number) => string; text: string }[] = [
  { band: 'expired', label: 'Expired', note: (n) => (n ? 'Act now: check grace periods' : 'Nothing has expired'), text: '#B42318' },
  { band: 'due_30', label: 'Due in 30 days', note: (n) => (n ? 'Start these renewals now' : 'Nothing due this month'), text: '#A1450A' },
  { band: 'due_90', label: 'Due in 31–90 days', note: () => 'Reminders scheduled', text: '#3D4148' },
  { band: 'ok', label: 'Up to date', note: () => 'Nothing due for 90+ days', text: '#0E5E5A' },
];

function Timeline({ data }: { data: DashboardData }) {
  const upcoming = data.attention.filter((d) => d.status.daysLeft >= 0 && d.status.daysLeft <= 90);
  const end = addDays(data.today, 90);
  return (
    <section aria-labelledby="next90" className="card" style={{ padding: '20px 22px 22px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
        <h2 id="next90" style={{ fontSize: 18 }}>
          Next 90 days
        </h2>
        <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
          {formatDisplayDate(data.today).toUpperCase()} → {formatDisplayDate(end).toUpperCase()}
        </span>
      </div>
      <div style={{ position: 'relative', height: 64, marginTop: 18 }}>
        <motion.div
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }}
          style={{ transformOrigin: 'left', position: 'absolute', left: 0, right: 0, top: 30, height: 4, borderRadius: 2, background: 'linear-gradient(90deg, #F2C9A8 0 33.3%, #E4E2DB 33.3% 100%)' }}
        />
        {['TODAY', '30 D', '60 D', '90 D'].map((t, i) => (
          <span key={t} className="mono" style={{ position: 'absolute', top: 0, fontSize: 11, color: 'var(--muted)', ...(i === 3 ? { right: 0 } : { left: `${i * 33.3}%` }) }}>
            {t}
          </span>
        ))}
        {upcoming.map((d, i) => {
          const pct = (diffDays(data.today, d.expiresOn) / 90) * 100;
          const color = BAND_COLOR[d.status.band];
          return (
            <motion.div key={d.id} initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.5 + i * 0.06, type: 'spring', stiffness: 320, damping: 18 }} style={{ position: 'absolute', top: 24, left: `calc(${pct}% - 8px)` }}>
              <Link
                to={`/app/documents/${d.id}`}
                title={`${d.typeLabel} · ${d.holderName} · ${formatDisplayDate(d.expiresOn)}`}
                aria-label={`${d.typeLabel}, ${d.holderName}, expires ${formatDisplayDate(d.expiresOn)}`}
                style={{ display: 'block', width: 16, height: 16, borderRadius: 8, background: color, border: '3px solid #fff', boxShadow: `0 0 0 1px ${color}` }}
              />
            </motion.div>
          );
        })}
      </div>
      {upcoming.length === 0 && <p className="hint" style={{ margin: 0 }}>Nothing expires in the next 90 days.</p>}
    </section>
  );
}

export function Dashboard() {
  const { me } = useSession();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api.dashboard());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your renewals');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <header className="page-head">
        <div>
          <div className="eyebrow">{me?.company.name}</div>
          <h1 className="page-title">Renewals</h1>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Link to="/app/add?mode=manual" className="btn btn-secondary">
            <IconPlus size={16} />
            Add manually
          </Link>
          <Link to="/app/add" className="btn btn-primary">
            <IconScan size={16} />
            Scan a document
          </Link>
        </div>
      </header>

      {error && <ErrorBox message={error} onRetry={load} />}
      {!data && !error && (
        <div style={{ display: 'grid', gap: 12 }} aria-busy="true">
          <Skeleton height={110} />
          <Skeleton height={120} />
          <Skeleton height={300} />
        </div>
      )}

      {data && data.total === 0 && (
        <section className="card" style={{ padding: 32, textAlign: 'center' }}>
          <h2 style={{ fontSize: 24 }}>Add your first document</h2>
          <p style={{ color: 'var(--ink-2)', maxWidth: 440, margin: '8px auto 20px' }}>Scan a visa, Emirates ID, passport, trade licence or tenancy contract. It takes about ten seconds.</p>
          <Link to="/app/add" className="btn btn-primary btn-lg">
            <IconScan size={16} />
            Scan a document
          </Link>
        </section>
      )}

      {data && data.total > 0 && (
        <>
          <section aria-label="Summary" className="tiles">
            {TILES.map((t, i) => (
              <motion.div key={t.band} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}>
                <Link to={`/app/documents?band=${t.band}`} className="card tile" style={{ display: 'block' }}>
                  <div className="tile-label" style={{ color: t.text }}>
                    <span className="dot" style={{ background: BAND_COLOR[t.band] }} />
                    {t.label}
                  </div>
                  <div className="tile-value">
                    <CountUp value={data.counts[t.band]} />
                  </div>
                  <div className="tile-note">{t.note(data.counts[t.band])}</div>
                </Link>
              </motion.div>
            ))}
          </section>

          <Timeline data={data} />

          <section aria-labelledby="attention" className="card" style={{ overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '18px 22px', flexWrap: 'wrap' }}>
              <h2 id="attention" style={{ fontSize: 18 }}>
                Needs attention
              </h2>
              <Link to="/app/documents" style={{ fontSize: 14 }}>
                All {data.total} documents
              </Link>
            </div>
            {data.attention.length > 0 ? <DocumentList docs={data.attention} /> : <p style={{ padding: '0 22px 22px', margin: 0, color: 'var(--ink-2)' }}>Everything is up to date for the next 90 days.</p>}
          </section>
        </>
      )}
    </>
  );
}
