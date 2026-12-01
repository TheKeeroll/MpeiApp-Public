import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

let mockBarsLoggedIn = false;
let mockMailLogin: string | undefined;
const mockSignIn = jest.fn();
const mockRead = jest.fn();
const mockPreviewAttachment = jest.fn();
const mockReleaseAttachment = jest.fn();
const mockNavigation = {navigate: jest.fn()};
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('react-redux', () => ({useSelector: () => ({status: 'LOADING', data: null})}));
jest.mock('../src/Common/Globals', () => ({
  __esModule: true,
  default: {GetCreds: () => ({login: 'bars-fixture', password: 'test-only'})},
}));
jest.mock('../src/Mail/MailSession', () => ({
  useMailSession: () => ({
    barsLoggedIn: mockBarsLoggedIn,
    busy: false,
    login: mockMailLogin,
    signIn: mockSignIn,
    folders: [],
    messages: [{id: 'test-message', subject: 'Тест вложений'}],
    read: mockRead,
    previewAttachment: mockPreviewAttachment,
    releaseAttachment: mockReleaseAttachment,
  }),
}));
jest.mock('../src/Screens/CommonComponents/DrawerHeader', () => ({NavigationHeader: () => null}));
jest.mock('../src/Screens/CommonComponents/AnimatedActionButton', () => 'AnimatedActionButton');
jest.mock('../src/Ads/InlineBannerAd', () => 'InlineBannerAd');
jest.mock('../src/Ads/StickyBannerSlot', () => 'StickyBannerSlot');
jest.mock('react-native-webview', () => ({WebView: 'WebView'}));
jest.mock('react-native-safe-area-context', () => ({SafeAreaView: 'SafeAreaView'}));
jest.mock('../src/Themes/Themes', () => ({withOpacity: (color: string) => color}));
jest.mock('react-native-paper', () => ({
  Button: 'PaperButton',
  TextInput: 'PaperInput',
  useTheme: () => ({colors: {background: '#222222', text: '#ffffff'}}),
}));

const MailScreen = require('../src/Screens/Mail/MailScreen').default;

describe('mail entry', () => {
  let tree: ReactTestRenderer.ReactTestRenderer;
  const button = (title: string) => tree.root.findByProps({children: title});

  beforeEach(() => {
    mockMailLogin = undefined;
    jest.clearAllMocks();
  });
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
    expect(tree.root.findByProps({label: 'Логин'}).props.textColor).toBe('#ffffff');
    expect(tree.root.findByProps({label: 'Пароль'}).props.theme.colors.onSurfaceVariant).toBe('#ffffff');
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

  it('opens a preview only after pressing the attachment and releases it when closed', async () => {
    mockMailLogin = 'mail-fixture';
    const preview = {kind: 'text', path: '/owa/attachment.ashx?id=test'};
    mockRead.mockResolvedValue({subject: 'Тест вложений', sender: 'Тест', text: 'Текст письма',
      attachments: [{name: 'report.txt', preview}]});
    mockPreviewAttachment.mockResolvedValue({kind: 'text', text: 'Текст вложения'});
    await ReactTestRenderer.act(() => {
      tree = ReactTestRenderer.create(<MailScreen navigation={mockNavigation}/>);
    });
    const row = tree.root.findAllByType('PaperButton' as unknown as React.ElementType)
      .find(node => Array.isArray(node.props.children) && node.props.children.includes('Тест вложений'));
    await ReactTestRenderer.act(async () => row!.props.onPress());
    expect(mockPreviewAttachment).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => button('report.txt').props.onPress());
    expect(mockPreviewAttachment).toHaveBeenCalledWith(preview);
    expect(button('Текст вложения')).toBeDefined();
    await ReactTestRenderer.act(() => button('К письму').props.onPress());
    expect(mockReleaseAttachment).toHaveBeenCalledTimes(1);
    expect(button('report.txt')).toBeDefined();
  });
});
