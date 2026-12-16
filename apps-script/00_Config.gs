/**
 * IBA PRACTICE CONTROL — Konfiguratsiya va konstantalar
 * Xalqaro Innovatsion Tibbiyot Texnikumi
 */

const APP_CONFIG = {
  APP_NAME: 'IBA PRACTICE CONTROL',
  SLOGAN: 'Talabalar amaliyoti — Face ID, GPS va avtomatik nazorat.',
  INSTITUTION: 'Xalqaro Innovatsion Tibbiyot Texnikumi',
  TIMEZONE: 'Asia/Tashkent',
  DRIVE_FOLDER_NAME: 'IBA_PRACTICE_PHOTOS',
  SESSION_TTL_SECONDS: 60 * 60 * 12, // 12 soat
  LOCK_TIMEOUT_MS: 30000,
  PASSWORD_ITERATIONS: 150, // GAS V8 tez va xavfsiz iteratsiya (100+ talaba batch uchun optimal)
  DEFAULT_ADMIN_LOGIN: 'admin',
  DEFAULT_ADMIN_PASS: 'IBA_Admin_2026!',
  SHEETS: {
    STUDENTS: 'STUDENTS',
    GROUPS: 'GROUPS',
    ATTENDANCE: 'ATTENDANCE',
    SETTINGS: 'SETTINGS',
    AUDIT_LOGS: 'AUDIT_LOGS'
  },
  HEADERS: {
    STUDENTS: [
      'ID',
      'FIO',
      'GROUP',
      'LOGIN',
      'PASSWORD_HASH',
      'FACE_TEMPLATE',
      'STATUS',
      'CREATED_AT',
      'CONSENT_AT',
      'REENTRY_APPROVED_DATE',
      'REF_PHOTO_ID'
    ],
    GROUPS: [
      'GROUP_ID',
      'GROUP_NAME',
      'STUDENT_COUNT',
      'DESCRIPTION',
      'CREATED_AT'
    ],
    ATTENDANCE: [
      'ID',
      'STUDENT_ID',
      'FIO',
      'GROUP',
      'DATE',
      'TYPE',
      'TIME',
      'LATITUDE',
      'LONGITUDE',
      'GPS_ACCURACY',
      'PHOTO_URL',
      'FACE_VERIFIED',
      'GPS_STATUS',
      'MAPS_URL',
      'MATCH_DISTANCE',
      'LIVENESS_PASSED',
      'DURATION_TEXT',
      'TELEGRAM_SENT',
      'TELEGRAM_ERROR',
      'CLIENT_REQ_ID'
    ],
    SETTINGS: [
      'GPS_ENABLED',
      'TELEGRAM_ENABLED',
      'TELEGRAM_ADMIN_ID',
      'FACE_MATCH_THRESHOLD',
      'LIVENESS_ENABLED',
      'REENTRY_POLICY',
      'GOOGLE_MAPS_API_KEY'
    ],
    AUDIT_LOGS: [
      'ID',
      'USER',
      'ACTION',
      'DATE',
      'TIME',
      'DETAILS'
    ]
  },
  DEFAULT_SETTINGS: {
    GPS_ENABLED: true,
    TELEGRAM_ENABLED: false,
    TELEGRAM_ADMIN_ID: '',
    FACE_MATCH_THRESHOLD: 0.48,
    LIVENESS_ENABLED: true,
    REENTRY_POLICY: 'SINGLE_CYCLE', // SINGLE_CYCLE | ALLOW_REENTRY
    GOOGLE_MAPS_API_KEY: ''
  },
  PROP_KEYS: {
    SPREADSHEET_ID: 'SPREADSHEET_ID',
    DRIVE_FOLDER_ID: 'DRIVE_FOLDER_ID',
    AUTH_HMAC_SECRET: 'AUTH_HMAC_SECRET',
    ADMIN_LOGIN: 'ADMIN_LOGIN',
    ADMIN_PASSWORD_HASH: 'ADMIN_PASSWORD_HASH',
    TELEGRAM_BOT_TOKEN: 'TELEGRAM_BOT_TOKEN'
  }
};
