import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

const mockWaitForProvider = jest.fn();
const mockRequestProvider = jest.fn();
const mockCancel = jest.fn();
jest.mock('../src/Common/Globals', () => ({
  __esModule: true,
  default: {
    WaitFor2FACodeRequest: mockWaitForProvider,
    RequestAnother2FAProvider: mockRequestProvider,
    CancelTwoFactorLogin: mockCancel,
  },
}));
jest.mock('react-native-paper', () => ({
  TextInput: 'CodeInput',
  useTheme: () => ({colors: {text: '#ffffff', background: '#222222', warning: '#ffff00'}}),
}));
jest.mock('../src/Themes/Themes', () => ({withOpacity: (color: string) => color}));
jest.mock('../src/Login/AuthButton', () => 'AuthButton');
jest.mock('../src/Screens/CommonComponents/AnimatedActionButton', () => 'AnimatedActionButton');
jest.mock('../src/Screens/LoadingScreen/LoadingScreen', () => () => null);
jest.mock('../src/Screens/Settings/Components.tsx', () => ({ListText: () => null}));

const AF2Screen = require('../src/Screens/Login/AF2Screen').default;
const alternate = 'Запросить через другого провайдера';

it('waits 3.5 seconds after each new provider and preserves the current code on exhaustion', async () => {
  jest.useFakeTimers({doNotFake: ['setImmediate']});
  mockWaitForProvider.mockResolvedValue(5);
  mockRequestProvider.mockResolvedValueOnce(3).mockResolvedValueOnce(undefined);
  const onBack = jest.fn();
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  const button = (title: string) => tree!.root.findByProps({title});
  const input = () => tree!.root.findByProps({placeholder: 'Код подтверждения'});
  const advance = (ms: number) => ReactTestRenderer.act(() => { jest.advanceTimersByTime(ms); });

  try {
    await ReactTestRenderer.act(async () => { tree = ReactTestRenderer.create(<AF2Screen onBack={onBack}/>); });
    expect(button(alternate).props.disabled).toBe(true);
    await advance(3499);
    expect(button(alternate).props.disabled).toBe(true);
    await advance(1);
    expect(button(alternate).props.disabled).toBe(false);
    await ReactTestRenderer.act(() => input().props.onChangeText('123456'));
    await ReactTestRenderer.act(async () => button(alternate).props.onPress());
    expect(mockRequestProvider).toHaveBeenCalledTimes(1);
    expect(input().props.value).toBe('');
    expect(button(alternate).props.disabled).toBe(true);

    await advance(3500);
    await ReactTestRenderer.act(() => input().props.onChangeText('654321'));
    await ReactTestRenderer.act(async () => button(alternate).props.onPress());
    expect(button(alternate).props.disabled).toBe(true);
    expect(button('Войти').props.disabled).toBe(false);
    expect(input().props.value).toBe('654321');
    expect(tree!.root.findAllByProps({children: 'Других доступных провайдеров нет'})).not.toHaveLength(0);

    await ReactTestRenderer.act(() => button('Назад').props.onPress());
    expect(mockCancel).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  } finally {
    await ReactTestRenderer.act(() => tree?.unmount());
    jest.useRealTimers();
  }
}, 20_000);
