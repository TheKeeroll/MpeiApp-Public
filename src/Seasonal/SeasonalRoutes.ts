import type {LoginState} from '../API/BARS';

type Route = {name: string; key?: string; state?: RouteState};
type RouteState = {index?: number; routes: readonly Route[]};
export type SeasonalRoute = {root?: string; keys: readonly string[]};

export function activeSeasonalRoute(state?: RouteState): SeasonalRoute {
  let route = state?.routes[state.index ?? 0];
  const root = route?.name;
  const keys: string[] = [];
  while (route) {
    if (route.key) keys.push(route.key);
    const nested: RouteState | undefined = route.state;
    route = nested?.routes[nested.index ?? 0];
  }
  return {root, keys};
}

export function canShowSeasonalEffectsOnRoute(login: LoginState, {root}: SeasonalRoute) {
  if (login !== 'LOGGED_IN' && login !== 'NOT_LOGGED_IN' && login !== 'STUDENTS_NOT_FOUND') return false;
  return root === 'schedule' || root === 'other' || root === 'mail' || (login === 'LOGGED_IN' && root === 'main');
}
