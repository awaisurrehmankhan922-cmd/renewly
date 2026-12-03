import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { formatDisplayDate, type ISODate, type ReminderPlanItem } from '@renewly/core';
import { api, type Doc, type HistoryItem } from '../lib/api.ts';
import { useSession } from '../lib/session.tsx';
import { IconBack, IconClose, IconRenew } from '../components/Icons.tsx';
import { ErrorBox, Skeleton, StatusPill } from '../components/ui.tsx';

const OFFSET_LABEL = (o: number) => (o === 0 ? 'On the expiry day' : `${o} days before`);

function reminderNote(r: ReminderPlanItem, email: boolean): string {
  const when = formatDisplayDate(r.sendOn);
  switch (r.state) {
    case 'sent':
      return email ? `Sent ${when}` : `Came due ${when}`;
    case 'due':
      return email ? 'Going out today' : 'Due today';
    case 'scheduled':
      return `Scheduled ${when}`;
    case 'skipped':
      return `Skipped (a later reminder replaced it)`;
    case 'not_applicable':
      return `Date had passed when the document was added`;
  }
}

export function DocumentDetail() {
  const { id = '' } = useParams();
  const { me } = useSession();
  const navigate = useNavigate();
  const [doc, setDoc] = useState<Doc | null>(null);
  const [reminders, setReminders] = useState<ReminderPlanItem[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [renewing, setRenewing] = useState(false);
  const [newEmail, setNewEmail] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await api.document(id);
      setDoc(res.document);
      setReminders(res.reminders);
      setHistory(res.history);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load this document');
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'That did not work');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!doc)
    return (
      <div style={{ display: 'grid', gap: 12 }} aria-busy="true">
        <Skeleton height={44} width={320} />
        <Skeleton height={260} />
      </div>
    );

  const toggleOffset = (offset: number, on: boolean) => {
    const next = on ? [...doc.reminderOffsets, offset] : doc.reminderOffsets.filter((o) => o !== offset);
    if (next.length === 0) {
      setActionError('Keep at least one reminder switched on.');
      return;
    }
    // Optimistic: flip the switch immediately, save in the background, undo if saving fails.
    const previous = doc;
    setDoc({ ...doc, reminderOffsets: next });
    setActionError(null);
    api
      .updateDocument(doc.id, { reminderOffsets: next })
      .then(() => load())
      .catch((e: unknown) => {
        setDoc(previous);
        setActionError(e instanceof Error ? e.message : 'Could not save that change');
      });
  };
  const addRecipient = (e: FormEvent) => {
    e.preventDefault();
    const email = newEmail.trim();
    if (!email) return;
    void run(async () => {
      await api.updateDocument(doc.id, { recipients: [...doc.recipients, email] });
      setNewEmail('');
    });
  };
  const renew = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const value = String(new FormData(e.currentTarget).get('newExpiry'));
    void run(async () => {
      await api.renewDocument(doc.id, value);
      setRenewing(false);
    });
  };
  const remove = () => {
    if (!window.confirm(`Delete ${doc.typeLabel} for ${doc.holderName}? Its reminders stop and this can't be undone.`)) return;
    void run(async () => {
      await api.deleteDocument(doc.id);
      navigate('/app/documents');
    });
  };

  const emailOn = me?.features.email ?? false;
  const allOffsets = [...new Set([90, 30, 7, 0, ...reminders.map((r) => r.offsetDays)])].sort((a, b) => b - a);
  const planByOffset = new Map(reminders.map((r) => [r.offsetDays, r]));

  return (
    <>
      <Link to="/app/documents" className="nav-link" style={{ alignSelf: 'flex-start', paddingLeft: 0 }}>
        <IconBack />
        All documents
      </Link>

      <header className="page-head">
        <div style={{ minWidth: 0 }}>
          <StatusPill status={doc.status} />
          <h1 className="page-title" style={{ marginTop: 10, fontSize: 'clamp(26px, 4vw, 36px)' }}>
            {doc.typeLabel} · {doc.holderName}
          </h1>
          <div style={{ marginTop: 6, fontSize: 14, color: 'var(--ink-2)' }}>
            Expires <span className="mono">{formatDisplayDate(doc.expiresOn).toUpperCase()}</span>
            {doc.maskedNumber && <> · No. <span className="mono">{doc.maskedNumber}</span></>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-danger" onClick={remove} disabled={busy}>
            Delete
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setRenewing((v) => !v)} aria-expanded={renewing}>
            <IconRenew size={16} />
            Mark as renewed
          </button>
        </div>
      </header>

      <AnimatePresence>
        {renewing && (
          <motion.form key="renew" onSubmit={renew} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="card" style={{ overflow: 'hidden' }}>
            <div style={{ padding: 20, display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div className="field" style={{ flex: '1 1 220px' }}>
                <label htmlFor="newExpiry">New expiry date</label>
                <input id="newExpiry" name="newExpiry" type="date" required min={doc.expiresOn} className="input mono" />
              </div>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                Save renewal
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {(doc.status.finesStartOn || doc.fine.summary) && (
        <div className={`banner${doc.status.band === 'expired' || doc.status.band === 'due_30' ? ' banner-warn' : ''}`}>
          <span>
            {doc.status.finesStartOn && (
              <>
                <strong style={{ fontWeight: 600 }}>
                  {doc.status.inGracePeriod ? 'In grace period. ' : ''}If not renewed, fines start on {formatDisplayDate(doc.status.finesStartOn as ISODate)}.
                </strong>{' '}
              </>
            )}
            {doc.fine.summary}{' '}
            {doc.fine.sourceUrl && (
              <a href={doc.fine.sourceUrl} target="_blank" rel="noreferrer">
                Source: {doc.fine.sourceLabel}
              </a>
            )}
          </span>
        </div>
      )}

      {actionError && (
        <p role="alert" className="error-text" style={{ margin: 0 }}>
          {actionError}
        </p>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
        <section aria-labelledby="rem" className="card" style={{ flex: '1 1 420px', padding: 24 }}>
          <h2 id="rem" style={{ fontSize: 18 }}>
            Reminders
          </h2>
          <p style={{ margin: '6px 0 18px', fontSize: 14, color: 'var(--ink-2)' }}>
            {!emailOn
              ? 'Reminders appear on your dashboard and in this history when they come due.'
              : me?.company.isDemo
                ? 'In the sample company, reminders are recorded but not emailed.'
                : 'We email these people before the expiry date.'}
          </p>
          <div>
            {allOffsets.map((o, i) => {
              const on = doc.reminderOffsets.includes(o);
              const plan = planByOffset.get(o);
              return (
                <label key={o} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 56, borderTop: '1px solid var(--line-soft)', borderBottom: i === allOffsets.length - 1 ? '1px solid var(--line-soft)' : undefined, cursor: 'pointer' }}>
                  <span>
                    <span style={{ fontWeight: 500 }}>{OFFSET_LABEL(o)}</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{on && plan ? reminderNote(plan, emailOn) : 'Off'}</span>
                  </span>
                  <input type="checkbox" checked={on} onChange={(e) => toggleOffset(o, e.target.checked)} style={{ width: 22, height: 22, accentColor: 'var(--teal)' }} />
                </label>
              );
            })}
          </div>

          {emailOn && (
          <div style={{ marginTop: 20, display: 'grid', gap: 8 }}>
            <div className="label" style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink-2)' }}>
              Who gets them
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {doc.recipients.length === 0 && <span className="hint">Nobody yet: add an email so reminders go out.</span>}
              {doc.recipients.map((r) => (
                <span key={r} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 4px 4px 12px', borderRadius: 999, background: 'var(--ground)', fontSize: 13, maxWidth: '100%' }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{r}</span>
                  <button type="button" aria-label={`Remove ${r}`} disabled={busy} onClick={() => void run(() => api.updateDocument(doc.id, { recipients: doc.recipients.filter((x) => x !== r) }))} style={{ width: 32, height: 32, border: 0, borderRadius: 16, background: 'transparent', cursor: 'pointer', display: 'grid', placeItems: 'center', color: '#4B5058' }}>
                    <IconClose size={14} />
                  </button>
                </span>
              ))}
            </div>
            <form onSubmit={addRecipient} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <label htmlFor="add-email" className="sr-only">
                Add an email
              </label>
              <input id="add-email" type="email" className="input" placeholder="name@company.com" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} style={{ flex: '1 1 200px' }} />
              <button type="submit" className="btn btn-secondary" disabled={busy || !newEmail.trim()}>
                Add
              </button>
            </form>
          </div>
          )}
        </section>

        <section aria-labelledby="hist" className="card" style={{ flex: '1 1 320px', padding: 24 }}>
          <h2 id="hist" style={{ fontSize: 18, marginBottom: 18 }}>
            History
          </h2>
          <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 18 }}>
            {history.map((h, i) => (
              <motion.li key={`${h.at}-${i}`} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} style={{ display: 'grid', gridTemplateColumns: '20px 1fr', gap: 12 }}>
                <span
                  style={{ width: 10, height: 10, borderRadius: 5, margin: '6px 5px 0', background: h.kind === 'reminder_missed' ? 'var(--red)' : h.kind === 'renewed' || h.kind === 'scanned' ? 'var(--teal)' : h.kind === 'reminder_sent' || h.kind === 'reminder_due' ? 'var(--amber-dot)' : '#C9C6BC' }}
                />
                <div>
                  <div style={{ fontWeight: 500, fontSize: 14 }}>{h.detail}</div>
                  <div className="mono" style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                    {new Date(h.at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Dubai' }).toUpperCase()}
                  </div>
                </div>
              </motion.li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
