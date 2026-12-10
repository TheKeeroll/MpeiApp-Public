import React from 'react';
import {AppState, NativeModules} from 'react-native';
import NetInfo, {type NetInfoState} from '@react-native-community/netinfo';
import {URLSearchParams} from 'react-native-url-polyfill';
import BARSAPI from '../Common/Globals';
import {addressFromSender, confirmMailSent, mailActionRedirect, mailReplyPath, mailSendForm, newMailPath, openDraftPath,
  parseMailCorrespondent, parseMailDirectoryAddress, parseMailDraft, saveDraftPath,
  type MailDraft, type MailOutgoing, type MailSendResponse} from './OwaCompose';
import {isDeletedFolder, isDraftsFolder, isInboxFolder, isJunkFolder, mailPagePath, parseInbox, parseMessage, type MailAttachment,
  type MailAttachmentKind, type MailListing, type MailMessage, type MailSummary} from './OwaReader';
import {isPayslipSender, readPayslipAmount} from './PayslipMail';
import {isPrometheusSender, readPrometheusCredentials} from './PrometheusMail';
import {attachmentDialog, moveDialogForm, openAttachmentDialog, type OutgoingFile} from './OwaDialogs';
import {getMailOfflinePreference, OfflineInbox, type OfflineInboxTransport} from './OfflineInbox';

type Credentials = {login: string; password: string};
type SignInPreference = ({mode: 'manual'} & Credentials) | {mode: 'bars' | 'signedOut'};
type AttachmentRequest = NonNullable<MailAttachment['preview']> | number;
export type MailPreview =
  | {kind: 'image'; uri: string; width: number; height: number; pageCount?: number}
  | {kind: 'pdf'; uri: string}
  | {kind: 'text'; text: string};

type Transport = Partial<OfflineInboxTransport> & {
  loadSignInPreference?: () => Promise<string | null>;
  saveSignInPreference?: (value: string) => Promise<void>;
  open: (form: string) => Promise<string>;
  get: (path: string) => Promise<string>;
  close: () => Promise<boolean>;
  discardSession?: () => Promise<void>;
  markUnread: (path: string, form: string) => Promise<string>;
  sendMessage: (form: string) => Promise<MailSendResponse>;
  prepareReply: (path: string) => Promise<MailSendResponse>;
  submitDialog: (path: string, form: string) => Promise<MailSendResponse>;
  uploadOutgoingFile: (id: string, form: string) => Promise<MailSendResponse>;
  pickOutgoingFiles: () => Promise<OutgoingFile[]>;
  releaseOutgoingFile: (id: string) => void;
  previewAttachment: (path: string, kind: MailAttachmentKind, encoding: string | null) => Promise<MailPreview>;
  previewPdfPage: (index: number) => Promise<MailPreview>;
  openAttachmentInApp: (path: string, name: string) => Promise<void>;
  previewOfflineAttachment?: Transport['previewAttachment'];
  openOfflineAttachmentInApp?: Transport['openAttachmentInApp'];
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
  offline: boolean;
  offlineMessages: ReadonlyMap<string, MailMessage>;
  offlineAttachmentPaths: ReadonlySet<string>;
  signIn: (credentials: Credentials, fromBars?: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  read: (id: string) => Promise<MailMessage>;
  markUnread: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  inDeleted: boolean;
  originalFolder: (id: string) => string | undefined;
  changeDeleted: (id: string) => Promise<void>;
  junkAction?: 'junk' | 'notjunk';
  changeJunk: (id: string) => Promise<void>;
  enrichRow: (row: MailSummary) => Promise<MailRowDetails | undefined>;
  inspectRow: (row: MailSummary) => Promise<MailRowDetails>;
  resolveRecipient: (id: string) => Promise<string>;
  sendMessage: (outgoing: MailOutgoing) => Promise<void>;
  readDraft: (id: string) => Promise<MailDraft>;
  saveDraft: (outgoing: MailOutgoing) => Promise<void>;
  pickOutgoingFiles: () => Promise<OutgoingFile[]>;
  releaseOutgoingFile: (id: string) => void;
  refresh: () => Promise<void>;
  selectFolder: (id?: string) => Promise<void>;
  selectPage: (page: number) => Promise<void>;
  previewAttachment: (attachment: AttachmentRequest) => Promise<MailPreview>;
  openAttachmentInApp: (path: string, name: string) => Promise<void>;
  releaseAttachment: () => void;
};

const empty: State = {messages: [], folders: [], busy: false};
const context = React.createContext<Session | null>(null);
const transport: Transport | undefined = NativeModules.MpeiMailTransport;
const inboxPath = '/owa/';
const messagePath = (id: string) => inboxPath + '?ae=Item&t=IPM.Note&a=Read&id=' + encodeURIComponent(id);
const expired = (error: unknown) => (error as {code?: string})?.code === 'MAIL_HTTP_401';
const denied = (error: unknown) => expired(error) || (error as {code?: string})?.code === 'MAIL_HTTP_403';
const signInForm = ({login, password}: Credentials) => new URLSearchParams({
  curl: 'Z2FowaZ2F', flags: '0', forcedownlevel: '0', formdir: '2', username: login, password,
  isUtf8: '1', trusted: '0', chkBsc: '1',
}).toString();

const deletionKey = (login: string) => `mail.deletedOrigins.${login.toLowerCase()}`;
function deletionOrigins(login: string): Map<string, string> {
  try {
    const data = BARSAPI.mStorage?.getString(deletionKey(login));
    return new Map(JSON.parse(data ?? '[]'));
  } catch {
    return new Map();
  }
}

function movedToTrash(
  original: MailSummary, previous: MailListing, current: MailListing,
): MailSummary | undefined {
  const existing = new Set(previous.messages.map(row => row.id));
  const added = current.messages.filter(row => !existing.has(row.id));
  const exact = added.find(row => row.id === original.id);
  if (exact) return exact;
  if (!original.subject || !original.sender || !original.received) return undefined;
  const matching = added.filter(row => row.subject === original.subject && row.sender === original.sender &&
    row.received === original.received && !!row.hasAttachments === !!original.hasAttachments);
  return matching.length === 1 ? matching[0] : undefined;
}

const applyListing = (state: State, listing: MailListing, folderId?: string): State => ({
  ...state, ...listing, folderId, busy: false,
  pagination: listing.pagination, unreadForm: listing.unreadForm,
  folders: listing.folders.length ? listing.folders : state.folders,
  isDeleted: listing.isDeleted,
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
  const credentialsInUse = React.useRef<Credentials | undefined>(undefined);
  const renewalNeeded = React.useRef(false);
  const busy = React.useRef(false);
  const generation = React.useRef(0);
  const background = React.useRef<Promise<MailRowDetails | undefined> | undefined>(undefined);
  const previousAttempt = React.useRef<string | undefined>(undefined);
  const preference = React.useRef<SignInPreference>({mode: 'bars'});
  const triedManualRestore = React.useRef(false);
  const [preferenceReady, setPreferenceReady] = React.useState(!transport?.loadSignInPreference);
  const [connected, setConnected] = React.useState<boolean>();
  const connection = React.useRef<boolean | undefined>(undefined);
  const [offlineInbox] = React.useState(() =>
    new OfflineInbox(transport?.loadOfflineInbox ? transport as OfflineInboxTransport : undefined));
  const archive = React.useSyncExternalStore(offlineInbox.subscribe, offlineInbox.getSnapshot, offlineInbox.getSnapshot);
  const offline = connected === false;
  const barsCredentials = barsLoggedIn && !legacy ? BARSAPI.GetCreds() : undefined;
  const barsLogin = barsCredentials?.login;
  const previousBarsLogin = React.useRef(barsLogin);
  const saved = preference.current;
  const offlineLogin = preferenceReady && (saved.mode === 'manual' ? saved.login : saved.mode === 'bars' && barsLogin) || undefined;
  const offlineEntries = offline ? offlineInbox.entriesFor(offlineLogin) : [];
  const offlineMessages = new Map(offlineEntries.map(({row, message}) => [row.id, message]));
  const availableOfflinePaths = offlineEntries.length ? archive.available : new Set<string>();

  React.useEffect(() => {
    let activeListener = true;
    const update = (network: NetInfoState) => {
      if (!activeListener) return;
      // The mail server can be reachable even when NetInfo's internet probe fails.
      const online = network.isConnected !== false;
      if (online === connection.current) return;
      if (online && connection.current === false) {
        triedManualRestore.current = false;
        previousAttempt.current = undefined;
      }
      connection.current = online;
      offlineInbox.setConnected(online);
      setConnected(online);
    };
    const unsubscribe = NetInfo.addEventListener(update);
    void NetInfo.fetch().then(network => {
      if (connection.current === undefined) update(network);
    }).catch(() => {
      if (activeListener && connection.current === undefined) {
        connection.current = true;
        offlineInbox.setConnected(true);
        setConnected(true);
      }
    });
    const stopWatching = offlineInbox.watchPolicy();
    void offlineInbox.load();
    const storage = getMailOfflinePreference();
    void storage.refreshStorage();
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') {
        void storage.refreshStorage();
        void NetInfo.fetch().then(update).catch(() => {});
      }
    });
    return () => {
      activeListener = false;
      appState.remove();
      stopWatching();
      unsubscribe();
      offlineInbox.setConnected(false);
    };
  }, [offlineInbox]);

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
    credentialsInUse.current = undefined;
    renewalNeeded.current = false;
    busy.current = true;
    setState({...empty, busy: true});
    const cleanup = offlineInbox.clear();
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
      await cleanup;
      await background.current?.catch(() => undefined);
      if (connection.current === false && transport?.discardSession) await transport.discardSession();
      else if (transport) confirmed = await transport.close();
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
  }, [offlineInbox]);

  const signOut = () => closeSession(true);

  const signIn = React.useCallback(async ({login, password}: Credentials, fromBars = false) => {
    login = login.trim();
    const isOnline = () => connection.current === true;
    if (!preferenceReady || !isOnline() || busy.current || active.current || !login || !password) return;
    const request = ++generation.current;
    active.current = fromBars ? 'bars' : 'manual';
    busy.current = true;
    setState({...empty, busy: true});
    try {
      if (!transport) throw new Error('Mail transport unavailable');
      const listing = parseInbox(await transport.open(signInForm({login, password})));
      if (request !== generation.current) return;
      await offlineInbox.useMailbox(login);
      if (request !== generation.current) return;
      credentialsInUse.current = {login, password};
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
        if (!isOnline() && transport?.discardSession) await transport.discardSession().catch(() => {});
        else await transport?.close().catch(() => {});
        if (request === generation.current) {
          active.current = undefined;
          if (denied(error) && offlineInbox.entriesFor(login).length) void offlineInbox.clear();
          setState({...empty, error: denied(error)
            ? 'Почта отклонила вход. Проверьте логин и пароль.'
            : 'Не удалось загрузить почту. Попробуйте позже или откройте веб-почту.'});
        }
      }
    } finally {
      if (request === generation.current) busy.current = false;
    }
  }, [offlineInbox, preferenceReady]);

  React.useEffect(() => {
    const switchedBars = !!previousBarsLogin.current && barsLogin !== previousBarsLogin.current;
    previousBarsLogin.current = barsLogin;
    if (!barsLogin || switchedBars) {
      previousAttempt.current = undefined;
      if (active.current === 'bars' && (!barsLoggedIn || switchedBars)) {
        void closeSession();
        return;
      }
      if (switchedBars && preference.current.mode === 'bars') void offlineInbox.clear();
    }
    if (!preferenceReady || connected !== true || busy.current || active.current) return;
    const saved = preference.current;
    if (saved.mode === 'manual' && !triedManualRestore.current) {
      triedManualRestore.current = true;
      void signIn(saved);
      return;
    }
    if (saved.mode !== 'bars' || !barsCredentials) return;
    const credentials = BARSAPI.GetCreds();
    if (previousAttempt.current === credentials.login || !credentials.login || !credentials.password) return;
    previousAttempt.current = credentials.login;
    void signIn(credentials, true);
  }, [barsLoggedIn, barsLogin, closeSession, connected, legacy, offlineInbox, preferenceReady, signIn, state.busy]);

  const runForeground = async <T,>(task: (client: Transport, request: number) => Promise<T>, retryRead = false): Promise<T> => {
    if (!transport || connection.current !== true || !active.current || busy.current) throw new Error('Mail session unavailable');
    const request = generation.current;
    busy.current = true;
    const renew = async () => {
      renewalNeeded.current = true;
      const credentials = credentialsInUse.current;
      if (!credentials || request !== generation.current) throw new Error('Mail session closed');
      await transport.close().catch(() => undefined);
      if (request !== generation.current) throw new Error('Mail session closed');
      const listing = await transport.open(signInForm(credentials)).then(parseInbox).catch(error => {
        if (request === generation.current && denied(error)) void offlineInbox.clear();
        throw error;
      });
      if (request !== generation.current) throw new Error('Mail session closed');
      renewalNeeded.current = false;
      setState(current => ({...current, firstInbox: listing, folders: listing.folders, error: undefined}));
    };
    try {
      await background.current?.catch(() => undefined);
      if (request !== generation.current) throw new Error('Mail session closed');
      const renewed = renewalNeeded.current;
      if (renewed) await renew();
      let result: T;
      try {
        result = await task(transport, request);
      } catch (error) {
        if (!expired(error) || request !== generation.current) throw error;
        renewalNeeded.current = true;
        if (renewed) throw error;
        await renew();
        if (!retryRead) throw Object.assign(new Error('Mail session renewed'), {code: 'MAIL_RENEWED'});
        try {
          result = await task(transport, request);
        } catch (retryError) {
          if (expired(retryError)) renewalNeeded.current = true;
          throw retryError;
        }
      }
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
      const listing = await runForeground(async client => parseInbox(await client.get(path), path), true);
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

  const inbox = state.folders.find(folder => isInboxFolder(folder.name));
  const trash = state.folders.find(folder => isDeletedFolder(folder.name));
  const junk = state.folders.find(folder => isJunkFolder(folder.name));
  const sourceFolder = state.folderId ? state.folders.find(folder => folder.id === state.folderId) : inbox;
  const inDeleted = state.isDeleted === true || (!!trash && trash.id === sourceFolder?.id);
  const inJunk = !!junk && junk.id === sourceFolder?.id;
  const junkDestination = inJunk ? inbox : junk;
  const junkAction = !inDeleted && state.unreadForm && sourceFolder?.path && junkDestination?.path
    ? (inJunk ? 'notjunk' : 'junk') : undefined;
  const originalFolder = (id: string) => {
    if (!inDeleted || !state.login) return undefined;
    const origin = deletionOrigins(state.login).get(id);
    return state.folders.find(folder => folder.id === origin && folder.path && folder.id !== trash?.id)?.name;
  };

  const moveMessage = async (client: Transport, request: number, fields: Record<string, string>,
    id: string, sourceId: string, targetId: string) => {
    const folderArg = encodeURIComponent(sourceId);
    const form = new URLSearchParams({...fields, chkmsg: id});
    const opened = await client.submitDialog('/owa/?ae=Dialog&t=IPF.Note&a=Move&fid=' + folderArg, form.toString());
    if (!('html' in opened) || request !== generation.current) throw new Error('Move dialog unavailable');
    const response = await client.submitDialog('/owa/?ae=PreFormAction&a=Move&t=IPF.Note&fid=' + folderArg,
      moveDialogForm(opened.html, id, targetId));
    if ('redirect' in response) mailActionRedirect(response.redirect, 'send');
  };

  const changeDeleted = (id: string) => runForeground(async (client, request) => {
    if (!state.login || !sourceFolder?.path || !trash?.path || !pagination) throw new Error('Missing mail folder');
    const path = mailPagePath(pagination.path, pagination.page);
    const listing = parseInbox(await client.get(path), path);
    const original = listing.messages.find(row => row.id === id);
    if (!listing.unreadForm || !original || request !== generation.current) throw new Error('Message moved');
    const origins = deletionOrigins(state.login);
    let before: MailListing | undefined;
    if (inDeleted) {
      if (sourceFolder.id !== trash.id) throw new Error('Invalid deleted folder');
      const destination = state.folders.find(folder => folder.id === origins.get(id) && folder.path && folder.id !== trash.id);
      if (!destination) throw new Error('Unknown original folder');
      await moveMessage(client, request, listing.unreadForm, id, sourceFolder.id, destination.id);
    } else {
      if (listing.isDeleted || sourceFolder.id === trash.id) throw new Error('Permanent deletion is unavailable');
      before = parseInbox(await client.get(trash.path), trash.path);
      if (request !== generation.current) throw new Error('Mail session closed');
      const form = new URLSearchParams({...listing.unreadForm, hidcmdpst: 'delete', chkmsg: id});
      await client.markUnread(path, form.toString());
    }
    if (request !== generation.current) throw new Error('Mail session closed');
    const after = parseInbox(await client.get(path), path);
    if (after.messages.some(row => row.id === id)) throw new Error('OWA did not move the message');
    if (before) {
      const moved = movedToTrash(original, before, parseInbox(await client.get(trash.path), trash.path));
      if (moved) origins.set(moved.id, sourceFolder.id);
    } else origins.delete(id);
    if (request !== generation.current) throw new Error('Mail session closed');
    BARSAPI.mStorage?.set(deletionKey(state.login), JSON.stringify([...origins].slice(-300)));
    void offlineInbox.remove(state.login, id);
    setState(current => applyListing(current, after, state.folderId));
  });

  const changeJunk = (id: string) => runForeground(async (client, request) => {
    if (!junkAction || !sourceFolder || !junkDestination || !pagination) throw new Error('Junk action unavailable');
    const path = mailPagePath(pagination.path, pagination.page);
    const listing = parseInbox(await client.get(path), path);
    if (!listing.unreadForm || listing.isDeleted ||
        !listing.messages.some(row => row.id === id) || request !== generation.current) {
      throw new Error('Junk action unavailable');
    }
    await moveMessage(client, request, listing.unreadForm, id, sourceFolder.id, junkDestination.id);
    const result = parseInbox(await client.get(path), path);
    if (request !== generation.current || result.messages.some(row => row.id === id)) throw new Error('Move not confirmed');
    if (state.login) void offlineInbox.remove(state.login, id);
    setState(current => applyListing(current, result, state.folderId));
  });

  const setUnread = (id: string, unread: boolean) => setState(current => {
    const update = (rows: MailSummary[]) => rows.map(row => row.id === id ? {...row, unread} : row);
    const firstInbox = current.firstInbox;
    return {...current, messages: update(current.messages),
      firstInbox: firstInbox && {...firstInbox, messages: update(firstInbox.messages)}};
  });

  const read = async (id: string) => {
    if (offline) {
      const cached = offlineMessages.get(id);
      if (!cached) throw new Error('Offline message unavailable');
      return cached;
    }
    const inboxRow = !state.folderId ? state.messages.find(row => row.id === id) : undefined;
    const reading = generation.current;
    const message = await runForeground(async (client, request) => {
      const detail = parseMessage(await client.get(messagePath(id)));
      if (request !== generation.current) throw new Error('Mail session closed');
      setUnread(id, false);
      return detail;
    }, true);
    if (reading !== generation.current) throw new Error('Mail session closed');
    // OWA counts all unread messages, including those outside the current page.
    if (inboxRow && state.login) void offlineInbox.remember(state.login, inboxRow, message);
    if (inboxRow?.unread) void refresh();
    return message;
  };

  const canMarkUnread = !!(state.unreadForm && pagination && transport?.markUnread);
  const restoreUnread = async (client: Transport, id: string, request: number, fromFirstInbox = false) => {
    const source = fromFirstInbox ? state.firstInbox : state;
    if (!source?.unreadForm || !source.pagination || request !== generation.current) throw new Error('Invalid mail listing');
    const path = mailPagePath(source.pagination.path, source.pagination.page);
    const fresh = parseInbox(await client.get(path), path);
    if (!fresh.unreadForm || request !== generation.current) throw new Error('Invalid mail listing');
    const form = new URLSearchParams({...fresh.unreadForm, hidcmdpst: 'markunread', chkmsg: id});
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

  const markAllRead = async () => {
    if (state.folderId || !pagination || busy.current) throw new Error('Inbox unavailable');
    const request = generation.current;
    const readCount = (listing: MailListing) => listing.folders.find(folder => isInboxFolder(folder.name))?.count;
    setState(current => ({...current, busy: true, error: undefined}));
    try {
      await runForeground(async client => {
        let page = 1;
        while (request === generation.current) {
          const path = mailPagePath(pagination.path, page);
          let listing = parseInbox(await client.get(path), path);
          if (request !== generation.current || listing.pagination?.page !== page || !listing.unreadForm) {
            throw new Error('Inbox listing changed');
          }
          const unread = listing.messages.filter(row => row.unread);
          if (unread.length) {
            const form = new URLSearchParams({...listing.unreadForm, hidcmdpst: 'markread'});
            unread.forEach(row => form.append('chkmsg', row.id));
            listing = parseInbox(await client.markUnread(path, form.toString()), path);
          }
          if (request !== generation.current) throw new Error('Mail session closed');
          if (listing.pagination?.page !== page || unread.some(row => listing.messages.some(item => item.id === row.id && item.unread))) {
            throw new Error('Read flags were not confirmed');
          }
          const currentPage = page;
          setState(current => {
            if (currentPage === pagination.page) return {...applyListing(current, listing), busy: true};
            return {...current, folders: listing.folders.length ? listing.folders : current.folders,
              firstInbox: currentPage === 1 ? listing : current.firstInbox};
          });
          const count = readCount(listing);
          if (count === 0) return;
          if (!listing.pagination.pages.includes(page + 1)) throw new Error('Unread inbox items remain');
          page++;
        }
      });
    } finally {
      if (request === generation.current) setState(current => ({...current, busy: false}));
    }
  };
  const readRestoringUnread = async (client: Transport, row: MailSummary, request: number, fromFirstInbox = false) => {
    const source = fromFirstInbox ? state.firstInbox : state;
    if (row.unread && !(source?.pagination && source.unreadForm && client.markUnread)) throw new Error('Unread action unavailable');
    let html: string | undefined;
    let signInRequired = false;
    try {
      html = await client.get(messagePath(row.id));
    } catch (error) {
      signInRequired = expired(error);
      throw error;
    } finally {
      if (row.unread && !signInRequired && request === generation.current) {
        try {
          await restoreUnread(client, row.id, request, fromFirstInbox);
        } catch (error) {
          if (expired(error)) throw error;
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

  const readDraft = (id: string) => runForeground(async client => parseMailDraft(await client.get(openDraftPath(id)), id), true);

  const submitMessage = (outgoing: MailOutgoing, action: 'send' | 'save') => runForeground(async (client, request) => {
    let form: string;
    try {
      if ('replyTo' in outgoing) {
        const draft = await client.prepareReply(mailReplyPath(outgoing.replyTo));
        const html = 'html' in draft ? draft.html : await client.get(mailActionRedirect(draft.redirect, 'reply'));
        form = mailSendForm(html, outgoing, action);
      } else {
        const path = outgoing.draftId ? openDraftPath(outgoing.draftId) : newMailPath;
        const readForm = async () => mailSendForm(await client.get(path), outgoing, action);
        try {
          form = await readForm();
        } catch (error) {
          if (expired(error) || request !== generation.current) throw error;
          // Retrying the read is safe. Reply preparation and the actual save/send can create items.
          form = await readForm();
        }
      }
    } catch (error) {
      if (expired(error)) throw error;
      throw Object.assign(new Error('Could not prepare the mail composer'), {code: 'MAIL_COMPOSE', cause: error});
    }
    if (request !== generation.current) throw new Error('Mail session closed');
    if (outgoing.files?.length) {
      try {
        const fields = new URLSearchParams(form);
        fields.set('hidcmdpst', 'attch');
        const opened = await client.submitDialog(openAttachmentDialog, fields.toString());
        if (!('html' in opened)) throw new Error('Unexpected attachment redirect');
        let dialog = attachmentDialog(opened.html);
        for (const file of outgoing.files) {
          if (request !== generation.current) throw new Error('Mail session closed');
          const response = await client.uploadOutgoingFile(file.id, dialog.form);
          if (!('html' in response)) throw new Error('Unexpected upload redirect');
          const next = attachmentDialog(response.html);
          if (next.id !== dialog.id || next.count !== dialog.count + 1) throw new Error('Upload was not confirmed');
          dialog = next;
        }
        const draft = await client.get(dialog.draftPath);
        // Opening the attachment dialog can save the composed body, including a reply's quote.
        const prepared = new URLSearchParams(form);
        form = mailSendForm(draft, outgoing, action, prepared.get('txtbdy') ?? undefined);
        if (new URLSearchParams(form).get('hidid') !== dialog.id) throw new Error('Attachment draft changed');
      } catch (error) {
        if (expired(error)) throw error;
        throw Object.assign(new Error('Could not attach selected files'), {code: 'MAIL_UPLOAD', cause: error});
      }
    }
    if (request !== generation.current) throw new Error('Mail session closed');
    if (action === 'save') {
      const currentId = new URLSearchParams(form).get('hidid') || undefined;
      const saved = await client.submitDialog(saveDraftPath(!!currentId), form);
      const html = 'html' in saved ? saved.html : await client.get(mailActionRedirect(saved.redirect, 'reply'));
      parseMailDraft(html, currentId);
      if (request !== generation.current) throw new Error('Mail session closed');
      const draftFolder = state.folders.find(folder => isDraftsFolder(folder.name));
      if (!draftFolder?.path) return;
      // Saving succeeded even if the follow-up list request fails.
      try {
        const listing = parseInbox(await client.get(draftFolder.path), draftFolder.path);
        if (request === generation.current) setState(current => current.folderId === draftFolder.id
          ? applyListing(current, listing, draftFolder.id) : {...current, folders: listing.folders.length ? listing.folders : current.folders});
      } catch (error) {
        if (expired(error)) renewalNeeded.current = true;
      }
      return;
    }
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
  const sendMessage = (outgoing: MailOutgoing) => submitMessage(outgoing, 'send');
  const saveDraft = (outgoing: MailOutgoing) => submitMessage(outgoing, 'save');

  const enrichRow = React.useCallback(async (row: MailSummary) => {
    if (!transport || connection.current !== true || !active.current || busy.current || background.current || row.unread) return undefined;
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
    } catch (error) {
      if (request === generation.current && expired(error)) renewalNeeded.current = true;
      throw error;
    } finally {
      if (background.current === work) background.current = undefined;
    }
  }, []);

  const previewAttachment = async (attachment: AttachmentRequest) => {
    if (!offline) return runForeground(client => typeof attachment === 'number' ? client.previewPdfPage(attachment)
      : fetchPreview(client, attachment), typeof attachment !== 'number');
    if (typeof attachment === 'number' && transport) return transport.previewPdfPage(attachment);
    if (typeof attachment !== 'number' && availableOfflinePaths.has(attachment.path) && transport?.previewOfflineAttachment) {
      return transport.previewOfflineAttachment(attachment.path, attachment.kind, attachment.encoding ?? null);
    }
    throw new Error('Offline attachment unavailable');
  };
  const openAttachmentInApp = async (path: string, name: string) => {
    if (!offline) return runForeground(client => client.openAttachmentInApp(path, name), true);
    if (!availableOfflinePaths.has(path) || !transport?.openOfflineAttachmentInApp) throw new Error('Offline attachment unavailable');
    return transport.openOfflineAttachmentInApp(path, name);
  };

  const releaseAttachment = React.useCallback(() => {
    void transport?.releaseAttachment?.().catch(() => {});
  }, []);

  const visibleState = offline ? {...empty, login: offlineLogin, messages: offlineEntries.map(entry => entry.row),
    busy: !!offlineLogin && !archive.ready} : {...state, busy: state.busy || !preferenceReady || connected === undefined};
  return <context.Provider value={{...visibleState, offline, offlineMessages, offlineAttachmentPaths: availableOfflinePaths,
    barsLoggedIn, canMarkUnread: !offline && canMarkUnread, signIn, signOut, read, markUnread,
    markAllRead, inDeleted, originalFolder, changeDeleted, junkAction, changeJunk,
    enrichRow, inspectRow, resolveRecipient, sendMessage, readDraft, saveDraft, selectFolder, selectPage, previewAttachment,
    openAttachmentInApp, releaseAttachment, refresh,
    pickOutgoingFiles: pickFiles, releaseOutgoingFile: releaseFile}}>{children}</context.Provider>;
};

const pickFiles = () => transport?.pickOutgoingFiles() ?? Promise.reject(new Error('Document picker unavailable'));
const releaseFile = (id: string) => transport?.releaseOutgoingFile(id);

export const useMailSession = () => {
  const session = React.useContext(context);
  if (!session) throw new Error('MailSessionProvider is missing');
  return session;
};
