import {createMMKV} from 'react-native-mmkv';
import {OfflineCachePreference, readOfflineDiskSpace} from '../Common/OfflineCachePreference';
import type {MailAttachment, MailMessage, MailSummary} from './OwaReader';

type Entry = {row: MailSummary; message: MailMessage};
type Archive = {version: 1; login: string; entries: Entry[]};

export type OfflineInboxTransport = {
  loadOfflineInbox: () => Promise<string | null>;
  saveOfflineInbox: (data: string, paths: string[]) => Promise<string[]>;
  offlineAttachmentPaths: (paths: string[]) => Promise<string[]>;
  cacheOfflineAttachment: (path: string) => Promise<void>;
  cancelOfflineDownloads: () => void;
  clearOfflineInbox: () => Promise<void>;
};

const limit = 3;
export const attachmentPathFor = ({preview, downloadPath}: MailAttachment) => preview?.path ?? downloadPath;
const pathsFor = (entries: Entry[]) => [...new Set(entries.flatMap(({message}) =>
  message.attachments.map(attachmentPathFor).filter((path): path is string => !!path)))];
const mailboxKey = (login: string) => login.trim().toLowerCase();

function parseArchive(data: string): Archive | undefined {
  const parsed = JSON.parse(data) as Partial<Archive> | null;
  if (parsed?.version !== 1 || typeof parsed.login !== 'string' || !Array.isArray(parsed.entries) ||
      parsed.entries.length > limit || !parsed.entries.every(entry => typeof entry?.row?.id === 'string' &&
        typeof entry.row.subject === 'string' && typeof entry.row.sender === 'string' &&
        typeof entry.message?.text === 'string' && typeof entry.message.subject === 'string' &&
        typeof entry.message.sender === 'string' && Array.isArray(entry.message.attachments) &&
        entry.message.attachments.every(file => typeof file?.name === 'string'))) return undefined;
  return parsed as Archive;
}

let preference: OfflineCachePreference | undefined;
export const getMailOfflinePreference = () => {
  preference ??= new OfflineCachePreference(createMMKV({id: 'mpeiapp-mail-offline'}), 'enabled', readOfflineDiskSpace);
  return preference;
};

export class OfflineInbox {
  private snapshot: {ready: boolean; archive?: Archive; available: ReadonlySet<string>} =
    {ready: false, available: new Set()};
  private listeners = new Set<() => void>();
  private mutations = Promise.resolve();
  private initialization?: Promise<void>;
  private revision = 0;
  private connected = false;
  private downloading = false;
  private queued = new Set<string>();

  constructor(private readonly transport?: OfflineInboxTransport, private readonly policy = getMailOfflinePreference()) {}

  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private publish(archive: Archive | undefined, available: Iterable<string> = []) {
    this.snapshot = {ready: true, archive, available: new Set(available)};
    for (const listener of this.listeners) listener();
  }

  load() {
    this.initialization ??= (async () => {
      const request = this.revision;
      try {
        const data = this.policy.isOff() ? undefined : await this.transport?.loadOfflineInbox();
        const archive = data ? parseArchive(data) : undefined;
        const available = archive ? await this.transport?.offlineAttachmentPaths(pathsFor(archive.entries)) : undefined;
        if (request === this.revision) this.publish(archive, available);
      } catch {
        if (request === this.revision) this.publish(undefined);
      }
    })();
    return this.initialization;
  }

  entriesFor(login?: string) {
    const {archive} = this.snapshot;
    return login && archive?.login === mailboxKey(login) && !this.policy.isOff() ? archive.entries : [];
  }

  private update(action: () => Promise<void>) {
    this.mutations = this.mutations.then(action).catch(() => undefined);
    return this.mutations;
  }

  setConnected(connected: boolean) {
    this.connected = connected;
    if (!connected) this.cancelDownloads();
  }

  watchPolicy() {
    const update = () => {
      if (this.policy.isOff()) void this.clear();
      else if (!this.policy.getSnapshot().enabled) this.cancelDownloads();
    };
    update();
    return this.policy.subscribe(update);
  }

  private cancelDownloads() {
    this.queued.clear();
    this.transport?.cancelOfflineDownloads();
  }

  clear() {
    ++this.revision;
    this.cancelDownloads();
    this.publish(undefined);
    return this.update(async () => { await this.transport?.clearOfflineInbox(); });
  }

  async useMailbox(login: string) {
    await this.load();
    if (this.snapshot.archive && this.snapshot.archive.login !== mailboxKey(login)) await this.clear();
  }

  remember(login: string, row: MailSummary, message: MailMessage) {
    if (!this.transport || this.policy.isOff()) return;
    const request = this.revision;
    return this.update(async () => {
      await this.load();
      await this.policy.refreshStorage();
      if (request !== this.revision || !this.policy.getSnapshot().enabled) return;
      const entries = [{row: {...row, unread: false}, message},
        ...this.entriesFor(login).filter(item => item.row.id !== row.id)].slice(0, limit);
      await this.persist({version: 1, login: mailboxKey(login), entries}, request);
      if (request !== this.revision || !this.connected || !this.policy.getSnapshot().enabled) return;
      for (const path of pathsFor([{row, message}])) {
        if (!this.snapshot.available.has(path)) this.queued.add(path);
      }
      void this.downloadFiles();
    });
  }

  remove(login: string, id: string) {
    const request = this.revision;
    return this.update(async () => {
      await this.load();
      const previous = this.entriesFor(login);
      const entries = previous.filter(item => item.row.id !== id);
      if (request === this.revision && entries.length !== previous.length) {
        await this.persist({version: 1, login: mailboxKey(login), entries}, request);
      }
    });
  }

  private async persist(archive: Archive, request: number) {
    if (!this.transport) return;
    const paths = pathsFor(archive.entries);
    const available = await this.transport.saveOfflineInbox(JSON.stringify(archive), paths);
    if (request !== this.revision) return;
    const keep = new Set(paths);
    for (const path of this.queued) if (!keep.has(path)) this.queued.delete(path);
    this.publish(archive, available);
  }

  private async downloadFiles() {
    if (this.downloading || !this.transport) return;
    this.downloading = true;
    try {
      for (const path of this.queued) {
        this.queued.delete(path);
        const request = this.revision;
        if (!this.connected || !this.policy.getSnapshot().enabled) break;
        if (this.snapshot.available.has(path)) continue;
        try {
          await this.transport.cacheOfflineAttachment(path);
          const archive = this.snapshot.archive;
          if (request === this.revision && archive && pathsFor(archive.entries).includes(path)) {
            this.publish(archive, [...this.snapshot.available, path]);
          }
        } catch { /* An oversized or unavailable file does not prevent saving its message. */ }
      }
    } finally {
      this.downloading = false;
    }
  }
}
