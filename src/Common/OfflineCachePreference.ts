import {getFSInfo} from 'react-native-fs';

type Preference = 'automatic' | 'off' | 'allowLowStorage';
type DiskSpace = {freeSpace: number; totalSpace: number};
type Storage = {getString(key: string): string | undefined; set(key: string, value: string): void};

let diskCheck: Promise<DiskSpace> | undefined;
export const readOfflineDiskSpace = () => {
  diskCheck ??= Promise.resolve().then(getFSInfo).finally(() => { diskCheck = undefined; });
  return diskCheck;
};

export class OfflineCachePreference {
  private preference: Preference = 'automatic';
  private snapshot = {enabled: true, lowStorage: false};
  private listeners = new Set<() => void>();
  private spaceCheck?: Promise<void>;

  constructor(private readonly storage: Storage, private readonly key: string, private readonly readDiskSpace: () => Promise<DiskSpace>) {
    try {
      const saved = storage.getString(key);
      if (saved === 'off' || saved === 'allowLowStorage') this.preference = saved;
    } catch { /* Use the automatic policy if preferences are unavailable. */ }
    this.updateSnapshot(false);
  }

  getSnapshot = () => this.snapshot;
  isOff = () => this.preference === 'off';
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private updateSnapshot(lowStorage: boolean, notify = false) {
    const enabled = !this.isOff() && (!lowStorage || this.preference === 'allowLowStorage');
    if (enabled !== this.snapshot.enabled || lowStorage !== this.snapshot.lowStorage) {
      this.snapshot = {enabled, lowStorage};
      notify = true;
    }
    if (notify) for (const listener of this.listeners) listener();
  }

  private savePreference(preference: Preference) {
    this.preference = preference;
    try { this.storage.set(this.key, preference); }
    catch { console.warn('Offline cache preference could not be saved.'); }
  }

  refreshStorage = (): Promise<void> => {
    this.spaceCheck ??= Promise.resolve().then(this.readDiskSpace).then(({freeSpace, totalSpace}) => {
      if (!Number.isFinite(totalSpace) || !Number.isFinite(freeSpace) || totalSpace <= 0 || freeSpace < 0 || freeSpace > totalSpace) return;
      const lowStorage = freeSpace * 10 < totalSpace;
      if (!lowStorage && this.preference === 'allowLowStorage') this.savePreference('automatic');
      this.updateSnapshot(lowStorage);
    }, () => { /* Keep the last reading on measurement failure. */ }).finally(() => { this.spaceCheck = undefined; });
    return this.spaceCheck;
  };

  setEnabled = (enabled: boolean) => {
    const previous = this.preference;
    const allowed = this.snapshot.lowStorage ? 'allowLowStorage' : 'automatic';
    this.savePreference(enabled ? allowed : 'off');
    this.updateSnapshot(this.snapshot.lowStorage, previous !== this.preference);
  };
}
