import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

let mockBarsLoggedIn = false;
const mockSignIn = jest.fn();
const mockNavigation = {navigate: jest.fn()};
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('react-redux', () => ({useSelector: () => ({status: 'LOADING', data: null})}));
jest.mock('../src/Common/Globals', () => ({
  __esModule: true,
  default: {GetCreds: () => ({login: 'bars-fixture', password: 'test-only'})},
}));
jest.mock('../src/Mail/MailSession', () => ({
  useMailSession: () => ({barsLoggedIn: mockBarsLoggedIn, busy: false, signIn: mockSignIn}),
}));
jest.mock('../src/Screens/CommonComponents/DrawerHeader', () => ({NavigationHeader: () => null}));
jest.mock('../src/Screens/CommonComponents/AnimatedActionButton', () => 'AnimatedActionButton');
jest.mock('../src/Ads/InlineBannerAd', () => 'InlineBannerAd');
jest.mock('../src/Ads/StickyBannerSlot', () => 'StickyBannerSlot');
jest.mock('react-native-paper', () => ({
  Button: 'PaperButton',
  TextInput: 'PaperInput',
  useTheme: () => ({colors: {background: '#222222', text: '#ffffff'}}),
}));

const MailScreen = require('../src/Screens/Mail/MailScreen').default;

describe('mail entry', () => {
  let tree: ReactTestRenderer.ReactTestRenderer;
  const button = (title: string) => tree.root.findByProps({children: title});

  beforeEach(() => jest.clearAllMocks());
  afterEach(async () => {await ReactTestRenderer.act(() => tree?.unmount());});

  it('offers guest navigation, protected manual entry and an inline slot', async () => {
    mockBarsLoggedIn = false;
    await ReactTestRenderer.act(() => {tree = ReactTestRenderer.create(<MailScreen navigation={mockNavigation}/>);});
    expect(tree.root.findByProps({placement: 'inlineBannerMailEntry'})).toBeDefined();
    button('Перейти ко входу в БАРС').props.onPress();
    expect(mockNavigation.navigate).toHaveBeenCalledWith('loginMain');
    await ReactTestRenderer.act(() => button('Ввести логин и пароль вручную').props.onPress());
    expect(tree.root.findByProps({title: 'Войти'}).props.disabled).toBe(true);
    await ReactTestRenderer.act(() => {
      tree.root.findByProps({label: 'Логин'}).props.onChangeText('mail-fixture');
      tree.root.findByProps({label: 'Пароль'}).props.onChangeText('test-only');
    });
    expect(tree.root.findByProps({label: 'Пароль'}).props.secureTextEntry).toBe(true);
    const submit = tree.root.findByProps({title: 'Войти'});
    expect(submit.props.disabled).toBe(false);
    await ReactTestRenderer.act(() => submit.props.onPress());
    expect(mockSignIn).toHaveBeenCalledWith({login: 'mail-fixture', password: 'test-only'});
    expect(tree.root.findByProps({label: 'Пароль'}).props.value).toBe('');
  });

  it('offers BARS account data when already signed in to BARS', async () => {
    mockBarsLoggedIn = true;
    await ReactTestRenderer.act(() => {tree = ReactTestRenderer.create(<MailScreen navigation={mockNavigation}/>);});
    button('Использовать данные аккаунта БАРС').props.onPress();
    expect(mockSignIn).toHaveBeenCalledWith({login: 'bars-fixture', password: 'test-only'}, true);
    expect(tree.root.findAllByProps({children: 'Перейти ко входу в БАРС'})).toHaveLength(0);
  });
});
