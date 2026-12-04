import React from 'react';
import {AppState, NativeModules, Platform, useColorScheme} from 'react-native';
import BARSAPI from '../Common/Globals';
import {APP_CONFIG} from '../Common/Config';
import {STORAGE_KEYS} from '../Common/Constants';
import {useLoyalty} from '../Loyalty/LoyaltyProvider';
import {THEME_DARK, THEME_LIGHT, type CustomTheme, type CustomThemeColors} from './Themes';

export const themeModes = [
  {id: 'dark', title: 'Тёмная'}, {id: 'light', title: 'Светлая'}, {id: 'system', title: 'Как в системе'},
] as const;
export const themeColors = [
  {id: 'purple', title: 'Фиолетовый', dark: '#D5B6FF', light: '#614198'},
  {id: 'blue', title: 'Синий', dark: '#A8C7FF', light: '#174B8F'},
  {id: 'teal', title: 'Бирюзовый', dark: '#88D9CB', light: '#006457'},
  {id: 'pink', title: 'Розовый', dark: '#FFB0CC', light: '#903051'},
] as const;

type ThemeMode = typeof themeModes[number]['id'];
type Palette = 'default' | 'system' | typeof themeColors[number]['id'];
type Preferences = {mode: ThemeMode; palette: Palette; amoled: boolean};
type SystemColors = Pick<CustomThemeColors, 'background' | 'primary' | 'surface' | 'backdrop' | 'text' | 'textUnderline'>;

const paletteKey = 'appearance.palette';
const amoledKey = 'appearance.amoled';
export const supportsSystemColors = Platform.OS === 'android' && Number(Platform.Version) >= 31;
const defaults: Preferences = {mode: APP_CONFIG.DEFAULT_THEME === 'light' ? 'light' : 'dark', palette: 'default', amoled: false};

function readPreferences(): Preferences {
  const storage = BARSAPI.mStorage;
  const mode = storage?.getString(STORAGE_KEYS.THEME);
  const palette = storage?.getString(paletteKey);
  return {
    mode: mode === 'light' || mode === 'dark' || mode === 'system' ? mode : defaults.mode,
    palette: palette === 'system' ? 'system' : themeColors.find(item => item.id === palette)?.id ?? 'default',
    amoled: storage?.getString(amoledKey) === 'true',
  };
}

export function resolveAppearance(prefs: Preferences, unlocked: boolean, systemDark: boolean, system?: SystemColors): CustomTheme {
  const dark = !unlocked || prefs.mode === 'dark' || (prefs.mode === 'system' && systemDark);
  const base = dark ? THEME_DARK : THEME_LIGHT;
  if (!unlocked) return base;

  const swatch = themeColors.find(color => color.id === prefs.palette);
  const palette = prefs.palette === 'system' ? system : undefined;
  const amoled = dark && prefs.amoled;
  if (!swatch && !palette && !amoled) return base;
  const text = palette?.text ?? base.colors.text;
  const accent = swatch ? (dark ? swatch.dark : swatch.light) : palette?.textUnderline ?? base.colors.textUnderline;
  const surfaces = amoled ? {background: '#000000', backdrop: '#000000', primary: '#151515', surface: '#222222'} : palette;
  const surface = surfaces?.surface ?? base.colors.surface;
  return {
    ...base,
    colors: {
      ...base.colors, ...surfaces, text, textUnderline: accent,
      onSurface: text, onSurfaceVariant: text, onBackground: text, onPrimary: text,
      secondary: accent, surfaceVariant: surface,
      elevation: {level0: 'transparent', level1: surface, level2: surface, level3: surface, level4: surface, level5: surface},
    },
  };
}

const AppearanceContext = React.createContext({
  preferences: defaults,
  update: (_change: Partial<Preferences>) => {},
  theme: THEME_DARK,
});
export const useAppAppearance = () => React.useContext(AppearanceContext);

export function AppearanceProvider({children}: React.PropsWithChildren) {
  const {canUseLightTheme} = useLoyalty();
  const [preferences, setPreferences] = React.useState(readPreferences);
  const systemDark = useColorScheme() !== 'light';
  const dark = preferences.mode === 'dark' || (preferences.mode === 'system' && systemDark);
  const [system, setSystem] = React.useState<{dark: boolean; colors: SystemColors}>();
  const useSystemPalette = canUseLightTheme && supportsSystemColors && preferences.palette === 'system';
  React.useEffect(() => {
    const native = NativeModules.MpeiSystemPalette;
    if (!useSystemPalette || !native) return;
    let active = true;
    let revision = 0;
    const refresh = () => {
      const request = ++revision;
      void (native.getColors(dark) as Promise<SystemColors | null>).then(colors => {
        if (active && request === revision) setSystem(colors ? {dark, colors} : undefined);
      }).catch(() => {
        if (active && request === revision) setSystem(undefined);
      });
    };
    refresh();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => {active = false; subscription.remove();};
  }, [dark, useSystemPalette]);

  const update = React.useCallback((change: Partial<Preferences>) => {
    if (!canUseLightTheme) return;
    const storage = BARSAPI.mStorage;
    if (change.mode !== undefined) storage.set(STORAGE_KEYS.THEME, change.mode);
    if (change.palette !== undefined) storage.set(paletteKey, change.palette);
    if (change.amoled !== undefined) storage.set(amoledKey, String(change.amoled));
    setPreferences(previous => ({...previous, ...change}));
  }, [canUseLightTheme]);
  const dynamicColors = useSystemPalette && system?.dark === dark ? system.colors : undefined;
  const theme = React.useMemo(() => resolveAppearance(preferences, canUseLightTheme, systemDark, dynamicColors),
    [preferences, canUseLightTheme, systemDark, dynamicColors]);
  return <AppearanceContext.Provider value={{preferences, update, theme}}>{children}</AppearanceContext.Provider>;
}
