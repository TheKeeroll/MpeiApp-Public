import React from 'react';
import {NativeModules} from 'react-native';
import {URLSearchParams} from 'react-native-url-polyfill';
import BARSAPI from '../Common/Globals';
import {parseInbox, parseMessage, type MailAttachment, type MailAttachmentKind, type MailListing, type MailMessage} from './OwaReader';

type Credentials = {login: string; password: string};
type AttachmentRequest = NonNullable<MailAttachment['preview']> | number;
export type MailPreview =
  | {kind: 'image'; uri: string; width: number; height: number; pageCount?: number}
  | {kind: 'pdf'; uri: string}
  | {kind: 'text'; text: string};

type Transport = {
  open: (form: string) => Promise<string>;
  get: (path: string) => Promise<string>;
  close: () => Promise<boolean>;
  previewAttachment: (path: string, kind: MailAttachmentKind) => Promise<MailPreview>;
  previewPdfPage: (index: number) => Promise<MailPreview>;
  releaseAttachment: () => Promise<void>;
};
type State = MailListing & {
  login?: string;
  folderId?: string;
  busy: boolean;
  error?: string;
};
type Session = State & {
  barsLoggedIn: boolean;
  signIn: (credentials: Credentials, fromBars?: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  read: (id: string) => Promise<MailMessage>;
  refresh: () => Promise<void>;
  selectFolder: (id?: string) => Promise<void>;
  previewAttachment: (attachment: AttachmentRequest) => Promise<MailPreview>;
  releaseAttachment: () => void;
};

const empty: State = {messages: [], folders: [], busy: false};
const context = React.createContext<Session | null>(null);
const transport: Transport | undefined = NativeModules.MpeiMailTransport;
const inboxPath = '/owa/';

export const MailSessionProvider: React.FC<React.PropsWithChildren<{
  barsLoggedIn: boolean;
  legacy: boolean;
}>> = ({barsLoggedIn, legacy, children}) => {
  const [state, setState] = React.useState<State>(empty);
  const active = React.useRef<'manual' | 'bars' | undefined>(undefined);
  const busy = React.useRef(false);
  const generation = React.useRef(0);
  const previousAttempt = React.useRef<string | undefined>(undefined);

  const closeSession = React.useCallback(async () => {
    const request = ++generation.current;
    active.current = undefined;
    busy.current = true;
    setState({...empty, busy: true});
    let confirmed = true;
    try {
      if (transport) confirmed = await transport.close();
    } catch {
      confirmed = false;
    } finally {
      if (request === generation.current) {
        busy.current = false;
        setState(confirmed ? empty : {...empty, error: 'Сеанс закрыт в приложении. Сервер не подтвердил выход.'});
      }
    }
  }, []);

  const signOut = async () => {
    if (barsLoggedIn) previousAttempt.current = BARSAPI.GetCreds().login;
    await closeSession();
  };

  const signIn = React.useCallback(async ({login, password}: Credentials, fromBars = false) => {
    login = login.trim();
    if (busy.current || active.current || !login || !password) return;
    const request = ++generation.current;
    active.current = fromBars ? 'bars' : 'manual';
    busy.current = true;
    setState({...empty, busy: true});
    try {
      if (!transport) throw new Error('Mail transport unavailable');
      const form = new URLSearchParams({
        curl: 'Z2FowaZ2F',
        flags: '0',
        forcedownlevel: '0',
        formdir: '2',
        username: login,
        password,
        isUtf8: '1',
        trusted: '0',
        chkBsc: '1',
      });
      const listing = parseInbox(await transport.open(form.toString()));
      if (request === generation.current) setState({login, ...listing, busy: false});
    } catch (error) {
      if (request === generation.current) {
        await transport?.close().catch(() => {});
        if (request === generation.current) {
          active.current = undefined;
          const code = (error as {code?: string} | null)?.code;
          const denied = code === 'MAIL_HTTP_401' || code === 'MAIL_HTTP_403';
          setState({...empty, error: denied
            ? 'Почта отклонила вход. Проверьте логин и пароль.'
            : 'Не удалось загрузить почту. Попробуйте позже или откройте веб-почту.'});
        }
      }
    } finally {
      if (request === generation.current) busy.current = false;
    }
  }, []);

  React.useEffect(() => {
    if (!barsLoggedIn) {
      previousAttempt.current = undefined;
      if (active.current === 'bars') void closeSession();
      return;
    }
    const credentials = BARSAPI.GetCreds();
    if (legacy || busy.current || active.current || previousAttempt.current === credentials.login ||
        !credentials.login || !credentials.password) return;
    previousAttempt.current = credentials.login;
    void signIn(credentials, true);
  }, [barsLoggedIn, closeSession, legacy, signIn, state.busy]);

  const selectFolder = async (id?: string) => {
    if (!transport || !active.current || busy.current) return;
    const request = generation.current;
    busy.current = true;
    setState(current => ({...current, busy: true, error: undefined}));
    try {
      const path = id ? '/owa/?ae=Folder&t=IPF.Note&id=' + encodeURIComponent(id) : inboxPath;
      const {messages} = parseInbox(await transport.get(path));
      if (request === generation.current) setState(current => ({...current, folderId: id, messages, busy: false}));
    } catch {
      if (request === generation.current) {
        setState(current => ({...current, busy: false, error: 'Не удалось обновить письма.'}));
      }
    } finally {
      if (request === generation.current) busy.current = false;
    }
  };

  const read = async (id: string) => {
    if (!transport || !active.current || busy.current) throw new Error('Mail session unavailable');
    const request = generation.current;
    busy.current = true;
    try {
      const message = parseMessage(await transport.get('/owa/?ae=Item&t=IPM.Note&a=Read&id=' + encodeURIComponent(id)));
      if (request !== generation.current) throw new Error('Mail session closed');
      setState(current => ({...current, messages: current.messages.map(row =>
        row.id === id ? {...row, unread: false} : row)}));
      return message;
    } finally {
      if (request === generation.current) busy.current = false;
    }
  };

  const previewAttachment = async (attachment: AttachmentRequest) => {
    if (!transport || !active.current || busy.current) throw new Error('Mail session unavailable');
    const request = generation.current;
    busy.current = true;
    try {
      const preview = typeof attachment === 'number'
        ? await transport.previewPdfPage(attachment)
        : await transport.previewAttachment(attachment.path, attachment.kind);
      if (request !== generation.current) throw new Error('Mail session closed');
      return preview;
    } finally {
      if (request === generation.current) busy.current = false;
    }
  };

  const releaseAttachment = React.useCallback(() => {
    void transport?.releaseAttachment?.().catch(() => {});
  }, []);

  return <context.Provider value={{...state, barsLoggedIn, signIn, signOut, read, selectFolder,
    previewAttachment, releaseAttachment, refresh: () => selectFolder(state.folderId)}}>{children}</context.Provider>;
};

export const useMailSession = () => {
  const session = React.useContext(context);
  if (!session) throw new Error('MailSessionProvider is missing');
  return session;
};
