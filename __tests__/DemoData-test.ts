import {createTestData} from '../src/API/TestCurrentData';
import {FEMALE_FIRST_NAMES} from '../src/Common/StudentNames';

afterEach(() => jest.restoreAllMocks());

test('demo admission years use the Moscow September boundary and numbers stay between 01 and 21', () => {
  const random = jest.spyOn(Math, 'random').mockReturnValue(0.999);
  expect(createTestData(new Date('2026-08-31T20:59:59Z')).student.group).toBe('ФП-21-25');
  expect(createTestData(new Date('2026-08-31T21:00:00Z')).student.group).toBe('ФП-21-26');
  random.mockReturnValue(0);
  const demo = createTestData(new Date('2026-12-09T12:00:00Z'));
  expect(demo.student.group).toBe('А-01-23');
  expect(demo.student.surname).toBe('Тест');
  expect(FEMALE_FIRST_NAMES).toContain(demo.student.name);
  random.mockReturnValueOnce(0.999);
  const firstYear = createTestData(new Date('2026-12-09T12:00:00Z'));
  expect(firstYear.student.group).toBe('А-01м-26');
  expect(firstYear.availableSemesters).toHaveLength(1);
  expect(firstYear.records).toHaveLength(1);
  expect(firstYear.records[0]?.tests[0]?.date).toBe('09.12.2026');
});

test('the demo transcript has graded assessments and one sample in each newly populated section', () => {
  const demo = createTestData(new Date('2026-12-09T12:00:00Z'));
  expect(demo.availableSemesters[0]).toEqual({id: demo.marks.semesterID, name: demo.marks.semesterName});
  expect(demo.marks.disciplines.filter(discipline => discipline.assessedByCoursework).map(discipline => discipline.examType)).toEqual(['зачёт с оценкой']);
  const graded = demo.marks.disciplines.filter(discipline => discipline.resultMarks.some(mark => mark.mark !== '-'));
  expect(graded).toHaveLength(5);
  expect(new Set(graded.map(discipline => discipline.resultMarks[0]?.mark)).size).toBe(5);
  expect(graded.every(discipline => discipline.kms.every(km => km.marks.some(mark => /^\d$/.test(mark.mark))))).toBe(true);
  expect(demo.student).toMatchObject({study_rating: '86,40', complex_rating: '32,75'});
  expect([demo.tasks.length, demo.stipends.stipends.length, demo.books.books.length, demo.questionnaires.length]).toEqual([1, 1, 1, 1]);
  expect(JSON.stringify(demo)).not.toMatch(/Invalid date|NaN|Развернуть/);
});
