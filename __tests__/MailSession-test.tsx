import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {NativeModules} from 'react-native';

jest.mock('../src/Common/Globals', () => ({
  __esModule: true,
  default: {GetCreds: () => ({login: 'bars-fixture', password: 'fixture'})},
}));

const opened = '<input name="X-OWA-CANARY"><a name="lnkFldr" href="?id=test-folder">Входящие</a>';
const transport = {open: jest.fn(async (_form: string) => opened), close: jest.fn(async () => true)};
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

  beforeEach(() => jest.clearAllMocks());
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
});
