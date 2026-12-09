import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {Switch, Text} from 'react-native';
import {getFSInfo} from 'react-native-fs';
import {OfflineCachePanel} from '../src/Screens/Settings/OfflineCachePanel';

jest.mock('react-native-paper', () => ({useTheme: () => ({
  colors: {primary: '#202020', text: '#ffffff', textUnderline: '#bb86fc', warning: '#ffcf58'},
})}));
jest.mock('../src/Themes/Themes', () => ({withOpacity: (color: string) => color}));
jest.mock('@react-native-vector-icons/material-design-icons/static', () => 'Icon');

test('settings retain the low storage warning when the user explicitly enables caching', async () => {
  jest.mocked(getFSInfo).mockResolvedValueOnce({totalSpace: 100, freeSpace: 9});
  let tree!: Renderer.ReactTestRenderer;
  await act(() => { tree = Renderer.create(<OfflineCachePanel/>); });
  const toggle = () => tree.root.findByType(Switch);
  const warning = () => tree.root.findAllByType(Text)
    .some(node => typeof node.props.children === 'string' && node.props.children.includes('более чем на 90%'));

  expect(tree.root.findAllByType(Switch)).toHaveLength(0);
  const heading = tree.root.findAll(node => node.props.accessibilityState?.expanded === false)
    .find(node => typeof node.props.onPress === 'function');
  await act(async () => { heading!.props.onPress(); });
  expect(toggle().props.value).toBe(false);
  expect(warning()).toBe(true);
  await act(() => toggle().props.onValueChange(true));
  expect(toggle().props.value).toBe(true);
  expect(warning()).toBe(true);
  await act(() => tree.unmount());
});
