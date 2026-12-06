/** @format */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

const passThrough = ({children}: {children?: React.ReactNode}) => <>{children}</>;

jest.mock('@react-navigation/native', () => ({NavigationContainer: passThrough, DefaultTheme: {colors: {}}, DarkTheme: {colors: {}}}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: passThrough,
  SafeAreaView: passThrough,
  useSafeAreaInsets: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));
jest.mock('react-native-gesture-handler', () => ({GestureHandlerRootView: passThrough}));
jest.mock('react-native-paper', () => ({
  Provider: passThrough,
  useTheme: () => ({colors: {background: '#000000'}}),
}));
jest.mock('react-redux', () => ({Provider: passThrough, useSelector: () => false}));
jest.mock('../src/API/Redux/Store', () => ({Store: {}}));
jest.mock('../src/Themes/Themes', () => ({THEME_DARK: {dark: true, colors: {}}, THEME_LIGHT: {dark: false, colors: {}}}));
jest.mock('../src/Common/Globals', () => ({
  __esModule: true,
  default: {
    LoginState: 'LOGGED_IN',
    SetLoginState: jest.fn(),
    GetCreds: () => ({login: '', password: ''}),
  },
}));
jest.mock('../src/Screens/Navigator', () => () => <></>);
jest.mock('../src/Screens/LoadingScreen/LoadingScreen', () => () => <></>);
jest.mock('../src/Screens/Login/LoginScreen', () => ({
  __esModule: true,
  default: () => <></>,
  LoginScreenHeader: () => <></>,
}));
jest.mock('../src/Screens/Login/AF2Screen', () => () => <></>);
jest.mock('../src/Screens/Login/MandatoryQuestionnairesScreen', () => () => <></>);
jest.mock('../src/Ads/AdsProvider', () => ({AdsProvider: passThrough, useAds: () => ({isPrivacyModalVisible: false})}));
jest.mock('../src/Updates/AppUpdateCheck', () => () => null);
jest.mock('../src/Loyalty/LoyaltyProvider', () => ({LoyaltyProvider: passThrough, useLoyalty: () => ({canUseLightTheme: false})}));
jest.mock('../src/Loyalty/TokenBalanceBadge', () => () => <></>);
jest.mock('../src/Vpn/VpnSubscriptionRuntime', () => ({}));
jest.mock('../src/Widgets/useIOSScheduleWidgetSync', () => ({useIOSScheduleWidgetSync: jest.fn()}));
jest.mock('../src/Widgets/useAndroidScheduleWidgetSync', () => ({useAndroidScheduleWidgetSync: jest.fn()}));

const App = require('../App').default;

test('renders the application shell with mocked native SDK integrations', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(<App />);
  });
  await ReactTestRenderer.act(() => renderer?.unmount());
});
