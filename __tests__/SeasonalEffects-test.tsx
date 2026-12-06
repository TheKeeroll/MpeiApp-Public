import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {NativeModules} from 'react-native';
import {getMoscowDate} from '../src/Common/MoscowDate';
import type {LoyaltyCatalogItem} from '../src/Loyalty/LoyaltyCatalog';
import {LoyaltyService} from '../src/Loyalty/LoyaltyService';
import {easterWindow, parseOcaEasterDates, seasonalEffectForDate} from '../src/Seasonal/SeasonalCalendar';
import {supportsSeasonalEffects} from '../src/Seasonal/SeasonalDevice';
import {isSeasonalHoliday} from '../src/Seasonal/SeasonalEffectsCatalog';
import {SeasonalEffectsProvider, useSeasonalEffects} from '../src/Seasonal/SeasonalEffectsPreferences';
import {exclusionOpacity} from '../src/Seasonal/SeasonalOverlay';
import {activeSeasonalRoute, canShowSeasonalEffectsOnRoute} from '../src/Seasonal/SeasonalRoutes';
import {createSeasonalParticles, seasonalProfiles} from '../src/Seasonal/SeasonalSprites';

const mockStorage = new Map<string, string>();
const mockOwned = new Set<string>();
jest.mock('@react-navigation/native', () => ({NavigationRouteContext: require('react').createContext(undefined)}));
jest.mock('react-native-paper', () => ({useTheme: () => ({dark: true})}));
jest.mock('react-native-safe-area-context', () => ({useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0})}));
jest.mock('../src/Common/Globals', () => ({
  mStorage: {getString: (key: string) => mockStorage.get(key), set: (key: string, value: string) => mockStorage.set(key, value)},
}));
jest.mock('../src/Loyalty/LoyaltyProvider', () => ({
  useLoyalty: () => ({isCatalogItemOwned: (item: LoyaltyCatalogItem) => item.price === 0 || mockOwned.has(item.id)}),
}));

const allHolidays = () => true;
const noHolidays = () => false;

describe('seasonal calendar', () => {
  it.each([
    ['30.11.2026', 'autumn'], ['01.12.2026', 'winter'],
    ['24.12.2026', 'winter'], ['25.12.2026', 'new-year'],
    ['31.12.2026', 'new-year'], ['01.01.2027', 'new-year'],
    ['07.01.2027', 'new-year'], ['08.01.2027', 'winter'],
    ['10.02.2027', 'winter'], ['11.02.2027', 'valentine'],
    ['17.02.2027', 'valentine'], ['18.02.2027', 'winter'],
    ['29.02.2028', 'winter'], ['01.03.2028', 'spring'],
    ['31.05.2027', 'spring'], ['01.06.2027', undefined],
    ['31.08.2027', undefined], ['01.09.2027', 'autumn'],
    ['26.10.2027', 'autumn'], ['27.10.2027', 'halloween'],
    ['02.11.2027', 'halloween'], ['03.11.2027', 'autumn'],
    ['03.04.2026', 'spring'], ['04.04.2026', 'easter'],
    ['13.04.2026', 'easter'], ['14.04.2026', 'spring'],
  ])('selects the profile at %s with holiday access', (date, effect) => {
    expect(seasonalEffectForDate(date, allHolidays)).toBe(effect);
  });

  it('uses the season for a locked holiday, using the Moscow date', () => {
    expect(seasonalEffectForDate(getMoscowDate(new Date('2026-12-24T21:00:00Z')), noHolidays)).toBe('winter');
    expect(seasonalEffectForDate('28.10.2026', noHolidays)).toBe('autumn');
    expect(seasonalEffectForDate('05.04.2026', noHolidays)).toBe('spring');
  });

  const ocaHtml = `
    <ul>
      <li><h2>Palm Sunday</h2><table><thead><tr><th>2026</th><th>2027</th></tr></thead>
      <tbody><tr><td>Apr 5</td><td>Apr 25</td></tr></tbody></table></li>
      <li><h2>PASCHA</h2><p>Beginning of the Pentecostarion</p><table>
      <thead><tr><th>2027</th><th class="current">2026</th></tr></thead>
      <tbody><tr><td>May 2</td><td class="current">Apr 12</td></tr></tbody></table></li>
      <li><h2>Western Easter</h2><table><thead><tr><th>2026</th><th>2027</th></tr></thead>
      <tbody><tr><td>Apr 5</td><td>Mar 28</td></tr></tbody></table></li>
    </ul>`;

  it('reads both date tables by their individual year columns and verifies Sundays', () => {
    expect(parseOcaEasterDates(ocaHtml, 2026)).toEqual({year: 2026, western: 405, orthodox: 412});
    expect(parseOcaEasterDates(ocaHtml, 2027)).toEqual({year: 2027, western: 328, orthodox: 502});
    expect(parseOcaEasterDates(ocaHtml, 2028)).toBeUndefined();
    expect(parseOcaEasterDates(ocaHtml.replace('Apr 12', 'Apr 13'), 2026)).toBeUndefined();
    expect(parseOcaEasterDates(ocaHtml.replace('Western Easter', 'Other'), 2026)).toBeUndefined();
  });

  it('pads the inclusive Easter range, including a coincident date and offline fallback', () => {
    expect(easterWindow(2027)).toEqual([327, 503]);
    expect(easterWindow(2028)).toEqual([415, 417]);
    expect(easterWindow(2029)).toEqual([331, 409]);
    expect(easterWindow(2031, {year: 2026, western: 405, orthodox: 412})).toEqual([327, 503]);
  });
});

describe('eligibility and graphics', () => {
  it('reads the threshold in decimal GB and treats unavailable memory as unsupported', () => {
    expect(supportsSeasonalEffects(null)).toBe(false);
    expect(supportsSeasonalEffects(NaN)).toBe(false);
    expect(supportsSeasonalEffects(3_999_999_999)).toBe(false);
    expect(supportsSeasonalEffects(4_000_000_000)).toBe(true);
    expect(supportsSeasonalEffects(6_000_000_000)).toBe(true);
  });

  it('permits guest content and only takes exclusions from the active navigation path', () => {
    const route = activeSeasonalRoute({index: 1, routes: [
      {name: 'map', key: 'hidden-map'},
      {name: 'schedule', key: 'tab', state: {index: 1, routes: [
        {name: 'guestScheduleMain', key: 'hidden-schedule'}, {name: 'scheduleMain', key: 'current'},
      ]}},
    ]});
    expect(route).toEqual({root: 'schedule', keys: ['tab', 'current']});
    expect(canShowSeasonalEffectsOnRoute('NOT_LOGGED_IN', route)).toBe(true);
    expect(canShowSeasonalEffectsOnRoute('NEED_2FA', route)).toBe(false);
    expect(canShowSeasonalEffectsOnRoute('QUESTIONNAIRES_REQUIRED', route)).toBe(false);
    for (const root of ['loginMain', 'map', 'qr']) {
      expect(canShowSeasonalEffectsOnRoute('LOGGED_IN', {root, keys: []})).toBe(false);
    }
  });

  it('fades out sprites before their rotating bounds reach a protected area', () => {
    const areas = [{left: 80, top: 100, right: 180, bottom: 160}];
    expect(exclusionOpacity(120, 110, 8, areas)).toBe(0);
    expect(exclusionOpacity(72, 131, 8, areas)).toBe(0);
    expect(exclusionOpacity(69, 131, 8, areas)).toBe(.5);
    expect(exclusionOpacity(65, 131, 8, areas)).toBe(1);
    expect(exclusionOpacity(120, 125, 8, [])).toBe(1);
  });

  it('fits all four New Year sprites into the shared holiday budget and reuses a winter snowflake', () => {
    const particles = createSeasonalParticles('new-year', 400, 800, () => .5);
    expect(new Set(particles.map(particle => particle.sprite.image)).size).toBe(4);
    expect(particles).toHaveLength(createSeasonalParticles('easter', 400, 800).length);
    expect(seasonalProfiles.winter.sprites.some(sprite => sprite.image === particles[0]?.sprite.image)).toBe(true);
    expect(createSeasonalParticles('winter', 2500, 2500)).toHaveLength(46);
  });
});

describe('holiday entitlements', () => {
  it('migrates existing loyalty data and charges once per holiday', () => {
    let raw = JSON.stringify({balance: 55, lightThemeUnlocked: true, unlockedIconIds: ['dragons']});
    const storage = {getString: () => raw, set: (_key: string, value: string) => { raw = value; }};
    const service = new LoyaltyService(storage);
    expect(service.purchase('seasonal-winter').status).toBe('ALREADY_PURCHASED');
    expect(service.purchase('seasonal-easter').status).toBe('PURCHASED');
    expect(service.purchase('seasonal-easter').status).toBe('ALREADY_PURCHASED');
    expect(new LoyaltyService(storage).getState()).toMatchObject({
      balance: 30, lightThemeUnlocked: true, unlockedIconIds: ['dragons'], unlockedHolidayIds: ['easter'],
    });
    expect(isSeasonalHoliday('winter')).toBe(false);
  });
});

describe('seasonal preferences', () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  let control: ReturnType<typeof useSeasonalEffects>;
  const previousModule = NativeModules.MpeiDeviceMemory;

  function Probe() {
    control = useSeasonalEffects();
    return null;
  }
  const render = async () => {
    await ReactTestRenderer.act(() => { renderer = ReactTestRenderer.create(<SeasonalEffectsProvider><Probe/></SeasonalEffectsProvider>); });
  };
  const unmount = async () => {
    if (renderer) await ReactTestRenderer.act(() => renderer?.unmount());
    renderer = undefined;
  };

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-24T20:59:59Z'));
    mockStorage.clear();
    mockOwned.clear();
    NativeModules.MpeiDeviceMemory = {totalMemory: 6_000_000_000};
  });
  afterEach(async () => {
    await unmount();
    NativeModules.MpeiDeviceMemory = previousModule;
    jest.useRealTimers();
  });

  it('starts in automatic mode, switches at Moscow midnight and restores a manual choice on relaunch', async () => {
    mockOwned.add('seasonal-new-year');
    await render();
    expect(control.preferences.automatic).toBe(true);
    expect(control.selected).toBe('winter');
    await ReactTestRenderer.act(async () => { await jest.advanceTimersByTimeAsync(1_100); });
    expect(control.selected).toBe('new-year');
    await ReactTestRenderer.act(() => control.select('spring'));
    expect(control.preferences.automatic).toBe(false);
    expect(control.selected).toBe('spring');
    await unmount();
    await render();
    expect(control.selected).toBe('spring');
    expect(control.preferences.automatic).toBe(false);
  });

  it.each([
    {saved: {automatic: false, choice: 'off'}, expected: undefined},
    {saved: {choice: 'spring'}, expected: 'spring'},
  ])('keeps the saved choice $saved.choice when opening an existing installation', async ({saved, expected}) => {
    mockStorage.set('appearance.seasonalEffects', JSON.stringify(saved));
    await render();
    expect(control.preferences.automatic).toBe(false);
    expect(control.selected).toBe(expected);
  });

  it('starts with effects disabled below the memory threshold', async () => {
    NativeModules.MpeiDeviceMemory = {totalMemory: 3_900_000_000};
    await render();
    expect(control.preferences.automatic).toBe(false);
    expect(control.selected).toBeUndefined();
  });

  it('keeps preferences while the device is below the memory threshold', async () => {
    NativeModules.MpeiDeviceMemory = {totalMemory: 3_900_000_000};
    mockStorage.set('appearance.seasonalEffects', JSON.stringify({automatic: false, choice: 'winter'}));
    await render();
    expect(control.available).toBe(false);
    expect(control.selected).toBeUndefined();
    await ReactTestRenderer.act(() => control.select('spring'));
    expect(control.preferences.choice).toBe('winter');
  });
});
