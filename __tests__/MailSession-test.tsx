import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {NativeModules} from 'react-native';

jest.mock('../src/Common/Globals', () => ({
  __esModule: true,
  default: {GetCreds: () => ({login: 'bars-fixture', password: 'fixture'})},
}));

const opened = '<input name="X-OWA-CANARY"><a name="lnkFldr" href="?id=test-folder">Входящие</a>';
let storedPreference: string | null = null;
const transport = {
  loadSignInPreference: jest.fn(async () => storedPreference),
  saveSignInPreference: jest.fn(async (value: string) => {storedPreference = value;}),
  open: jest.fn(async (_form: string) => opened),
  get: jest.fn(async (_path: string) => opened),
  markUnread: jest.fn(async (_path: string, _form: string) => opened),
  sendMessage: jest.fn(async (_form: string) => ({html: opened})),
  previewAttachment: jest.fn(async (_path: string, _kind: string, _encoding: string | null) =>
    ({kind: 'text', text: '|К выдаче 99.50|'})),
  close: jest.fn(async () => true),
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
    jest.clearAllMocks();
  });
  afterEach(async () => await ReactTestRenderer.act(() => root?.unmount()));

  it('keeps a manually selected account when BARS signs in and waits after explicit mail logout', async () => {
    await ReactTestRenderer.act(() => {root = ReactTestRenderer.create(view(false));});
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

  it('navigates with the OWA page links and preserves unread status when showing a payslip in the list', async () => {
    const listing = (page: number) => '<form id="frm"><input type="hidden" name="X-OWA-CANARY" value="test">' +
      '<input type="hidden" name="hidcmdpst"><a name="lnkFldr" href="?ae=Folder&amp;t=IPF.Note&amp;id=id%2B1&amp;slUsng=0">Входящие</a>' +
      '<a onclick="onClkPg(2)">2</a><script>var a_sPg="' + page + '";</script>' +
      '<table><tr style="font-weight:bold"><td><input name="chkmsg" value="payslip"></td>' +
      '<td>Автоматизированная система рассылки расчетных листков</td><td><a onclick="onClkRdMsg()">Расчётный листок</a></td></tr></table></form>';
    const path = '/owa/?ae=Folder&t=IPF.Note&id=id%2B1&slUsng=0&pg=2';
    transport.open.mockResolvedValueOnce(listing(1));
    transport.get.mockResolvedValueOnce(listing(2)).mockResolvedValueOnce(
      '<div class="bdy">Кодировка CP 1251</div><div id="divAttt"><a href="attachment.ashx?attach=1">payslip.txt</a></div>');
    transport.markUnread.mockResolvedValueOnce(listing(2));
    await ReactTestRenderer.act(() => {root = ReactTestRenderer.create(view(false));});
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

    transport.get.mockRejectedValueOnce(new Error('Mail response lost'));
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
      '<div class="rwRRO">Студент &lt;student@example.test&gt;</div><div class="bdy">Пример</div>');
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
});
