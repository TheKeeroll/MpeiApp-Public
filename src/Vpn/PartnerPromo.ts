import type {ImageSourcePropType} from 'react-native';

export type PartnerPromo = Readonly<{
  id: string;
  primaryProbability: number;
  reducedProbability: number;
  title: string;
  slogan: string;
  leftCaption: string;
  rightCaption: string;
  url: string;
  artwork?: ImageSourcePropType;
}>;

export const partnerPromos: readonly PartnerPromo[] = [{
  id: 'advertising-space',
  primaryProbability: 0.55,
  reducedProbability: 0.20,
  title: 'Место для вашей рекламы',
  slogan: 'С заботой о студентах',
  leftCaption: 'Продвигайте товары и услуги, интересные студентам. Сомнительные предложения отклоняем.',
  rightCaption: 'Написать в Telegram',
  url: 'https://t.me/DragonSavA',
  artwork: require('../../assets/images/Partners/advertising-space.webp'),
}];
