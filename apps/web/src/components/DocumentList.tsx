import { useNavigate, Link } from 'react-router';
import { motion } from 'motion/react';
import { formatDisplayDate } from '@renewly/core';
import type { Doc } from '../lib/api.ts';
import { DateText, StatusPill } from './ui.tsx';

function fineCell(d: Doc): string {
  if (d.status.finesStartOn) return formatDisplayDate(d.status.finesStartOn).toUpperCase();
  if (d.fine.summary) return 'Varies by authority';
  return '—';
}

/** Table on wide screens, cards on phones. Rows reveal one after another. */
export function DocumentList({ docs }: { docs: Doc[] }) {
  const navigate = useNavigate();
  return (
    <>
      <div className="doc-table-wrap" style={{ overflowX: 'auto' }}>
        <table className="doc-table">
          <thead>
            <tr>
              <th scope="col">Document</th>
              <th scope="col">Holder</th>
              <th scope="col">Expires</th>
              <th scope="col">Status</th>
              <th scope="col">Fines start</th>
            </tr>
          </thead>
          <tbody>
            {docs.map((d, i) => (
              <motion.tr
                key={d.id}
                className="doc-row"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i, 10) * 0.04, duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}
                onClick={() => navigate(`/app/documents/${d.id}`)}
              >
                <td>
                  <Link to={`/app/documents/${d.id}`} onClick={(e) => e.stopPropagation()}>
                    {d.typeLabel}
                  </Link>
                  <div className="hint" style={{ marginTop: 2 }}>
                    {d.source === 'scan' ? 'Read from scan · confirmed' : 'Added manually'}
                  </div>
                </td>
                <td>{d.holderName}</td>
                <td>
                  <DateText date={d.expiresOn} />
                </td>
                <td>
                  <StatusPill status={d.status} />
                </td>
                <td className="mono" style={{ fontSize: 13, color: d.status.finesStartOn ? 'var(--ink)' : 'var(--muted)' }}>
                  {fineCell(d)}
                </td>
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="doc-cards">
        {docs.map((d, i) => (
          <motion.div key={d.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.04, duration: 0.35 }}>
            <Link to={`/app/documents/${d.id}`} className="doc-card">
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 500 }}>
                  {d.typeLabel} · {d.holderName}
                </div>
                <div className="hint" style={{ marginTop: 2 }}>
                  Expires {formatDisplayDate(d.expiresOn)}
                  {d.status.finesStartOn ? ` · fines from ${formatDisplayDate(d.status.finesStartOn)}` : ''}
                </div>
              </div>
              <StatusPill status={d.status} />
            </Link>
          </motion.div>
        ))}
      </div>
    </>
  );
}
