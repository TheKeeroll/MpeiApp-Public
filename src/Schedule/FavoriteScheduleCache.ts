import type {BARSSchedule, ScheduleTarget} from '../API/DataTypes';
import {OfflineCachePreference} from '../Common/OfflineCachePreference';

const PREFERENCE_KEY = 'favoriteScheduleCaching';
const CACHE_PREFIX = 'schedule.';
const cacheKey = ({type, id}: ScheduleTarget) => `${CACHE_PREFIX}${type}:${id}`;

type DiskSpace = {freeSpace: number; totalSpace: number};
type Storage = {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
  getAllKeys(): string[];
  remove(key: string): unknown;
};

export type CachedFavoriteSchedule = Readonly<{schedule: BARSSchedule; updatedAt: number}>;

export class FavoriteScheduleCache {
  private readonly preference: OfflineCachePreference;
  private writeVersion = 0;
  readonly getSnapshot: OfflineCachePreference['getSnapshot'];
  readonly subscribe: OfflineCachePreference['subscribe'];
  readonly refreshStorage: OfflineCachePreference['refreshStorage'];

  constructor(private readonly storage: Storage, readDiskSpace: () => Promise<DiskSpace>) {
    this.preference = new OfflineCachePreference(storage, PREFERENCE_KEY, readDiskSpace);
    this.getSnapshot = this.preference.getSnapshot;
    this.subscribe = this.preference.subscribe;
    this.refreshStorage = this.preference.refreshStorage;
  }

  getWriteVersion = () => this.writeVersion;

  setEnabled = (enabled: boolean) => {
    this.writeVersion++;
    this.preference.setEnabled(enabled);
    if (!enabled) this.retainFavorites([]);
  };

  retainFavorites(favorites: readonly ScheduleTarget[]) {
    const keys = new Set(this.preference.isOff() ? [] : favorites.map(cacheKey));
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
    if (this.preference.isOff()) return undefined;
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
    if (writeVersion !== this.writeVersion || this.preference.isOff()) return;
    await this.refreshStorage();
    if (writeVersion !== this.writeVersion || !this.getSnapshot().enabled) return;
    const previous = this.read(target);
    if (previous && previous.updatedAt > copy.updatedAt) return;
    try { this.storage.set(cacheKey(target), JSON.stringify({version: 1, ...copy})); }
    catch { console.warn('Favorite schedule could not be cached.'); }
  }
}
