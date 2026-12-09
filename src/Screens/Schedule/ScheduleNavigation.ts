import type {ScheduleRequestType} from '../../API/DataTypes';
import {isScheduleRequestType, isScheduleTarget} from '../../API/Parsers/ScheduleDiscoveryParser';

export type ScheduleSearchParams = Readonly<{
  searchQuery: string;
  searchType?: ScheduleRequestType;
  favoriteId?: string;
}>;

export type ScheduleStackParamList = {
  guestScheduleMain: undefined;
  scheduleMain: ScheduleSearchParams | undefined;
};

export const createScheduleSearchParams = (searchQuery: string, searchType?: ScheduleRequestType, favoriteId?: string): ScheduleSearchParams => ({
  searchQuery,
  ...(searchType ? {searchType} : {}),
  ...(favoriteId ? {favoriteId} : {}),
});

export const getScheduleSearchType = (params: unknown): ScheduleRequestType | undefined => {
  const value = typeof params === 'object' && params !== null ? (params as ScheduleSearchParams).searchType : undefined;
  return isScheduleRequestType(value) ? value : undefined;
};

export const getFavoriteScheduleId = (params: unknown): string | undefined => {
  if (!params || typeof params !== 'object') return undefined;
  const {searchType, favoriteId} = params as ScheduleSearchParams;
  const target = {type: searchType, id: favoriteId};
  return isScheduleTarget(target) ? target.id : undefined;
};

/**
 * The string form is retained only for already-created legacy routes. All new
 * navigation uses ScheduleSearchParams, so the payload stays explicit.
 */
export const getScheduleSearchQuery = (params: unknown): string | undefined => {
  const rawQuery = typeof params === 'string'
    ? params
    : typeof params === 'object' && params !== null && typeof (params as ScheduleSearchParams).searchQuery === 'string'
      ? (params as ScheduleSearchParams).searchQuery
      : undefined;

  const normalizedQuery = rawQuery?.trim();
  return normalizedQuery || undefined;
};
