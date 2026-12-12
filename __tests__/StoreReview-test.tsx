import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Alert, AppState, Linking, NativeModules, Platform, type AppStateStatus} from 'react-native';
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
  const playWebUrl = 'https://play.google.com/store/apps/details?id=com.mpeiapp';
  const appStoreReviewUrl = 'https://apps.apple.com/ru/app/mpeiapp/id1618910681?action=write-review';
  const now = new Date('2026-12-04T12:00:00Z').getTime();
  const sessionGap = 30 * 60 * 1000;
  const week = 7 * 24 * 60 * 60 * 1000;
  const originalAppState = AppState.currentState;
  const originalBridge = NativeModules.MpeiStoreReview;
  const openGooglePlay = jest.fn<Promise<boolean>, [string]>();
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
    jest.spyOn(Linking, 'openURL').mockReset().mockResolvedValue(undefined);
    mockStored = undefined;
    openGooglePlay.mockReset().mockResolvedValue(true);
    NativeModules.MpeiStoreReview = {openGooglePlay};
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
    expect(openGooglePlay).not.toHaveBeenCalled();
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
    expect(openGooglePlay).not.toHaveBeenCalled();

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

  it('opens the App Store review page after the iOS modal finishes dismissing', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    NativeModules.MpeiStoreReview = undefined;
    mockStored = JSON.stringify({sessions: 2});
    await showInvitation();
    await ReactTestRenderer.act(() => sheet().onReview());
    expect(sheet().visible).toBe(false);
    await wait(3500);
    expect(Linking.openURL).not.toHaveBeenCalled();
    await moveApp('inactive');
    await ReactTestRenderer.act(async () => { sheet().onDismiss(); });
    expect(Linking.openURL).toHaveBeenCalledWith(appStoreReviewUrl);
    expect(saved().enabled).toBe(false);
  });

  it('opens Google Play after closing the invitation even if Android omits its focus event', async () => {
    mockStored = JSON.stringify({sessions: 2});
    await showInvitation();
    await ReactTestRenderer.act(() => listeners.get('blur')?.('active'));
    await ReactTestRenderer.act(() => sheet().onReview());
    expect(openGooglePlay).not.toHaveBeenCalled();
    await wait(32);
    expect(openGooglePlay).toHaveBeenCalledTimes(1);
    expect(openGooglePlay).toHaveBeenCalledWith(playWebUrl);
    expect(Linking.openURL).not.toHaveBeenCalled();
    expect(saved().enabled).toBe(false);
  });

  it('opens Google Play directly from Settings even when automatic invitations are blocked', async () => {
    mockStored = JSON.stringify({enabled: false, sessions: 0, lastShown: {session: 1, time: now}});
    await render(false, true);
    await ReactTestRenderer.act(() => review.requestReview());
    expect(openGooglePlay).toHaveBeenCalledWith(playWebUrl);
    expect(Linking.openURL).not.toHaveBeenCalled();
    expect(sheets()).toHaveLength(0);
    expect(saved().enabled).toBe(false);
  });

  it('does not open the store if the app leaves the foreground before handling the invitation', async () => {
    mockStored = JSON.stringify({sessions: 2});
    await showInvitation();
    await ReactTestRenderer.act(() => sheet().onReview());
    await moveApp('background');
    await wait(32);
    await moveApp('active');
    expect(sheets()).toHaveLength(0);
    expect(openGooglePlay).not.toHaveBeenCalled();
    expect(saved().enabled).toBe(true);
  });

  it('opens the App Store directly from Settings without a native review bridge', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    NativeModules.MpeiStoreReview = undefined;
    await render(false, true);
    await ReactTestRenderer.act(() => review.requestReview());
    expect(Linking.openURL).toHaveBeenCalledWith(appStoreReviewUrl);
    expect(saved().enabled).toBe(false);
  });

  it('opens the web listing from the invitation when Google Play cannot handle the intent', async () => {
    openGooglePlay.mockResolvedValue(false);
    mockStored = JSON.stringify({sessions: 2});
    await showInvitation();
    await ReactTestRenderer.act(() => sheet().onReview());
    await wait(32);
    expect(openGooglePlay).toHaveBeenCalledWith(playWebUrl);
    expect(Linking.openURL).toHaveBeenCalledWith(playWebUrl);
    expect(saved().enabled).toBe(false);
  });

  it.each(['bridge missing', 'bridge error'])('opens the web listing from Settings on %s', async failure => {
    if (failure === 'bridge missing') NativeModules.MpeiStoreReview = undefined;
    else openGooglePlay.mockRejectedValue(new Error('Cannot open Google Play'));
    await render(false, true);
    await ReactTestRenderer.act(() => review.requestReview());
    expect(Linking.openURL).toHaveBeenCalledTimes(1);
    expect(Linking.openURL).toHaveBeenCalledWith(playWebUrl);
    expect(saved().enabled).toBe(false);
  });

  it('keeps invitations enabled if both ways of opening Google Play fail', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    openGooglePlay.mockResolvedValue(false);
    jest.mocked(Linking.openURL).mockRejectedValue(new Error('No handler'));
    await render(false, true);
    await ReactTestRenderer.act(() => review.requestReview());
    expect(alert).toHaveBeenCalledWith('Не удалось открыть магазин', 'Попробуйте ещё раз.');
    expect(saved().enabled).toBe(true);
  });
});
