import { Dimensions } from "react-native";

export const APP_STORE_PAGES = {
  android: {name: 'Google Play', url: 'https://play.google.com/store/apps/details?id=com.mpeiapp'},
  ios: {name: 'App Store', url: 'https://apps.apple.com/ru/app/mpeiapp/id1618910681'},
} as const;

export const URLS = {
  BARS_MAIN: 'https://bars.mpei.ru/bars_web/',
  BARS_MULTI_ACCOUNT: 'https://bars.mpei.ru/bars_web/ST/Student/ListStudent',
  BARS_TASKS:  'https://bars.mpei.ru/bars_web/ST_Study/StudentTask/ListStudent__StudentTask?studentID=',
  BARS_REPORTS:  'https://bars.mpei.ru/bars_web/ST_Study/StudentReport/ListStudent__StudentReport?studentID=',
  BARS_QUESTIONNAIRES: 'https://bars.mpei.ru/bars_web/US_Q/QuestionnaireAnswer/ListQuestionnaireAnswer?ac=public%5C',
  BARS_BOOKS: 'https://bars.mpei.ru/bars_web/ST_LIB/BookCopy/ListStudent__BookCopy?studentID=',
  BARS_RECORD_BOOK:  'https://bars.mpei.ru/bars_web/ST_LK/RecordBook/ListStudent__RecordBook?studentID=',
  BARS_STIPENDS: 'https://bars.mpei.ru/bars_web/ST_LK/ScholarshipEvent/ListStudent__ScholarshipEvent?studentID=',
  BARS_ORDERS: 'https://bars.mpei.ru/bars_web/ST_LK/Order/ListStudent__Order?studentID=',
  BARS_SCHEDULE: 'https://bars.mpei.ru/bars_web/Timetable/RUZ/Timetable?rt=3&name=',
  BARS_TEACHER_SCHEDULE: 'https://bars.mpei.ru/bars_web/Timetable/RUZ/Timetable?rt=1&lec_oid=',
  BARS_SEMESTER: 'https://bars.mpei.ru/bars_web/ST_Study/Student_SemesterSheet/_PartialListStudent_SemesterSheet__Mark?studentID=',
  BARS_SKIPPED_CLASSES: 'https://bars.mpei.ru/bars_web/ST_Study/Lesson__Student/ListStudent__Lesson__Student?studentID=',
  BARS_QR_PRESENCE: 'https://bars.mpei.ru/bars_web/?ReturnUrl=https%3A%2F%2Fbars.mpei.ru%2Fbars_web%2FQR%2FPresence%2FConfirm%3FqrID%3D',
  BARS_REQUEST_CODE: 'https://bars.mpei.ru/bars_web/Auth/JSON_SendAF2_Code',
  BARS_LOGIN_CODE: 'https://bars.mpei.ru/bars_web/Auth/LoginCode',

  HM_LIST_GROUP: 'https://bars.mpei.ru/bars_web/StudyGroup/StudyGroup/ListStudyGroup',
  HM_STUDENT_LIST: 'https://bars.mpei.ru/bars_web/StudyGroup/Student/ListStudyGroup__Students?sgID=',
  HM_LESSON_SKIP: 'https://bars.mpei.ru/bars_web/ST_Study/LessonSkip/_PartialListStudent__LessonSkip?studentID=',
  HM_REPORTS: 'https://bars.mpei.ru/bars_web/Report/ListReport',

  MAIL_LEGACY: 'https://legacy.mpei.ru',
  MAIL_MODERN: 'https://mail.mpei.ru',
  PROMETHEUS_STUDENT: 'https://dot.mpei.ac.ru/close/students/info.asp'
}

export type BARSBrowserProfile = Readonly<{
  'sec-ch-ua': string
  'user-agent': string
}>

/** Desktop browser identities used consistently throughout one BARS session. */
export const BARS_BROWSER_PROFILES: readonly BARSBrowserProfile[] = [
  {
    'sec-ch-ua': `"Chromium";v="112", "YaBrowser";v="23", "Not:A-Brand";v="99"`,
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/112.0.0.0 YaBrowser/23.5.4.674 Yowser/2.5 Safari/537.36',
  },
  {
    'sec-ch-ua': `"Chromium";v="122", "Not(A:Brand";v="24", "YaBrowser";v="24.4", "Yowser";v="2.5"`,
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 YaBrowser/24.4.0.0 Safari/537.36',
  },
  {
    'sec-ch-ua': `"Chromium";v="130", "YaBrowser";v="24.12", "Not(A:Brand";v="99", "Yowser";v="2.5"`,
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 YaBrowser/24.12.0.0 Safari/537.36',
  },
  {
    'sec-ch-ua': `"Not)A;Brand";v="8", "Chromium";v="138", "YaBrowser";v="25.8", "Yowser";v="2.5"`,
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 YaBrowser/25.8.0.0 Safari/537.36',
  },
  {
    'sec-ch-ua': `"Not;A=Brand";v="8", "Chromium";v="150", "YaBrowser";v="26.8", "Yowser";v="2.5"`,
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 YaBrowser/26.8.0.0 Safari/537.36',
  },
  {
    'sec-ch-ua': `"Chromium";v="152", "Not?A_Brand";v="24", "Microsoft Edge";v="152"`,
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36 Edg/152.0.0.0',
  },
  {
    'sec-ch-ua': `"Google Chrome";v="146", "Chromium";v="146", "Not-A.Brand";v="24"`,
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36',
  },
  {
    'sec-ch-ua': `"Google Chrome";v="149", "Chromium";v="149", "Not_A Brand";v="8"`,
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36',
  },
  {
    'sec-ch-ua': `"Microsoft Edge";v="150", "Chromium";v="150", "Not;A=Brand";v="8"`,
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36 Edg/150.0.0.0',
  },
  {
    'sec-ch-ua': `"Opera";v="121", "Chromium";v="136", "Not.A/Brand";v="8"`,
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36 OPR/121.0.0.0',
  },
]

const DEFAULT_BARS_BROWSER_PROFILE = BARS_BROWSER_PROFILES[0]!

/** Public store pages reuse only the browser identity, never BARS session headers. */
export const CreateAppStoreHeaders = (profile: BARSBrowserProfile) => ({
  ...profile,
  accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
  'accept-language': 'ru,en;q=0.9',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Windows"',
});

const CreateBARSBrowserSpecificHeaders = (
  profile: BARSBrowserProfile,
): Record<string, string> => {
  if (profile['user-agent'].includes('YaBrowser/')) {
    return {'y-browser-experiments': 'NjczMTM3LDAsNTA='}
  }

  return {}
}

export const CreateBARSCommonHttpHeader = (profile: BARSBrowserProfile) => ({
  'accept': '*/*',
  'accept-encoding': 'gzip, deflate, br',
  'accept-language': 'ru,en;q=0.9',
  'content-length': '0',
  'dnt': '1',
  'origin': 'https://bars.mpei.ru',
  'referer': 'https://bars.mpei.ru/',
  ...profile,
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': `"Windows"`,
  'sec-fetch-dest': 'empty',
  'sec-fetch-mode': 'no-cors',
  'sec-fetch-site': 'cross-site',
  ...CreateBARSBrowserSpecificHeaders(profile),
  'credentials': 'include',
})

export const CreateBARSLoginHeader = (profile: BARSBrowserProfile) => ({
  'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
  'accept-encoding': 'gzip, deflate, br',
  'accept-language': 'ru,en;q=0.9',
  'content-type': 'application/json',
  'dnt': '1',
  'origin': 'https://bars.mpei.ru',
  'referer': URLS.BARS_MAIN,
  ...profile,
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': `"Windows"`,
  'sec-fetch-user': '?1',
  'sec-gpc': '1',
})

export const CreateBARSHeaderWithUserId = (user_id: string, profile: BARSBrowserProfile) => ({
  'accept': `text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7`,
  'accept-Encoding': 'gzip, deflate, br, zstd',
  'accept-Language': 'ru,en;q=0.9',
  'cache-Control': 'max-age=0',
  'connection': 'keep-alive',
  'dnt': '1',
  'host': 'bars.mpei.ru',
  'referer': URLS.BARS_MAIN + 'ST_Study/Main/Main?studentID=' + user_id,
  ...profile,
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': `"Windows"`,
  'sec-fetch-dest': 'document',
  'sec-fetch-mode': 'navigate',
  'sec-fetch-site': 'same-origin',
  'sec-fetch-user': '?1',
  'upgrade-insecure-requests': '1',
})

export const CreateBARSQRPresenceHeader = (qr_combined_url: string, profile: BARSBrowserProfile) => ({
  'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
  'accept-encoding': 'gzip, deflate, br, zstd',
  'accept-language': 'ru,en;q=0.9',
  'content-type': 'application/json',
  'dnt': '1',
  'origin': 'https://bars.mpei.ru',
  'referer': qr_combined_url,
  ...profile,
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': `"Windows"`,
  'sec-fetch-user': '?1',
})

// Retained for non-BARS requests that still use the generic legacy headers.
export const COMMON_HTTP_HEADER = CreateBARSCommonHttpHeader(DEFAULT_BARS_BROWSER_PROFILE)
export const LOGIN_HEADER = CreateBARSLoginHeader(DEFAULT_BARS_BROWSER_PROFILE)
export const HEADER_WITH_USER_ID = (user_id: string) => CreateBARSHeaderWithUserId(user_id, DEFAULT_BARS_BROWSER_PROFILE)
export const QR_PRESENCE_HEADER = (qr_combined_url: string) => CreateBARSQRPresenceHeader(qr_combined_url, DEFAULT_BARS_BROWSER_PROFILE)
export const STORAGE_KEYS = {
  CREDENTIALS: 'credentials',
  BARS_BROWSER_PROFILE: 'barsBrowserProfile',
  TEMPORARY_2FA_CODE: 'temporary2FACode',
  THEME: 'theme',
  FRAME: 'frame',
  SCHEDULE: 'schedule',
  MARKS: 'marks',
  STUDENT_INFO: 'studentInfo',
  TASKS: 'tasks',
  REPORTS: 'reports',
  BOOKS: 'books',
  QUESTIONNAIRES: 'questionnaires',
  AUTO_FILL_MANDATORY_QUESTIONNAIRES: 'autoFillMandatoryQuestionnaires',
  STIPENDS: 'stipends',
  ORDERS: 'orders',
  SKIPPED_CLASSES: 'skippedClasses',
  RECORD_BOOK: 'recordBook',
  MAIL: 'mail',
  ADDITIONAL_DATA: 'additionalData',
  VPN_VERIFICATION_STATE: 'vpnVerificationState',
  VPN_DEMO_ACCESS: 'vpnDemoAccess',
  AD_USER_CONSENT: 'adUserConsent',
  AD_PRIVACY_PREFERENCES: 'adPrivacyPreferences'
}

export const TEACHER_RANKS: string[] = [
  'доц.',
  'ассист.',
  'ст.преп.',
  'проф.',
  'зав. каф.'
]
export const SCREEN_SIZE = Dimensions.get('window')
