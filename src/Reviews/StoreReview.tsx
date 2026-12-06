import React from 'react';
import {Alert, AppState, Linking, NativeModules, Platform} from 'react-native';
import {APP_STORE_PAGES} from '../Common/Constants';
import BARSAPI from '../Common/Globals';
import StoreReviewModal from './StoreReviewModal';

const storageKey = 'storeReview';
const sessionGap = 30 * 60 * 1000;
const dwellTime = 3500;
const retryInterval = 7 * 24 * 60 * 60 * 1000;
const requiredSessions = 3;

type ReviewState = {
  enabled: boolean;
  sessions: number;
  lastShown?: {session: number; time: number};
};
type PromptState = 'visible' | 'closing' | 'review' | null;

type PlayReviewBridge = {
  prepareReview: () => Promise<boolean>;
  requestReview: () => Promise<boolean>;
};
type ReviewSource = 'settings' | 'invitation';

const initialState: ReviewState = {enabled: true, sessions: 0};

function readState(): ReviewState {
  try {
    const saved = JSON.parse(BARSAPI.mStorage?.getString(storageKey) ?? '{}') as Partial<ReviewState>
      & {lastAttempt?: ReviewState['lastShown']};
    const sessions = typeof saved.sessions === 'number' && Number.isSafeInteger(saved.sessions)
      ? Math.max(0, saved.sessions) : 0;
    const shown = saved.lastShown ?? saved.lastAttempt;
    const lastShown = shown && Number.isSafeInteger(shown.session)
      && shown.session > 0 && shown.session <= sessions && Number.isFinite(shown.time) && shown.time > 0
      ? shown : undefined;
    return {enabled: saved.enabled !== false, sessions, lastShown};
  } catch {
    return initialState;
  }
}

function canShowPrompt({enabled, sessions, lastShown}: ReviewState, now: number): boolean {
  return enabled && sessions >= requiredSessions && (!lastShown
    || (sessions - lastShown.session >= requiredSessions && now - lastShown.time >= retryInterval));
}

const ReviewContext = React.createContext({
  available: false,
  ready: false,
  show: () => {},
  requestReview: async (_source?: ReviewSource) => {},
});

export function StoreReviewProvider({blocked, children}: React.PropsWithChildren<{blocked: boolean}>) {
  const platform = Platform.OS;
  const available = platform === 'android' || platform === 'ios';
  const playReview = platform === 'android' && Number(Platform.Version) >= 21
    ? NativeModules.MpeiStoreReview as PlayReviewBridge | undefined : undefined;
  const [state, setState] = React.useState(readState);
  const current = React.useRef(state);
  const [foreground, setForeground] = React.useState(false);
  const foregroundRef = React.useRef(false);
  const requesting = React.useRef(false);
  const [prompt, setPrompt] = React.useState<PromptState>(null);
  const promptRef = React.useRef<PromptState>(null);
  const movePrompt = React.useCallback((next: PromptState) => {
    promptRef.current = next;
    setPrompt(next);
  }, []);

  const save = React.useCallback((change: Partial<ReviewState>) => {
    const next = {...current.current, ...change};
    current.current = next;
    setState(next);
    try {
      BARSAPI.mStorage?.set(storageKey, JSON.stringify(next));
    } catch { /* Keep the current session usable if local storage is unavailable. */ }
  }, []);

  React.useEffect(() => {
    if (!available) return;
    let appState = AppState.currentState;
    let windowFocused = true;
    let started = false;
    let backgroundSince: number | undefined;
    const updateForeground = () => {
      foregroundRef.current = appState === 'active' && windowFocused;
      setForeground(foregroundRef.current);
    };
    const onState = (next: typeof AppState.currentState) => {
      appState = next;
      const now = Date.now();
      if (next === 'background') {
        backgroundSince ??= now;
        if (promptRef.current === 'review') movePrompt('closing');
      }
      if (next === 'active') {
        if (!started || (backgroundSince !== undefined && now - backgroundSince >= sessionGap)) {
          save({sessions: current.current.sessions + 1});
        }
        started = true;
        backgroundSince = undefined;
      }
      updateForeground();
    };
    const change = AppState.addEventListener('change', onState);
    const windowEvents = Platform.OS === 'android' ? [
      AppState.addEventListener('blur', () => { windowFocused = false; updateForeground(); }),
      AppState.addEventListener('focus', () => { windowFocused = true; updateForeground(); }),
    ] : [];
    onState(appState);
    return () => {
      foregroundRef.current = false;
      change.remove();
      windowEvents.forEach(subscription => subscription.remove());
    };
  }, [available, movePrompt, save]);

  const blockedRef = React.useRef(blocked);
  React.useLayoutEffect(() => { blockedRef.current = blocked; }, [blocked]);
  const show = React.useCallback(() => {
    if (!available || promptRef.current || !foregroundRef.current || blockedRef.current
      || !canShowPrompt(current.current, Date.now())) return;
    movePrompt('visible');
  }, [available, movePrompt]);

  const requestReview = React.useCallback(async (source: ReviewSource = 'settings') => {
    if (!available || requesting.current || !foregroundRef.current) return;
    requesting.current = true;
    try {
      // Play cannot tell whether its card appeared. The explicit Settings action opens the store directly.
      if (source === 'invitation' && playReview) {
        try {
          if (await playReview.prepareReview() && foregroundRef.current) {
            const review = playReview.requestReview();
            save({enabled: false});
            if (await review) return;
          }
        } catch { /* Continue with the store page when Play In-App Review fails. */ }
      }

      if (!foregroundRef.current) return;
      if (platform === 'ios') {
        await Linking.openURL(`${APP_STORE_PAGES.ios.url}?action=write-review`);
      } else {
        const {url} = APP_STORE_PAGES.android;
        const marketUrl = url.replace('https://play.google.com/store/apps/details', 'market://details');
        await Linking.openURL(marketUrl).catch(() => Linking.openURL(url));
      }
      save({enabled: false});
    } catch {
      if (foregroundRef.current) Alert.alert('Не удалось открыть магазин', 'Попробуйте ещё раз.');
    } finally {
      requesting.current = false;
    }
  }, [available, platform, playReview, save]);

  const handleDismiss = React.useCallback(() => {
    const action = promptRef.current;
    if (action !== 'closing' && action !== 'review') return;
    movePrompt(null);
    if (action === 'review') void requestReview('invitation');
  }, [movePrompt, requestReview]);

  React.useEffect(() => {
    if (blocked && promptRef.current === 'visible') movePrompt('closing');
  }, [blocked, movePrompt]);

  React.useEffect(() => {
    // On Android Modal has no onDismiss event. Wait until its Activity has focus again.
    if (Platform.OS === 'ios' || (prompt !== 'closing' && (prompt !== 'review' || !foreground))) return;
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(handleDismiss); });
    return () => cancelAnimationFrame(frame);
  }, [foreground, handleDismiss, prompt]);

  const ready = available && !prompt && foreground && !blocked && canShowPrompt(state, Date.now());
  const value = React.useMemo(() => ({available, ready, show, requestReview}), [available, ready, show, requestReview]);
  return <ReviewContext.Provider value={value}>
    {children}
    {prompt && <StoreReviewModal visible={prompt === 'visible'} optedOut={!state.enabled}
      onOptOut={checked => save({enabled: !checked})}
      onShow={() => {
        if (promptRef.current === 'visible') save({lastShown: {session: current.current.sessions, time: Date.now()}});
      }}
      onLater={() => { if (promptRef.current === 'visible') movePrompt('closing'); }}
      onReview={() => { if (promptRef.current === 'visible') movePrompt('review'); }}
      onDismiss={handleDismiss}/>}
  </ReviewContext.Provider>;
}

export const useStoreReviewRequest = () => React.useContext(ReviewContext);

export function useStoreReviewPrompt(screenReady: boolean) {
  const {ready, show} = React.useContext(ReviewContext);
  React.useEffect(() => {
    if (!ready || !screenReady) return;
    const timer = setTimeout(show, dwellTime);
    return () => clearTimeout(timer);
  }, [ready, show, screenReady]);
}
