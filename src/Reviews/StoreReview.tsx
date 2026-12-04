import React from 'react';
import {AppState, NativeModules, Platform} from 'react-native';
import BARSAPI from '../Common/Globals';

const storageKey = 'storeReview';
const sessionGap = 30 * 60 * 1000;
const dwellTime = 3500;
const retryInterval = 90 * 24 * 60 * 60 * 1000;
const requiredSessions = 3;

type ReviewState = {
  enabled: boolean;
  sessions: number;
  lastAttempt?: {session: number; time: number};
};

type ReviewBridge = {
  prepareReview?: () => Promise<boolean>;
  requestReview: () => Promise<boolean>;
};

const initialState: ReviewState = {enabled: true, sessions: 0};

function readState(): ReviewState {
  try {
    const saved = JSON.parse(BARSAPI.mStorage?.getString(storageKey) ?? '{}') as Partial<ReviewState>;
    const sessions = typeof saved.sessions === 'number' && Number.isSafeInteger(saved.sessions)
      ? Math.max(0, saved.sessions) : 0;
    const attempt = saved.lastAttempt;
    const lastAttempt = attempt && Number.isSafeInteger(attempt.session)
      && attempt.session > 0 && attempt.session <= sessions && Number.isFinite(attempt.time) && attempt.time > 0
      ? attempt : undefined;
    return {enabled: saved.enabled !== false, sessions, lastAttempt};
  } catch {
    return initialState;
  }
}

function canRequestReview({enabled, sessions, lastAttempt}: ReviewState, now: number): boolean {
  return enabled && sessions >= requiredSessions && (!lastAttempt
    || (sessions - lastAttempt.session >= requiredSessions && now - lastAttempt.time >= retryInterval));
}

const ReviewContext = React.createContext({
  enabled: true,
  setEnabled: (_enabled: boolean) => {},
  available: false,
  ready: false,
  request: async (_stillFocused: () => boolean) => {},
});

export function StoreReviewProvider({blocked, children}: React.PropsWithChildren<{blocked: boolean}>) {
  const bridge = NativeModules.MpeiStoreReview as ReviewBridge | undefined;
  const available = typeof bridge?.requestReview === 'function';
  const [state, setState] = React.useState(readState);
  const current = React.useRef(state);
  const [foreground, setForeground] = React.useState(false);
  const foregroundRef = React.useRef(false);
  const requesting = React.useRef(false);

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
      if (next === 'background') backgroundSince ??= now;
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
  }, [available, save]);

  const blockedRef = React.useRef(blocked);
  React.useLayoutEffect(() => { blockedRef.current = blocked; }, [blocked]);
  const request = React.useCallback(async (stillFocused: () => boolean) => {
    const eligible = () => stillFocused() && foregroundRef.current && !blockedRef.current
      && canRequestReview(current.current, Date.now());
    if (!bridge || requesting.current || !eligible()) return;

    requesting.current = true;
    try {
      const prepared = !bridge.prepareReview || await bridge.prepareReview();
      if (!eligible()) return;
      // Neither store tells the app whether a review card was shown or completed.
      save({lastAttempt: {session: current.current.sessions, time: Date.now()}});
      if (prepared) await bridge.requestReview();
    } catch { /* A missing or unavailable store is normal on some devices. */ }
    finally { requesting.current = false; }
  }, [bridge, save]);

  const setEnabled = React.useCallback((enabled: boolean) => save({enabled}), [save]);
  const ready = available && foreground && !blocked && canRequestReview(state, Date.now());
  const value = React.useMemo(() => ({available, enabled: state.enabled, setEnabled, ready, request}),
    [available, ready, request, setEnabled, state.enabled]);
  return <ReviewContext.Provider value={value}>{children}</ReviewContext.Provider>;
}

export const useStoreReviewSettings = () => React.useContext(ReviewContext);

export function useStoreReviewPrompt(screenReady: boolean) {
  const {ready, request} = React.useContext(ReviewContext);
  React.useEffect(() => {
    if (!ready || !screenReady) return;
    let focused = true;
    const timer = setTimeout(() => { void request(() => focused); }, dwellTime);
    return () => {
      focused = false;
      clearTimeout(timer);
    };
  }, [ready, request, screenReady]);
}
