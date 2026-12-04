import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {AppState, NativeModules, Platform, type AppStateStatus} from 'react-native';
import {StoreReviewProvider, useStoreReviewPrompt, useStoreReviewSettings} from '../src/Reviews/StoreReview';

let mockStored: string | undefined;
jest.mock('../src/Common/Globals', () => ({
  mStorage: {
    getString: () => mockStored,
    set: (_key: string, value: string) => { mockStored = value; },
  },
}));

describe('system review requests', () => {
  const now = new Date('2026-12-04T12:00:00Z').getTime();
  const sessionGap = 30 * 60 * 1000;
  const ninetyDays = 90 * 24 * 60 * 60 * 1000;
  const originalAppState = AppState.currentState;
  const originalBridge = NativeModules.MpeiStoreReview;
  const prepareReview = jest.fn<Promise<boolean>, []>();
  const requestReview = jest.fn<Promise<boolean>, []>();
  const listeners = new Map<string, (state: AppStateStatus) => void>();
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  let settings: ReturnType<typeof useStoreReviewSettings>;

  const Screen = ({ready}: {ready: boolean}) => {
    settings = useStoreReviewSettings();
    useStoreReviewPrompt(ready);
    return null;
  };
  const render = async (screenReady = true, blocked = false) => {
    const view = <StoreReviewProvider blocked={blocked}><Screen ready={screenReady}/></StoreReviewProvider>;
    await ReactTestRenderer.act(() => {
      if (renderer) renderer.update(view);
      else renderer = ReactTestRenderer.create(view);
    });
  };
  const unmount = async () => {
    if (renderer) await ReactTestRenderer.act(() => renderer?.unmount());
    renderer = undefined;
  };
  const wait = async (ms: number) => {
    await ReactTestRenderer.act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  };
  const moveApp = async (state: AppStateStatus) => {
    AppState.currentState = state;
    await ReactTestRenderer.act(() => listeners.get('change')?.(state));
  };
  const saved = () => JSON.parse(mockStored ?? '{}');

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(now);
    jest.replaceProperty(Platform, 'OS', 'android');
    mockStored = undefined;
    prepareReview.mockReset().mockResolvedValue(true);
    requestReview.mockReset().mockResolvedValue(true);
    NativeModules.MpeiStoreReview = {prepareReview, requestReview};
    AppState.currentState = 'active';
    jest.spyOn(AppState, 'addEventListener').mockImplementation((event, listener) => {
      listeners.set(event, listener);
      return {remove: () => { listeners.delete(event); }};
    });
  });

  afterEach(async () => {
    await unmount();
    NativeModules.MpeiStoreReview = originalBridge;
    AppState.currentState = originalAppState;
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('counts foreground sessions and waits for uninterrupted time on a ready screen', async () => {
    await render();
    await wait(3500);
    expect(saved().sessions).toBe(1);
    await moveApp('background');
    await wait(5000);
    await moveApp('active');
    expect(saved().sessions).toBe(1);

    await moveApp('background');
    await wait(sessionGap);
    await moveApp('active');
    await wait(3500);
    expect(saved().sessions).toBe(2);
    expect(prepareReview).not.toHaveBeenCalled();

    await unmount();
    await render();
    await wait(3000);
    await ReactTestRenderer.act(() => listeners.get('blur')?.('active'));
    await wait(3500);
    expect(prepareReview).not.toHaveBeenCalled();
    await ReactTestRenderer.act(() => listeners.get('focus')?.('active'));
    await wait(3499);
    expect(prepareReview).not.toHaveBeenCalled();
    await wait(1);
    expect(prepareReview).toHaveBeenCalledTimes(1);
    expect(requestReview).toHaveBeenCalledTimes(1);
    expect(saved().lastAttempt.session).toBe(3);
  });

  it('waits behind other modals and drops the Android request if the screen loses focus during preparation', async () => {
    mockStored = JSON.stringify({sessions: 2});
    let finishPreparation: (prepared: boolean) => void = () => {};
    prepareReview.mockImplementationOnce(() => new Promise(resolve => { finishPreparation = resolve; }));
    await render(true, true);
    await wait(4000);
    expect(prepareReview).not.toHaveBeenCalled();

    await render();
    await wait(3500);
    expect(prepareReview).toHaveBeenCalledTimes(1);
    await render(false);
    await ReactTestRenderer.act(() => finishPreparation(true));
    expect(requestReview).not.toHaveBeenCalled();
    expect(saved().lastAttempt).toBeUndefined();
    await render();
    await wait(3500);
    expect(requestReview).toHaveBeenCalledTimes(1);
  });

  it.each([
    {sessions: 4, elapsed: ninetyDays, expected: 0},
    {sessions: 5, elapsed: ninetyDays - 60_000, expected: 0},
    {sessions: 5, elapsed: ninetyDays, expected: 1},
  ])('enforces the cooldown by both sessions and time ($sessions, $elapsed)', async ({sessions, elapsed, expected}) => {
    mockStored = JSON.stringify({sessions, lastAttempt: {session: 3, time: now - elapsed}});
    await render();
    await wait(3500);
    expect(requestReview).toHaveBeenCalledTimes(expected);
  });

  it('remembers the user preference and requests StoreKit directly when enabled', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    NativeModules.MpeiStoreReview = {requestReview};
    mockStored = JSON.stringify({sessions: 2});
    await render();
    await ReactTestRenderer.act(() => settings.setEnabled(false));
    await unmount();
    await render();
    await wait(3500);
    expect(settings.enabled).toBe(false);
    expect(requestReview).not.toHaveBeenCalled();

    await ReactTestRenderer.act(() => settings.setEnabled(true));
    await wait(3500);
    expect(prepareReview).not.toHaveBeenCalled();
    expect(requestReview).toHaveBeenCalledTimes(1);
  });

  it('applies the cooldown if Play is unavailable', async () => {
    mockStored = JSON.stringify({sessions: 2});
    prepareReview.mockResolvedValue(false);
    await render();
    await wait(3500);
    expect(saved().lastAttempt.session).toBe(3);
    await render(false);
    await render();
    await wait(3500);
    expect(prepareReview).toHaveBeenCalledTimes(1);
    expect(requestReview).not.toHaveBeenCalled();
  });
});
