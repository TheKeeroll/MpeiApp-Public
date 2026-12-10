import {useEffect, useSyncExternalStore} from 'react';
import {AppState} from 'react-native';
import {createMMKV} from 'react-native-mmkv';
import {readOfflineDiskSpace} from '../Common/OfflineCachePreference';
import {FavoriteScheduleCache} from './FavoriteScheduleCache';
import {ScheduleSearchLibrary} from './ScheduleSearchLibrary';

let cache: FavoriteScheduleCache | undefined;
export const getFavoriteScheduleCache = () => {
  cache ??= new FavoriteScheduleCache(createMMKV({id: 'mpeiapp-favorite-schedules'}), readOfflineDiskSpace);
  return cache;
};

let library: ScheduleSearchLibrary | undefined;
export const getScheduleSearchLibrary = (): ScheduleSearchLibrary => {
  library ??= new ScheduleSearchLibrary(createMMKV({id: 'mpeiapp-schedule-search'}), getFavoriteScheduleCache());
  return library;
};

export const useScheduleSearchLibrary = () => {
  const store = getScheduleSearchLibrary();
  return {store, ...useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)};
};

export function useFavoriteScheduleStorageMonitor() {
  useEffect(() => {
    const cacheStore = getFavoriteScheduleCache();
    void cacheStore.refreshStorage();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void cacheStore.refreshStorage();
    });
    return () => subscription.remove();
  }, []);
}
