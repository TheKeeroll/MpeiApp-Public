import type {ImageSourcePropType} from 'react-native';
import type {SeasonalEffectId} from './SeasonalEffectsCatalog';

type Sprite = {image: ImageSourcePropType; weight: number; snow?: boolean; sizeScale?: number};
type Range = readonly [number, number];
type Motion = {count: number; size: Range; speed: Range; drift: Range; spin: Range; opacity: Range};
type Profile = Motion & {sprites: readonly Sprite[]; preview: Sprite};

const snow: Sprite = {image: require('../../assets/images/seasonal/snow-branch.png'), weight: 3, snow: true};
const crystal: Sprite = {image: require('../../assets/images/seasonal/snow-crystal.png'), weight: 2, snow: true};
const maple: Sprite = {image: require('../../assets/images/seasonal/leaf-maple.png'), weight: 3};
const oak: Sprite = {image: require('../../assets/images/seasonal/leaf-oak.png'), weight: 2};
const pinkPetal: Sprite = {image: require('../../assets/images/seasonal/sakura-pink.png'), weight: 3};
const whitePetal: Sprite = {image: require('../../assets/images/seasonal/sakura-white.png'), weight: 2};
const pumpkin: Sprite = {image: require('../../assets/images/seasonal/pumpkin.png'), weight: 6};
const ghost: Sprite = {image: require('../../assets/images/seasonal/ghost.png'), weight: 1};
const star: Sprite = {image: require('../../assets/images/seasonal/christmas-star.png'), weight: 2};
const hat: Sprite = {image: require('../../assets/images/seasonal/santa-hat.png'), weight: 2};
const tree: Sprite = {image: require('../../assets/images/seasonal/christmas-tree.png'), weight: 2};
const heart: Sprite = {image: require('../../assets/images/seasonal/heart.png'), weight: 7};
const cupid: Sprite = {image: require('../../assets/images/seasonal/cupid.png'), weight: 1, sizeScale: 1.2};
const pinkEgg: Sprite = {image: require('../../assets/images/seasonal/egg-pink.png'), weight: 6};
const blueEgg: Sprite = {image: require('../../assets/images/seasonal/egg-blue.png'), weight: 6};
const greenEgg: Sprite = {image: require('../../assets/images/seasonal/egg-green.png'), weight: 6};
const rabbit: Sprite = {image: require('../../assets/images/seasonal/rabbit.png'), weight: 1, sizeScale: 1.2};

const holidayMotion = {
  count: 18, size: [10, 19], speed: [28, 54], drift: [9, 25], spin: [6, 24], opacity: [.36, .64],
} as const;

export const seasonalProfiles: Readonly<Record<SeasonalEffectId, Profile>> = {
  autumn: {
    count: 22, size: [8, 17], speed: [28, 56], drift: [17, 40], spin: [21, 48], opacity: [.34, .6],
    sprites: [maple, oak], preview: maple,
  },
  winter: {
    count: 34, size: [4, 12], speed: [45, 98], drift: [4, 12], spin: [4, 18], opacity: [.24, .64],
    sprites: [snow, crystal], preview: snow,
  },
  spring: {
    count: 22, size: [7, 15], speed: [25, 50], drift: [15, 35], spin: [10, 31], opacity: [.36, .62],
    sprites: [pinkPetal, whitePetal], preview: pinkPetal,
  },
  halloween: {...holidayMotion, sprites: [pumpkin, ghost], preview: pumpkin},
  'new-year': {...holidayMotion, sprites: [{...snow, weight: 7, sizeScale: .65}, star, hat, tree], preview: tree},
  valentine: {...holidayMotion, sprites: [heart, cupid], preview: heart},
  easter: {...holidayMotion, sprites: [pinkEgg, blueEgg, greenEgg, rabbit], preview: pinkEgg},
};

export const snowColor = (dark: boolean) => dark ? '#E5EFF7' : '#596E83';

export type Particle = {
  sprite: Sprite;
  startX: number;
  startY: number;
  size: number;
  speed: number;
  drift: number;
  spin: number;
  opacity: number;
  phase: number;
  sway: number;
};

const interpolate = ([min, max]: Range, fraction: number) => min + (max - min) * fraction;

export function createSeasonalParticles(id: SeasonalEffectId, width: number, height: number, random = Math.random): Particle[] {
  const profile = seasonalProfiles[id];
  const density = Math.max(.65, Math.min(1.35, Math.sqrt(width * height / 320_000)));
  const count = Math.round(profile.count * density);
  const totalWeight = profile.sprites.reduce((total, sprite) => total + sprite.weight, 0);

  return Array.from({length: count}, (_, index) => {
    // Reserve one particle per sprite so even the rarest shape appears on a small screen.
    let remainingWeight = random() * totalWeight;
    const sprite = profile.sprites[index] ?? profile.sprites.find(item => (remainingWeight -= item.weight) < 0) ?? profile.preview;
    return {
      sprite,
      startX: (index + random()) / count,
      startY: random(),
      size: interpolate(profile.size, random() ** 1.5) * (sprite.sizeScale ?? 1),
      speed: interpolate(profile.speed, random()),
      drift: interpolate(profile.drift, random()),
      spin: interpolate(profile.spin, random()) * (random() < .5 ? -1 : 1),
      opacity: interpolate(profile.opacity, random()),
      phase: random() * Math.PI * 2,
      sway: interpolate([.7, 1.6], random()),
    };
  });
}
