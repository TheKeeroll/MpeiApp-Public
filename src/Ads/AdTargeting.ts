import {Gender, Location, type AdTargetingParams} from 'yandex-mobile-ads';
import BARSAPI from '../Common/Globals';
import {isValidMapCoordinates, type MapCoordinates} from '../Common/MapRegion';
import {FEMALE_FIRST_NAMES} from '../Common/StudentNames';

const DEFAULT_AGE = 19;

const normalizeFirstName = (name?: string): string => (
  name
    ?.trim()
    .split(/[\s-]+/)[0]
    ?.toLocaleLowerCase('ru-RU')
    .replace(/ё/g, 'е')
    ?? ''
);

const femaleFirstNames = new Set(FEMALE_FIRST_NAMES.map(normalizeFirstName));

export const getAdmissionYearFromGroup = (group?: string): number | undefined => {
  const lastNumber = group?.match(/(\d{2,4})(?!.*\d)/)?.[1];
  if (!lastNumber) {
    return undefined;
  }

  return lastNumber.length === 2 ? 2000 + Number(lastNumber) : Number(lastNumber);
};

export const getTargetedAge = (group?: string, currentYear = new Date().getFullYear()): number => {
  const admissionYear = getAdmissionYearFromGroup(group);
  if (!admissionYear || admissionYear < 2000 || admissionYear > currentYear) {
    return DEFAULT_AGE;
  }

  return 18 + (currentYear - admissionYear);
};

export const getTargetedGender = (firstName?: string): Gender => (
  femaleFirstNames.has(normalizeFirstName(firstName)) ? Gender.Female : Gender.Male
);

/**
 * contextQuery/contextTags intentionally stay empty: MpeiApp has no user-entered
 * ad-search query, and study subjects or BARS data are not ad-context signals.
 */
export const createAdsTargeting = (
  sessionLocation?: MapCoordinates | null,
  includePersonalData = false,
  includeLocation = false,
): AdTargetingParams => {
  const location = includePersonalData && includeLocation && sessionLocation && isValidMapCoordinates(sessionLocation)
    ? sessionLocation
    : undefined;

  return {
    ...(includePersonalData ? {
      age: String(getTargetedAge(BARSAPI.mCurrentData.student?.group)),
      gender: getTargetedGender(BARSAPI.mCurrentData.student?.name),
    } : {}),
    ...(location ? {location: new Location(location.lat, location.lon)} : {}),
  };
};
