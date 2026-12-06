import {parse} from 'node-html-parser';
import type {SeasonalEffectId, SeasonalHolidayId} from './SeasonalEffectsCatalog';

export const EASTER_CALENDAR_URL = 'https://www.oca.org/fs/paschal-cycle';

export type EasterDates = {year: number; western: number; orthodox: number};

const DAY_MS = 86_400_000;
const EASTER_FALLBACK = [327, 503] as const;
// OCA Paschal Cycle, verified against both tables. Values are month * 100 + day.
const bundledDates: Readonly<Record<number, readonly [number, number]>> = {
  2026: [405, 412], 2027: [328, 502], 2028: [416, 416], 2029: [401, 408], 2030: [421, 428],
};
const monthNumbers: Readonly<Record<string, number>> = {mar: 3, apr: 4, may: 5};
const fixedHolidays = [
  {id: 'new-year', from: 1225, to: 107},
  {id: 'valentine', from: 211, to: 217},
  {id: 'halloween', from: 1027, to: 1102},
] as const;

const inRange = (day: number, from: number, to: number) => (
  from <= to ? day >= from && day <= to : day >= from || day <= to
);
const toUtc = (year: number, monthDay: number) => Date.UTC(year, Math.floor(monthDay / 100) - 1, monthDay % 100);
const toMonthDay = (utc: number) => {
  const date = new Date(utc);
  return (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
};

export const readMoscowCalendarDay = (date: string) => {
  const [day, month, year] = date.split('.').map(Number);
  return {year: year ?? 0, month: month ?? 0, monthDay: (month ?? 0) * 100 + (day ?? 0)};
};

export function validEasterDates(value: unknown, year: number): value is EasterDates {
  if (!value || typeof value !== 'object') return false;
  const {year: dateYear, western, orthodox} = value as Partial<EasterDates>;
  const validSunday = (day: unknown, latest: number) => {
    if (typeof day !== 'number' || !Number.isInteger(day) || day < 322 || day > latest) return false;
    const utc = toUtc(year, day);
    return toMonthDay(utc) === day && new Date(utc).getUTCDay() === 0;
  };
  return dateYear === year && validSunday(western, 425) && validSunday(orthodox, 510);
}

export function parseOcaEasterDates(html: string, year: number): EasterDates | undefined {
  const root = parse(html);
  const readTable = (heading: string) => {
    const element = root.querySelectorAll('h2').find(node => node.text.trim().toLowerCase() === heading);
    // Both tables sit alongside their headings within a single calendar entry.
    const table = element?.parentNode.querySelector('table');
    const headers = table?.querySelectorAll('thead th');
    const column = headers?.findIndex(cell => cell.text.trim() === String(year)) ?? -1;
    if (column < 0) return undefined;
    const date = table?.querySelector('tbody tr')?.querySelectorAll('td')[column]?.text.trim();
    const match = date?.match(/^([a-z]{3})\s+(\d{1,2})$/i);
    const month = match?.[1] && monthNumbers[match[1].toLowerCase()];
    return month ? month * 100 + Number(match?.[2]) : undefined;
  };
  const dates = {year, western: readTable('western easter'), orthodox: readTable('pascha')};
  return validEasterDates(dates, year) ? dates : undefined;
}

export function easterWindow(year: number, cachedDates?: EasterDates): readonly [number, number] {
  const saved = validEasterDates(cachedDates, year) ? [cachedDates.western, cachedDates.orthodox] : bundledDates[year];
  if (!saved) return EASTER_FALLBACK;
  return [
    toMonthDay(toUtc(year, Math.min(...saved)) - DAY_MS),
    toMonthDay(toUtc(year, Math.max(...saved)) + DAY_MS),
  ];
}

export function seasonalEffectForDate(
  date: string,
  canUseHoliday: (id: SeasonalHolidayId) => boolean,
  easterDates?: EasterDates,
): SeasonalEffectId | undefined {
  const {year, month, monthDay} = readMoscowCalendarDay(date);
  const holiday = fixedHolidays.find(({id, from, to}) => inRange(monthDay, from, to) && canUseHoliday(id));
  if (holiday) return holiday.id;
  if (month >= 3 && month <= 5) {
    if (canUseHoliday('easter') && inRange(monthDay, ...easterWindow(year, easterDates))) return 'easter';
    return 'spring';
  }
  if (month >= 9 && month <= 11) return 'autumn';
  if (month === 12 || (month >= 1 && month <= 2)) return 'winter';
  return undefined;
}
