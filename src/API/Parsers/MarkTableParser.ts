import {BARSError, CreateBARSError, isBARSError} from "../Error/Error";
import { BARSDiscipline, BARSMarks, KM, Mark } from "../DataTypes";
import {parse, HTMLElement} from 'node-html-parser'
import {normalizeTeacherName} from './TeacherName'

const splitHeaderFields = (header: string): string[] => {
  const fields: string[] = []
  let start = 0
  let parentheses = 0
  let quoteEnd = ''
  for (let index = 0; index < header.length; index++) {
    const character = header[index]
    if (quoteEnd) {
      if (character === quoteEnd) quoteEnd = ''
    } else if (character === '«' || character === '"' || character === '“') {
      quoteEnd = character === '«' ? '»' : character === '“' ? '”' : '"'
    } else if (character === '(') {
      parentheses++
    } else if (character === ')') {
      parentheses = Math.max(0, parentheses - 1)
    } else if (character === ',' && parentheses === 0) {
      fields.push(header.slice(start, index).trim())
      start = index + 1
    }
  }
  fields.push(header.slice(start).trim())
  return fields
}

const EXAM_TYPES: readonly [RegExp, string][] = [
  [/^экзамен(?=$|[\s(])/iu, 'экзамен'],
  [/^зач[её]т(?:\s+с\s+оценкой(?=$|[\s(])|\s*\(\s*с\s+оценкой\s*\))/iu, 'зачёт с оценкой'],
  [/^зач[её]т(?:\s+без\s+оценки|\s*\(\s*без\s+оценки\s*\))?$/iu, 'зачёт (без оценки)'],
  [/^защита КП\s*\/\s*КР(?=$|[\s(])/iu, 'защита КП/КР'],
]
const STUDY_CODE = /^\d{1,4}[А-ЯЁA-Z]{1,3}(?=$|\s|[(-])/iu
const COURSEWORK_SUFFIX = /\s*\(\s*по\s+совокупности\s*\)$/iu

export function parseDisciplineHeader(header: string) {
  const [title = '', deadline] = header.split(/сдать\s+до\s*/iu, 2)
  const fields = splitHeaderFields(title.replace(/получить\s+оценку\s+ПА[\s\S]*$/iu, '').trim())
  const assessments = fields.map((field, index) => {
    if (index === 0) return undefined
    const exam = field.replace(STUDY_CODE, '').trim().replace(/^\((.*)\)$/s, '$1').trim()
    const examType = EXAM_TYPES.find(([pattern]) => pattern.test(exam.replace(COURSEWORK_SUFFIX, '')))?.[1]
    return examType ? {examType, assessedByCoursework: COURSEWORK_SUFFIX.test(exam)} : undefined
  })
  const assessment = assessments.find(Boolean)
  const metadataIndex = fields.findIndex((field, index) => index > 0
    && (assessments[index] || STUDY_CODE.test(field)))
  const content = metadataIndex < 0 ? fields : fields.slice(0, metadataIndex)
  const last = content[content.length - 1] ?? ''
  // With missing metadata, split only when the last field still looks like an explicit teacher field.
  const hasTeacherField = content.length > 1 && (metadataIndex >= 0
    || !normalizeTeacherName(last) || /(?:^|[\s.])[А-ЯЁA-Z]\.\s*$|\(руководитель/iu.test(last))
  const teacherName = hasTeacherField ? normalizeTeacherName(content.pop()) : ''
  return {
    name: content.join(', '),
    examType: assessment?.examType ?? '-',
    assessedByCoursework: assessment?.assessedByCoursework ?? false,
    passUpUntil: deadline?.trim() || '-',
    teacher: {name: teacherName || '-', lec_oid: ''},
  }
}
const ShouldSkipKm = (name: string) => {
  for(let i of ['Текущий контроль:', 'Контрольная неделя №1', 'Контрольная неделя №2', 'Контрольная неделя №3', 'Название контрольного мероприятия', 'Семестровая составляющая:', '5:']){
    if(name.includes(i)) return true
  }
  return false
}

export default function ParsMarkTable(raw: string): BARSMarks | BARSError{
  console.time('ParsMarkTable')

  const IsExamOrResult = (name: string)=>{
    for(let i of ['Промежуточная аттестация', 'Итоговая оценка:']){
      if(name.includes(i)) return true
    } return false
  }

  const disciplines: BARSDiscipline[] = []
  let semId = ''

  try{
    const $ = parse(raw)
    $.querySelector('.ddl_StudyFilterSemester')!.querySelectorAll('option').forEach((v)=>{
      if (v.hasAttribute('selected')){
        semId = v.attrs['value']
      }
    })
    const $h = $.querySelectorAll('.my-2')
    const $br = $.querySelectorAll('.collapse')
    const $b: HTMLElement[] = []
    $br!.forEach((v)=>{
      if(v.id.includes('s_ss'))
        $b.push(v)
    })

    for(let i = 0; i < $h.length; i++){
      const header = parseDisciplineHeader($h[i].text.trim())
      if (!header.name) continue
      const examAutoId = $h[i].querySelector('[data-ss-exam-auto-id]')?.getAttribute('data-ss-exam-auto-id') ?? '0'

      const kms: KM[] = []
      const examMarks: Mark[] = []
      const resultMarks: Mark[] = []
      const $trs = $b[i].querySelectorAll('tr')
      let sredBall = ''
      $trs.shift()
      $trs.shift()
      for(let k of $trs){
        if(ShouldSkipKm(k.text)) {
          continue
        }
        if(k.text.includes('Балл текущего контроля:')){
          sredBall = k.text.replace('Балл текущего контроля:', '').trim()
        } else if(IsExamOrResult(k.text)){
          const promOrResult = k.text.includes('Промежуточная аттестация') //true - prom
          const rawMark = k.childNodes[3].text.trim()
          const retake1 = rawMark.includes('ППА1 - ') ? rawMark.split('ППА1 - ')[1] : '' //ППА2 - -
          const retake2 = retake1 != '' && retake1.includes('ППА2 - ') ? retake1.split('ППА2 - ')[1] :  ''
          const redSession = retake2 != '' && retake2.includes('КС - ') ? retake2.split('КС - ')[1] : ''

          const currentMark: Mark = {
            mark: rawMark.charAt(0) == '' ? '-' : rawMark.charAt(0),
            date: promOrResult ? rawMark.split(')')[0].split('(')[1] : '',
            type: 'CURRENT'
          }
          if(promOrResult)
            examMarks.push(currentMark)
          else
            resultMarks.push(currentMark)

          if(retake1 != ''){
            const retake1Mark: Mark = {
              mark: retake1.charAt(0),
              date: promOrResult ? retake1.split(')')[0].split('(')[1] : '-',
              type: 'RETAKE_EXAM_1'
            }

            if(promOrResult)
              examMarks.push(retake1Mark)
            else
              resultMarks.push(retake1Mark)

            if(retake2 != ''){
              const retake2Mark: Mark = {
                mark: retake2.includes('- ') ? retake2.charAt(2) : retake2.charAt(0),
                date: promOrResult ? retake2.split(')')[0].split('(')[1] : '-',
                type: 'RETAKE_EXAM_2'
              }

              if(promOrResult)
                examMarks.push(retake2Mark)
              else
                resultMarks.push(retake2Mark)

            }
            if(redSession != ''){
              const redSessionMark: Mark = {
                mark: redSession.charAt(0),
                date: promOrResult ? redSession.split(')')[0].split('(')[1] : '-',
                type: 'RED_SESSION'
              }

              if(promOrResult)
                examMarks.push(redSessionMark)
              else
                resultMarks.push(redSessionMark)

            }
          }
        } else {
          let kmWeek = "-"
          try {
            kmWeek = k.childNodes[5].text
          } catch (e:any){
            console.warn('kmWeek trouble! ' + e.toString())
          }
          let kmWeight = "-"
          try {
            kmWeight = k.childNodes[3].text
          } catch (e:any){
            console.warn('kmWeight trouble! ' + e.toString())
          }
          let kmName = " "
          try {
            kmName = k.childNodes[1].text
          } catch (e:any){
            console.warn('kmName trouble! ' + e.toString())
          }
          if (kmName.includes("(критерии)")){
            kmName = kmName.replace("   (критерии)", "")
          }
          const km: KM = {
            marks:[],
            week: kmWeek,
            weight: kmWeight,
            name: kmName
          }
          let rawKmMark = ' '
          try {
             rawKmMark = k.childNodes[7].text.trim()
          } catch (e:any){
            console.warn('rawKmMark trouble! ' + e.toString())
          }

          const retake = rawKmMark.includes('Пересдана:') ? rawKmMark.split('Пересдана:')[1] : ''
          const notCounted = rawKmMark.includes('Не учитывается:') ? rawKmMark.split('Не учитывается:')[1] : ''
          const currentMark: Mark = {
            mark: rawKmMark.charAt(0) == '' ? '-' : rawKmMark.charAt(0),
            date:rawKmMark.split(')')[0].split(' (')[1],
            type: 'CURRENT'
          }

          km.marks.push(currentMark)
          if(retake != ''){
            const retakeMark: Mark = {
              mark: retake.charAt(1),
              date: retake.split(' (')[1].replace(')', ''),
              type: 'RETAKE'
            }
            km.marks.push(retakeMark)
          }
          if(notCounted != ''){
            const notCountedMark: Mark = {
              mark: notCounted.charAt(1),
              date: notCounted.split(' (')[1].replace(')', ''),
              type: 'NOT_TAKEN_INTO_ACCOUNT'
            }
            km.marks.push(notCountedMark)
          }
          kms.push(km)
        }
      }
      disciplines.push({
        ...header,
        kms,
        examMarks,
        resultMarks,
        sredBall,
        examAutoId
      })
    }
    console.timeEnd('ParsMarkTable')
    return {
        disciplines,
        semesterName: $.querySelector('#div-Student_SemesterSheet__Mark')!.querySelector('span')!.text.trim(),
        semesterID: semId
      } as BARSMarks
    } catch (e: any){
      try {
        return {
          disciplines,
          semesterName: " ",
          semesterID: semId
        } as BARSMarks
      }catch (e) {
        if(isBARSError(e)) return e
        return CreateBARSError('MARK_TABLE_PARSER_FAIL')
      }
  }
}
