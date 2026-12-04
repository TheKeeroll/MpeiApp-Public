import {resolveAppearance} from '../src/Themes/Appearance';
import {THEME_DARK, THEME_LIGHT} from '../src/Themes/Themes';

jest.mock('../src/Common/Globals', () => ({}));
jest.mock('../src/Loyalty/LoyaltyProvider', () => ({useLoyalty: jest.fn()}));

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
});
