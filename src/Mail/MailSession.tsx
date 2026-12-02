import React from 'react';
import {NativeModules} from 'react-native';
import {URLSearchParams} from 'react-native-url-polyfill';
import BARSAPI from '../Common/Globals';
import {addressFromSender, confirmMailSent, mailActionRedirect, mailReplyPath, mailSendForm, newMailPath,
  parseMailCorrespondent, parseMailDirectoryAddress, type MailOutgoing, type MailSendResponse} from './OwaCompose';
import {isInboxFolder, mailPagePath, parseInbox, parseMessage, type MailAttachment,
  type MailAttachmentKind, type MailListing, type MailMessage, type MailSummary} from './OwaReader';
import {isPayslipSender, readPayslipAmount} from './PayslipMail';
import {isPrometheusSender, readPrometheusCredentials} from './PrometheusMail';

type Credentials = {login: string; password: string};
type SignInPreference = ({mode: 'manual'} & Credentials) | {mode: 'bars' | 'signedOut'};
type AttachmentRequest = NonNullable<MailAttachment['preview']> | number;
export type MailPreview =
  | {kind: 'image'; uri: string; width: number; height: number; pageCount?: number}
  | {kind: 'pdf'; uri: string}
  | {kind: 'text'; text: string};

type Transport = {
  loadSignInPreference?: () => Promise<string | null>;
  saveSignInPreference?: (value: string) => Promise<void>;
  open: (form: string) => Promise<string>;
  get: (path: string) => Promise<string>;
  close: () => Promise<boolean>;
  markUnread: (path: string, form: string) => Promise<string>;
  sendMessage: (form: string) => Promise<MailSendResponse>;
  prepareReply: (path: string) => Promise<MailSendResponse>;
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
  firstInbox?: MailListing;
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
  resolveRecipient: (id: string) => Promise<string>;
  sendMessage: (outgoing: MailOutgoing) => Promise<void>;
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

const applyListing = (state: State, listing: MailListing, folderId?: string): State => ({
  ...state, ...listing, folderId, busy: false,
  pagination: listing.pagination, unreadForm: listing.unreadForm,
  folders: listing.folders.length ? listing.folders : state.folders,
  firstInbox: !folderId && (listing.pagination?.page ?? 1) === 1 ? listing : state.firstInbox,
});

function readSignInPreference(value: string): SignInPreference {
  const preference = JSON.parse(value);
  if (preference?.mode === 'bars' || preference?.mode === 'signedOut') return {mode: preference.mode};
  if (preference?.mode === 'manual' && typeof preference.login === 'string' && preference.login.trim() &&
      typeof preference.password === 'string' && preference.password) return preference;
  throw new Error('Invalid mail sign-in preference');
}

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
  const preference = React.useRef<SignInPreference>({mode: 'bars'});
  const triedManualRestore = React.useRef(false);
  const [preferenceReady, setPreferenceReady] = React.useState(!transport?.loadSignInPreference);

  React.useEffect(() => {
    if (!transport?.loadSignInPreference) return;
    let cancelled = false;
    transport.loadSignInPreference().then(value => {
      if (!cancelled && value) preference.current = readSignInPreference(value);
    }).catch(() => {
      if (!cancelled) {
        preference.current = {mode: 'signedOut'};
        setState({...empty, error: 'Не удалось восстановить сохранённый вход. Войдите в почту ещё раз.'});
      }
    }).finally(() => {
      if (!cancelled) setPreferenceReady(true);
    });
    return () => { cancelled = true; };
  }, []);

  const closeSession = React.useCallback(async (explicit = false) => {
    const request = ++generation.current;
    active.current = undefined;
    busy.current = true;
    setState({...empty, busy: true});
    let confirmed = true;
    let saved = true;
    if (explicit) {
      preference.current = {mode: 'signedOut'};
      try {
        await transport?.saveSignInPreference?.(JSON.stringify(preference.current));
      } catch {
        saved = false;
      }
    }
    try {
      await background.current?.catch(() => undefined);
      if (transport) confirmed = await transport.close();
    } catch {
      confirmed = false;
    } finally {
      if (request === generation.current) {
        busy.current = false;
        const error = !saved ? 'Сеанс закрыт, но не удалось удалить сохранённые данные входа.'
          : !confirmed ? 'Сеанс закрыт в приложении. Сервер не подтвердил выход.' : undefined;
        setState({...empty, error});
      }
    }
  }, []);

  const signOut = () => closeSession(true);

  const signIn = React.useCallback(async ({login, password}: Credentials, fromBars = false) => {
    login = login.trim();
    if (!preferenceReady || busy.current || active.current || !login || !password) return;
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
      if (request !== generation.current) return;
      const previous = preference.current;
      const next: SignInPreference = fromBars ? {mode: 'bars'} : {mode: 'manual', login, password};
      preference.current = next;
      let error: string | undefined;
      if (previous.mode !== next.mode || (previous.mode === 'manual' &&
          (previous.login !== login || previous.password !== password))) {
        try {
          await transport.saveSignInPreference?.(JSON.stringify(next));
        } catch {
          error = 'Вход выполнен, но сохранить данные для следующего запуска не удалось.';
        }
      }
      if (request === generation.current) setState(applyListing({...empty, login, error}, listing));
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
  }, [preferenceReady]);

  React.useEffect(() => {
    if (!barsLoggedIn) {
      previousAttempt.current = undefined;
      if (active.current === 'bars') {
        void closeSession();
        return;
      }
    }
    if (!preferenceReady || busy.current || active.current) return;
    const saved = preference.current;
    if (saved.mode === 'manual' && !triedManualRestore.current) {
      triedManualRestore.current = true;
      void signIn(saved);
      return;
    }
    if (saved.mode !== 'bars' || !barsLoggedIn || legacy) return;
    const credentials = BARSAPI.GetCreds();
    if (previousAttempt.current === credentials.login || !credentials.login || !credentials.password) return;
    previousAttempt.current = credentials.login;
    void signIn(credentials, true);
  }, [barsLoggedIn, closeSession, legacy, preferenceReady, signIn, state.busy]);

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
      if (request === generation.current) setState(current => applyListing(current, listing, folderId));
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

  const setUnread = (id: string, unread: boolean) => setState(current => {
    const update = (rows: MailSummary[]) => rows.map(row => row.id === id ? {...row, unread} : row);
    const firstInbox = current.firstInbox;
    return {...current, messages: update(current.messages),
      firstInbox: firstInbox && {...firstInbox, messages: update(firstInbox.messages)}};
  });

  const read = async (id: string) => {
    const updateInboxCount = !state.folderId && state.messages.some(row => row.id === id && row.unread);
    const message = await runForeground(async (client, request) => {
      const detail = parseMessage(await client.get(messagePath(id)));
      if (request !== generation.current) throw new Error('Mail session closed');
      setUnread(id, false);
      return detail;
    });
    // OWA counts all unread messages, including those outside the current page.
    if (updateInboxCount) void refresh();
    return message;
  };

  const canMarkUnread = !!(state.unreadForm && pagination && transport?.markUnread);
  const restoreUnread = async (client: Transport, id: string, request: number, fromFirstInbox = false) => {
    const source = fromFirstInbox ? state.firstInbox : state;
    if (!source?.unreadForm || !source.pagination || request !== generation.current) throw new Error('Invalid mail listing');
    const path = mailPagePath(source.pagination.path, source.pagination.page);
    const form = new URLSearchParams({...source.unreadForm, hidcmdpst: 'markunread', chkmsg: id});
    const listing = parseInbox(await client.markUnread(path, form.toString()), path);
    if (request !== generation.current) throw new Error('Mail session closed');
    if (!listing.messages.some(row => row.id === id && row.unread)) throw new Error('Unread flag not confirmed');
    setState(current => {
      if (!fromFirstInbox || (!current.folderId && (current.pagination?.page ?? 1) === 1)) {
        return applyListing(current, listing, current.folderId);
      }
      return {...current, firstInbox: listing, folders: listing.folders.length ? listing.folders : current.folders};
    });
  };

  const markUnread = (id: string) => runForeground((client, request) => restoreUnread(client, id, request));
  const readRestoringUnread = async (client: Transport, row: MailSummary, request: number, fromFirstInbox = false) => {
    const source = fromFirstInbox ? state.firstInbox : state;
    if (row.unread && !(source?.pagination && source.unreadForm && client.markUnread)) throw new Error('Unread action unavailable');
    let html: string | undefined;
    try {
      html = await client.get(messagePath(row.id));
    } finally {
      if (row.unread && request === generation.current) {
        try {
          await restoreUnread(client, row.id, request, fromFirstInbox);
        } catch (error) {
          if (html !== undefined && request === generation.current) setUnread(row.id, false);
          throw Object.assign(new Error('Could not restore unread flag'), {code: 'MAIL_UNREAD', cause: error});
        }
      }
    }
    if (request !== generation.current) throw new Error('Mail session closed');
    return html;
  };

  const inspectRow = (row: MailSummary) => runForeground(async (client, request) =>
    getRowDetails(client, row, parseMessage(await readRestoringUnread(client, row, request))));

  const resolveRecipient = (id: string) => runForeground(async (client, request) => {
    const row = state.firstInbox?.messages.find(message => message.id === id);
    if (!row) throw new Error('Mail correspondent no longer exists');
    const direct = addressFromSender(row.sender);
    if (direct) return direct;
    const sender = parseMailCorrespondent(await readRestoringUnread(client, row, request, true), id);
    const address = sender.address ?? (sender.path && parseMailDirectoryAddress(await client.get(sender.path)));
    if (!address) throw Object.assign(new Error('Mail address unavailable'), {code: 'MAIL_ADDRESS'});
    return address;
  });

  const sendMessage = (outgoing: MailOutgoing) => runForeground(async (client, request) => {
    let form: string;
    try {
      let html: string;
      if ('replyTo' in outgoing) {
        const draft = await client.prepareReply(mailReplyPath(outgoing.replyTo));
        html = 'html' in draft ? draft.html : await client.get(mailActionRedirect(draft.redirect, 'reply'));
      } else {
        html = await client.get(newMailPath);
      }
      form = mailSendForm(html, outgoing);
    } catch (error) {
      throw Object.assign(new Error('Could not prepare the mail composer'), {code: 'MAIL_COMPOSE', cause: error});
    }
    if (request !== generation.current) throw new Error('Mail session closed');
    const response = await client.sendMessage(form);
    let html: string;
    let path: string | undefined;
    if ('html' in response) html = response.html;
    else {
      path = mailActionRedirect(response.redirect, 'send');
      html = await client.get(path);
    }
    const listing = confirmMailSent(html, path);
    if (request !== generation.current) throw new Error('Mail session closed');
    if (listing.folders.length) setState(current => ({...current, folders: listing.folders}));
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

  return <context.Provider value={{...state, busy: state.busy || !preferenceReady, barsLoggedIn, canMarkUnread, signIn, signOut, read, markUnread,
    enrichRow, inspectRow, resolveRecipient, sendMessage, selectFolder, selectPage, previewAttachment, releaseAttachment, refresh}}>{children}</context.Provider>;
};

export const useMailSession = () => {
  const session = React.useContext(context);
  if (!session) throw new Error('MailSessionProvider is missing');
  return session;
};
