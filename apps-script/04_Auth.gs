/**
 * IBA PRACTICE CONTROL — Autentifikatsiya, sessiya va rozilik moduli
 */

function getPublicSettings_(settings) {
  const s = settings || getSettings_();
  return {
    gpsEnabled: Boolean(s.GPS_ENABLED),
    livenessEnabled: Boolean(s.LIVENESS_ENABLED),
    faceMatchThreshold: Number(s.FACE_MATCH_THRESHOLD),
    reentryPolicy: s.REENTRY_POLICY || 'SINGLE_CYCLE',
    googleMapsApiKey: s.GOOGLE_MAPS_API_KEY || ''
  };
}

function loginUser_(payload) {
  const login = String((payload && payload.login) || '').trim();
  const password = String((payload && payload.password) || '');

  if (!login || !password) {
    throw new Error('Login va parolni kiriting.');
  }

  const props = PropertiesService.getScriptProperties();
  const adminLogin = String(props.getProperty(APP_CONFIG.PROP_KEYS.ADMIN_LOGIN) || APP_CONFIG.DEFAULT_ADMIN_LOGIN).trim();
  const adminHash = props.getProperty(APP_CONFIG.PROP_KEYS.ADMIN_PASSWORD_HASH);

  // 1. Admin tekshiruvi
  if (login.toLowerCase() === adminLogin.toLowerCase()) {
    if (!adminHash || !verifyPassword_(password, adminHash)) {
      writeAuditLog_(login, 'LOGIN_FAILED', 'Admin noto\'g\'ri parol kiritdi');
      throw new Error('Login yoki parol noto\'g\'ri.');
    }
    const token = createSessionToken_({
      sub: 'ADMIN',
      role: 'ADMIN',
      login: adminLogin,
      fio: 'Tizim Administratori',
      group: 'ADMIN'
    });
    writeAuditLog_(adminLogin, 'ADMIN_LOGIN', 'Admin tizimga kirdi');
    return {
      token: token,
      user: {
        id: 'ADMIN',
        role: 'ADMIN',
        login: adminLogin,
        fio: 'Tizim Administratori',
        group: 'ADMIN'
      },
      publicSettings: getPublicSettings_()
    };
  }

  // 2. Talaba tekshiruvi
  const student = findStudentByLogin_(login);
  if (!student || student.STATUS === 'DELETED') {
    writeAuditLog_(login, 'LOGIN_FAILED', 'Login topilmadi');
    throw new Error('Login yoki parol noto\'g\'ri.');
  }
  if (student.STATUS === 'BLOCKED') {
    writeAuditLog_(student.LOGIN, 'LOGIN_BLOCKED', 'Bloklangan talaba kirishga urindi');
    throw new Error('Sizning akkauntingiz vaqtincha bloklangan. Administratorga murojaat qiling.');
  }
  if (!verifyPassword_(password, String(student.PASSWORD_HASH || ''))) {
    writeAuditLog_(student.LOGIN, 'LOGIN_FAILED', 'Noto\'g\'ri parol');
    throw new Error('Login yoki parol noto\'g\'ri.');
  }

  const token = createSessionToken_({
    sub: String(student.ID),
    role: 'STUDENT',
    login: String(student.LOGIN),
    fio: String(student.FIO),
    group: String(student.GROUP)
  });

  writeAuditLog_(student.LOGIN, 'STUDENT_LOGIN', {
    studentId: student.ID,
    group: student.GROUP
  });

  const settings = getSettings_();
  return {
    token: token,
    user: {
      id: String(student.ID),
      role: 'STUDENT',
      login: String(student.LOGIN),
      fio: String(student.FIO),
      group: String(student.GROUP),
      status: String(student.STATUS),
      hasFaceTemplate: Boolean(String(student.FACE_TEMPLATE || '').trim()),
      hasConsent: Boolean(String(student.CONSENT_AT || '').trim()),
      refPhotoId: String(student.REF_PHOTO_ID || '')
    },
    publicSettings: getPublicSettings_(settings),
    initialDashboard: buildStudentDashboardData_(student, settings)
  };
}

function getSessionProfile_(token) {
  const session = requireAuth_(token);
  const settings = getSettings_();
  if (session.role === 'ADMIN') {
    return {
      user: {
        id: 'ADMIN',
        role: 'ADMIN',
        login: session.login,
        fio: 'Tizim Administratori',
        group: 'ADMIN'
      },
      publicSettings: getPublicSettings_(settings)
    };
  }

  const student = session._student;
  return {
    user: {
      id: String(student.ID),
      role: 'STUDENT',
      login: String(student.LOGIN),
      fio: String(student.FIO),
      group: String(student.GROUP),
      status: String(student.STATUS),
      hasFaceTemplate: Boolean(String(student.FACE_TEMPLATE || '').trim()),
      hasConsent: Boolean(String(student.CONSENT_AT || '').trim()),
      refPhotoId: String(student.REF_PHOTO_ID || '')
    },
    publicSettings: getPublicSettings_(settings),
    initialDashboard: buildStudentDashboardData_(student, settings)
  };
}

function saveBiometricConsent_(token, payload) {
  return withScriptLock_(function () {
    const session = requireAuth_(token, 'STUDENT');
    if (!payload || payload.accepted !== true) {
      throw new Error('Biometrik va GPS ma\'lumotlarini qayta ishlashga rozilik tasdiqlanmadi.');
    }
    const student = findStudentById_(session.sub);
    if (!student) throw new Error('Talaba topilmadi.');
    const now = nowTashkent_();
    const consentValue = now.dateStr + ' ' + now.timeStr;
    updateRowByIndex_(APP_CONFIG.SHEETS.STUDENTS, student._rowIndex, {
      CONSENT_AT: consentValue
    });
    writeAuditLog_(student.LOGIN, 'BIOMETRIC_CONSENT_ACCEPTED', {
      studentId: student.ID,
      consentAt: consentValue
    });
    return { ok: true, consentAt: consentValue };
  });
}

function changeAdminPassword_(token, payload) {
  return withScriptLock_(function () {
    const session = requireAuth_(token, 'ADMIN');
    const currentPassword = String((payload && payload.currentPassword) || '');
    const newPassword = String((payload && payload.newPassword) || '');
    if (newPassword.length < 6) {
      throw new Error('Yangi parol kamida 6 ta belgidan iborat bo\'lishi kerak.');
    }
    const props = PropertiesService.getScriptProperties();
    const adminHash = props.getProperty(APP_CONFIG.PROP_KEYS.ADMIN_PASSWORD_HASH);
    if (!verifyPassword_(currentPassword, adminHash)) {
      throw new Error('Joriy admin paroli noto\'g\'ri.');
    }
    props.setProperty(APP_CONFIG.PROP_KEYS.ADMIN_PASSWORD_HASH, hashPassword_(newPassword));
    writeAuditLog_(session.login, 'ADMIN_PASSWORD_CHANGED', 'Admin paroli muvaffaqiyatli o\'zgartirildi');
    return { ok: true, message: 'Admin paroli yangilandi.' };
  });
}
