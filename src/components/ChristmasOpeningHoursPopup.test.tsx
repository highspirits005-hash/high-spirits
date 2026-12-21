import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { CartProvider, useCart } from '@/context/CartContext';
import { WalkInPopupProvider, useWalkInPopup } from '@/context/WalkInPopupContext';
import ChristmasOpeningHoursPopup from './ChristmasOpeningHoursPopup';
import {
  CHRISTMAS_POPUP_START_MS,
  FESTIVE_DISMISS_KEYS,
  NEW_YEAR_POPUP_EXPIRY_MS,
  NEW_YEAR_POPUP_START_MS,
  getScheduledFestiveStage,
  msUntilNextScheduleCheck,
  resolveFestivePopupStage,
} from '@/lib/christmasOpeningHours';

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <CartProvider>
      <WalkInPopupProvider>{ui}</WalkInPopupProvider>
    </CartProvider>,
  );
}

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Two-stage festive schedule & automatic transition (Australia/Perth)', () => {
  it('verifies exact UTC timestamps for 24 Dec, 28 Dec, and post-2 Jan AWST boundaries', () => {
    expect(CHRISTMAS_POPUP_START_MS).toBe(Date.parse('2026-12-24T00:00:00+08:00'));
    expect(NEW_YEAR_POPUP_START_MS).toBe(Date.parse('2026-12-28T00:00:00+08:00'));
    expect(NEW_YEAR_POPUP_EXPIRY_MS).toBe(Date.parse('2027-01-03T00:00:00+08:00'));
  });

  it('returns null before 24 December 2026 and after 2 January 2027', () => {
    expect(getScheduledFestiveStage(new Date('2026-12-21T11:00:00+08:00'))).toBeNull();
    expect(getScheduledFestiveStage(new Date('2026-12-23T23:59:59+08:00'))).toBeNull();
    expect(getScheduledFestiveStage(new Date('2027-01-03T00:00:00+08:00'))).toBeNull();
    expect(getScheduledFestiveStage(new Date('2027-01-02T16:00:00Z'))).toBeNull();
  });

  it('shows only Christmas stage from 24–27 Dec and transitions cleanly to New Year stage on 28 Dec–2 Jan', () => {
    // 24–27 Dec AWST -> 'christmas'
    expect(getScheduledFestiveStage(new Date('2026-12-24T00:00:00+08:00'))).toBe('christmas');
    expect(getScheduledFestiveStage(new Date('2026-12-25T15:00:00+08:00'))).toBe('christmas');
    expect(getScheduledFestiveStage(new Date('2026-12-26T18:00:00+08:00'))).toBe('christmas');
    expect(getScheduledFestiveStage(new Date('2026-12-27T23:59:59+08:00'))).toBe('christmas');

    // Exact transition boundary: 27 Dec 23:59:59 -> 28 Dec 00:00:00 AWST
    expect(getScheduledFestiveStage(new Date('2026-12-27T15:59:59Z'))).toBe('christmas');
    expect(getScheduledFestiveStage(new Date('2026-12-27T16:00:00Z'))).toBe('new_year');

    // 28 Dec – 2 Jan AWST -> 'new_year'
    expect(getScheduledFestiveStage(new Date('2026-12-28T00:00:00+08:00'))).toBe('new_year');
    expect(getScheduledFestiveStage(new Date('2026-12-31T21:00:00+08:00'))).toBe('new_year');
    expect(getScheduledFestiveStage(new Date('2027-01-01T12:00:00+08:00'))).toBe('new_year');
    expect(getScheduledFestiveStage(new Date('2027-01-02T23:59:59+08:00'))).toBe('new_year');

    // Exact expiry boundary: 2 Jan 23:59:59 -> 3 Jan 00:00:00 AWST
    expect(getScheduledFestiveStage(new Date('2027-01-02T15:59:59Z'))).toBe('new_year');
    expect(getScheduledFestiveStage(new Date('2027-01-02T16:00:00Z'))).toBeNull();
  });

  it('supports dev preview for both popups without altering production schedule', () => {
    const dec21 = new Date('2026-12-21T11:00:00+08:00');
    const jan3 = new Date('2027-01-03T09:00:00+08:00');

    // Production ignores dev preview query params
    expect(
      resolveFestivePopupStage(dec21, {
        devPreview: false,
        search: '?festivePreview=new-year',
      }),
    ).toEqual({ stage: null, isForcedPreview: false });

    // Dev query overrides let developers preview either popup immediately
    expect(
      resolveFestivePopupStage(dec21, {
        devPreview: true,
        search: '?festivePreview=christmas',
      }),
    ).toEqual({ stage: 'christmas', isForcedPreview: true });

    expect(
      resolveFestivePopupStage(dec21, {
        devPreview: true,
        search: '?festivePreview=new-year',
      }),
    ).toEqual({ stage: 'new_year', isForcedPreview: true });

    expect(
      resolveFestivePopupStage(dec21, {
        devPreview: true,
        search: '?festivePreview=schedule',
      }),
    ).toEqual({ stage: null, isForcedPreview: false });

    // Default dev preview stops after 2 January 2027 unless explicitly forced
    expect(resolveFestivePopupStage(jan3, { devPreview: true })).toEqual({
      stage: null,
      isForcedPreview: false,
    });

    expect(msUntilNextScheduleCheck(new Date('2026-12-27T23:59:50+08:00'))).toBe(10_000);
    expect(msUntilNextScheduleCheck(new Date('2027-01-02T23:59:50+08:00'))).toBe(10_000);
  });
});

describe('ChristmasOpeningHoursPopup two-stage component behaviour', () => {
  it('renders only the Christmas popup content during 24–27 Dec 2026', async () => {
    renderWithProviders(
      <ChristmasOpeningHoursPopup
        nowProvider={() => new Date('2026-12-24T11:30:00+08:00')}
      />,
    );

    await waitFor(
      () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
      { timeout: 3000 },
    );

    const dialogs = screen.getAllByRole('dialog');
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0]).toHaveAttribute('data-festive-stage', 'christmas');

    expect(screen.getByText('Christmas Opening Hours')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: "We're Open!" })).toBeInTheDocument();
    expect(
      screen.getByText('Thursday 24th & Friday 25th December'),
    ).toBeInTheDocument();
    expect(screen.getByText('11 AM – 9 PM')).toBeInTheDocument();
    expect(
      screen.getByText('Saturday 26th & Sunday 27th December'),
    ).toBeInTheDocument();
    expect(screen.getByText('5 PM – 9 PM')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Come celebrate the festive season with us. We look forward to welcoming you!',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Celebrate the New Year With Us!/i)).not.toBeInTheDocument();
  });

  it('renders only the New Year popup content during 28 Dec 2026 – 2 Jan 2027', async () => {
    renderWithProviders(
      <ChristmasOpeningHoursPopup
        nowProvider={() => new Date('2026-12-28T09:00:00+08:00')}
      />,
    );

    await waitFor(
      () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
      { timeout: 3000 },
    );

    const dialogs = screen.getAllByRole('dialog');
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0]).toHaveAttribute('data-festive-stage', 'new_year');

    expect(
      screen.getByRole('heading', { name: 'Celebrate the New Year With Us!' }),
    ).toBeInTheDocument();
    expect(screen.getByText("We're Open Until 2nd January!")).toBeInTheDocument();
    expect(screen.getByText('Lunch (Wednesday–Friday)')).toBeInTheDocument();
    expect(screen.getByText('11:30 AM – 2:30 PM')).toBeInTheDocument();
    expect(screen.getByText('Dinner (Monday–Sunday)')).toBeInTheDocument();
    expect(screen.getByText('5 PM – 9 PM')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Welcome the New Year with great food, good times and festive cheer. We look forward to celebrating with you!',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('Christmas Opening Hours')).not.toBeInTheDocument();
  });

  it('dismissing the Christmas popup does NOT prevent the New Year popup from appearing on 28 December', async () => {
    const { unmount } = renderWithProviders(
      <ChristmasOpeningHoursPopup
        nowProvider={() => new Date('2026-12-27T20:00:00+08:00')}
      />,
    );

    await waitFor(
      () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
      { timeout: 3000 },
    );

    fireEvent.click(
      screen.getByRole('button', { name: /close christmas opening hours announcement/i }),
    );
    expect(sessionStorage.getItem(FESTIVE_DISMISS_KEYS.christmas)).toBe('true');
    expect(sessionStorage.getItem(FESTIVE_DISMISS_KEYS.new_year)).toBeNull();

    await waitFor(
      () => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      { timeout: 3000 },
    );
    unmount();

    // Same browser session moves into 28 December -> New Year popup MUST appear!
    renderWithProviders(
      <ChristmasOpeningHoursPopup
        nowProvider={() => new Date('2026-12-28T00:05:00+08:00')}
      />,
    );
    await waitFor(
      () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
      { timeout: 3000 },
    );
    expect(screen.getByRole('dialog')).toHaveAttribute('data-festive-stage', 'new_year');

    // Dismissing New Year popup suppresses only New Year popup in same session
    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));
    expect(sessionStorage.getItem(FESTIVE_DISMISS_KEYS.new_year)).toBe('true');
  });

  it('automatically transitions at 27->28 Dec midnight and expires at 2->3 Jan midnight in an active tab', async () => {
    let current = new Date('2026-12-27T23:59:59+08:00');
    const { unmount } = renderWithProviders(
      <ChristmasOpeningHoursPopup nowProvider={() => current} />,
    );

    await waitFor(
      () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
      { timeout: 3000 },
    );
    expect(screen.getByRole('dialog')).toHaveAttribute('data-festive-stage', 'christmas');

    // Crosses midnight into 28 December -> transitions to New Year stage
    current = new Date('2026-12-28T00:00:01+08:00');
    await waitFor(
      () =>
        expect(screen.getByRole('dialog')).toHaveAttribute(
          'data-festive-stage',
          'new_year',
        ),
      { timeout: 4000 },
    );
    unmount();

    // Crosses midnight after 2 January -> neither popup shows
    sessionStorage.clear();
    let endCurrent = new Date('2027-01-02T23:59:59+08:00');
    renderWithProviders(<ChristmasOpeningHoursPopup nowProvider={() => endCurrent} />);

    await waitFor(
      () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
      { timeout: 3000 },
    );
    expect(screen.getByRole('dialog')).toHaveAttribute('data-festive-stage', 'new_year');

    endCurrent = new Date('2027-01-03T00:00:01+08:00');
    await waitFor(
      () => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      { timeout: 3000 },
    );
  });

  it('allows immediate dev preview of both Christmas and New Year popups on 21 December', async () => {
    const { unmount } = renderWithProviders(
      <ChristmasOpeningHoursPopup
        devPreview
        previewStage="christmas"
        nowProvider={() => new Date('2026-12-21T11:00:00+08:00')}
      />,
    );

    await waitFor(
      () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
      { timeout: 3000 },
    );
    expect(screen.getByRole('dialog')).toHaveAttribute('data-festive-stage', 'christmas');
    unmount();

    renderWithProviders(
      <ChristmasOpeningHoursPopup
        devPreview
        previewStage="new_year"
        nowProvider={() => new Date('2026-12-21T11:00:00+08:00')}
      />,
    );
    await waitFor(
      () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
      { timeout: 3000 },
    );
    expect(screen.getByRole('dialog')).toHaveAttribute('data-festive-stage', 'new_year');
  });

  it('avoids stacking simultaneously when WalkInPopup or Cart is already open', async () => {
    const OpenOverlayTrigger = () => {
      const { openPopup } = useWalkInPopup();
      const { setIsOpen } = useCart();
      return (
        <div>
          <button type="button" onClick={openPopup}>
            Open WalkIn
          </button>
          <button type="button" onClick={() => setIsOpen(true)}>
            Open Cart
          </button>
        </div>
      );
    };

    renderWithProviders(
      <>
        <OpenOverlayTrigger />
        <ChristmasOpeningHoursPopup
          nowProvider={() => new Date('2026-12-29T12:00:00+08:00')}
        />
      </>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open WalkIn' }));
    await new Promise((r) => setTimeout(r, 1100));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is mounted exactly once in src/App.tsx and preserves Footer regular opening hours', () => {
    const appSource = readFileSync(resolve(__dirname, '..', 'App.tsx'), 'utf8');
    const matches = appSource.match(/<ChristmasOpeningHoursPopup\b/g) ?? [];
    expect(matches).toHaveLength(1);

    const footerSource = readFileSync(resolve(__dirname, 'Footer.tsx'), 'utf8');
    expect(footerSource).toContain('11:30 AM - 2:30 PM (Wed-Fri)');
  });
});
