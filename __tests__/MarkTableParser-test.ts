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

it('uses the same field parser for the marks table and retains the auto-mark link', () => {
  const result = parseMarks(`
    <select class="ddl_StudyFilterSemester"><option value="19" selected>Весенний семестр</option></select>
    <div id="div-Student_SemesterSheet__Mark"><span>Весенний семестр</span></div>
    <div class="my-2">Высшая математика 1, Чан Ба Ле Хоанг, экзамен, 53Е
      <a data-ss-exam-auto-id="149">получить оценку ПА</a>
    </div>
    <table class="collapse" id="s_ss1"><tr></tr><tr></tr></table>
  `);
  expect(result).toMatchObject({semesterID: '19', disciplines: [{
    name: 'Высшая математика 1', teacher: {name: 'Чан Ба Ле Хоанг'}, examType: 'экзамен', examAutoId: '149',
  }]});
});
