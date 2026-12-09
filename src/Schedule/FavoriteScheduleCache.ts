import type {BARSSchedule, ScheduleTarget} from '../API/DataTypes';

const PREFERENCE_KEY = 'favoriteScheduleCaching';
const CACHE_PREFIX = 'schedule.';
const cacheKey = ({type, id}: ScheduleTarget) => `${CACHE_PREFIX}${type}:${id}`;

type Preference = 'automatic' | 'off' | 'allowLowStorage';
type DiskSpace = {freeSpace: number; totalSpace: number};
type Storage = {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
  getAllKeys(): string[];
  remove(key: string): unknown;
};

export type CachedFavoriteSchedule = Readonly<{schedule: BARSSchedule; updatedAt: number}>;

export class FavoriteScheduleCache {
  private preference: Preference = 'automatic';
  private snapshot = {enabled: true, lowStorage: false};
  private listeners = new Set<() => void>();
  private spaceCheck?: Promise<void>;
  private writeVersion = 0;

  constructor(private readonly storage: Storage, private readonly readDiskSpace: () => Promise<DiskSpace>) {
    try {
      const saved = storage.getString(PREFERENCE_KEY);
      if (saved === 'off' || saved === 'allowLowStorage') this.preference = saved;
    } catch { /* Start with the automatic policy if preferences are unavailable. */ }
    this.updateSnapshot(false);
  }

  getSnapshot = () => this.snapshot;
  getWriteVersion = () => this.writeVersion;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private updateSnapshot(lowStorage: boolean) {
    const enabled = this.preference !== 'off' && (!lowStorage || this.preference === 'allowLowStorage');
    if (enabled === this.snapshot.enabled && lowStorage === this.snapshot.lowStorage) return;
    this.snapshot = {enabled, lowStorage};
    for (const listener of this.listeners) listener();
  }

  private savePreference(preference: Preference) {
    this.preference = preference;
    try { this.storage.set(PREFERENCE_KEY, preference); }
    catch { console.warn('Favorite schedule cache preference could not be saved.'); }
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
    this.writeVersion++;
    const preference = this.snapshot.lowStorage ? 'allowLowStorage' : 'automatic';
    this.savePreference(enabled ? preference : 'off');
    if (!enabled) this.retainFavorites([]);
    this.updateSnapshot(this.snapshot.lowStorage);
  };

  retainFavorites(favorites: readonly ScheduleTarget[]) {
    const keys = new Set(this.preference === 'off' ? [] : favorites.map(cacheKey));
    try {
      for (const key of this.storage.getAllKeys()) {
        if (key.startsWith(CACHE_PREFIX) && !keys.has(key)) this.storage.remove(key);
      }
    } catch { console.warn('Favorite schedule cache could not be cleaned.'); }
  }

  remove(target: ScheduleTarget) {
    this.writeVersion++;
    try { this.storage.remove(cacheKey(target)); }
    catch { console.warn('Favorite schedule copy could not be removed.'); }
  }

  read(target: ScheduleTarget): CachedFavoriteSchedule | undefined {
    if (this.preference === 'off') return undefined;
    try {
      const copy = JSON.parse(this.storage.getString(cacheKey(target)) ?? 'null') as
        (CachedFavoriteSchedule & {version: number}) | null;
      const schedule = copy?.schedule;
      if (copy?.version !== 1 || !Number.isFinite(copy.updatedAt) || !schedule
          || schedule.scheduleTarget?.type !== target.type || schedule.scheduleTarget?.id !== target.id
          || !Array.isArray(schedule.days) || !schedule.days.every(day => typeof day?.date === 'string'
            && Array.isArray(day.lessons) && day.lessons.every(lesson => typeof lesson?.teacher?.name === 'string'
              && [lesson.name, lesson.lessonIndex, lesson.lessonType, lesson.place, lesson.cabinet, lesson.group]
                .every(value => typeof value === 'string')))) return undefined;
      return copy;
    } catch { return undefined; }
  }

  async save(target: ScheduleTarget, copy: CachedFavoriteSchedule, writeVersion = this.writeVersion) {
    if (writeVersion !== this.writeVersion || this.preference === 'off') return;
    await this.refreshStorage();
    if (writeVersion !== this.writeVersion || !this.snapshot.enabled) return;
    const previous = this.read(target);
    if (previous && previous.updatedAt > copy.updatedAt) return;
    try { this.storage.set(cacheKey(target), JSON.stringify({version: 1, ...copy})); }
    catch { console.warn('Favorite schedule could not be cached.'); }
  }
}
