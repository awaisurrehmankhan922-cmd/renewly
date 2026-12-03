import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { StatusBand } from '@renewly/core';
import { api, type Doc } from '../lib/api.ts';
import { DocumentList } from '../components/DocumentList.tsx';
import { IconScan } from '../components/Icons.tsx';
import { ErrorBox, Skeleton } from '../components/ui.tsx';

const FILTERS: { key: 'all' | StatusBand; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'expired', label: 'Expired' },
  { key: 'due_30', label: '30 days' },
  { key: 'due_90', label: '90 days' },
  { key: 'ok', label: 'Up to date' },
];

export function Documents() {
  const [params, setParams] = useSearchParams();
  const band = (FILTERS.find((f) => f.key === params.get('band'))?.key ?? 'all') as 'all' | StatusBand;
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      setDocs((await api.documents()).documents);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load documents');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (docs ?? []).filter((d) => (band === 'all' || d.status.band === band) && (!q || `${d.typeLabel} ${d.holderName}`.toLowerCase().includes(q)));
  }, [docs, band, query]);

  return (
    <>
      <header className="page-head">
        <h1 className="page-title">Documents</h1>
        <Link to="/app/add" className="btn btn-primary">
          <IconScan size={16} />
          Scan a document
        </Link>
      </header>

      {error && <ErrorBox message={error} onRetry={load} />}
      <section className="card" style={{ overflow: 'hidden' }} aria-label="Document list">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '16px 22px', flexWrap: 'wrap' }}>
          <div className="segmented" role="group" aria-label="Filter by status">
            {FILTERS.map((f) => (
              <button key={f.key} type="button" aria-pressed={band === f.key} onClick={() => setParams(f.key === 'all' ? {} : { band: f.key })}>
                {f.label}
              </button>
            ))}
          </div>
          <label htmlFor="q" className="sr-only">
            Search by name or type
          </label>
          <input id="q" type="search" className="input" placeholder="Search name or type" value={query} onChange={(e) => setQuery(e.target.value)} style={{ maxWidth: 260, minHeight: 40 }} />
        </div>
        {!docs && !error && (
          <div style={{ padding: 22, display: 'grid', gap: 10 }}>
            <Skeleton height={40} />
            <Skeleton height={40} />
            <Skeleton height={40} />
          </div>
        )}
        {docs && shown.length > 0 && <DocumentList docs={shown} />}
        {docs && shown.length === 0 && <p style={{ padding: '8px 22px 24px', margin: 0, color: 'var(--ink-2)' }}>{docs.length === 0 ? 'No documents yet.' : 'Nothing matches this filter.'}</p>}
      </section>
    </>
  );
}
