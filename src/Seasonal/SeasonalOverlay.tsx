import React from 'react';
import {AccessibilityInfo, StyleSheet, type LayoutChangeEvent, type View} from 'react-native';
import Animated, {measure, useAnimatedRef, useAnimatedStyle, useFrameCallback, useSharedValue, type SharedValue} from 'react-native-reanimated';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useTheme} from 'react-native-paper';
import type {SeasonalEffectId} from './SeasonalEffectsCatalog';
import {useSeasonalEffects} from './SeasonalEffectsPreferences';
import {useSeasonalExclusionRefs} from './SeasonalExclusion';
import {createSeasonalParticles, snowColor, type Particle} from './SeasonalSprites';

type Rect = {left: number; top: number; right: number; bottom: number};
type SceneFrame = {time: number; exclusions: Rect[]};
type Size = {width: number; height: number};
const invisibleFrame: SceneFrame = {time: 0, exclusions: []};

export function exclusionOpacity(x: number, y: number, radius: number, areas: readonly Rect[]): number {
  'worklet';
  let opacity = 1;
  for (const area of areas) {
    const distance = Math.max(area.left - x, x - area.right, area.top - y, y - area.bottom) - radius;
    if (distance <= 0) return 0;
    opacity = Math.min(opacity, distance / 6);
  }
  return opacity;
}

const FallingSprite = React.memo(function FallingSprite({particle, size, frame, dark}: {
  particle: Particle; size: Size; frame: SharedValue<SceneFrame>; dark: boolean;
}) {
  const {startX, startY, size: spriteSize, speed, drift, spin, opacity, phase, sway} = particle;
  const {width, height} = size;
  const animatedStyle = useAnimatedStyle(() => {
    const {time, exclusions} = frame.get();
    const padding = spriteSize * 2;
    const fallLength = height + padding * 2;
    const y = (startY * fallLength + speed * time) % fallLength - padding;
    const x = startX * width + drift * Math.sin(sway * time + phase);
    const fade = Math.max(0, Math.min(1, (y + spriteSize) / 18, (height + spriteSize - y) / 18));
    // A rotating square fits in this radius, including its corners.
    const allowed = exclusionOpacity(x, y, spriteSize * .71, exclusions);
    return {
      transform: [{translateX: x - spriteSize / 2}, {translateY: y - spriteSize / 2}, {rotate: `${phase * 28 + spin * time}deg`}],
      opacity: opacity * fade * allowed,
    };
  });
  return <Animated.Image source={particle.sprite.image} accessible={false} resizeMode="contain" fadeDuration={0}
    style={[styles.sprite, {width: spriteSize, height: spriteSize,
      tintColor: particle.sprite.snow ? snowColor(dark) : undefined}, animatedStyle]}/>;
});

function SeasonScene({effect, visible, routeKeys}: {effect: SeasonalEffectId; visible: boolean; routeKeys: readonly string[]}) {
  const {dark} = useTheme();
  const insets = useSafeAreaInsets();
  const sceneRef = useAnimatedRef<React.ComponentRef<typeof View>>();
  const exclusions = useSeasonalExclusionRefs(routeKeys);
  const [size, setSize] = React.useState<Size>({width: 0, height: 0});
  const [reduceMotion, setReduceMotion] = React.useState(true);
  const frame = useSharedValue(invisibleFrame);
  const active = visible && !reduceMotion && size.width > 0 && size.height > 0;

  React.useEffect(() => {
    let syncInitialValue = true;
    const event = AccessibilityInfo.addEventListener('reduceMotionChanged', reduced => {
      syncInitialValue = false;
      setReduceMotion(reduced);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (syncInitialValue) setReduceMotion(reduced);
    }).catch(() => undefined);
    return () => { syncInitialValue = false; event.remove(); };
  }, []);

  const advance = React.useCallback(({timeSincePreviousFrame}: {timeSincePreviousFrame: number | null}) => {
    'worklet';
    const time = frame.get().time + Math.min(timeSincePreviousFrame ?? 0, 50) / 1000;
    const blocked: Rect[] = [];
    if (exclusions.length > 0) {
      const origin = measure(sceneRef);
      if (origin) {
        for (const ref of exclusions) {
          const target = measure(ref);
          if (!target || target.width <= 0 || target.height <= 0) continue;
          const left = target.pageX - origin.pageX;
          const top = target.pageY - origin.pageY;
          const right = left + target.width;
          const bottom = top + target.height;
          if (left < origin.width && right > 0 && top < origin.height && bottom > 0) {
            blocked.push({left, top, right, bottom});
          }
        }
      }
    }
    frame.set({time, exclusions: blocked});
  }, [exclusions, frame, sceneRef]);
  const tick = useFrameCallback(advance, false);

  React.useEffect(() => {
    tick.setActive(active);
    return () => tick.setActive(false);
  }, [active, tick]);

  const onLayout = React.useCallback(({nativeEvent: {layout: {width, height}}}: LayoutChangeEvent) => {
    setSize(previous => previous.width === width && previous.height === height ? previous : {width, height});
  }, []);
  const {width, height} = size;
  const particles = React.useMemo(() => width > 0 && height > 0 ? createSeasonalParticles(effect, width, height) : [],
    [effect, width, height]);

  return <Animated.View ref={sceneRef} onLayout={onLayout} pointerEvents="none" collapsable={false}
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[styles.layer, {top: insets.top, bottom: insets.bottom, left: insets.left, right: insets.right}]}>
    {active && particles.map((particle, index) => <FallingSprite key={index} particle={particle} size={size} frame={frame} dark={dark}/>)}
  </Animated.View>;
}

export function SeasonalOverlay({allowed, routeKeys}: {allowed: boolean; routeKeys: readonly string[]}) {
  const {selected, foreground} = useSeasonalEffects();
  if (!selected) return null;
  return <SeasonScene key={selected} effect={selected} visible={allowed && foreground} routeKeys={routeKeys}/>;
}

const styles = StyleSheet.create({
  layer: {position: 'absolute', overflow: 'hidden', zIndex: 1},
  sprite: {position: 'absolute', top: 0, left: 0},
});
