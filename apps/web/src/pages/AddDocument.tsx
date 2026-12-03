import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { DOCUMENT_TYPES, EXPIRY_RULES, diffDays, formatDisplayDate, isISODate, type DocumentType, type ISODate } from '@renewly/core';
import { api, ApiError, type ScanResult } from '../lib/api.ts';
import { useSession } from '../lib/session.tsx';
import { IconBack, IconCheck, IconLock, IconUpload } from '../components/Icons.tsx';

const ACCEPT = 'image/jpeg,image/png,image/heic,image/heif,application/pdf';
const MAX_BYTES = 4 * 1024 * 1024;
const ease = [0.2, 0.8, 0.2, 1] as const;

type Step = 'pick' | 'scanning' | 'confirm' | 'saved';

function ScanningPreview({ previewUrl, isPdf }: { previewUrl: string | null; isPdf: boolean }) {
  const reduce = useReducedMotion();
  return (
    <div className="scan-frame" aria-hidden="true">
      {previewUrl && !isPdf ? (
        <img src={previewUrl} alt="" />
      ) : (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: 'var(--muted)', fontSize: 14 }}>PDF document</div>
      )}
      {!reduce && (
        <>
          <motion.div className="scan-veil" initial={{ height: '0%' }} animate={{ height: ['0%', '100%', '0%'] }} transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }} />
          <motion.div className="scan-line" initial={{ top: '0%' }} animate={{ top: ['0%', '100%', '0%'] }} transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }} />
        </>
      )}
    </div>
  );
}

export function AddDocument() {
  const { me } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const manual = params.get('mode') === 'manual';
  const [step, setStep] = useState<Step>(manual ? 'confirm' : 'pick');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Form state
  const [type, setType] = useState<DocumentType>('residence_visa');
  const [holderName, setHolderName] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const [graceDays, setGraceDays] = useState<number | null>(null);
  const [documentNumber, setDocumentNumber] = useState('');
  const [recipient, setRecipient] = useState(me?.user.email ?? '');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  // The preview is a local object URL: the photo is shown from your own device, never re-downloaded.
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const startScan = async (f: File) => {
    setScanError(null);
    if (!ACCEPT.split(',').includes(f.type)) {
      setScanError('Use a JPG, PNG, HEIC or PDF file.');
      return;
    }
    if (f.size > MAX_BYTES) {
      setScanError('That file is larger than 4 MB. Try a smaller photo.');
      return;
    }
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
    setStep('scanning');
    try {
      // Keep the scan animation on screen for at least a moment so the step change isn't jarring.
      const [result] = await Promise.all([api.scan(f), new Promise((r) => setTimeout(r, 1200))]);
      setScan(result);
      if (result.suggestion) setExpiresOn(result.suggestion.date);
      setStep('confirm');
    } catch (e) {
      setScanError(e instanceof ApiError ? e.message : 'Scanning failed. You can type the date instead.');
      setStep('confirm');
    }
  };

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) void startScan(f);
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files[0];
    if (f) void startScan(f);
  };

  const rule = EXPIRY_RULES[type];
  const today = me?.today;
  const validDate = isISODate(expiresOn);
  const daysLeft = validDate && today ? diffDays(today, expiresOn as ISODate) : null;
  const lowConfidence = scan?.suggestion ? scan.suggestion.confidence < 0.6 : false;

  const onSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!validDate) {
      setSaveError('Enter the expiry date.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const { document } = await api.createDocument({
        type,
        holderName: holderName.trim() || (type === 'trade_licence' || type === 'tenancy_contract' ? 'Company' : ''),
        expiresOn,
        graceDays: rule.graceDayOptions.length ? (graceDays ?? rule.defaultGraceDays) : null,
        ...(documentNumber.trim() ? { documentNumber: documentNumber.trim() } : {}),
        source: scan ? 'scan' : 'manual',
        recipients: me?.features.email && recipient.trim() ? [recipient.trim()] : [],
      });
      setSavedId(document.id);
      setStep('saved');
      setTimeout(() => navigate(`/app/documents/${document.id}`), 1300);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save');
      setSaving(false);
    }
  };

  return (
    <>
      <Link to="/app" className="nav-link" style={{ alignSelf: 'flex-start', paddingLeft: 0 }}>
        <IconBack />
        Back to renewals
      </Link>

      <AnimatePresence mode="wait">
        {step === 'pick' && (
          <motion.section key="pick" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3, ease }} style={{ display: 'grid', gap: 20, maxWidth: 720 }}>
            <div>
              <h1 className="page-title">Scan a document</h1>
              <p style={{ color: 'var(--ink-2)', margin: '8px 0 0' }}>Take a photo or upload a PDF. We'll read the expiry date for you to confirm.</p>
            </div>
            <div
              className={`dropzone${drag ? ' drag' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={onDrop}
            >
              <IconUpload size={28} style={{ color: 'var(--teal)' }} />
              <p style={{ margin: '12px 0 4px', fontWeight: 500 }}>Drop a photo or PDF here</p>
              <p className="hint" style={{ margin: '0 0 16px' }}>
                JPG, PNG, HEIC or PDF · up to 4 MB · first two pages are read
              </p>
              <button type="button" className="btn btn-primary" onClick={() => inputRef.current?.click()}>
                Choose a file or take a photo
              </button>
              <input ref={inputRef} type="file" accept={ACCEPT} onChange={onFile} className="sr-only" aria-label="Document photo or PDF" />
            </div>
            {scanError && (
              <p role="alert" className="error-text">
                {scanError}
              </p>
            )}
            <div className="banner">
              <IconLock size={18} style={{ color: 'var(--teal)', flex: 'none', marginTop: 1 }} />
              <span>
                <strong style={{ fontWeight: 600 }}>Your file is not stored.</strong> It's read once to find the dates, then discarded.
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 14 }}>
              No photo handy? <Link to="/app/add?mode=manual" onClick={() => setStep('confirm')}>Type the details instead</Link>
            </p>
          </motion.section>
        )}

        {step === 'scanning' && (
          <motion.section key="scanning" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease }} style={{ display: 'grid', gap: 16, maxWidth: 560 }} aria-live="polite">
            <h1 className="page-title">Reading your document…</h1>
            <div className="card" style={{ padding: 20 }}>
              <ScanningPreview previewUrl={previewUrl} isPdf={file?.type === 'application/pdf'} />
            </div>
            <p className="hint">Looking for the expiry date. This usually takes a few seconds.</p>
          </motion.section>
        )}

        {step === 'confirm' && (
          <motion.form key="confirm" onSubmit={onSave} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease }} style={{ display: 'grid', gap: 20 }}>
            <div>
              <h1 className="page-title">{scan ? 'Is this right?' : 'Add a document'}</h1>
              <p style={{ color: 'var(--ink-2)', margin: '8px 0 0', maxWidth: 620 }}>
                {scan?.suggestion
                  ? 'We filled in the date we found. Check it carefully: reminders are based on it.'
                  : scan
                    ? "We couldn't find a date on that document. Please type it in."
                    : 'Fill in the details below. Reminders are based on the expiry date.'}
              </p>
            </div>
            {scanError && <div className="banner banner-warn">{scanError}</div>}
            {scan?.provider === 'dev' && (
              <div className="banner banner-warn">Development mode: real OCR isn't connected on this server, so the scan returned a sample date. Change it to the real one.</div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
              {previewUrl && (
                <section className="card" style={{ flex: '1 1 340px', padding: 20 }} aria-label="Your document">
                  <div className="scan-frame">{file?.type === 'application/pdf' ? <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: 'var(--muted)' }}>PDF document</div> : <img src={previewUrl} alt="The document you uploaded" />}</div>
                  {scan?.suggestion && (
                    <p className="hint" style={{ margin: '12px 0 0' }}>
                      Found: <span className="mono">“{scan.suggestion.raw}”</span>
                    </p>
                  )}
                  <div className="banner" style={{ marginTop: 14 }}>
                    <IconLock size={18} style={{ color: 'var(--teal)', flex: 'none', marginTop: 1 }} />
                    <span>This preview is on your device only. The server didn't keep the file.</span>
                  </div>
                </section>
              )}

              <section className="card" style={{ flex: '1 1 440px', padding: 24, display: 'grid', gap: 18 }} aria-label="Document details">
                <div className="field">
                  <label htmlFor="type">Document type</label>
                  <select id="type" className="select" value={type} onChange={(e) => { setType(e.target.value as DocumentType); setGraceDays(null); }}>
                    {DOCUMENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {EXPIRY_RULES[t].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="holder">{type === 'trade_licence' || type === 'tenancy_contract' ? 'Name on the document' : 'Holder'}</label>
                  <input id="holder" className="input" value={holderName} onChange={(e) => setHolderName(e.target.value)} placeholder={type === 'trade_licence' || type === 'tenancy_contract' ? 'Company' : 'Full name'} required={!(type === 'trade_licence' || type === 'tenancy_contract')} maxLength={120} />
                </div>

                <motion.div
                  className="field"
                  initial={scan?.suggestion ? { backgroundColor: 'rgba(94,196,182,0.35)' } : false}
                  animate={{ backgroundColor: 'rgba(253,246,238,1)' }}
                  transition={{ duration: 1.2 }}
                  style={{ padding: 16, margin: '0 -8px', borderRadius: 12, border: '1px solid #F2D9BF' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <label htmlFor="expiry" style={{ fontWeight: 600, color: 'var(--ink)' }}>
                      Expiry date
                    </label>
                    {scan?.suggestion && <span style={{ fontSize: 12, color: 'var(--amber)', fontWeight: 500 }}>{lowConfidence ? 'Not sure about this one, please check' : 'Please confirm this one'}</span>}
                  </div>
                  <input id="expiry" type="date" className="input mono" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} required style={{ minHeight: 52, fontSize: 18, borderColor: 'var(--amber-dot)' }} />
                  {daysLeft !== null && validDate && (
                    <div style={{ fontSize: 13, color: 'var(--ink-2)' }}>
                      {daysLeft >= 0 ? (
                        <>
                          That's <strong style={{ color: daysLeft <= 30 ? 'var(--amber)' : 'var(--ink)' }}>{daysLeft === 0 ? 'today' : `${daysLeft} days from today`}</strong> ({formatDisplayDate(expiresOn as ISODate)}).
                        </>
                      ) : (
                        <>
                          That date has <strong style={{ color: 'var(--red)' }}>already passed</strong> ({-daysLeft} days ago).
                        </>
                      )}{' '}
                      {rule.fineSummary}
                    </div>
                  )}
                  {scan && scan.candidates.length > 1 && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <span className="hint">Other dates found:</span>
                      {scan.candidates
                        .filter((c) => c.date !== expiresOn)
                        .slice(0, 4)
                        .map((c) => (
                          <button key={c.date + c.raw} type="button" className="btn btn-secondary" style={{ minHeight: 32, padding: '0 10px', fontSize: 12 }} onClick={() => setExpiresOn(c.date)}>
                            {formatDisplayDate(c.date)}
                          </button>
                        ))}
                    </div>
                  )}
                </motion.div>

                {rule.graceDayOptions.length > 0 && (
                  <div className="field">
                    <label htmlFor="grace">Grace period after expiry</label>
                    <select id="grace" className="select" value={graceDays ?? rule.defaultGraceDays ?? ''} onChange={(e) => setGraceDays(Number(e.target.value))}>
                      {rule.graceDayOptions.map((g) => (
                        <option key={g} value={g}>
                          {g} days{g === rule.defaultGraceDays ? ' (most visas)' : ''}
                        </option>
                      ))}
                    </select>
                    <span className="hint">Some visa categories (e.g. Golden and Green visas) get longer grace periods.</span>
                  </div>
                )}

                <div className="field">
                  <label htmlFor="docno">
                    Document number <span style={{ fontWeight: 400, color: 'var(--muted)' }}>(optional)</span>
                  </label>
                  <input id="docno" className="input mono" value={documentNumber} onChange={(e) => setDocumentNumber(e.target.value)} maxLength={60} autoComplete="off" />
                  <span className="hint">Stored masked. Only the last 4 characters are kept.</span>
                </div>

                {me?.features.email && (
                <div className="field">
                  <label htmlFor="recipient">Send reminders to</label>
                  <input id="recipient" type="email" className="input" value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="name@company.com" />
                  <span className="hint">{me?.company.isDemo ? 'In the sample company, reminders are recorded but not emailed.' : 'You can add more people later.'}</span>
                </div>
                )}

                {saveError && (
                  <p role="alert" className="error-text" style={{ margin: 0 }}>
                    {saveError}
                  </p>
                )}
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button type="submit" className="btn btn-primary btn-lg" style={{ flex: '1 1 auto' }} disabled={saving}>
                    {saving ? 'Saving…' : scan ? 'Looks right, save it' : 'Save document'}
                  </button>
                  {scan && (
                    <button type="button" className="btn btn-secondary btn-lg" onClick={() => { setScan(null); setFile(null); setPreviewUrl(null); setExpiresOn(''); setStep('pick'); }}>
                      Scan again
                    </button>
                  )}
                </div>
              </section>
            </div>
          </motion.form>
        )}

        {step === 'saved' && (
          <motion.section key="saved" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.35, ease }} style={{ display: 'grid', placeItems: 'center', gap: 16, padding: '64px 0', textAlign: 'center' }} aria-live="polite">
            <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }} style={{ width: 72, height: 72, borderRadius: 36, background: 'var(--teal)', display: 'grid', placeItems: 'center', color: '#fff' }}>
              <motion.svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.2, duration: 0.45 }} />
              </motion.svg>
            </motion.div>
            <h1 style={{ fontSize: 28 }}>Saved. Reminders are set.</h1>
            {savedId && (
              <Link to={`/app/documents/${savedId}`} className="btn btn-secondary">
                <IconCheck size={16} />
                View document
              </Link>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}
