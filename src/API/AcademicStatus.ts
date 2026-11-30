import type {BARSDiscipline, BARSMarks, BARSSchedule, Mark, Semester} from './DataTypes';

const DAY_MS = 86_400_000;
const dayAt = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day) / DAY_MS;
const inRange = (day: number, start: number, end: number) => day >= start && day <= end;

const parseDay = (value: string | undefined): number | undefined => {
  const date = value?.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})$/);
  if (!date) return undefined;
  const day = Number(date[1]);
  const month = Number(date[2]);
  const year = (date[3].length === 2 ? 2000 : 0) + Number(date[3]);
  const result = dayAt(year, month, day);
  const parsed = new Date(result * DAY_MS);
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day
    ? result
    : undefined;
};

const deadlineDate = (discipline: BARSDiscipline): string => discipline.passUpUntil?.trimStart().split(/\s/, 1)[0] ?? '';

const markValue = (mark: string | undefined) => mark?.trim().toLowerCase().replace(/ё/g, 'е') ?? '';
const isPassing = (mark: string) => /^(?:[345з]|зачтено|перезачет|отлично|хорошо|удовл\.?|удовлетворительно)$/.test(mark);
const isFailing = (mark: string) => /^(?:[012]|не зачтено|незачет|неуд\.?|неудовлетворительно)$/.test(mark);
const latestScore = (marks: readonly Mark[]): string | undefined => {
  for (let index = marks.length - 1; index >= 0; index--) {
    const mark = marks[index]!;
    const value = markValue(mark.mark);
    if (mark.type !== 'NOT_TAKEN_INTO_ACCOUNT' && (isPassing(value) || isFailing(value))) return value;
  }
  return undefined;
};

export type AcademicPhase = 'creditWeek' | 'session' | 'sessionEnded';
export type AcademicStatus = {today?: number; phase?: AcademicPhase; showDebt: boolean};

type AcademicStatusInput = {
  date: string;
  marks?: BARSMarks | null;
  semester?: Semester;
  schedule?: BARSSchedule | null;
  scheduleIsLive?: boolean;
};

export function getAcademicStatus({date, marks, semester, schedule, scheduleIsLive}: AcademicStatusInput): AcademicStatus {
  const today = parseDay(date);
  const empty = {today, showDebt: false};
  if (today === undefined || !marks?.disciplines.length || !semester) return empty;
  if (marks.semesterID && marks.semesterID !== semester.id) return empty;

  const currentDate = new Date(today * DAY_MS);
  const year = currentDate.getUTCFullYear();
  const month = currentDate.getUTCMonth() + 1;
  const winter = month === 12 || month < 3;
  if (!winter && (month < 5 || month > 8)) return empty;
  const autumnYear = month === 12 ? year : year - 1;
  const label = semester.name.toLowerCase();
  const years = label.match(/(\d{4})\s*[/–-]\s*(\d{4})/);
  if (winter ? label.includes('весен') : label.includes('осен')) return empty;
  if (years && Number(winter ? years[1] : years[2]) !== (winter ? autumnYear : year)) return empty;
  if (!marks.semesterID && marks.semesterName?.trim() !== semester.name.trim()) return empty;

  const creditStart = winter ? dayAt(autumnYear, 12, 20) : dayAt(year, 5, 15);
  const creditEnd = winter ? dayAt(autumnYear, 12, 31) : dayAt(year, 6, 15);
  const sessionYear = winter ? autumnYear + 1 : year;
  const sessionStart = winter ? dayAt(sessionYear, 1, 9) : dayAt(year, 6, 1);
  const sessionEnd = winter ? dayAt(sessionYear, 1, 31) : dayAt(year, 7, 25);
  const endingStart = winter ? dayAt(sessionYear, 2, 1) : dayAt(year, 6, 15);
  const endingEnd = winter ? dayAt(sessionYear, 2, 15) : dayAt(year, 8, 15);
  const termStart = winter ? dayAt(autumnYear, 9, 1) : dayAt(year, 2, 16);

  const examDays = (schedule?.days ?? [])
    .filter(day => day.lessons.some(lesson => lesson.lessonType?.toLowerCase().includes('экзамен')))
    .map(day => parseDay(day.date))
    .filter((day): day is number => day !== undefined && inRange(day, termStart, endingEnd));
  const firstExam = Math.min(...examDays);
  const lastExam = Math.max(...examDays);
  const coverageStart = parseDay(schedule?.requestedPeriod?.start);
  const coverageEnd = parseDay(schedule?.requestedPeriod?.end);
  const plannedExamsFinished = Boolean(scheduleIsLive && coverageStart !== undefined && coverageEnd !== undefined
    && coverageStart <= sessionStart && coverageEnd >= sessionEnd && examDays.length
    && today > lastExam);

  const deadlines = marks.disciplines.map(discipline => parseDay(deadlineDate(discipline)))
    .filter((day): day is number => day !== undefined && inRange(day, creditStart, creditEnd));
  const lastDeadline = deadlines.length ? Math.max(...deadlines) : undefined;
  const allFinal = marks.disciplines.every(discipline => latestScore(discipline.resultMarks) !== undefined);
  const recordedExam = marks.disciplines.some(discipline => discipline.examMarks.some(mark => {
    const examDay = parseDay(mark.date);
    return examDay !== undefined && inRange(examDay, sessionStart, today)
      && (isPassing(markValue(mark.mark)) || isFailing(markValue(mark.mark)));
  }));
  if (inRange(today, endingStart, endingEnd) && today > lastExam && (allFinal || plannedExamsFinished)) {
    return {today, phase: 'sessionEnded', showDebt: true};
  }
  const sessionStarted = examDays.length ? today >= firstExam
    : recordedExam || allFinal || (lastDeadline !== undefined && today > lastDeadline);
  if (inRange(today, sessionStart, sessionEnd) && sessionStarted) {
    return {today, phase: 'session', showDebt: true};
  }
  if (lastDeadline !== undefined || examDays.length) {
    // At most seven days, clipped by the university deadline and first personal exam.
    const creditExamLimit = inRange(firstExam, sessionStart, sessionEnd) ? firstExam - 1 : firstExam;
    const end = Math.min(creditEnd, lastDeadline ?? Infinity, creditExamLimit);
    const start = Math.max(creditStart, end - 6);
    if (inRange(today, start, end)) {
      return {today, phase: 'creditWeek', showDebt: today >= start + Math.floor((end - start + 1) / 2)};
    }
  }
  return empty;
}

export function getDisciplineStatus(discipline: BARSDiscipline, academic: AcademicStatus) {
  if (discipline.debt) return undefined;
  if (discipline.examMarks[0]?.mark?.includes('П')) return {kind: 'consent'} as const;
  const result = latestScore(discipline.resultMarks);
  if (result && isPassing(result)) return {kind: 'passed'} as const;

  const kms = discipline.kms.filter(km => km.name?.trim());
  if (academic.showDebt && (result || kms.some(km => {
    const current = latestScore(km.marks);
    if (current) return isFailing(current);
    const cutoff = parseDay(km.week?.match(/[-–—]\s*(\d{1,2}\.\d{1,2}\.\d{2,4})\s*\)/)?.[1]);
    return cutoff !== undefined && academic.today !== undefined && academic.today > cutoff
      && km.marks.some(mark => mark.type === 'CURRENT' && /^[-–—]$/.test(markValue(mark.mark)));
  }))) return {kind: 'debt'} as const;

  if (kms.length && kms.every(km => isPassing(latestScore(km.marks) ?? ''))) return {kind: 'allKms'} as const;
  const date = deadlineDate(discipline);
  const deadline = parseDay(date);
  if (deadline !== undefined) {
    const near = academic.today !== undefined && academic.today >= deadline - 7;
    return {kind: 'deadline', date, near} as const;
  }
  return undefined;
}

export function getStudyWeekLabel(raw: string): string | undefined {
  const week = raw.trim().match(/^(\d{1,2})(?:\s+неделя)?$/iu)?.[1];
  return week && Number(week) > 0 ? `${week} неделя` : undefined;
}
