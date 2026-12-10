import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {NativeModules} from 'react-native';
import NetInfo, {type NetInfoState} from '@react-native-community/netinfo';

const mockStorage = new Map<string, string>();
jest.mock('../src/Common/Globals', () => ({
  __esModule: true,
  default: {GetCreds: () => ({login: 'bars-fixture', password: 'fixture'}),
    mStorage: {getString: (key: string) => mockStorage.get(key),
      set: (key: string, value: string) => mockStorage.set(key, value)}},
}));

const opened = '<input name="X-OWA-CANARY"><a name="lnkFldr" href="?id=test-folder">Входящие</a>';
let storedPreference: string | null = null;
let storedOfflineInbox: string | null = null;
const storedFiles = new Set<string>();
const transport = {
  loadSignInPreference: jest.fn(async () => storedPreference),
  saveSignInPreference: jest.fn(async (value: string) => {storedPreference = value;}),
  open: jest.fn(async (_form: string) => opened),
  get: jest.fn(async (_path: string) => opened),
  markUnread: jest.fn(async (_path: string, _form: string) => opened),
  submitDialog: jest.fn(async (_path: string, _form: string) => ({html: opened})),
  uploadOutgoingFile: jest.fn(async (_id: string, _form: string) => ({html: opened})),
  sendMessage: jest.fn(async (_form: string) => ({html: opened})),
  previewAttachment: jest.fn(async (_path: string, _kind: string, _encoding: string | null) =>
    ({kind: 'text', text: '|К выдаче 99.50|'})),
  close: jest.fn(async () => true),
  discardSession: jest.fn(async () => {}),
  loadOfflineInbox: jest.fn(async () => storedOfflineInbox),
  saveOfflineInbox: jest.fn(async (value: string, paths: string[]) => {
    storedOfflineInbox = value;
    for (const path of storedFiles) if (!paths.includes(path)) storedFiles.delete(path);
    return [...storedFiles];
  }),
  offlineAttachmentPaths: jest.fn(async (paths: string[]) => paths.filter(path => storedFiles.has(path))),
  cacheOfflineAttachment: jest.fn(async (path: string) => {storedFiles.add(path);}),
  cancelOfflineDownloads: jest.fn(),
  clearOfflineInbox: jest.fn(async () => {storedOfflineInbox = null; storedFiles.clear();}),
  previewOfflineAttachment: jest.fn(async (_path: string, _kind: string, _encoding: string | null) =>
    ({kind: 'text', text: 'Сохранённое вложение'})),
};
NativeModules.MpeiMailTransport = transport;
const {MailSessionProvider, useMailSession} = require('../src/Mail/MailSession') as
  typeof import('../src/Mail/MailSession');

describe('mail account selection', () => {
  let root: ReactTestRenderer.ReactTestRenderer;
  let session: ReturnType<typeof useMailSession>;

  function Observer() {
    session = useMailSession();
    return null;
  }

  const view = (barsLoggedIn: boolean) =>
    <MailSessionProvider barsLoggedIn={barsLoggedIn} legacy={false}><Observer/></MailSessionProvider>;

  beforeEach(() => {
    storedPreference = null;
    storedOfflineInbox = null;
    storedFiles.clear();
    mockStorage.clear();
    jest.clearAllMocks();
  });
  afterEach(async () => await ReactTestRenderer.act(() => root?.unmount()));

  it('keeps a manually selected account when BARS signs in and waits after explicit mail logout', async () => {
    jest.mocked(NetInfo.fetch).mockResolvedValueOnce({isConnected: true, isInternetReachable: false} as NetInfoState);
    await ReactTestRenderer.act(async () => {root = ReactTestRenderer.create(view(false));});
    expect(transport.open).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => await session.signIn({login: 'mail-fixture', password: 'fixture'}));
    await ReactTestRenderer.act(() => root.update(view(true)));
    expect(session.login).toBe('mail-fixture');
    expect(transport.open).toHaveBeenCalledTimes(1);
    const form = new URLSearchParams(transport.open.mock.calls[0][0]);
    expect(Object.fromEntries(form)).toEqual({
      curl: 'Z2FowaZ2F', flags: '0', forcedownlevel: '0', formdir: '2',
      username: 'mail-fixture', password: 'fixture', isUtf8: '1', trusted: '0', chkBsc: '1',
    });
    await ReactTestRenderer.act(async () => await session.signOut());
    expect(session.login).toBeUndefined();
    expect(transport.open).toHaveBeenCalledTimes(1);
    expect(transport.close).toHaveBeenCalledTimes(1);
  });

  it('opens mail from BARS once and closes it when BARS signs out', async () => {
    await ReactTestRenderer.act(async () => {root = ReactTestRenderer.create(view(true));});
    expect(session.login).toBe('bars-fixture');
    expect(transport.open).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(() => root.update(view(false)));
    expect(session.login).toBeUndefined();
    expect(transport.close).toHaveBeenCalledTimes(1);
  });

  it('restores a successful manual sign-in before BARS and keeps an explicit logout after restart', async () => {
    await ReactTestRenderer.act(async () => {root = ReactTestRenderer.create(view(false));});
    await ReactTestRenderer.act(async () => await session.signIn({login: 'manual-fixture', password: 'fixture'}));
    expect(transport.saveSignInPreference).toHaveBeenCalledWith(JSON.stringify({mode: 'manual', login: 'manual-fixture', password: 'fixture'}));
    await ReactTestRenderer.act(async () => root.unmount());
    await ReactTestRenderer.act(async () => {root = ReactTestRenderer.create(view(true));});
    expect(session.login).toBe('manual-fixture');
    expect(transport.open).toHaveBeenCalledTimes(2);
    expect(transport.saveSignInPreference).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => await session.signOut());
    expect(JSON.parse(storedPreference!)).toEqual({mode: 'signedOut'});
    await ReactTestRenderer.act(async () => root.unmount());
    await ReactTestRenderer.act(async () => {root = ReactTestRenderer.create(view(true));});
    expect(session.login).toBeUndefined();
    expect(transport.open).toHaveBeenCalledTimes(2);
  });

  it('keeps only the latest three explicit inbox opens and reads the text and files after an offline restart', async () => {
    const listing = opened + '<table>' + [1, 2, 3, 4, 5].map(id =>
      `<tr><td><input name="chkmsg" value="msg-${id}"></td><td>Отправитель</td><td><a onclick="onClkRdMsg()">Письмо ${id}</a></td></tr>`).join('') + '</table>';
    const body = (id: number) => `<div class="bdy">Данные письма ${id}</div><div id="divAttt"><a href="attachment.ashx?attach=${id}">file.txt</a></div>`;
    transport.open.mockResolvedValueOnce(listing);
    await ReactTestRenderer.act(async () => {root = ReactTestRenderer.create(view(false));});
    await ReactTestRenderer.act(async () => await session.signIn({login: 'manual-fixture', password: 'fixture'}));
    for (const id of [1, 2, 3, 4, 2]) {
      transport.get.mockResolvedValueOnce(body(id));
      await ReactTestRenderer.act(async () => { await session.read(`msg-${id}`); });
    }
    transport.get.mockResolvedValueOnce(body(5));
    await ReactTestRenderer.act(async () => { await session.inspectRow(session.messages[4]!); });
    expect(storedFiles.size).toBe(3);
    expect(storedFiles.has('/owa/attachment.ashx?attach=1')).toBe(false);
    expect(storedFiles.has('/owa/attachment.ashx?attach=5')).toBe(false);

    await ReactTestRenderer.act(() => root.unmount());
    jest.mocked(NetInfo.fetch).mockResolvedValueOnce({isConnected: false, isInternetReachable: false} as NetInfoState);
    transport.open.mockClear();
    transport.get.mockClear();
    await ReactTestRenderer.act(async () => {root = ReactTestRenderer.create(view(false));});
    expect(session.offline).toBe(true);
    expect(session.login).toBe('manual-fixture');
    expect(session.messages.map(row => row.id)).toEqual(['msg-2', 'msg-4', 'msg-3']);
    const cached = await session.read('msg-2');
    expect(cached.text).toBe('Данные письма 2');
    expect(await session.previewAttachment(cached.attachments[0]!.preview!)).toEqual({kind: 'text', text: 'Сохранённое вложение'});
    expect(transport.open).not.toHaveBeenCalled();
    expect(transport.get).not.toHaveBeenCalled();
    expect(transport.previewAttachment).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => await session.signOut());
    expect(session.login).toBeUndefined();
    expect(storedOfflineInbox).toBeNull();
    expect(storedFiles.size).toBe(0);
    expect(transport.discardSession).toHaveBeenCalled();
  });

  it('navigates with the OWA page links and preserves unread status when showing a payslip in the list', async () => {
    const listing = (page: number) => '<form id="frm"><input type="hidden" name="X-OWA-CANARY" value="test">' +
      '<input type="hidden" name="hidcmdpst"><a name="lnkFldr" href="?ae=Folder&amp;t=IPF.Note&amp;id=id%2B1&amp;slUsng=0">Входящие</a>' +
      '<a onclick="onClkPg(2)">2</a><script>var a_sPg="' + page + '";</script>' +
      '<table><tr style="font-weight:bold"><td><input name="chkmsg" value="payslip"></td>' +
      '<td>Автоматизированная система рассылки расчетных листков</td><td><a onclick="onClkRdMsg()">Расчётный листок</a></td></tr></table></form>';
    const path = '/owa/?ae=Folder&t=IPF.Note&id=id%2B1&slUsng=0&pg=2';
    transport.open.mockResolvedValueOnce(listing(1));
    transport.get.mockResolvedValueOnce(listing(2)).mockResolvedValueOnce(
      '<div class="bdy">Кодировка CP 1251</div><div id="divAttt"><a href="attachment.ashx?attach=1">payslip.txt</a></div>')
      .mockResolvedValueOnce(listing(2));
    transport.markUnread.mockResolvedValueOnce(listing(2));
    await ReactTestRenderer.act(async () => {root = ReactTestRenderer.create(view(false));});
    await ReactTestRenderer.act(async () => await session.signIn({login: 'mail-fixture', password: 'fixture'}));
    await ReactTestRenderer.act(async () => await session.selectPage(2));
    expect(transport.get).toHaveBeenCalledWith(path);
    await ReactTestRenderer.act(async () => {
      const details = await session.inspectRow(session.messages[0]!);
      expect(details.payout).toBe(9950);
    });
    const [postPath, form] = transport.markUnread.mock.calls[0]!;
    expect(postPath).toBe(path);
    expect(Object.fromEntries(new URLSearchParams(form))).toMatchObject({hidcmdpst: 'markunread', chkmsg: 'payslip'});
    expect(session.messages[0]?.unread).toBe(true);
    expect(transport.previewAttachment).toHaveBeenCalledWith('/owa/attachment.ashx?attach=1', 'text', 'windows-1251');

    transport.get.mockRejectedValueOnce(new Error('Mail response lost')).mockResolvedValueOnce(listing(2));
    transport.markUnread.mockResolvedValueOnce(listing(2));
    await ReactTestRenderer.act(async () => {
      await expect(session.inspectRow(session.messages[0]!)).rejects.toThrow('Mail response lost');
    });
    expect(transport.markUnread).toHaveBeenCalledTimes(2);
    expect(session.messages[0]?.unread).toBe(true);
  });

  it('resolves a first-page sender using that page’s unread form while another page stays selected', async () => {
    const inbox = (page: number, id: string) => '<form id="frm"><input type="hidden" name="X-OWA-CANARY" value="test">' +
      '<input type="hidden" name="hidcmdpst"><a name="lnkFldr" href="?ae=Folder&amp;t=IPF.Note&amp;id=inbox">Входящие</a>' +
      '<a onclick="onClkPg(2)">2</a><script>var a_sPg="' + page + '";</script>' +
      '<table><tr style="font-weight:bold"><td><input name="chkmsg" value="' + id + '"></td>' +
      '<td>Студент</td><td><a onclick="onClkRdMsg()">Тест</a></td></tr></table></form>';
    const first = inbox(1, 'sender-message');
    transport.open.mockResolvedValueOnce(first);
    transport.get.mockResolvedValueOnce(inbox(2, 'next-page')).mockResolvedValueOnce(
      '<div class="rwRRO">Студент &lt;student@example.test&gt;</div><div class="bdy">Пример</div>').mockResolvedValueOnce(first);
    transport.markUnread.mockResolvedValueOnce(first);
    await ReactTestRenderer.act(async () => {root = ReactTestRenderer.create(view(false));});
    await ReactTestRenderer.act(async () => await session.signIn({login: 'manual-fixture', password: 'fixture'}));
    await ReactTestRenderer.act(async () => await session.selectPage(2));
    await ReactTestRenderer.act(async () => await expect(session.resolveRecipient('sender-message')).resolves.toBe('student@example.test'));
    expect(transport.markUnread).toHaveBeenCalledWith('/owa/?ae=Folder&t=IPF.Note&id=inbox&pg=1',
      expect.stringContaining('chkmsg=sender-message'));
    expect(session.pagination?.page).toBe(2);
    expect(session.messages[0]?.id).toBe('next-page');
    expect(session.firstInbox?.messages[0]?.unread).toBe(true);
  });

  it('renews an expired session and retries the interrupted read in place', async () => {
    await ReactTestRenderer.act(async () => {root = ReactTestRenderer.create(view(false));});
    await ReactTestRenderer.act(async () => await session.signIn({login: 'mail-fixture', password: 'fixture'}));
    transport.get.mockRejectedValueOnce(Object.assign(new Error('Expired'), {code: 'MAIL_HTTP_401'}))
      .mockResolvedValueOnce('<div class="bdy">Recovered message</div>');
    await ReactTestRenderer.act(async () => {
      await expect(session.read('message')).resolves.toMatchObject({text: 'Recovered message'});
    });
    expect(transport.open).toHaveBeenCalledTimes(2);
    expect(transport.close).toHaveBeenCalledTimes(1);
    expect(transport.get).toHaveBeenCalledTimes(2);
    expect(session.login).toBe('mail-fixture');
  });

  it('uploads each selected file to one draft and sends only the reopened draft', async () => {
    const composer = (id: string) => '<form id="frm"><input name="txtto"><input name="txtsbj"><textarea name="txtbdy"></textarea>' +
      '<input type="hidden" name="hidcmdpst"><input type="hidden" name="hidpid" value="EditMessage">' +
      '<input type="hidden" name="X-OWA-CANARY" value="token"><input type="hidden" name="hidid" value="' + id + '">' +
      (id ? '<div id="divTo"><a id="recipient">Student</a></div>' : '') + '</form>';
    const dialog = (count: number) => '<form name="addFrm" enctype="multipart/form-data"><input name="attach">' +
      '<input type="hidden" name="X-OWA-CANARY" value="token"><input type="hidden" name="hidid" value="draft=">' +
      '<input type="hidden" name="hidchk" value="version"></form><input name="hid64bitmsgid" value="draft%3D">' +
      '<input name="dLst">'.repeat(count);
    await ReactTestRenderer.act(async () => {root = ReactTestRenderer.create(view(false));});
    await ReactTestRenderer.act(async () => await session.signIn({login: 'mail-fixture', password: 'fixture'}));
    transport.get.mockResolvedValueOnce(composer('')).mockResolvedValueOnce(composer('draft='));
    transport.submitDialog.mockResolvedValueOnce({html: dialog(0)});
    transport.uploadOutgoingFile.mockResolvedValueOnce({html: dialog(1)}).mockResolvedValueOnce({html: dialog(2)});
    await ReactTestRenderer.act(async () => await session.sendMessage({recipient: 'student@example.test', subject: 'Test',
      text: '', files: [{id: 'first', name: 'one.txt', size: 2}, {id: 'second', name: 'two.txt', size: 3}]}));
    expect(transport.uploadOutgoingFile.mock.calls.map(([id]) => id)).toEqual(['first', 'second']);
    expect(transport.get).toHaveBeenLastCalledWith('/owa/?ae=Item&t=IPM.Note&a=Open&s=Draft&id=draft%3D');
    expect(new URLSearchParams(transport.sendMessage.mock.calls[0]![0]).get('hidid')).toBe('draft=');
    expect(new URLSearchParams(transport.sendMessage.mock.calls[0]![0]).get('txtto')).toBe('');
  });

  it('marks Inbox items across all pages with the matching form token and keeps the selected page', async () => {
    const listing = (page: number, count: number, unread: boolean) =>
      '<form id="frm"><input type="hidden" name="X-OWA-CANARY" value="token-' + page + '">' +
      '<input type="hidden" name="hidcmdpst"><td class="fld"><a name="lnkFldr" href="?ae=Folder&amp;t=IPF.Note&amp;id=inbox">Входящие</a>' +
      '<span class="unrd">(' + count + ')</span></td><script>var a_sPg="' + page + '";</script><a onclick="onClkPg(2)">2</a>' +
      '<tr style="font-weight:' + (unread ? 'bold' : 'normal') + '"><td><input name="chkmsg" value="mail-' + page + '"></td>' +
      '<td><a onclick="onClkRdMsg()">Test</a></td></tr></form>';
    transport.open.mockResolvedValueOnce(listing(1, 2, true));
    transport.get.mockResolvedValueOnce(listing(2, 2, true));
    await ReactTestRenderer.act(async () => {root = ReactTestRenderer.create(view(false));});
    await ReactTestRenderer.act(async () => await session.signIn({login: 'mail-fixture', password: 'fixture'}));
    await ReactTestRenderer.act(async () => await session.selectPage(2));
    transport.get.mockResolvedValueOnce(listing(1, 2, true)).mockResolvedValueOnce(listing(2, 1, true));
    transport.markUnread.mockResolvedValueOnce(listing(1, 1, false)).mockResolvedValueOnce(listing(2, 0, false));
    await ReactTestRenderer.act(async () => await session.markAllRead());
    expect(transport.markUnread.mock.calls.map(([path, body]) => [path.split('&pg=')[1], Object.fromEntries(new URLSearchParams(body))]))
      .toEqual([['1', {'X-OWA-CANARY': 'token-1', hidcmdpst: 'markread', chkmsg: 'mail-1'}],
        ['2', {'X-OWA-CANARY': 'token-2', hidcmdpst: 'markread', chkmsg: 'mail-2'}]]);
    expect(session.pagination?.page).toBe(2);
    expect(session.firstInbox?.messages[0]?.unread).toBe(false);
    expect(session.folders[0]?.count).toBe(0);
  });

  it('saves a draft without a recipient and reopens its confirmed id for editing', async () => {
    const composer = (id: string, value: string) => '<input id="txtsbjldr" value="Test"><textarea id="txtbdyldr">' + value + '</textarea>' +
      '<form id="frm"><input name="txtto"><input name="txtsbj"><textarea name="txtbdy"></textarea>' +
      '<input type="hidden" name="hidcmdpst">' +
      '<input type="hidden" name="hidpid" value="EditMessage"><input type="hidden" name="X-OWA-CANARY" value="token">' +
      '<input type="hidden" name="hidchk" value="change-key"><input type="hidden" name="hidid" value="' + id + '"></form>';
    await ReactTestRenderer.act(async () => {root = ReactTestRenderer.create(view(false));});
    await ReactTestRenderer.act(async () => await session.signIn({login: 'mail-fixture', password: 'fixture'}));
    transport.get.mockRejectedValueOnce(new Error('Composer read failed'))
      .mockResolvedValueOnce(composer('', '')).mockResolvedValueOnce(composer('draft=', 'Body'));
    transport.submitDialog.mockResolvedValueOnce({html: composer('draft=', 'Body')});
    await ReactTestRenderer.act(async () => await session.saveDraft({recipient: '', subject: 'Test', text: 'Body'}));
    const [path, body] = transport.submitDialog.mock.calls[0]!;
    expect(path).toBe('/owa/?ae=Item&t=IPM.Note&a=New');
    expect(transport.get).toHaveBeenCalledTimes(2);
    expect(transport.submitDialog).toHaveBeenCalledTimes(1);
    expect(Object.fromEntries(new URLSearchParams(body))).toMatchObject({txtto: '', txtbdy: 'Body', hidcmdpst: 'sv'});
    expect(transport.sendMessage).not.toHaveBeenCalled();
    await expect(session.readDraft('draft=')).resolves.toMatchObject({id: 'draft=', subject: 'Test', text: 'Body'});
    expect(transport.get).toHaveBeenLastCalledWith('/owa/?ae=Item&t=IPM.Note&a=Open&s=Draft&id=draft%3D');
  });

  it('renews during a rejected send without replaying the send command', async () => {
    const composer = '<form id="frm"><input name="txtto"><input name="txtsbj"><textarea name="txtbdy"></textarea>' +
      '<input type="hidden" name="hidcmdpst"><input type="hidden" name="hidpid" value="EditMessage">' +
      '<input type="hidden" name="X-OWA-CANARY" value="token"></form>';
    await ReactTestRenderer.act(async () => {root = ReactTestRenderer.create(view(false));});
    await ReactTestRenderer.act(async () => await session.signIn({login: 'mail-fixture', password: 'fixture'}));
    transport.get.mockResolvedValueOnce(composer);
    transport.sendMessage.mockRejectedValueOnce(Object.assign(new Error('Expired'), {code: 'MAIL_HTTP_401'}));
    await ReactTestRenderer.act(async () => {
      await expect(session.sendMessage({recipient: 'student@example.test', subject: 'Test', text: 'Body'}))
        .rejects.toMatchObject({code: 'MAIL_RENEWED'});
    });
    expect(transport.open).toHaveBeenCalledTimes(2);
    expect(transport.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('offers restore only for the item identified after deletion and moves it to the recorded folder', async () => {
    const list = (id?: string) => '<form id="frm"><input type="hidden" name="X-OWA-CANARY" value="token">' +
      '<input type="hidden" name="hidcmdpst"><a name="lnkFldr" href="?ae=Folder&amp;t=IPF.Note&amp;id=inbox">Входящие</a>' +
      '<a name="lnkFldr" href="?ae=Folder&amp;t=IPF.Note&amp;id=trash">Удалённые</a>' +
      (id ? '<table><tr><td><input name="chkmsg" value="' + id + '"></td><td>Студент</td>' +
        '<td><a onclick="onClkRdMsg()">Тема</a></td><td class="sc">12:30</td></tr></table>' : '') + '</form>';
    transport.open.mockResolvedValueOnce(list('original'));
    await ReactTestRenderer.act(async () => {root = ReactTestRenderer.create(view(false));});
    await ReactTestRenderer.act(async () => await session.signIn({login: 'mail-fixture', password: 'fixture'}));
    transport.get.mockResolvedValueOnce(list('original')).mockResolvedValueOnce(list())
      .mockResolvedValueOnce(list()).mockResolvedValueOnce(list('moved'));
    transport.markUnread.mockResolvedValueOnce(list());
    await ReactTestRenderer.act(async () => await session.changeDeleted('original'));
    transport.get.mockResolvedValueOnce(list('moved'));
    await ReactTestRenderer.act(async () => await session.selectFolder('trash'));
    expect(session.originalFolder('untracked')).toBeUndefined();
    expect(session.originalFolder('moved')).toBe('Входящие');
    transport.get.mockResolvedValueOnce(list('moved')).mockResolvedValueOnce(list());
    transport.submitDialog.mockResolvedValueOnce({html: '<form id="frm"><input type="hidden" name="X-OWA-CANARY" value="token">' +
      '<input type="hidden" name="hidid" value="moved"><select name="tfId"><option value="inbox">Входящие</option></select></form>'});
    await ReactTestRenderer.act(async () => await session.changeDeleted('moved'));
    expect(transport.submitDialog).toHaveBeenLastCalledWith('/owa/?ae=PreFormAction&a=Move&t=IPF.Note&fid=trash',
      expect.stringContaining('tfId=inbox'));
    expect(session.originalFolder('moved')).toBeUndefined();
  });

  it('moves an Inbox message to Junk and back through the validated OWA folder picker', async () => {
    const listing = (id?: string) => '<form id="frm"><input type="hidden" name="X-OWA-CANARY" value="token">' +
      '<input type="hidden" name="hidcmdpst"><a name="lnkFldr" href="?ae=Folder&amp;t=IPF.Note&amp;id=inbox">Входящие</a>' +
      '<a name="lnkFldr" href="?ae=Folder&amp;t=IPF.Note&amp;id=junk">Нежелательная почта</a>' +
      (id ? '<table><tr><td><input name="chkmsg" value="' + id + '"></td>' +
        '<td><a onclick="onClkRdMsg()">Test</a></td></tr></table>' : '') + '</form>';
    const dialog = (id: string, destination: string) => ({html: '<form id="frm">' +
      '<input type="hidden" name="X-OWA-CANARY" value="token"><input type="hidden" name="hidid" value="' + id + '">' +
      '<select name="tfId"><option value="' + destination + '">Destination</option></select></form>'});

    transport.open.mockResolvedValueOnce(listing('before-move'));
    await ReactTestRenderer.act(async () => {root = ReactTestRenderer.create(view(false));});
    await ReactTestRenderer.act(async () => await session.signIn({login: 'mail-fixture', password: 'fixture'}));
    expect(session.junkAction).toBe('junk');

    transport.get.mockResolvedValueOnce(listing('before-move')).mockResolvedValueOnce(listing());
    transport.submitDialog.mockResolvedValueOnce(dialog('before-move', 'junk'));
    await ReactTestRenderer.act(async () => await session.changeJunk('before-move'));
    expect(session.messages).toEqual([]);

    transport.get.mockResolvedValueOnce(listing('after-move'));
    await ReactTestRenderer.act(async () => await session.selectFolder('junk'));
    expect(session.junkAction).toBe('notjunk');
    transport.get.mockResolvedValueOnce(listing('after-move')).mockResolvedValueOnce(listing());
    transport.submitDialog.mockResolvedValueOnce(dialog('after-move', 'inbox'));
    await ReactTestRenderer.act(async () => await session.changeJunk('after-move'));

    expect(transport.markUnread).not.toHaveBeenCalled();
    expect(transport.submitDialog.mock.calls.map(([path, body]) => [path, Object.fromEntries(new URLSearchParams(body))]))
      .toEqual([
        ['/owa/?ae=Dialog&t=IPF.Note&a=Move&fid=inbox', {'X-OWA-CANARY': 'token', hidcmdpst: '', chkmsg: 'before-move'}],
        ['/owa/?ae=PreFormAction&a=Move&t=IPF.Note&fid=inbox', {'X-OWA-CANARY': 'token', hidid: 'before-move', tfId: 'junk'}],
        ['/owa/?ae=Dialog&t=IPF.Note&a=Move&fid=junk', {'X-OWA-CANARY': 'token', hidcmdpst: '', chkmsg: 'after-move'}],
        ['/owa/?ae=PreFormAction&a=Move&t=IPF.Note&fid=junk', {'X-OWA-CANARY': 'token', hidid: 'after-move', tfId: 'inbox'}],
      ]);
    expect(session.messages).toEqual([]);
  });
});
