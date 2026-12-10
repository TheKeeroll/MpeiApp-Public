import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Alert, Linking} from 'react-native';
import type {MailMessage, MailSummary} from '../src/Mail/OwaReader';

let mockBarsLoggedIn = false;
let mockMailLogin: string | undefined;
let mockOffline = false;
let mockOfflineMessages = new Map<string, MailMessage>();
let mockOfflineAttachments = new Set<string>();
const mockSignIn = jest.fn();
const mockRead = jest.fn();
const mockSend = jest.fn();
const mockResolveRecipient = jest.fn();
const mockInspectRow = jest.fn();
const mockPreviewAttachment = jest.fn();
const mockReleaseAttachment = jest.fn();
const mockCopy = jest.fn();
const mockMarkAllRead = jest.fn(async () => {});
const mockSignOut = jest.fn(async () => {});
const mockSaveDraft = jest.fn(async (_outgoing: object) => {});
const mockOpenAttachmentInApp = jest.fn(async (_path: string, _name: string) => {});
const mockPickFiles = jest.fn(async () => [{id: 'picked-file', name: 'test.txt', size: 10}]);
const mockReleaseFile = jest.fn();
const mockNavigation = {navigate: jest.fn()};
const attachmentRow = {id: 'test-message', subject: 'Тест вложений', sender: '', unread: false};
let mockMessages: MailSummary[] = [attachmentRow];
let mockFolders: {id: string; name: string; count?: number}[] = [];
let mockFolderId: string | undefined;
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
    offline: mockOffline,
    offlineMessages: mockOfflineMessages,
    offlineAttachmentPaths: mockOfflineAttachments,
    signIn: mockSignIn,
    folders: mockFolders,
    folderId: mockFolderId,
    messages: mockMessages,
    firstInbox: {messages: mockMessages},
    read: mockRead,
    sendMessage: mockSend,
    saveDraft: mockSaveDraft,
    pickOutgoingFiles: mockPickFiles,
    releaseOutgoingFile: mockReleaseFile,
    markAllRead: mockMarkAllRead,
    signOut: mockSignOut,
    resolveRecipient: mockResolveRecipient,
    inspectRow: mockInspectRow,
    previewAttachment: mockPreviewAttachment,
    openAttachmentInApp: mockOpenAttachmentInApp,
    releaseAttachment: mockReleaseAttachment,
  }),
}));
jest.mock('../src/Screens/CommonComponents/DrawerHeader', () => ({NavigationHeader: () => null}));
jest.mock('../src/Screens/CommonComponents/AnimatedActionButton', () => 'AnimatedActionButton');
jest.mock('../src/Ads/InlineBannerAd', () => 'InlineBannerAd');
jest.mock('../src/Ads/useDeferredInlineAd', () => ({useDeferredInlineAd: (placement: string, _surface?: string, enabled = true) => ({
  banner: enabled ? require('react').createElement('DeferredInlineBanner', {placement}) : null,
})}));
jest.mock('../src/Ads/StickyBannerSlot', () => 'StickyBannerSlot');
jest.mock('react-native-webview', () => ({WebView: 'WebView'}));
jest.mock('react-native-safe-area-context', () => ({SafeAreaView: 'SafeAreaView', SafeAreaProvider: 'SafeAreaProvider'}));
jest.mock('@react-native-clipboard/clipboard', () => ({setString: mockCopy}));
jest.mock('../src/Themes/Themes', () => ({withOpacity: (color: string) => color}));
jest.mock('react-native-paper', () => ({
  Button: 'PaperButton',
  TextInput: 'PaperInput',
  useTheme: () => ({colors: {background: '#222222', surface: '#444444', text: '#ffffff', textUnderline: '#BB86FC', accent: '#00FF00'}}),
}));

const MailScreen = require('../src/Screens/Mail/MailScreen').default;

describe('mail entry', () => {
  let tree: ReactTestRenderer.ReactTestRenderer;
  const button = (label: string) => tree.root.findAllByProps({accessibilityLabel: label}).find(node => typeof node.props.onPress === 'function')!;

  beforeEach(() => {
    mockMailLogin = undefined;
    mockOffline = false;
    mockOfflineMessages = new Map();
    mockOfflineAttachments = new Set();
    mockMessages = [attachmentRow];
    mockFolders = [];
    mockFolderId = undefined;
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
    expect(button('Перейти ко входу в БАРС')).toBeUndefined();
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
    await ReactTestRenderer.act(async () => button('Тест вложений').props.onPress());
    expect(mockPreviewAttachment).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => button('report.txt').props.onPress());
    expect(mockPreviewAttachment).toHaveBeenCalledWith(preview);
    expect(tree.root.findByProps({children: 'Текст вложения'})).toBeDefined();
    await ReactTestRenderer.act(() => button('К письму').props.onPress());
    expect(mockReleaseAttachment).toHaveBeenCalledTimes(1);
    expect(button('report.txt')).toBeDefined();
  });

  it('passes unsupported attachments to the native chooser and offers zoom on a rasterized PDF page', async () => {
    mockMailLogin = 'mail-fixture';
    const pdf = {kind: 'pdf', path: '/owa/attachment.ashx?test=pdf'};
    mockRead.mockResolvedValue({subject: 'Тест вложений', sender: 'Тест', text: '', attachments: [
      {name: 'notes.docx (1 КБ)', downloadPath: '/owa/attachment.ashx?test=docx'}, {name: 'report.pdf', preview: pdf},
    ]});
    mockPreviewAttachment.mockResolvedValue({kind: 'image', uri: 'file:///test.png', width: 800, height: 980, pageCount: 1});
    await ReactTestRenderer.act(() => {tree = ReactTestRenderer.create(<MailScreen navigation={mockNavigation}/>);});
    await ReactTestRenderer.act(async () => button('Тест вложений').props.onPress());
    await ReactTestRenderer.act(async () => button('notes.docx (1 КБ)').props.onPress());
    expect(mockOpenAttachmentInApp).toHaveBeenCalledWith('/owa/attachment.ashx?test=docx', 'notes.docx');
    await ReactTestRenderer.act(async () => button('report.pdf').props.onPress());
    await ReactTestRenderer.act(() => button('Увеличить страницу PDF').props.onPress());
    expect(tree.root.findAllByProps({accessibilityLiveRegion: 'polite'})
      .some(node => Array.isArray(node.props.children) && node.props.children.join('') === '150%')).toBe(true);
  });

  it('offers bulk reading only for Inbox with more than one unread message and confirms logout', async () => {
    mockMailLogin = 'mail-fixture';
    mockFolders = [{id: 'inbox', name: 'Входящие', count: 2}, {id: 'drafts', name: 'Черновики', count: 4}];
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    try {
      await ReactTestRenderer.act(() => {tree = ReactTestRenderer.create(<MailScreen navigation={mockNavigation}/>);});
      await ReactTestRenderer.act(async () => button('Отметить все как прочитанные').props.onPress());
      expect(mockMarkAllRead).toHaveBeenCalledTimes(1);
      button('Выйти из почты').props.onPress();
      expect(mockSignOut).not.toHaveBeenCalled();
      alert.mock.calls[0]?.[2]?.find(action => action.text === 'Выйти')?.onPress?.();
      expect(mockSignOut).toHaveBeenCalledTimes(1);
      mockFolderId = 'drafts';
      await ReactTestRenderer.act(() => tree.update(<MailScreen navigation={mockNavigation}/>));
      expect(button('Отметить все как прочитанные')).toBeUndefined();
      mockFolderId = undefined;
      mockFolders[0]!.count = 1;
      await ReactTestRenderer.act(() => tree.update(<MailScreen navigation={mockNavigation}/>));
      expect(button('Отметить все как прочитанные')).toBeUndefined();
    } finally { alert.mockRestore(); }
  });

  it('shows only local actions and identifies missing attachments when offline', async () => {
    mockMailLogin = 'mail-fixture';
    mockOffline = true;
    mockFolders = [{id: 'inbox', name: 'Входящие', count: 3}];
    const preview = {kind: 'text', path: '/owa/attachment.ashx?id=available'} as const;
    const message = {subject: attachmentRow.subject, sender: '', text: 'Офлайн-копия письма', attachments: [
      {name: 'available.txt', preview}, {name: 'missing.txt', downloadPath: '/owa/attachment.ashx?id=missing'},
    ]};
    mockOfflineMessages.set(attachmentRow.id, message);
    mockOfflineAttachments.add(preview.path);
    mockRead.mockResolvedValue(message);
    mockPreviewAttachment.mockResolvedValue({kind: 'text', text: 'Офлайн-копия файла'});
    await ReactTestRenderer.act(() => {tree = ReactTestRenderer.create(<MailScreen navigation={mockNavigation}/>);});
    expect(button('Выйти из почты')).toBeDefined();
    for (const label of ['Входящие', 'Написать письмо', 'Отметить все как прочитанные']) expect(button(label)).toBeUndefined();
    expect(tree.root.findAllByProps({placement: 'stickyBannerMailInbox'})).toHaveLength(0);
    await ReactTestRenderer.act(async () => button(attachmentRow.subject).props.onPress());
    expect(tree.root.findByProps({children: 'Офлайн-копия письма'})).toBeDefined();
    for (const label of ['Ответить', 'Удалить', 'missing.txt']) expect(button(label)).toBeUndefined();
    expect(tree.root.findAllByProps({placement: 'inlineBannerMailMessage'})).toHaveLength(0);
    expect(tree.root.findAll(node => Array.isArray(node.props.children) &&
      node.props.children.join('') === 'missing.txt · Недоступно без интернета')).not.toHaveLength(0);
    await ReactTestRenderer.act(async () => button('available.txt').props.onPress());
    expect(tree.root.findByProps({children: 'Офлайн-копия файла'})).toBeDefined();
  });

  it('saves an attachment-only draft through the dismiss alert and mounts the composer ad separately', async () => {
    mockMailLogin = 'mail-fixture';
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    try {
      await ReactTestRenderer.act(() => {tree = ReactTestRenderer.create(<MailScreen navigation={mockNavigation}/>);});
      await ReactTestRenderer.act(() => button('Написать письмо').props.onPress());
      expect(tree.root.findByProps({placement: 'inlineBannerMailCompose'})).toBeDefined();
      await ReactTestRenderer.act(async () => button('Прикрепить файлы').props.onPress());
      button('Закрыть письмо').props.onPress();
      expect(alert.mock.calls[0]?.[2]).toHaveLength(3);
      await ReactTestRenderer.act(async () => {
        alert.mock.calls[0]?.[2]?.find(action => action.text === 'Сохранить как черновик')?.onPress?.();
      });
      expect(mockSaveDraft).toHaveBeenCalledWith({recipient: '', subject: '', text: '',
        files: [{id: 'picked-file', name: 'test.txt', size: 10}]});
      expect(mockSend).not.toHaveBeenCalled();
    } finally { alert.mockRestore(); }
  });

  it('marks Prometheus mail, copies each field on request, and opens the fixed web address', async () => {
    mockMailLogin = 'mail-fixture';
    const sender = 'СДО Прометей';
    mockMessages = [
      {id: 'prometheus', sender, subject: 'Назначение экзамена', unread: true},
      {id: 'regular', sender: 'Студент', subject: 'СДО Прометей', unread: false},
    ];
    mockRead.mockResolvedValue({
      subject: 'Назначение экзамена', sender: '', text: 'Логин: FixtureUser\nПароль: FiX&!42', attachments: [],
    });
    mockInspectRow.mockResolvedValue({attachments: [], prometheus: {login: 'FixtureUser', password: 'FiX&!42'}});
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    try {
      await ReactTestRenderer.act(async () => {tree = ReactTestRenderer.create(<MailScreen navigation={mockNavigation}/>);});
      const notice = button('Непрочитанное письмо · СДО Прометей · Назначение экзамена');
      expect(notice.props.testID).toBe('mail-message-prometheus');
      expect(button('Студент · СДО Прометей').props.testID).toBe('mail-message');
      await ReactTestRenderer.act(async () => button('Копировать логин').props.onPress());
      await ReactTestRenderer.act(async () => button('Копировать пароль').props.onPress());
      expect(mockRead).not.toHaveBeenCalled();
      expect(mockCopy.mock.calls).toEqual([['FixtureUser'], ['FiX&!42']]);
      await ReactTestRenderer.act(() => tree.root.findByProps({title: 'Перейти в Прометей'}).props.onPress());
      expect(open).toHaveBeenCalledWith('https://dot.mpei.ac.ru/close/students/info.asp');
    } finally {
      open.mockRestore();
    }
  });

  it('keeps the portal button for notices without credentials and disables both copy controls', async () => {
    mockMailLogin = 'mail-fixture';
    mockMessages = [{id: 'prometheus', sender: 'СДО Прометей', subject: 'Уведомление', unread: false}];
    mockRead.mockResolvedValue({subject: 'Уведомление', sender: 'СДО Прометей', text: 'Напоминание', attachments: []});
    await ReactTestRenderer.act(async () => {tree = ReactTestRenderer.create(<MailScreen navigation={mockNavigation}/>);});
    await ReactTestRenderer.act(async () => button('СДО Прометей · Уведомление').props.onPress());
    expect(button('Копировать логин').props.disabled).toBe(true);
    expect(button('Копировать пароль').props.disabled).toBe(true);
    expect(tree.root.findAllByProps({title: 'Перейти в Прометей'}).every(node => node.props.icon === 'torch')).toBe(true);
  });

  it('picks a first-page correspondent for a new message and replies to the exact open message', async () => {
    mockMailLogin = 'mail-fixture';
    mockMessages = [{id: 'test-message', sender: 'Студент', subject: 'Проверка', unread: false}];
    mockResolveRecipient.mockResolvedValue('student@example.test');
    mockSend.mockResolvedValue(undefined);
    mockRead.mockResolvedValue({subject: 'Проверка', sender: 'Студент', text: 'Пример', attachments: []});
    await ReactTestRenderer.act(async () => {tree = ReactTestRenderer.create(<MailScreen navigation={mockNavigation}/>);});
    await ReactTestRenderer.act(() => button('Написать письмо').props.onPress());
    await ReactTestRenderer.act(() => button('Получатели из входящих').props.onPress());
    await ReactTestRenderer.act(async () => button('Студент, Проверка').props.onPress());
    expect(mockResolveRecipient).toHaveBeenCalledWith('test-message');
    expect(tree.root.findByProps({testID: 'mail-to'}).props.value).toBe('student@example.test');
    await ReactTestRenderer.act(() => tree.root.findByProps({testID: 'mail-body'}).props.onChangeText('Новое письмо'));
    await ReactTestRenderer.act(async () => tree.root.findByProps({title: 'Отправить'}).props.onPress());
    expect(mockSend).toHaveBeenLastCalledWith({recipient: 'student@example.test', subject: '', text: 'Новое письмо'});

    await ReactTestRenderer.act(async () => button('Студент · Проверка').props.onPress());
    await ReactTestRenderer.act(() => button('Ответить').props.onPress());
    expect(tree.root.findAllByProps({testID: 'mail-to'})).toHaveLength(0);
    await ReactTestRenderer.act(() => tree.root.findByProps({testID: 'mail-body'}).props.onChangeText('Ответ'));
    await ReactTestRenderer.act(async () => tree.root.findByProps({title: 'Отправить'}).props.onPress());
    expect(mockSend).toHaveBeenLastCalledWith({replyTo: 'test-message', subject: 'Проверка', text: 'Ответ'});
  });
});
