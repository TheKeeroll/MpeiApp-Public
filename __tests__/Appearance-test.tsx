import React from 'react';
import ReactTestRenderer, {act} from 'react-test-renderer';
import {Platform} from 'react-native';
import {ThemeProvider} from 'react-native-paper';
import {AppearanceProvider, resolveAppearance, themeColors, useAppAppearance} from '../src/Themes/Appearance';
import {THEME_DARK, THEME_LIGHT} from '../src/Themes/Themes';
import {AppearanceChoice, AppearanceControls} from '../src/Screens/Settings/AppearanceControls';

jest.mock('../src/Common/Globals', () => ({mStorage: require('react-native-mmkv').createMMKV()}));
jest.mock('../src/Loyalty/LoyaltyProvider', () => ({useLoyalty: () => ({canUseLightTheme: true})}));
jest.mock('@react-native-vector-icons/material-design-icons/static', () => () => null);

function AppearancePreview() {
  const {theme} = useAppAppearance();
  return <ThemeProvider theme={theme}><AppearanceControls/></ThemeProvider>;
}

describe('app appearance', () => {
  const system = {
    background: '#E8EDF4', primary: '#DDE4EF', surface: '#F6F8FD',
    backdrop: '#F6F8FD', text: '#1C2431', textUnderline: '#283F69',
  };

  it('follows changes in system brightness when the existing theme entitlement is available', () => {
    const prefs = {mode: 'system', palette: 'default', amoled: false} as const;
    expect(resolveAppearance(prefs, true, false)).toBe(THEME_LIGHT);
    expect(resolveAppearance(prefs, true, true)).toBe(THEME_DARK);
    expect(resolveAppearance({...prefs, palette: 'system'}, false, false, system)).toBe(THEME_DARK);
  });

  it('uses Android system surfaces and accent while preserving semantic grade colors', () => {
    const prefs = {mode: 'light', palette: 'system', amoled: false} as const;
    const theme = resolveAppearance(prefs, true, false, system);
    expect(theme.colors).toMatchObject(system);
    expect(theme.colors.marks).toBe(THEME_LIGHT.colors.marks);
    expect(resolveAppearance(prefs, true, false)).toBe(THEME_LIGHT);
  });

  it('keeps the selected color when AMOLED darkens the surfaces', () => {
    const prefs = {mode: 'system', palette: 'teal', amoled: true} as const;
    expect(resolveAppearance(prefs, true, true).colors).toMatchObject({
      background: '#000000', backdrop: '#000000', textUnderline: '#88D9CB',
    });
    expect(resolveAppearance(prefs, true, false).colors).toMatchObject({
      background: THEME_LIGHT.colors.background, textUnderline: '#006457',
    });
  });

  it('lets iOS users select and keep a color through the shared appearance controls', async () => {
    expect(Platform.OS).toBe('ios');
    const render = () => ReactTestRenderer.create(<AppearanceProvider><AppearancePreview/></AppearanceProvider>);
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await act(() => {tree = render();});
    const choice = (title: string) => tree.root.findAllByType(AppearanceChoice).find(node => node.props.title === title);
    try {
      expect(choice('По умолчанию')?.props.selected).toBe(true);
      expect(choice('Цвета системы')).toBeUndefined();
      expect(tree.root.findAll(node => node.props.accessibilityLabel === 'AMOLED')).toHaveLength(0);
      for (const {title, dark, light} of themeColors) {
        await act(() => choice(title)!.props.onPress());
        expect(choice(title)?.props.selected).toBe(true);
        const theme = tree.root.findByType(ThemeProvider).props.theme;
        expect(theme.colors.textUnderline).toBe(theme.dark ? dark : light);
      }
      await act(() => tree.unmount());
      await act(() => {tree = render();});
      expect(choice('Розовый')?.props.selected).toBe(true);
      await act(() => choice('По умолчанию')!.props.onPress());
      expect(choice('По умолчанию')?.props.selected).toBe(true);
    } finally {
      await act(() => tree.unmount());
    }
  });
});
