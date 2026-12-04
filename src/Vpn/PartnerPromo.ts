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

export const partnerPromos: readonly PartnerPromo[] = [];

export const testPartnerPromo: PartnerPromo = {
  id: 'partner-test',
  primaryProbability: 0.75,
  reducedProbability: 0.33,
  title: 'Partner test',
  slogan: 'Partner test slogan',
  leftCaption: 'Partner test details',
  rightCaption: 'Partner test link',
  url: 'https://example.com/?campaign=mpeiapp-partner-test',
};
