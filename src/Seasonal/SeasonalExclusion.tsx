import React from 'react';
import {View, type ViewProps} from 'react-native';
import {NavigationRouteContext} from '@react-navigation/native';
import {useAnimatedRef, type AnimatedRef} from 'react-native-reanimated';

type NativeView = React.ComponentRef<typeof View>;
type Exclusion = {ref: AnimatedRef<NativeView>; routeKey?: string};
type Register = (zone: Exclusion) => () => void;
const RegisterContext = React.createContext<Register | undefined>(undefined);
const ZonesContext = React.createContext<readonly Exclusion[]>([]);

export function SeasonalExclusionProvider({children}: React.PropsWithChildren) {
  const [zones, setZones] = React.useState<Exclusion[]>([]);
  const register = React.useCallback<Register>(zone => {
    setZones(current => [...current, zone]);
    return () => setZones(current => current.filter(candidate => candidate !== zone));
  }, []);
  return <RegisterContext.Provider value={register}>
    <ZonesContext.Provider value={zones}>{children}</ZonesContext.Provider>
  </RegisterContext.Provider>;
}

export function useSeasonalExclusionRefs(activeRouteKeys: readonly string[]): readonly AnimatedRef<NativeView>[] {
  const zones = React.useContext(ZonesContext);
  return React.useMemo(() => zones.filter(({routeKey}) => !routeKey || activeRouteKeys.includes(routeKey))
    .map(zone => zone.ref), [activeRouteKeys, zones]);
}

type Props = ViewProps & {excludeParticles?: boolean};

function RegisteredExclusion({excludeParticles = true, register, forwardedRef, ...props}: Props & {
  register: Register; forwardedRef: React.ForwardedRef<NativeView>;
}) {
  const animatedRef = useAnimatedRef<NativeView>();
  const route = React.useContext(NavigationRouteContext);
  const routeKey = route?.key;
  const setRefs = React.useCallback((node: NativeView | null) => {
    animatedRef(node);
    if (typeof forwardedRef === 'function') forwardedRef(node);
    else if (forwardedRef) forwardedRef.current = node;
  }, [animatedRef, forwardedRef]);
  React.useLayoutEffect(() => excludeParticles ? register({ref: animatedRef, routeKey}) : undefined,
    [animatedRef, excludeParticles, register, routeKey]);
  return <View {...props} ref={setRefs} collapsable={false}/>;
}

/** Reuse the same native view and ref the ad already needs for layout or visibility. */
export const SeasonalExclusion = React.forwardRef<NativeView, Props>(({excludeParticles, ...props}, ref) => {
  const register = React.useContext(RegisterContext);
  return register
    ? <RegisteredExclusion {...props} excludeParticles={excludeParticles} register={register} forwardedRef={ref}/>
    : <View {...props} ref={ref} collapsable={false}/>;
});
