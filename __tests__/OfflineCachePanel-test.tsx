import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Switch, Text} from 'react-native';
import {getFSInfo} from 'react-native-fs';
import {OfflineCachePanel} from '../src/Screens/Settings/OfflineCachePanel';
import {getMailOfflinePreference} from '../src/Mail/OfflineInbox';

jest.mock('react-native-paper', () => ({useTheme: () => ({
  colors: {primary: '#202020', text: '#ffffff', textUnderline: '#bb86fc', warning: '#ffcf58', accent: '#00ff00'},
})}));
jest.mock('../src/Themes/Themes', () => ({withOpacity: (color: string) => color}));
jest.mock('@react-native-vector-icons/material-design-icons/static', () => 'Icon');
jest.mock('../src/Questionnaires/useMandatoryQuestionnaires', () => ({useMandatoryQuestionnaires: jest.fn()}));
jest.mock('../src/Common/Globals', () => ({}));

test('settings retain the low storage warning when the user explicitly enables caching', async () => {
  jest.mocked(getFSInfo).mockResolvedValueOnce({totalSpace: 100, freeSpace: 9});
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<OfflineCachePanel/>); });
  const toggle = (label: string) => tree.root.findAllByType(Switch).find(node => node.props.accessibilityLabel === label)!;
  const favorites = () => toggle('Избранные расписания');
  const mail = () => toggle('Почта ОСЭП');
  const warning = () => tree.root.findAllByType(Text)
    .some(node => typeof node.props.children === 'string' && node.props.children.includes('более чем на 90%'));

  expect(tree.root.findAllByType(Switch)).toHaveLength(0);
  const heading = tree.root.findAll(node => node.props.accessibilityState?.expanded === false)
    .find(node => typeof node.props.onPress === 'function');
  await act(async () => { heading!.props.onPress(); });
  const bars = toggle('Данные БАРС и личное расписание');
  expect(bars.props).toMatchObject({value: true, disabled: true});
  expect(tree.root.findByProps({children: 'всегда включено'}).props.style).toMatchObject({color: '#00ff00'});
  expect(tree.root.findAllByProps({children: 'Экспериментально'})).not.toHaveLength(0);
  expect(favorites().props.value).toBe(false);
  expect(mail().props.value).toBe(false);
  expect(warning()).toBe(true);
  await act(() => mail().props.onValueChange(true));
  expect(mail().props.value).toBe(true);
  expect(favorites().props.value).toBe(false);
  await act(() => favorites().props.onValueChange(true));
  expect(favorites().props.value).toBe(true);
  expect(warning()).toBe(true);
  await act(() => tree.unmount());
  await getMailOfflinePreference().refreshStorage();
});
