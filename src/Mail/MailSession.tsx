import React from 'react';
import {NativeModules} from 'react-native';
import {URLSearchParams} from 'react-native-url-polyfill';
import BARSAPI from '../Common/Globals';
import {isInboxFolder, mailPagePath, parseInbox, parseMessage, type MailAttachment,
  type MailAttachmentKind, type MailListing, type MailMessage, type MailSummary} from './OwaReader';
import {isPayslipSender, readPayslipAmount} from './PayslipMail';
import {isPrometheusSender, readPrometheusCredentials} from './PrometheusMail';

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
  markUnread: (path: string, form: string) => Promise<string>;
  previewAttachment: (path: string, kind: MailAttachmentKind, encoding: string | null) => Promise<MailPreview>;
  previewPdfPage: (index: number) => Promise<MailPreview>;
  releaseAttachment: () => Promise<void>;
};
export type MailRowDetails = {
  attachments: MailAttachment[];
  prometheus?: ReturnType<typeof readPrometheusCredentials>;
  payout?: number;
};
type State = MailListing & {
  login?: string;
  folderId?: string;
  busy: boolean;
  error?: string;
};
type Session = State & {
  barsLoggedIn: boolean;
  canMarkUnread: boolean;
  signIn: (credentials: Credentials, fromBars?: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  read: (id: string) => Promise<MailMessage>;
  markUnread: (id: string) => Promise<void>;
  enrichRow: (row: MailSummary) => Promise<MailRowDetails | undefined>;
  inspectRow: (row: MailSummary) => Promise<MailRowDetails>;
  refresh: () => Promise<void>;
  selectFolder: (id?: string) => Promise<void>;
  selectPage: (page: number) => Promise<void>;
  previewAttachment: (attachment: AttachmentRequest) => Promise<MailPreview>;
  releaseAttachment: () => void;
};

const empty: State = {messages: [], folders: [], busy: false};
const context = React.createContext<Session | null>(null);
const transport: Transport | undefined = NativeModules.MpeiMailTransport;
const inboxPath = '/owa/';
const messagePath = (id: string) => inboxPath + '?ae=Item&t=IPM.Note&a=Read&id=' + encodeURIComponent(id);

const fetchPreview = (client: Transport, attachment: NonNullable<MailAttachment['preview']>) =>
  client.previewAttachment(attachment.path, attachment.kind, attachment.encoding ?? null);

async function getRowDetails(client: Transport, row: MailSummary, message: MailMessage): Promise<MailRowDetails> {
  const {attachments} = message;
  const details: MailRowDetails = {attachments};
  if (isPrometheusSender(row.sender) || isPrometheusSender(message.sender)) {
    details.prometheus = readPrometheusCredentials(message.text);
  }
  if (isPayslipSender(row.sender, row.subject) || isPayslipSender(message.sender, message.subject)) {
    const file = attachments.length === 1 ? attachments[0]?.preview : undefined;
    if (file?.kind === 'text') {
      const preview = await fetchPreview(client, file).catch(() => undefined);
      if (preview?.kind === 'text') details.payout = readPayslipAmount(preview.text);
    }
  }
  return details;
}

export const MailSessionProvider: React.FC<React.PropsWithChildren<{
  barsLoggedIn: boolean;
  legacy: boolean;
}>> = ({barsLoggedIn, legacy, children}) => {
  const [state, setState] = React.useState<State>(empty);
  const active = React.useRef<'manual' | 'bars' | undefined>(undefined);
  const busy = React.useRef(false);
  const generation = React.useRef(0);
  const background = React.useRef<Promise<MailRowDetails | undefined> | undefined>(undefined);
  const previousAttempt = React.useRef<string | undefined>(undefined);

  const closeSession = React.useCallback(async () => {
    const request = ++generation.current;
    active.current = undefined;
    busy.current = true;
    setState({...empty, busy: true});
    let confirmed = true;
    try {
      await background.current?.catch(() => undefined);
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

  const runForeground = async <T,>(task: (client: Transport, request: number) => Promise<T>): Promise<T> => {
    if (!transport || !active.current || busy.current) throw new Error('Mail session unavailable');
    const request = generation.current;
    busy.current = true;
    try {
      await background.current?.catch(() => undefined);
      if (request !== generation.current) throw new Error('Mail session closed');
      const result = await task(transport, request);
      if (request !== generation.current) throw new Error('Mail session closed');
      return result;
    } finally {
      if (request === generation.current) busy.current = false;
    }
  };

  const loadPage = async (path: string, folderId?: string) => {
    if (!transport || !active.current || busy.current) return;
    const request = generation.current;
    setState(current => ({...current, busy: true, error: undefined}));
    try {
      const listing = await runForeground(async client => parseInbox(await client.get(path), path));
      if (request === generation.current) setState(current => ({...current, ...listing, folderId, busy: false,
        pagination: listing.pagination, unreadForm: listing.unreadForm,
        folders: listing.folders.length ? listing.folders : current.folders}));
    } catch {
      if (request === generation.current) {
        setState(current => ({...current, busy: false, error: 'Не удалось обновить письма.'}));
      }
    }
  };

  const selectFolder = async (id?: string) => {
    const folder = state.folders.find(row => row.id === id);
    if (id && !folder?.path) return;
    await loadPage(folder?.path ?? inboxPath, folder && !isInboxFolder(folder.name) ? folder.id : undefined);
  };

  const {pagination} = state;
  const selectPage = async (page: number) => {
    if (pagination?.pages.includes(page) && page !== pagination.page) {
      await loadPage(mailPagePath(pagination.path, page), state.folderId);
    }
  };
  const refresh = () => loadPage(pagination ? mailPagePath(pagination.path, pagination.page) : inboxPath, state.folderId);

  const setUnread = (id: string, unread: boolean) => setState(current => ({...current,
    messages: current.messages.map(row => row.id === id ? {...row, unread} : row)}));

  const read = (id: string) => runForeground(async (client, request) => {
    const message = parseMessage(await client.get(messagePath(id)));
    if (request !== generation.current) throw new Error('Mail session closed');
    setUnread(id, false);
    return message;
  });

  const canMarkUnread = !!(state.unreadForm && pagination && transport?.markUnread);
  const restoreUnread = async (client: Transport, id: string, request: number) => {
    if (!state.unreadForm || !pagination || request !== generation.current) throw new Error('Invalid mail listing');
    const path = mailPagePath(pagination.path, pagination.page);
    const form = new URLSearchParams({...state.unreadForm, hidcmdpst: 'markunread', chkmsg: id});
    const listing = parseInbox(await client.markUnread(path, form.toString()), path);
    if (request !== generation.current) throw new Error('Mail session closed');
    if (!listing.messages.some(row => row.id === id && row.unread)) throw new Error('Unread flag not confirmed');
    setState(current => ({...current, ...listing, folders: listing.folders.length ? listing.folders : current.folders}));
  };

  const markUnread = (id: string) => runForeground((client, request) => restoreUnread(client, id, request));
  const inspectRow = (row: MailSummary) => runForeground(async (client, request) => {
    if (row.unread && !canMarkUnread) throw new Error('Unread action unavailable');
    let html: string | undefined;
    try {
      html = await client.get(messagePath(row.id));
    } finally {
      if (row.unread && request === generation.current) {
        try {
          await restoreUnread(client, row.id, request);
        } catch (error) {
          if (html !== undefined && request === generation.current) setUnread(row.id, false);
          throw Object.assign(new Error('Could not restore unread flag'), {code: 'MAIL_UNREAD', cause: error});
        }
      }
    }
    if (request !== generation.current) throw new Error('Mail session closed');
    return getRowDetails(client, row, parseMessage(html));
  });

  const enrichRow = React.useCallback(async (row: MailSummary) => {
    if (!transport || !active.current || busy.current || background.current || row.unread) return undefined;
    const client = transport;
    const request = generation.current;
    const work = (async () => {
      const message = parseMessage(await client.get(messagePath(row.id)));
      if (request !== generation.current || busy.current) return undefined;
      return getRowDetails(client, row, message);
    })();
    background.current = work;
    try {
      const details = await work;
      return request === generation.current ? details : undefined;
    } finally {
      if (background.current === work) background.current = undefined;
    }
  }, []);

  const previewAttachment = (attachment: AttachmentRequest) => runForeground(client => {
    if (typeof attachment === 'number') return client.previewPdfPage(attachment);
    return fetchPreview(client, attachment);
  });

  const releaseAttachment = React.useCallback(() => {
    void transport?.releaseAttachment?.().catch(() => {});
  }, []);

  return <context.Provider value={{...state, barsLoggedIn, canMarkUnread, signIn, signOut, read, markUnread,
    enrichRow, inspectRow, selectFolder, selectPage, previewAttachment, releaseAttachment, refresh}}>{children}</context.Provider>;
};

export const useMailSession = () => {
  const session = React.useContext(context);
  if (!session) throw new Error('MailSessionProvider is missing');
  return session;
};
