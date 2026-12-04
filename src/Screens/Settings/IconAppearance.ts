import {Platform, type ImageSourcePropType} from 'react-native';
import type {AppIconName} from '../../API/BARS';

export const iconPreviews: Record<AppIconName, ImageSourcePropType> = {
  cool: require('../../../assets/images/cool.webp'),
  bars: require('../../../assets/images/bars.webp'),
  dragons: require('../../../assets/images/dragons.webp'),
  simple: require('../../../assets/images/simple.webp'),
  matterial: require('../../../assets/images/matterial.webp'),
  gold: require('../../../assets/images/gold.webp'),
  crymat: require('../../../assets/images/crymat.webp'),
  crysign: require('../../../assets/images/crysign.webp'),
};

export const availableAppIcons = (Object.keys(iconPreviews) as AppIconName[])
  .filter(icon => icon !== 'bars' || Platform.OS === 'android');

export const hasThemedIcon = (icon: AppIconName) =>
  Platform.OS === 'android' && ['cool', 'bars', 'simple', 'crysign'].includes(icon);
