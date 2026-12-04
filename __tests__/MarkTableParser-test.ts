import parseMarks, {parseDisciplineHeader} from '../src/API/Parsers/MarkTableParser';

const words = ['Чан', 'Ба', 'Ле', 'Хоанг', 'Май', 'де', 'Ла', 'Гарса'];

test.each(Array.from({length: 9}, (_, index) => index))('keeps the subject and teacher distinct with %i teacher words', count => {
  const name = words.slice(0, count).join(' ');
  expect(parseDisciplineHeader(`Введение, методы («Модели, данные»), ${name}, экзамен, 53E`))
    .toMatchObject({name: 'Введение, методы («Модели, данные»)', teacher: {name: name || '-'}, examType: 'экзамен'});
});

it('keeps initials, supervisors, and the subject without a teacher field', () => {
  expect(parseDisciplineHeader('Математика, Чан Ба Ле  Хоанг (руководитель - Петров П. П.), 53Е (экзамен)'))
    .toMatchObject({name: 'Математика', teacher: {name: 'Чан Ба Ле Хоанг (руководитель - Петров П.П.)'}, examType: 'экзамен'});
  expect(parseDisciplineHeader('Математика, Экзамен')).toMatchObject({name: 'Математика', teacher: {name: '-'}});
  expect(parseDisciplineHeader('Практика, Вакансия, Зачет (без оценки) Сдать до 15.06.2027'))
    .toMatchObject({name: 'Практика', teacher: {name: '-'}, examType: 'зачёт (без оценки)', passUpUntil: '15.06.2027'});
});

it.each([
  ['зачёт (без оценки) (по совокупности), 2ЗЕ', 'зачёт (без оценки)'],
  ['зачет с оценкой (по совокупности), 3ЗЕ', 'зачёт с оценкой'],
  ['3ЗЕ (зачёт (с оценкой) (по совокупности))', 'зачёт с оценкой'],
])('separates the coursework marker from the attestation and teacher in %s', (suffix, examType) => {
  expect(parseDisciplineHeader(`История науки, Иванова Н.Н., ${suffix} сдать до 24.12.2026`))
    .toMatchObject({name: 'История науки', teacher: {name: 'Иванова Н.Н.'},
      examType, assessedByCoursework: true, passUpUntil: '24.12.2026'});
});

it('uses the same field parser for the marks table and retains the auto-mark link', () => {
  const result = parseMarks(`
    <select class="ddl_StudyFilterSemester"><option value="19" selected>Весенний семестр</option></select>
    <div id="div-Student_SemesterSheet__Mark"><span>Весенний семестр</span></div>
    <div class="my-2">Высшая математика 1, Чан Ба Ле Хоанг, экзамен, 53Е
      <a data-ss-exam-auto-id="149">получить оценку ПА</a>
    </div>
    <table class="collapse" id="s_ss1"><tr></tr><tr></tr></table>
    <div class="my-2">История науки, Иванова Н.Н., зачёт (без оценки) (по совокупности), 2ЗЕ</div>
    <table class="collapse" id="s_ss2"><tr></tr><tr></tr></table>
  `);
  expect(result).toMatchObject({semesterID: '19', disciplines: [{
    name: 'Высшая математика 1', teacher: {name: 'Чан Ба Ле Хоанг'}, examType: 'экзамен',
    assessedByCoursework: false, examAutoId: '149',
  }, {
    name: 'История науки', teacher: {name: 'Иванова Н.Н.'}, examType: 'зачёт (без оценки)', assessedByCoursework: true,
  }]});
});
