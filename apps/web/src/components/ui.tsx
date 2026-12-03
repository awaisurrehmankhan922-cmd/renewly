import { useEffect, useRef, useState } from 'react';
import { animate, useInView, useReducedMotion } from 'motion/react';
import { describeDaysLeft, formatDisplayDate, type DocumentStatus, type ISODate, type StatusBand } from '@renewly/core';

export const BAND_COLOR: Record<StatusBand, string> = {
  expired: '#B42318',
  due_30: '#D9730D',
  due_90: '#8A8F98',
  ok: '#0E5E5A',
};

export function StatusPill({ status }: { status: DocumentStatus }) {
  const label = status.inGracePeriod ? 'In grace period' : describeDaysLeft(status.daysLeft);
  return <span className={`pill pill-${status.band}`}>{label}</span>;
}

export function DateText({ date }: { date: ISODate }) {
  return (
    <time className="mono" dateTime={date} style={{ fontSize: 13 }}>
      {formatDisplayDate(date).toUpperCase()}
    </time>
  );
}

/** Counts up from 0 when it scrolls into view. Shows the final number immediately with reduced motion. */
export function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  useEffect(() => {
    if (reduce) {
      setShown(value);
      return;
    }
    if (!inView) return;
    const controls = animate(0, value, { duration: 0.9, ease: [0.2, 0.8, 0.2, 1], onUpdate: (v) => setShown(Math.round(v)) });
    return () => controls.stop();
  }, [value, inView, reduce]);
  return (
    <span ref={ref} aria-label={String(value)}>
      <span aria-hidden="true">{shown}</span>
    </span>
  );
}

export function Skeleton({ height = 18, width = '100%' }: { height?: number; width?: number | string }) {
  return <div className="skeleton" style={{ height, width }} />;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="card" style={{ padding: 20, display: 'flex', gap: 16, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <span style={{ color: 'var(--red)' }}>{message}</span>
      {onRetry && (
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
