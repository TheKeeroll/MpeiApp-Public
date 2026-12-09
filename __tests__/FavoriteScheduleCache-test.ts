import type {ScheduleTarget} from '../src/API/DataTypes';
import {FavoriteScheduleCache, type CachedFavoriteSchedule} from '../src/Schedule/FavoriteScheduleCache';
import {ScheduleSearchLibrary} from '../src/Schedule/ScheduleSearchLibrary';

const room = {id: '318', type: 'auditorium', name: 'А-318'} as const;
const group = {id: '318', type: 'group', name: 'ГП-04-26'} as const;

const memory = (values = new Map<string, string>()) => ({
  getString: (key: string) => values.get(key),
  set: (key: string, value: string) => values.set(key, value),
  getAllKeys: () => [...values.keys()],
  remove: (key: string) => values.delete(key),
});

const copy = ({type, id}: ScheduleTarget = room, updatedAt = 123): CachedFavoriteSchedule => ({
  schedule: {scheduleTarget: {type, id}, todayIndex: -1, days: [], requestedPeriod: {start: '09.12.2026', end: '10.01.2027'}},
  updatedAt,
});

test('more than 90 percent pauses saving, manual override survives restart and resets when storage recovers', async () => {
  const storage = memory();
  let freeSpace = 10;
  const readSpace = async () => ({totalSpace: 100, freeSpace});
  const cache = new FavoriteScheduleCache(storage, readSpace);
  await cache.save(room, copy());
  expect(cache.getSnapshot()).toEqual({enabled: true, lowStorage: false});
  freeSpace = 9;
  await cache.save(room, copy(room, 124));
  expect(cache.getSnapshot()).toEqual({enabled: false, lowStorage: true});
  expect(cache.read(room)?.updatedAt).toBe(123);

  cache.setEnabled(true);
  const restarted = new FavoriteScheduleCache(storage, readSpace);
  await restarted.save(room, copy(room, 124));
  expect(restarted.getSnapshot()).toEqual({enabled: true, lowStorage: true});
  expect(restarted.read(room)?.updatedAt).toBe(124);

  freeSpace = 10;
  await restarted.refreshStorage();
  expect(restarted.getSnapshot()).toEqual({enabled: true, lowStorage: false});
  freeSpace = 9;
  await restarted.refreshStorage();
  expect(restarted.getSnapshot()).toEqual({enabled: false, lowStorage: true});
});

test('switching off deletes copies and invalidates a write waiting for a disk reading', async () => {
  const storage = memory();
  let resolveSpace!: (space: {totalSpace: number; freeSpace: number}) => void;
  const cache = new FavoriteScheduleCache(storage, () => new Promise(resolve => { resolveSpace = resolve; }));
  const initial = cache.save(room, copy());
  await Promise.resolve();
  resolveSpace({totalSpace: 100, freeSpace: 12});
  await initial;
  const pending = cache.save(group, copy(group));
  cache.setEnabled(false);
  expect(cache.read(room)).toBeUndefined();
  expect(storage.getAllKeys()).toEqual(['favoriteScheduleCaching']);
  const restarted = new FavoriteScheduleCache(storage, async () => ({totalSpace: 100, freeSpace: 50}));
  expect(restarted.getSnapshot().enabled).toBe(false);
  cache.setEnabled(true);
  await Promise.resolve();
  resolveSpace({totalSpace: 100, freeSpace: 12});
  await pending;
  expect(cache.read(group)).toBeUndefined();
});

test('legacy favorites need a first online result and new favorites can reuse a recent result', async () => {
  const storage = memory();
  storage.set('scheduleSearchLibrary', JSON.stringify({version: 1, favorites: [room]}));
  const cacheStorage = memory();
  const readSpace = async () => ({totalSpace: 100, freeSpace: 50});
  const cache = new FavoriteScheduleCache(cacheStorage, readSpace);
  const library = new ScheduleSearchLibrary(storage, cache);
  expect(library.readFavorite(room)).toBeUndefined();
  library.remember(room, copy().schedule);
  library.remember(group, copy(group).schedule);
  await cache.refreshStorage();
  expect(library.readFavorite(room)?.schedule.scheduleTarget).toEqual({id: room.id, type: room.type});
  expect(cache.read(group)).toBeUndefined();
  library.addFavorite(group);
  await cache.refreshStorage();

  const restarted = new ScheduleSearchLibrary(storage, new FavoriteScheduleCache(cacheStorage, readSpace));
  expect(restarted.readFavorite(group)?.schedule.scheduleTarget).toEqual({id: group.id, type: group.type});
  restarted.removeFavorite(room);
  expect(restarted.readFavorite(room)).toBeUndefined();
  expect(restarted.readFavorite(group)).toBeDefined();
});

test('a late response from before removing a favorite cannot restore its copy', async () => {
  const cache = new FavoriteScheduleCache(memory(), async () => ({totalSpace: 100, freeSpace: 50}));
  const library = new ScheduleSearchLibrary(memory(), cache);
  library.addFavorite(room);
  const writeVersion = cache.getWriteVersion();
  library.removeFavorite(room);
  library.addFavorite(room);
  library.remember(room, copy().schedule, writeVersion);
  await cache.refreshStorage();
  expect(library.readFavorite(room)).toBeUndefined();
});

test('a broken copy cannot crash the schedule screen and is replaced on a successful request', async () => {
  const storage = memory();
  storage.set('schedule.auditorium:318', JSON.stringify({version: 1, ...copy(), schedule: {...copy().schedule, days: [null]}}));
  const cache = new FavoriteScheduleCache(storage, async () => ({totalSpace: 100, freeSpace: 20}));
  expect(cache.read(room)).toBeUndefined();
  await cache.save(room, copy());
  expect(cache.read(room)?.schedule).toEqual(copy().schedule);
});
