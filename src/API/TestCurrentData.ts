import moment from 'moment';
import {getMoscowDate} from '../Common/MoscowDate';
import {FEMALE_FIRST_NAMES} from '../Common/StudentNames';
import type {BARSBooksPack, BARSData, BARSQuestionnaire, BARSRecordBookDiscipline, BARSStipendsPack, BARSTask, Mark} from './DataTypes';
import {demoDisciplines, demoRecords, demoSkippedClasses} from './TestData';

const maleFirstNames = [
  'Александр', 'Алексей', 'Андрей', 'Артём', 'Виктор', 'Дмитрий', 'Иван', 'Илья', 'Кирилл',
  'Константин', 'Максим', 'Михаил', 'Никита', 'Олег', 'Павел', 'Роман', 'Сергей', 'Тимофей',
];
const institutes = ['А', 'ЭР', 'Э', 'С', 'ИЭ', 'ТФ', 'ЭЛ', 'ФП'];
const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;

type TestData = Omit<BARSData, 'schedule'> & {
  tasks: BARSTask[];
  stipends: BARSStipendsPack;
  books: BARSBooksPack;
  questionnaires: BARSQuestionnaire[];
  week: string;
};

export function createTestData(now = new Date()): TestData {
  const today = moment.utc(getMoscowDate(now), 'DD.MM.YYYY');
  const year = today.year();
  const month = today.month() + 1;
  const academicYear = month >= 9 ? year : year - 1;
  const earliestAdmission = year - 3;
  const admissionYear = earliestAdmission + Math.floor(Math.random() * (academicYear - earliestAdmission + 1));
  const course = academicYear - admissionYear + 1;
  const masters = course <= 2 && Math.random() < 0.2;
  const number = String(1 + Math.floor(Math.random() * 21)).padStart(2, '0');
  const group = `${pick(institutes)}-${number}${masters ? 'м' : ''}-${String(admissionYear).slice(-2)}`;

  const autumn = month >= 9 || month === 1 || (month === 2 && today.date() < 16);
  const termIndex = academicYear * 2 + (autumn ? 0 : 1);
  const semesterNumber = (course - 1) * 2 + (autumn ? 1 : 2);
  const availableSemesters = Array.from({length: Math.min(4, semesterNumber)}, (_, offset) => {
    const index = termIndex - offset;
    const startYear = Math.floor(index / 2);
    return {id: String(index), name: `${startYear}/${startYear + 1}, ${index % 2 === 0 ? 'Осенний' : 'Весенний'} семестр`};
  });
  const semester = availableSemesters[0]!;
  const termStart = moment.utc(autumn ? [academicYear, 8, 1] : [academicYear + 1, 1, 16]).startOf('isoWeek');
  const referenceStart = moment.utc('14.02.2022', 'DD.MM.YYYY');
  const shift = termStart.diff(referenceStart, 'days');
  const deadline = moment.utc(autumn ? [academicYear, 11, 24] : [academicYear + 1, 5, 7]);
  const week = today.diff(termStart, 'weeks') + 1;
  const recent = today.clone().subtract(4, 'days');
  const relativeDate = (days: number) => today.clone().add(days, 'days').format('DD.MM.YYYY');
  const shiftedDate = (value: string, recorded = false) => {
    if (!value || value === '-') return value;
    const format = value.length === 8 ? 'DD.MM.YY' : 'DD.MM.YYYY';
    const date = moment.utc(value, format, true).add(shift, 'days');
    return (recorded ? moment.min(date, today) : date).format(format);
  };
  const shiftMark = (mark: Mark): Mark => ({...mark, date: shiftedDate(mark.date, true)});
  const shiftRecord = (record: BARSRecordBookDiscipline): BARSRecordBookDiscipline => {
    const date = moment.utc(record.date, 'DD.MM.YYYY', true).add(admissionYear - 2020, 'years');
    return {...record, date: moment.min(date, today).format('DD.MM.YYYY')};
  };

  return {
    student: {
      name: pick(Math.random() < 0.5 ? FEMALE_FIRST_NAMES : maleFirstNames),
      surname: 'Тест', middleName: '', group, course: String(course),
      id: '00000000-0000-0000-0000-000000000000', indexBook: '0000000000', mail: 'student@example.invalid',
      qualification: masters ? 'магистр' : 'бакалавр', direction: masters ? '11.04.01' : '11.03.01',
      educationForm: 'очная', status: 'обучается', headman: false,
      study_rating: '86,40', complex_rating: '32,75', average_scorePA: '4,18', average_scoreZK: '4,42',
    },
    availableSemesters,
    week: week >= 1 && week <= 18 && today.isSameOrBefore(deadline) ? String(week) : '',
    marks: {
      semesterID: semester.id,
      semesterName: semester.name,
      disciplines: demoDisciplines.map(discipline => ({
        ...discipline,
        passUpUntil: deadline.format('DD.MM.YYYY'),
        kms: discipline.kms.map(km => ({
          ...km,
          week: km.week.replace(/\d{2}\.\d{2}\.\d{2}/g, date => shiftedDate(date)),
          marks: km.marks.map(shiftMark),
        })),
        examMarks: discipline.examMarks.map(shiftMark),
        resultMarks: discipline.resultMarks.map(shiftMark),
      })),
    },
    records: demoRecords.slice(0, semesterNumber).map(record => ({
      ...record, tests: record.tests.map(shiftRecord), exams: record.exams.map(shiftRecord),
    })),
    reports: [{
      semester: semester.name, type: 'Материалы прохождения практики',
      binding: 'Учебная практика: ознакомительная', status: 'Проверка завершена',
    }],
    skippedClasses: demoSkippedClasses.map(item => ({
      ...item,
      date: shiftedDate(item.date, true),
      createdBy: {...item.createdBy, date: shiftedDate(item.createdBy.date, true)},
      lastChangeBy: {...item.lastChangeBy, date: shiftedDate(item.lastChangeBy.date, true)},
    })),
    mail: {mode: 'legacy', unreadCount: '0'},
    tasks: [{
      semester: semester.name, discipline: 'Учебная практика: ознакомительная',
      place: 'Лаборатория учебных проектов, корпус Б', manager: 'Соколова А. В.',
      status: 'ознакомлен', date: recent.format('DD.MM.YYYY'),
      status_date: today.format('DD.MM.YYYY'), status_author: 'Студент',
    }],
    books: {library_card: '00001234', books: [{
      name: 'Основы моделирования электрических цепей', author: 'А. В. Соколова', code: '621.3 С 59',
      return_until: relativeDate(14),
    }]},
    stipends: {petitions: [], stipends: [{
      type: 'Государственная академическая стипендия', amount: '2 219,50',
      start_date: today.clone().startOf('month').format('DD.MM.YYYY'),
      end_date: today.clone().endOf('month').format('DD.MM.YYYY'),
      order_date: recent.format('DD.MM.YYYY'), order_number: 'Д-014',
    }]},
    questionnaires: [{
      name: 'Обратная связь по учебным занятиям', description: 'Опрос об учебных материалах и организации занятий в семестре.',
      status: 'Заполнение завершено', completed: recent.format('DD.MM.YYYY'), fill_until: relativeDate(7),
      mandatory: false,
    }],
  };
}
