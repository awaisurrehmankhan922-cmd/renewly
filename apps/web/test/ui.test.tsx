import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { getStatus, parseISODate } from '@renewly/core';
import { StatusPill } from '../src/components/ui.tsx';
import { DocumentList } from '../src/components/DocumentList.tsx';
import type { Doc } from '../src/lib/api.ts';

const today = parseISODate('2026-12-03');

function doc(over: Partial<Doc> & Pick<Doc, 'expiresOn' | 'type'>): Doc {
  return {
    id: crypto.randomUUID(),
    typeLabel: over.type === 'trade_licence' ? 'Trade licence' : 'Residence visa',
    holderName: 'Ravi Menon',
    graceDays: null,
    graceDayOptions: [],
    maskedNumber: null,
    source: 'scan',
    addedOn: today,
    recipients: [],
    reminderOffsets: [90, 30, 7, 0],
    notes: null,
    status: getStatus({ type: over.type, expiresOn: over.expiresOn }, today),
    fine: { summary: over.type === 'trade_licence' ? 'Late renewal fees vary by emirate and free zone.' : 'AED 50 per day', sourceUrl: null, sourceLabel: null },
    ...over,
  };
}

describe('StatusPill', () => {
  it('labels each state in plain words', () => {
    const { rerender } = render(<StatusPill status={getStatus({ type: 'passport', expiresOn: parseISODate('2026-12-09') }, today)} />);
    expect(screen.getByText('6 days left').className).toContain('pill-due_30');
    rerender(<StatusPill status={getStatus({ type: 'residence_visa', expiresOn: parseISODate('2026-11-26') }, today)} />);
    expect(screen.getByText('In grace period').className).toContain('pill-expired');
    rerender(<StatusPill status={getStatus({ type: 'passport', expiresOn: parseISODate('2026-11-26') }, today)} />);
    expect(screen.getByText('Expired 7 days ago')).toBeTruthy();
  });
});

describe('DocumentList', () => {
  it('shows the fine start date, or says it varies, and links to each document', () => {
    const visa = doc({ type: 'residence_visa', expiresOn: parseISODate('2026-12-09') });
    const licence = doc({ type: 'trade_licence', expiresOn: parseISODate('2026-12-15'), holderName: 'Company' });
    render(
      <MemoryRouter>
        <DocumentList docs={[visa, licence]} />
      </MemoryRouter>,
    );
    expect(screen.getByText('09 JAN 2027')).toBeTruthy();
    expect(screen.getByText('Varies by authority')).toBeTruthy();
    const links = screen.getAllByRole('link', { name: /Residence visa/ });
    expect(links[0]!.getAttribute('href')).toBe(`/app/documents/${visa.id}`);
  });
});
