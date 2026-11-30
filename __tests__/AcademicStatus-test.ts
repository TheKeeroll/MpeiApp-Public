import {getAcademicStatus, getDisciplineStatus, getStudyWeekLabel} from '../src/API/AcademicStatus';
import type {BARSDiscipline, BARSSchedule, Mark} from '../src/API/DataTypes';

const winter = {id: '11', name: '2026/2027, Осенний семестр'};
const summer = {id: '12', name: '2026/2027, Весенний семестр'};
const grade = (mark: string, type: Mark['type'] = 'CURRENT'): Mark => ({mark, type, date: ''});
const discipline = (data: Partial<BARSDiscipline> = {}): BARSDiscipline => ({
  name: 'Физика', teacher: {name: 'Иванова А.А.', lec_oid: ''}, examType: 'экзамен',
  passUpUntil: '-', examMarks: [], resultMarks: [], sredBall: '3,00',
  kms: [{name: 'Контрольная работа', week: '16 (14.12.26-20.12.26)', weight: '1', marks: [grade('-')]}],
  ...data,
});
const marks = (semester = winter, item = discipline()) => ({
  semesterID: semester.id, semesterName: semester.name, disciplines: [item],
});
const exams = (...dates: string[]): BARSSchedule => ({
  todayIndex: -1,
  days: dates.map(date => ({
    date, isEmpty: false, isToday: false, lessons: [{
      name: 'Физика', lessonIndex: '12:00-14:00', lessonType: 'Экзамен по билетам',
      type: 'COMMON', place: '', cabinet: '', group: '', teacher: {name: '-', lec_oid: ''},
    }],
  })),
});

it.each(['30.11.2026', '25.12.2026', '15.01.2027', '07.02.2027'])(
  'missing deadlines and unfinished KMs alone give no phase or debt on %s', date => {
    const item = discipline();
    const status = getAcademicStatus({date, marks: marks(winter, item), semester: winter});
    expect(status.phase).toBeUndefined();
    expect(getDisciplineStatus(item, status)).toBeUndefined();
  },
);

it('allows debts from the floored midpoint of the actual credit week, in Moscow calendar days', () => {
  const item = discipline({passUpUntil: '28.12.2026\r\nРазвернуть'});
  const statusOn = (date: string) => getAcademicStatus({date, marks: marks(winter, item), semester: winter});
  expect(statusOn('21.12.2026').phase).toBeUndefined();
  expect(statusOn('22.12.2026')).toMatchObject({phase: 'creditWeek', showDebt: false});
  expect(getDisciplineStatus(item, statusOn('24.12.2026'))?.kind).toBe('deadline');
  expect(getDisciplineStatus(item, statusOn('25.12.2026'))?.kind).toBe('debt');
  expect(statusOn('28.12.2026').phase).toBe('creditWeek');
  expect(statusOn('29.12.2026').phase).toBeUndefined();
  expect(statusOn('08.01.2027').phase).toBeUndefined();
  expect(statusOn('09.01.2027').phase).toBe('session');
  expect(statusOn('31.01.2027').phase).toBe('session');
  expect(statusOn('01.02.2027').phase).toBeUndefined();
});

it('uses personal exams in the overlap and waits until strictly after the last exam to show completion', () => {
  const item = discipline({passUpUntil: '15.06.2027', resultMarks: [grade('4')]});
  // The result is posted early, but a second exam remains in the timetable.
  const schedule = exams('10.06.2027', '25.07.2027', '28.01.2027');
  const statusOn = (date: string) => getAcademicStatus({date, marks: marks(summer, item), semester: summer, schedule});
  expect(statusOn('09.06.2027').phase).toBe('creditWeek');
  expect(statusOn('10.06.2027').phase).toBe('session');
  expect(statusOn('15.06.2027').phase).toBe('session');
  expect(statusOn('25.07.2027').phase).toBe('session');
  expect(statusOn('26.07.2027').phase).toBe('sessionEnded');
  expect(statusOn('15.08.2027').phase).toBe('sessionEnded');
  expect(statusOn('16.08.2027').phase).toBeUndefined();
});

it('only treats timetable completion as evidence when the live personal request covers the session', () => {
  const schedule = {...exams('10.06.2027', '21.06.2027'), requestedPeriod: {start: '01.06.2027', end: '25.07.2027'}};
  const input = {date: '22.06.2027', marks: marks(summer), semester: summer};
  expect(getAcademicStatus({...input, schedule, scheduleIsLive: true}).phase).toBe('sessionEnded');
  expect(getAcademicStatus({...input, schedule}).phase).toBe('session');
  const partial = {...schedule, requestedPeriod: {...schedule.requestedPeriod, end: '21.06.2027'}};
  expect(getAcademicStatus({...input, schedule: partial, scheduleIsLive: true}).phase).toBe('session');
  expect(getAcademicStatus({...input, marks: marks(winter), schedule, scheduleIsLive: true}).phase).toBeUndefined();
});

it('separates positive progress, unresolved failures, future KMs, and empty rows', () => {
  const status = getAcademicStatus({date: '26.12.2026', marks: marks(winter, discipline({passUpUntil: '28.12.2026'})), semester: winter});
  const emptyRow = {name: ' ', marks: [grade('-')], week: '', weight: '1'};
  const future = {name: 'Будущая работа', marks: [grade('-')], week: '19 (26.12.26-28.12.26)', weight: '1'};
  const retaken = {...future, marks: [grade('2'), grade('4', 'RETAKE'), grade('2', 'NOT_TAKEN_INTO_ACCOUNT')]};
  expect(getDisciplineStatus(discipline({kms: [emptyRow, future]}), status)).toBeUndefined();
  expect(getDisciplineStatus(discipline({kms: [retaken]}), {...status, showDebt: false})?.kind).toBe('allKms');
  expect(getDisciplineStatus(discipline({resultMarks: [grade('З'), grade('-')]}), status)?.kind).toBe('passed');
  expect(getDisciplineStatus(discipline({examMarks: [grade('П')]}), status)?.kind).toBe('consent');
  expect(getDisciplineStatus(discipline({passUpUntil: '30.02.2027'}), {...status, showDebt: false})).toBeUndefined();
  expect(getStudyWeekLabel('?')).toBeUndefined();
  expect(getStudyWeekLabel('12 неделя')).toBe('12 неделя');
});
