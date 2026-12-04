import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {AppState, NativeModules, Platform, type AppStateStatus} from 'react-native';
import {StoreReviewProvider, useStoreReviewPrompt, useStoreReviewRequest} from '../src/Reviews/StoreReview';

let mockStored: string | undefined;
jest.mock('../src/Common/Globals', () => ({
  mStorage: {
    getString: () => mockStored,
    set: (_key: string, value: string) => { mockStored = value; },
  },
}));
jest.mock('../src/Reviews/StoreReviewModal', () => 'ReviewSheet');

const sheetType = 'ReviewSheet' as React.ElementType;

describe('system review requests', () => {
  const now = new Date('2026-12-04T12:00:00Z').getTime();
  const sessionGap = 30 * 60 * 1000;
  const week = 7 * 24 * 60 * 60 * 1000;
  const originalAppState = AppState.currentState;
  const originalBridge = NativeModules.MpeiStoreReview;
  const prepareReview = jest.fn<Promise<boolean>, []>();
  const requestReview = jest.fn<Promise<boolean>, []>();
  const listeners = new Map<string, (state: AppStateStatus) => void>();
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  let review: ReturnType<typeof useStoreReviewRequest>;

  const Screen = ({ready}: {ready: boolean}) => {
    review = useStoreReviewRequest();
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
  const sheets = () => renderer?.root.findAllByType(sheetType) ?? [];
  const sheet = () => sheets()[0]!.props;
  const showInvitation = async () => {
    await render();
    await wait(3500);
    await ReactTestRenderer.act(() => sheet().onShow());
  };

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(now);
    jest.replaceProperty(Platform, 'OS', 'android');
    mockStored = undefined;
    prepareReview.mockReset().mockResolvedValue(true);
    requestReview.mockReset().mockResolvedValue(true);
    NativeModules.MpeiStoreReview = {prepareReview, requestReview};
    AppState.currentState = 'active';
    jest.spyOn(global, 'requestAnimationFrame').mockImplementation(callback =>
      setTimeout(() => callback(Date.now()), 16) as unknown as number);
    jest.spyOn(global, 'cancelAnimationFrame').mockImplementation(id => clearTimeout(id));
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
    expect(sheets()).toHaveLength(0);

    await unmount();
    await render();
    await wait(3000);
    await ReactTestRenderer.act(() => listeners.get('blur')?.('active'));
    await wait(3500);
    expect(sheets()).toHaveLength(0);
    await ReactTestRenderer.act(() => listeners.get('focus')?.('active'));
    await wait(3499);
    expect(sheets()).toHaveLength(0);
    await wait(1);
    expect(sheet().visible).toBe(true);
    await ReactTestRenderer.act(() => sheet().onShow());
    expect(saved().lastShown.session).toBe(3);
    expect(prepareReview).not.toHaveBeenCalled();
  });

  it('waits behind other modals and resets the timer when the screen loses focus', async () => {
    mockStored = JSON.stringify({sessions: 2});
    await render(true, true);
    await wait(4000);
    expect(sheets()).toHaveLength(0);

    await render();
    await wait(3000);
    await render(false);
    await wait(3500);
    expect(sheets()).toHaveLength(0);
    await render();
    await wait(3500);
    expect(sheet().visible).toBe(true);
  });

  it.each([
    {sessions: 4, elapsed: week, expected: 0},
    {sessions: 5, elapsed: week - 60_000, expected: 0},
    {sessions: 5, elapsed: week, expected: 1},
  ])('enforces the cooldown by both sessions and time ($sessions, $elapsed)', async ({sessions, elapsed, expected}) => {
    mockStored = JSON.stringify({sessions, lastShown: {session: 3, time: now - elapsed}});
    await render();
    await wait(3500);
    expect(sheets()).toHaveLength(expected);
  });

  it('records Later as a shown invitation and remembers a checked opt-out across launches', async () => {
    mockStored = JSON.stringify({sessions: 2});
    await showInvitation();
    await ReactTestRenderer.act(() => sheet().onLater());
    await wait(32);
    expect(sheets()).toHaveLength(0);
    expect(saved()).toMatchObject({enabled: true, lastShown: {session: 3}});
    expect(prepareReview).not.toHaveBeenCalled();

    await unmount();
    jest.setSystemTime(now + week);
    mockStored = JSON.stringify({...saved(), sessions: 5, lastShown: {session: 3, time: now - 60_000}});
    await showInvitation();
    await ReactTestRenderer.act(() => sheet().onOptOut(true));
    expect(sheet().optedOut).toBe(true);
    await ReactTestRenderer.act(() => sheet().onLater());
    await unmount();
    jest.setSystemTime(now + 2 * week);
    mockStored = JSON.stringify({...saved(), sessions: 9});
    await render();
    await wait(3500);
    expect(sheets()).toHaveLength(0);
    expect(saved().enabled).toBe(false);
  });

  it('waits for the iOS modal to finish dismissing before calling StoreKit', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    NativeModules.MpeiStoreReview = {requestReview};
    mockStored = JSON.stringify({sessions: 2});
    await showInvitation();
    await ReactTestRenderer.act(() => sheet().onReview());
    expect(sheet().visible).toBe(false);
    await wait(3500);
    expect(requestReview).not.toHaveBeenCalled();
    await ReactTestRenderer.act(() => sheet().onDismiss());
    expect(requestReview).toHaveBeenCalledTimes(1);
    expect(saved().enabled).toBe(false);
  });

  it('requests Google Play when focus returns after the invitation closes', async () => {
    mockStored = JSON.stringify({sessions: 2});
    await showInvitation();
    await ReactTestRenderer.act(() => listeners.get('blur')?.('active'));
    await ReactTestRenderer.act(() => sheet().onReview());
    await wait(100);
    expect(prepareReview).not.toHaveBeenCalled();
    await ReactTestRenderer.act(() => listeners.get('focus')?.('active'));
    await wait(32);
    expect(prepareReview).toHaveBeenCalledTimes(1);
    expect(requestReview).toHaveBeenCalledTimes(1);
    expect(saved().enabled).toBe(false);
  });

  it('requests the store from Settings even when automatic invitations are blocked', async () => {
    mockStored = JSON.stringify({enabled: false, sessions: 0, lastShown: {session: 1, time: now}});
    await render(false, true);
    await ReactTestRenderer.act(() => review.requestReview());
    expect(prepareReview).toHaveBeenCalledTimes(1);
    expect(requestReview).toHaveBeenCalledTimes(1);
    expect(sheets()).toHaveLength(0);
    expect(saved().enabled).toBe(false);
  });

  it('stops invitations after initiating a request even when Play cannot prepare the card', async () => {
    prepareReview.mockResolvedValue(false);
    await render(false, true);
    await ReactTestRenderer.act(() => review.requestReview());
    expect(prepareReview).toHaveBeenCalledTimes(1);
    expect(requestReview).not.toHaveBeenCalled();
    expect(saved().enabled).toBe(false);
  });
});
