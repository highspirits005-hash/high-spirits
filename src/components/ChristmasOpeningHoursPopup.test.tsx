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
  getSimulatedFestiveDate,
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

describe('Two-stage festive schedule & date eligibility (Australia/Perth)', () => {
  it('verifies exact UTC boundaries for 21 Dec, 28 Dec, and post-2 Jan AWST', () => {
    expect(CHRISTMAS_POPUP_START_MS).toBe(Date.parse('2026-12-21T00:00:00+08:00'));
    expect(NEW_YEAR_POPUP_START_MS).toBe(Date.parse('2026-12-28T00:00:00+08:00'));
    expect(NEW_YEAR_POPUP_EXPIRY_MS).toBe(Date.parse('2027-01-03T00:00:00+08:00'));
  });

  it('evaluates every required scheduled date from 20 Dec 2026 through 3 Jan 2027', () => {
    const cases: Array<[string, 'christmas' | 'new_year' | null]> = [
      ['2026-12-20T12:00:00+08:00', null],
      ['2026-12-20T23:59:59+08:00', null],
      ['2026-12-21T00:00:00+08:00', 'christmas'],
      ['2026-12-22T12:00:00+08:00', 'christmas'],
      ['2026-12-23T12:00:00+08:00', 'christmas'],
      ['2026-12-24T00:00:00+08:00', 'christmas'],
      ['2026-12-25T12:00:00+08:00', 'christmas'],
      ['2026-12-26T18:00:00+08:00', 'christmas'],
      ['2026-12-27T23:59:59+08:00', 'christmas'],
      ['2026-12-28T00:00:00+08:00', 'new_year'],
      ['2026-12-31T21:00:00+08:00', 'new_year'],
      ['2027-01-01T12:00:00+08:00', 'new_year'],
      ['2027-01-02T23:59:59+08:00', 'new_year'],
      ['2027-01-03T00:00:00+08:00', null],
    ];

    for (const [iso, expected] of cases) {
      expect(getScheduledFestiveStage(new Date(iso))).toBe(expected);
    }

    // UTC boundary checks independent of host timezone
    expect(getScheduledFestiveStage(new Date('2026-12-20T15:59:59Z'))).toBeNull();
    expect(getScheduledFestiveStage(new Date('2026-12-20T16:00:00Z'))).toBe('christmas');
    expect(getScheduledFestiveStage(new Date('2026-12-27T15:59:59Z'))).toBe('christmas');
    expect(getScheduledFestiveStage(new Date('2026-12-27T16:00:00Z'))).toBe('new_year');
    expect(getScheduledFestiveStage(new Date('2027-01-02T15:59:59Z'))).toBe('new_year');
    expect(getScheduledFestiveStage(new Date('2027-01-02T16:00:00Z'))).toBeNull();
  });

  it('supports dev preview and date simulation while production strictly ignores bypasses', () => {
    const dec20 = new Date('2026-12-20T11:00:00+08:00');
    const jan3 = new Date('2027-01-03T09:00:00+08:00');

    // Production ignores ?festivePreview and ?festiveDate
    expect(
      resolveFestivePopupStage(dec20, {
        devPreview: false,
        search: '?festivePreview=new-year',
      }).stage,
    ).toBeNull();
    expect(
      resolveFestivePopupStage(dec20, {
        devPreview: false,
        search: '?festiveDate=2026-12-25',
      }).stage,
    ).toBeNull();
    expect(getSimulatedFestiveDate('?festiveDate=2026-12-25', false)).toBeNull();

    // Dev ?festivePreview allows testing both popups immediately
    expect(
      resolveFestivePopupStage(dec20, {
        devPreview: true,
        search: '?festivePreview=christmas',
      }),
    ).toMatchObject({ stage: 'christmas', isForcedPreview: true });

    expect(
      resolveFestivePopupStage(dec20, {
        devPreview: true,
        search: '?festivePreview=new-year',
      }),
    ).toMatchObject({ stage: 'new_year', isForcedPreview: true });

    // Dev ?festiveDate simulates any scheduled date accurately
    expect(
      resolveFestivePopupStage(dec20, {
        devPreview: true,
        search: '?festiveDate=2026-12-20',
      }).stage,
    ).toBeNull();
    expect(
      resolveFestivePopupStage(dec20, {
        devPreview: true,
        search: '?festiveDate=2026-12-21',
      }).stage,
    ).toBe('christmas');
    expect(
      resolveFestivePopupStage(dec20, {
        devPreview: true,
        search: '?festiveDate=2026-12-25',
      }).stage,
    ).toBe('christmas');
    expect(
      resolveFestivePopupStage(dec20, {
        devPreview: true,
        search: '?festiveDate=2026-12-28',
      }).stage,
    ).toBe('new_year');
    expect(
      resolveFestivePopupStage(dec20, {
        devPreview: true,
        search: '?festiveDate=2027-01-03',
      }).stage,
    ).toBeNull();

    // Default dev preview stops after 2 January 2027
    expect(resolveFestivePopupStage(jan3, { devPreview: true }).stage).toBeNull();

    expect(msUntilNextScheduleCheck(new Date('2026-12-20T23:59:50+08:00'))).toBe(10_000);
    expect(msUntilNextScheduleCheck(new Date('2026-12-27T23:59:50+08:00'))).toBe(10_000);
    expect(msUntilNextScheduleCheck(new Date('2027-01-02T23:59:50+08:00'))).toBe(10_000);
  });
});

describe('ChristmasOpeningHoursPopup component & 3-second appearance delay', () => {
  it('waits 3 seconds before displaying and cleans up timers on unmount', async () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const { unmount } = renderWithProviders(
      <ChristmasOpeningHoursPopup
        nowProvider={() => new Date('2026-12-21T11:30:00+08:00')}
      />,
    );

    // Must not appear prematurely before 3 seconds
    await new Promise((r) => setTimeout(r, 2400));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Appears after 3 seconds
    await waitFor(
      () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
      { timeout: 2500 },
    );

    unmount();
    expect(clearTimeoutSpy).toHaveBeenCalled();
  });

  it('displays exact Christmas popup content and :00 timings during 21–27 Dec 2026', async () => {
    renderWithProviders(
      <ChristmasOpeningHoursPopup
        nowProvider={() => new Date('2026-12-21T11:30:00+08:00')}
      />,
    );

    await waitFor(
      () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
      { timeout: 5000 },
    );

    const dialogs = screen.getAllByRole('dialog');
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0]).toHaveAttribute('data-festive-stage', 'christmas');

    expect(screen.getByText('Christmas Opening Hours')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: "We're Open!" })).toBeInTheDocument();
    expect(screen.getByText('Thursday 24th & Friday 25th December')).toBeInTheDocument();
    expect(screen.getByText('11:00 AM – 9:00 PM')).toBeInTheDocument();
    expect(screen.getByText('Saturday 26th & Sunday 27th December')).toBeInTheDocument();
    expect(screen.getByText('5:00 PM – 9:00 PM')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Come celebrate the festive season with us. We look forward to welcoming you!',
      ),
    ).toBeInTheDocument();
  });

  it('displays exact New Year popup content and :00 dinner timings during 28 Dec 2026 – 2 Jan 2027', async () => {
    renderWithProviders(
      <ChristmasOpeningHoursPopup
        nowProvider={() => new Date('2026-12-28T09:00:00+08:00')}
      />,
    );

    await waitFor(
      () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
      { timeout: 5000 },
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
    expect(screen.getByText('5:00 PM – 9:00 PM')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Welcome the New Year with great food, good times and festive cheer. We look forward to celebrating with you!',
      ),
    ).toBeInTheDocument();
  });

  it('keeps dismissal independent between Christmas and New Year and survives storage errors', async () => {
    const { unmount } = renderWithProviders(
      <ChristmasOpeningHoursPopup
        nowProvider={() => new Date('2026-12-27T20:00:00+08:00')}
      />,
    );

    await waitFor(
      () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
      { timeout: 5000 },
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

    // New Year stage still opens in the same session on 28 December
    renderWithProviders(
      <ChristmasOpeningHoursPopup
        nowProvider={() => new Date('2026-12-28T00:05:00+08:00')}
      />,
    );
    await waitFor(
      () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
      { timeout: 5000 },
    );
    expect(screen.getByRole('dialog')).toHaveAttribute('data-festive-stage', 'new_year');
    unmount();

    // Storage access errors on sessionStorage (e.g. strict privacy mode) never break rendering or closing
    const originalSessionStorage = window.sessionStorage;
    Object.defineProperty(window, 'sessionStorage', {
      configurable: true,
      get() {
        throw new DOMException('Blocked', 'SecurityError');
      },
    });

    try {
      renderWithProviders(
        <ChristmasOpeningHoursPopup
          nowProvider={() => new Date('2026-12-29T12:00:00+08:00')}
        />,
      );
      await waitFor(
        () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
        { timeout: 5000 },
      );
      fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));
      await waitFor(
        () => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
        { timeout: 3000 },
      );
    } finally {
      Object.defineProperty(window, 'sessionStorage', {
        configurable: true,
        value: originalSessionStorage,
      });
    }
  });

  it('stays visible indefinitely across scroll/interaction events with no auto-dismiss timer until Close (X) is clicked', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

    renderWithProviders(
      <ChristmasOpeningHoursPopup
        nowProvider={() => new Date('2026-12-25T12:00:00+08:00')}
      />,
    );

    // Appears after 3 seconds
    await waitFor(
      () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
      { timeout: 5000 },
    );
    expect(setTimeoutSpy.mock.calls.map(([, delay]) => delay)).toContain(3000);

    // Clear spy after open and verify no auto-dismiss timer is scheduled after display
    setTimeoutSpy.mockClear();

    // Remains visible across scroll/interaction events and extra elapsed time
    fireEvent.scroll(window, { target: { scrollY: 400 } });
    fireEvent.pointerDown(document.body);
    await new Promise((r) => setTimeout(r, 1500));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(
      setTimeoutSpy.mock.calls.some(
        ([, delay]) => typeof delay === 'number' && delay >= 4000 && delay <= 60_000,
      ),
    ).toBe(false);

    // Closes only when visitor clicks the Close (X) button
    fireEvent.click(
      screen.getByRole('button', { name: /close christmas opening hours announcement/i }),
    );
    expect(sessionStorage.getItem(FESTIVE_DISMISS_KEYS.christmas)).toBe('true');
    await waitFor(
      () => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      { timeout: 3000 },
    );
  });

  it('transitions automatically from Christmas to New Year and expires after 2 Jan in an active tab', async () => {
    let current = new Date('2026-12-27T23:59:59+08:00');
    const { unmount } = renderWithProviders(
      <ChristmasOpeningHoursPopup nowProvider={() => current} />,
    );

    await waitFor(
      () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
      { timeout: 5000 },
    );
    expect(screen.getByRole('dialog')).toHaveAttribute('data-festive-stage', 'christmas');

    current = new Date('2026-12-28T00:00:01+08:00');
    await waitFor(
      () =>
        expect(screen.getByRole('dialog')).toHaveAttribute(
          'data-festive-stage',
          'new_year',
        ),
      { timeout: 9000 },
    );
    unmount();

    sessionStorage.clear();
    let endCurrent = new Date('2027-01-02T23:59:59+08:00');
    renderWithProviders(<ChristmasOpeningHoursPopup nowProvider={() => endCurrent} />);

    await waitFor(
      () => expect(screen.getByRole('dialog')).toBeInTheDocument(),
      { timeout: 5000 },
    );

    endCurrent = new Date('2027-01-03T00:00:01+08:00');
    await waitFor(
      () => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      { timeout: 4000 },
    );
  });

  it('supports controlled responsive rendering for both stages across mobile, tablet, and desktop widths', () => {
    const viewports: Array<[number, number]> = [
      [320, 568],
      [360, 640],
      [375, 812],
      [390, 844],
      [430, 932],
      [768, 1024],
      [1024, 768],
      [1280, 800],
      [1440, 900],
      [1920, 1080],
    ];

    for (const stage of ['christmas', 'new_year'] as const) {
      for (const [width, height] of viewports) {
        Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
        Object.defineProperty(window, 'innerHeight', { value: height, configurable: true });

        const { unmount } = renderWithProviders(
          <ChristmasOpeningHoursPopup
            isOpen
            onClose={() => {}}
            devPreview
            previewStage={stage}
            nowProvider={() => new Date('2026-12-20T11:00:00+08:00')}
          />,
        );

        const dialog = screen.getByRole('dialog');
        expect(dialog).toHaveAttribute('data-festive-stage', stage);
        expect(dialog.className).toContain('hs-xmas-card');
        expect(dialog.querySelector('.hs-xmas-scroll')).not.toBeNull();
        expect(screen.getByRole('button', { name: /close/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /^continue$/i })).toBeInTheDocument();
        unmount();
      }
    }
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
    await new Promise((r) => setTimeout(r, 3200));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is mounted once in src/App.tsx and keeps Footer regular opening hours unchanged', () => {
    const appSource = readFileSync(resolve(__dirname, '..', 'App.tsx'), 'utf8');
    const matches = appSource.match(/<ChristmasOpeningHoursPopup\b/g) ?? [];
    expect(matches).toHaveLength(1);

    const footerSource = readFileSync(resolve(__dirname, 'Footer.tsx'), 'utf8');
    expect(footerSource).toContain('11:30 AM - 2:30 PM (Wed-Fri)');
  });
});
