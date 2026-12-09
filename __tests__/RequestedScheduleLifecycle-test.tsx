import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Text, TouchableOpacity} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import type {BARSSchedule} from '../src/API/DataTypes';
import type {ScheduleSearchParams} from '../src/Screens/Schedule/ScheduleNavigation';
let mockFocused = true;
let mockTestMode = false;
let mockCacheEnabled = true;
const mockFetch = jest.fn();
const mockRecord = jest.fn();
const mockRemember = jest.fn();
const mockReadFavorite = jest.fn();
jest.mock('@react-navigation/native', () => ({useIsFocused: () => mockFocused}));
jest.mock('react-redux', () => ({useSelector: jest.fn()}));
jest.mock('react-native-paper', () => ({useTheme: () => ({colors: {background: '#111111', text: '#ffffff'}})}));
jest.mock('../src/Themes/Themes', () => ({withOpacity: (value: string) => value}));
jest.mock('../src/Screens/CommonComponents/DrawerHeader', () => ({NavigationHeader: () => null}));
jest.mock('../src/Screens/LoadingScreen/LoadingScreen', () => () => null);
jest.mock('../src/Screens/Schedule/ScheduleSearchPanel', () => () => null);
jest.mock('../src/Common/Globals', () => ({__esModule: true, default: {get TestMode() {return mockTestMode;}, FetchRequestedSchedule: (...args: unknown[]) => mockFetch(...args)}}));
jest.mock('../src/Loyalty/LoyaltyProvider', () => ({useLoyalty: () => ({recordSuccessfulFeatureUse: mockRecord})}));
jest.mock('../src/Schedule/useScheduleSearchLibrary', () => ({
  getScheduleSearchLibrary: () => ({remember: mockRemember, readFavorite: mockReadFavorite}),
  getFavoriteScheduleCache: () => ({getWriteVersion: () => 1, getSnapshot: () => ({enabled: mockCacheEnabled})}),
}));
jest.mock('../src/Vpn/useDragoNetPromo', () => ({useDragoNetPromo: () => ({viewportRef: require('react').createRef(), refreshVisibility: jest.fn(), banner: null})}));
jest.mock('../src/Ads/useDeferredInlineAd', () => ({useDeferredInlineAd: () => ({})}));
jest.mock('lottie-react-native', () => () => null);
const Screen = require('../src/Screens/Schedule/ScheduleScreen').default;
const navigation = {goBack: jest.fn()};
const result = (name: string, id = '1'): BARSSchedule => ({days: [], todayIndex: -1, scheduleName: name, scheduleTarget: {id, type: 'group'}});
const deferred = () => {
  let resolve!: (value: BARSSchedule) => void;
  const promise = new Promise<BARSSchedule>(next => { resolve = next; });
  return {promise, resolve};
};
let tree: Renderer.ReactTestRenderer;
const render = async (query: string, extra: Partial<ScheduleSearchParams> = {}) => {
  await act(() => {
    const screen = <Screen navigation={navigation} route={{params: {searchQuery: query, ...extra}}}/>;
    if (tree) tree.update(screen); else tree = Renderer.create(screen);
  });
  await act(async () => { await jest.advanceTimersByTimeAsync(200); });
};
beforeEach(() => {
  jest.useFakeTimers(); jest.clearAllMocks(); mockReadFavorite.mockReset();
  mockFocused = true; mockTestMode = false; mockCacheEnabled = true; tree = undefined!;
});
afterEach(async () => {if (tree) await act(() => tree.unmount()); jest.useRealTimers();});
test('new query cancels previous HTTP and late results cannot overwrite history or charge a use', async () => {
  const first = deferred(); const second = deferred();
  mockFetch.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  await render('ГП-04-24');
  const firstSignal = mockFetch.mock.calls[0]![1].signal as AbortSignal;
  await render('ГП-04-26');
  expect(firstSignal.aborted).toBe(true);
  await act(async () => second.resolve(result('ГП-04-26', '2')));
  await act(async () => first.resolve(result('ГП-04-24')));
  expect(mockRecord).toHaveBeenCalledTimes(1);
  expect(mockRemember).toHaveBeenCalledTimes(1);
  expect(mockRemember).toHaveBeenCalledWith({id: '2', type: 'group', name: 'ГП-04-26'}, result('ГП-04-26', '2'), 1);
});
test('unmount cancels the network operation before a late result', async () => {
  const pending = deferred(); mockFetch.mockReturnValueOnce(pending.promise);
  await render('ГП-04-26');
  const signal = mockFetch.mock.calls[0]![1].signal as AbortSignal;
  await act(() => tree.unmount()); tree = undefined!;
  await act(async () => pending.resolve(result('ГП-04-26')));
  expect(signal.aborted).toBe(true);
  expect(mockRecord).not.toHaveBeenCalled(); expect(mockRemember).not.toHaveBeenCalled();
});
test('focus changes do not charge or refetch an already loaded result', async () => {
  mockFetch.mockResolvedValueOnce(result('ГП-04-26'));
  await render('ГП-04-26');
  mockFocused = false; await render('ГП-04-26');
  mockFocused = true; await render('ГП-04-26');
  expect(mockFetch).toHaveBeenCalledTimes(1); expect(mockRecord).toHaveBeenCalledTimes(1);
});
test('invalid routes and request failures do not record a search', async () => {
  await render('К-');
  expect(mockFetch).not.toHaveBeenCalled();
  mockFetch.mockRejectedValueOnce(new Error('Сервер недоступен'));
  await render('К-202');
  expect(mockRecord).not.toHaveBeenCalled(); expect(mockRemember).not.toHaveBeenCalled();
});
test('the demo account can open another timetable and retain it in search history', async () => {
  mockTestMode = true;
  mockFetch.mockResolvedValueOnce(result('ЭР-17-26', '26'));
  await render('ЭР-17-26');
  expect(mockFetch).toHaveBeenCalledWith('ЭР-17-26', expect.objectContaining({signal: expect.anything()}));
  expect(mockRemember.mock.calls[0]?.[0]).toEqual({id: '26', type: 'group', name: 'ЭР-17-26'});
  expect(navigation.goBack).not.toHaveBeenCalled();
});

const favorite = {searchType: 'group', favoriteId: '26'} as const;
const saved = {schedule: result('ЭР-17-26', '26'), updatedAt: Date.now()};
const offlineNotice = () => tree.root.findAllByType(Text).some(node => node.props.children === 'Сохранённое расписание');

test('a favorite loads from disk in airplane mode without an HTTP request or a search use', async () => {
  jest.mocked(NetInfo.fetch).mockResolvedValueOnce({isConnected: false} as Awaited<ReturnType<typeof NetInfo.fetch>>);
  mockReadFavorite.mockReturnValue(saved);
  await render('ЭР-17-26', favorite);
  expect(mockReadFavorite).toHaveBeenCalledWith({type: 'group', id: '26'});
  expect(offlineNotice()).toBe(true);
  expect(mockFetch).not.toHaveBeenCalled();
  expect(mockRecord).not.toHaveBeenCalled();
  mockFocused = false;
  await render('ЭР-17-26', favorite);
  mockFocused = true;
  await render('ЭР-17-26', favorite);
  expect(offlineNotice()).toBe(true);
  expect(mockFetch).not.toHaveBeenCalled();
  expect(mockRecord).not.toHaveBeenCalled();

  mockFocused = false;
  await render('ЭР-17-26', favorite);
  mockReadFavorite.mockReturnValue(undefined);
  mockCacheEnabled = false;
  mockFocused = true;
  await render('ЭР-17-26', favorite);
  expect(offlineNotice()).toBe(false);
  expect(mockFetch).not.toHaveBeenCalled();
});

test('with caching disabled, an offline favorite tells the user that it needs a connection', async () => {
  jest.mocked(NetInfo.fetch).mockResolvedValueOnce({isConnected: false} as Awaited<ReturnType<typeof NetInfo.fetch>>);
  mockCacheEnabled = false;
  await render('ЭР-17-26', favorite);
  expect(tree.root.findAllByType(Text).some(node => node.props.children ===
    'Кэширование избранных расписаний выключено. Сейчас для открытия нужна сеть.')).toBe(true);
  expect(mockFetch).not.toHaveBeenCalled();
});

test('a failed favorite refresh shows the saved copy until a real online retry succeeds', async () => {
  mockReadFavorite.mockReturnValueOnce(saved);
  mockFetch.mockRejectedValueOnce(new Error('Сервер недоступен')).mockResolvedValueOnce(saved.schedule);
  await render('ЭР-17-26', favorite);
  expect(mockFetch).toHaveBeenCalledWith('ЭР-17-26', expect.objectContaining({target: {type: 'group', id: '26'}}));
  expect(offlineNotice()).toBe(true);
  expect(mockRecord).not.toHaveBeenCalled();
  const retry = tree.root.findAllByType(TouchableOpacity)
    .find(node => node.findAllByType(Text).some(label => label.props.children === 'Обновить расписание'));
  await act(() => retry!.props.onPress());
  await act(async () => { await jest.advanceTimersByTimeAsync(200); });
  expect(offlineNotice()).toBe(false);
  expect(mockFetch).toHaveBeenCalledTimes(2);
  expect(mockRecord).toHaveBeenCalledTimes(1);
  expect(mockRemember).toHaveBeenCalledTimes(1);
});
