jest.mock('react-native-mmkv', () => ({
  createMMKV: jest.fn(() => {
    const values = new Map();
    return {
      getString: key => values.get(key),
      set: (key, value) => values.set(key, value),
      getAllKeys: () => [...values.keys()],
      remove: key => values.delete(key),
      clearAll: () => values.clear(),
    };
  }),
}));

jest.mock('react-native-fs', () => ({
  getFSInfo: jest.fn(async () => ({totalSpace: 100_000, freeSpace: 50_000})),
}));

jest.mock('react-native-change-icon', () => ({
  changeIcon: jest.fn(() => Promise.resolve()),
  getIcon: jest.fn(() => Promise.resolve('cool')),
}));

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    fetch: jest.fn(() => Promise.resolve({isConnected: true, isInternetReachable: true})),
    addEventListener: jest.fn(() => () => {}),
  },
}));

jest.mock('@react-native-clipboard/clipboard', () => ({
  __esModule: true,
  default: {
    getString: jest.fn(() => Promise.resolve('')),
    setString: jest.fn(),
  },
}));

jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const {Image, View} = require('react-native');
  return {
    __esModule: true,
    default: {Image, View},
    measure: () => null,
    useAnimatedRef: () => React.useMemo(() => {
      const ref = node => { ref.current = node; };
      ref.current = null;
      return ref;
    }, []),
    useAnimatedStyle: style => style(),
    useFrameCallback: () => React.useMemo(() => ({setActive: jest.fn()}), []),
    useSharedValue: initial => {
      const value = React.useRef(initial);
      return React.useMemo(() => ({
        get: () => value.current,
        set: next => { value.current = next; },
      }), []);
    },
  };
});
