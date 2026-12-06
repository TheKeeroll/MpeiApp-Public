import React from 'react';
import {AppState} from 'react-native';
import BARSAPI from '../Common/Globals';
import {useMoscowDate} from '../Common/MoscowDate';
import {getSeasonalLoyaltyCatalogItem} from '../Loyalty/LoyaltyCatalog';
import {useLoyalty} from '../Loyalty/LoyaltyProvider';
import {EASTER_CALENDAR_URL, parseOcaEasterDates, readMoscowCalendarDay, seasonalEffectForDate,
  validEasterDates, type EasterDates} from './SeasonalCalendar';
import {SEASONAL_EFFECTS, type SeasonalEffectId} from './SeasonalEffectsCatalog';
import {supportsSeasonalEffects} from './SeasonalDevice';

const preferencesKey = 'appearance.seasonalEffects';
const easterDatesKey = 'appearance.easterDates';
type EffectChoice = SeasonalEffectId | 'off';
type Preferences = {automatic: boolean; choice: EffectChoice};
const unavailablePreferences: Preferences = {automatic: false, choice: 'off'};

function readLocalValue(key: string): unknown {
  try { return JSON.parse(BARSAPI.mStorage?.getString(key) ?? 'null'); }
  catch { return undefined; }
}

function readPreferences(available: boolean): Preferences {
  const saved = readLocalValue(preferencesKey) as Partial<Preferences> | undefined;
  const choice = saved?.choice === 'off' ? 'off' : SEASONAL_EFFECTS.find(effect => effect.id === saved?.choice)?.id;
  return {
    automatic: typeof saved?.automatic === 'boolean' ? saved.automatic : available && choice === undefined,
    choice: choice ?? 'off',
  };
}

const Context = React.createContext({
  available: false,
  foreground: false,
  preferences: unavailablePreferences,
  selected: undefined as SeasonalEffectId | undefined,
  canUse: (_id: SeasonalEffectId): boolean => false,
  select: (_choice: EffectChoice) => {},
  setAutomatic: (_enabled: boolean) => {},
});

export function SeasonalEffectsProvider({children}: React.PropsWithChildren) {
  const {isCatalogItemOwned} = useLoyalty();
  const available = supportsSeasonalEffects();
  const date = useMoscowDate();
  const {year, month} = readMoscowCalendarDay(date);
  const [foreground, setForeground] = React.useState(AppState.currentState === 'active');
  const [preferences, setPreferences] = React.useState(() => readPreferences(available));
  const [easterDates, setEasterDates] = React.useState(() => readLocalValue(easterDatesKey) as EasterDates | undefined);
  const attemptedYear = React.useRef<number | undefined>(undefined);
  const canUse = React.useCallback((id: SeasonalEffectId) =>
    available && isCatalogItemOwned(getSeasonalLoyaltyCatalogItem(id)), [available, isCatalogItemOwned]);
  const shouldFetchDates = available && foreground && preferences.automatic && month >= 3 && month <= 5 && canUse('easter');

  React.useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  React.useEffect(() => {
    if (!shouldFetchDates || attemptedYear.current === year || validEasterDates(easterDates, year)) return;
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 5_000);
    void (async () => {
      try {
        const response = await fetch(EASTER_CALENDAR_URL, {signal: controller.signal});
        if (!response.ok) return;
        const dates = parseOcaEasterDates(await response.text(), year);
        if (!dates || !active) return;
        BARSAPI.mStorage?.set(easterDatesKey, JSON.stringify(dates));
        setEasterDates(dates);
      } catch {
        // The bundled dates and fallback already cover the running calendar.
      } finally {
        if (active) attemptedYear.current = year;
        clearTimeout(timeout);
      }
    })();
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timeout);
    };
  }, [easterDates, shouldFetchDates, year]);

  const selected = !available ? undefined
    : preferences.automatic ? seasonalEffectForDate(date, canUse, easterDates)
      : preferences.choice !== 'off' && canUse(preferences.choice) ? preferences.choice : undefined;

  const update = React.useCallback((next: Preferences) => {
    BARSAPI.mStorage?.set(preferencesKey, JSON.stringify(next));
    setPreferences(next);
  }, []);
  const select = React.useCallback((choice: EffectChoice) => {
    if (!available || (choice !== 'off' && !canUse(choice))) return;
    if (preferences.automatic && choice === selected) return;
    update({automatic: false, choice});
  }, [available, canUse, preferences.automatic, selected, update]);
  const setAutomatic = React.useCallback((enabled: boolean) => {
    if (available) update({automatic: enabled, choice: selected ?? 'off'});
  }, [available, selected, update]);

  const value = React.useMemo(() => ({available, foreground, preferences, selected, canUse, select, setAutomatic}),
    [available, foreground, preferences, selected, canUse, select, setAutomatic]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useSeasonalEffects = () => React.useContext(Context);
