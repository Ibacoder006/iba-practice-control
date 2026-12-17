/**
 * IBA PRACTICE CONTROL — Davomat (KELDI / KETDI) server logikasi va talaba kabineti
 */

function parseTimeToSeconds_(timeStr) {
  const s = normalizeTimeStr_(timeStr);
  const m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3] || '0', 10);
}

function formatDurationUz_(totalSeconds) {
  if (totalSeconds === null || totalSeconds < 0) return '';
  const minsTotal = Math.floor(totalSeconds / 60);
  const hours = Math.floor(minsTotal / 60);
  const mins = minsTotal % 60;
  if (hours > 0) {
    return hours + ' soat ' + mins + ' daqiqa';
  }
  return mins + ' daqiqa';
}

function getStudentTodayRecordsInternal_(studentId, dateStr) {
  const all = readAllRows_(APP_CONFIG.SHEETS.ATTENDANCE);
  const targetId = String(studentId);
  const targetDate = normalizeDateStr_(dateStr);
  const list = [];

  for (let i = 0; i < all.length; i++) {
    const r = all[i];
    if (String(r.STUDENT_ID) !== targetId) continue;
    if (normalizeDateStr_(r.DATE) !== targetDate) continue;
    list.push({
      id: String(r.ID),
      studentId: String(r.STUDENT_ID),
      fio: String(r.FIO),
      group: String(r.GROUP),
      date: normalizeDateStr_(r.DATE),
      type: String(r.TYPE || '').trim().toUpperCase(),
      time: normalizeTimeStr_(r.TIME),
      latitude: r.LATITUDE !== '' ? String(r.LATITUDE) : '',
      longitude: r.LONGITUDE !== '' ? String(r.LONGITUDE) : '',
      gpsAccuracy: r.GPS_ACCURACY !== '' ? String(r.GPS_ACCURACY) : '',
      photoUrl: String(r.PHOTO_URL || ''),
      faceVerified: String(r.FACE_VERIFIED || ''),
      gpsStatus: String(r.GPS_STATUS || ''),
      mapsUrl: String(r.MAPS_URL || ''),
      durationText: String(r.DURATION_TEXT || ''),
      telegramSent: String(r.TELEGRAM_SENT || '') === 'TRUE',
      telegramError: String(r.TELEGRAM_ERROR || ''),
      clientReqId: String(r.CLIENT_REQ_ID || '')
    });
  }

  list.sort(function (a, b) {
    return (parseTimeToSeconds_(a.time) || 0) - (parseTimeToSeconds_(b.time) || 0);
  });
  return list;
}

function determineNextAttendanceState_(todayRecords, student, settings, todayStr) {
  if (!todayRecords || todayRecords.length === 0) {
    return { nextType: 'KELDI', canCheckIn: true, reason: '' };
  }
  const last = todayRecords[todayRecords.length - 1];
  if (last.type === 'KELDI') {
    return { nextType: 'KETDI', canCheckIn: true, openKeldiRecord: last, reason: '' };
  }
  // last.type === 'KETDI'
  const reentryAllowed = (settings.REENTRY_POLICY === 'ALLOW_REENTRY') ||
    (normalizeDateStr_(student.REENTRY_APPROVED_DATE) === todayStr);
  if (reentryAllowed) {
    return {
      nextType: 'KELDI',
      canCheckIn: true,
      usedOneTimeApproval: normalizeDateStr_(student.REENTRY_APPROVED_DATE) === todayStr && settings.REENTRY_POLICY !== 'ALLOW_REENTRY',
      reason: ''
    };
  }
  return {
    nextType: 'COMPLETED',
    canCheckIn: false,
    reason: 'Bugungi amaliyot yakunlangan (KELDI va KETDI qayd etilgan). Qayta KELDI qilish faqat administrator ruxsati bilan mumkin.'
  };
}

function summarizeTodayAttendance_(todayRecords) {
  let firstKeldi = null;
  let lastKetdi = null;
  let totalSeconds = 0;
  let openKeldiSec = null;

  for (let i = 0; i < todayRecords.length; i++) {
    const r = todayRecords[i];
    const sec = parseTimeToSeconds_(r.time);
    if (r.type === 'KELDI') {
      if (!firstKeldi) firstKeldi = r.time;
      openKeldiSec = sec;
    } else if (r.type === 'KETDI') {
      lastKetdi = r.time;
      if (openKeldiSec !== null && sec !== null && sec >= openKeldiSec) {
        totalSeconds += (sec - openKeldiSec);
      }
      openKeldiSec = null;
    }
  }

  let statusCode = 'NOT_ARRIVED';
  let statusLabel = 'Hali kelmagan';
  if (todayRecords.length > 0) {
    const lastType = todayRecords[todayRecords.length - 1].type;
    if (lastType === 'KELDI') {
      statusCode = 'IN_PRACTICE';
      statusLabel = 'Amaliyotda (KELDI)';
    } else {
      statusCode = 'COMPLETED';
      statusLabel = 'Amaliyotdan ketgan (KETDI)';
    }
  }

  return {
    statusCode: statusCode,
    statusLabel: statusLabel,
    keldiTime: firstKeldi || '',
    ketdiTime: lastKetdi || '',
    totalDurationSeconds: totalSeconds,
    totalDurationText: totalSeconds > 0 ? formatDurationUz_(totalSeconds) : (firstKeldi && !lastKetdi ? 'Davom etmoqda...' : '0 daqiqa')
  };
}

function submitFaceAttendance_(token, payload) {
  return withScriptLock_(function () {
    const session = requireAuth_(token, 'STUDENT');
    const student = session._student;
    if (!student || student.STATUS !== 'ACTIVE') {
      throw new Error('Talaba faol holatda emas.');
    }
    if (!String(student.CONSENT_AT || '').trim()) {
      throw new Error('CONSENT_REQUIRED: Biometrik ma\'lumotlarni qayta ishlashga rozilik berilmagan.');
    }

    const settings = getSettings_();
    const now = nowTashkent_();
    const clientReqId = String((payload && payload.clientRequestId) || '').trim();
    const todayRecords = getStudentTodayRecordsInternal_(student.ID, now.dateStr);

    // 0. Bir vaqtda ikki marta bosilish (idempotency) tekshiruvi
    if (clientReqId) {
      const dupReq = todayRecords.find(function (r) { return r.clientReqId && r.clientReqId === clientReqId; });
      if (dupReq) {
        writeAuditLog_(student.LOGIN, 'ATTENDANCE_DUPLICATE_REQ_IGNORED', { clientReqId: clientReqId });
        throw new Error('DUPLICATE_REQUEST: Ushbu davomat so‘rovi allaqachon qayd etilgan.');
      }
    }

    const state = determineNextAttendanceState_(todayRecords, student, settings, now.dateStr);

    if (!state.canCheckIn) {
      writeAuditLog_(student.LOGIN, 'ATTENDANCE_BLOCKED_DUPLICATE', state.reason);
      throw new Error('ALREADY_CHECKED_OUT: ' + state.reason);
    }

    if (todayRecords.length > 0) {
      const lastRec = todayRecords[todayRecords.length - 1];
      const lastSec = parseTimeToSeconds_(lastRec.time);
      const nowSec = parseTimeToSeconds_(now.timeStr);
      if (lastSec !== null && nowSec !== null && Math.abs(nowSec - lastSec) < 5) {
        writeAuditLog_(student.LOGIN, 'ATTENDANCE_DOUBLE_TAP_BLOCKED', { lastTime: lastRec.time, nowTime: now.timeStr });
        throw new Error('DUPLICATE_TAP: Ketma-ket juda tez bosildi. Bir necha soniyadan so‘ng urinib ko‘ring.');
      }
    }

    // 1. Face ID va Liveness server tasdiqlash
    let faceCheck;
    try {
      faceCheck = verifyStudentFaceAndLiveness_(
        student,
        payload && payload.descriptor,
        payload && payload.liveness,
        settings
      );
    } catch (err) {
      writeAuditLog_(student.LOGIN, 'FACE_CHECK_ERROR', String(err.message || err));
      throw err;
    }

    if (!faceCheck.matched) {
      writeAuditLog_(student.LOGIN, 'FACE_MISMATCH_REJECTED', {
        minDistance: faceCheck.minDistance,
        threshold: faceCheck.threshold,
        attemptedType: state.nextType
      });
      throw new Error(
        'FACE_MISMATCH: Yuzingiz bazadagi shablon bilan mos kelmadi (Masofa: ' +
        faceCheck.minDistance + ', Ruxsat etilgan chegara: ' + faceCheck.threshold + ').'
      );
    }

    // 2. Rasmni saqlash (original nusxa Drive da)
    if (!payload || !payload.photoBase64) {
      throw new Error('Tasdiqlash rasmi yuborilmadi.');
    }
    const photoFilename = student.LOGIN + '_' + state.nextType + '_' + now.dateKey + '_' + now.timeStr.replace(/:/g, '-') + '.jpg';
    const photoBlob = decodeBase64PhotoToBlob_(payload.photoBase64, photoFilename);
    const savedPhoto = savePrivatePhotoToDrive_(photoBlob, [now.dateKey, student.GROUP]);

    // 3. GPS koordinatalari (faqat tekshiruv paytida va sozlama yoqilgan bo'lsa)
    let lat = '';
    let lng = '';
    let acc = '';
    let gpsStatus = 'DISABLED';
    let mapsUrl = '';

    if (settings.GPS_ENABLED) {
      const gps = payload.gps || {};
      const parsedLat = Number(gps.latitude);
      const parsedLng = Number(gps.longitude);
      if (gps && gps.latitude !== undefined && gps.longitude !== undefined &&
          gps.latitude !== null && gps.longitude !== null &&
          gps.latitude !== '' && gps.longitude !== '' &&
          isFinite(parsedLat) && isFinite(parsedLng) &&
          Math.abs(parsedLat) <= 90 && Math.abs(parsedLng) <= 180) {
        lat = String(Math.round(parsedLat * 1000000) / 1000000);
        lng = String(Math.round(parsedLng * 1000000) / 1000000);
        acc = isFinite(Number(gps.accuracy)) ? String(Math.round(Number(gps.accuracy))) : '';
        gpsStatus = 'OK';
        mapsUrl = 'https://www.google.com/maps?q=' + lat + ',' + lng;
      } else {
        gpsStatus = String(payload.gpsStatus || 'DENIED').toUpperCase();
      }
    }

    // 4. Davomiylikni hisoblash (KETDI bo'lsa)
    let keldiTimeForMsg = '';
    let durationText = '';
    if (state.nextType === 'KETDI' && state.openKeldiRecord) {
      keldiTimeForMsg = state.openKeldiRecord.time;
      const startSec = parseTimeToSeconds_(keldiTimeForMsg);
      const endSec = parseTimeToSeconds_(now.timeStr);
      if (startSec !== null && endSec !== null && endSec >= startSec) {
        durationText = formatDurationUz_(endSec - startSec);
      }
    }

    // 5. Telegram xabari (yuqori sifatli rasm Blob bilan; xato bo'lsa davomat bekor qilinmaydi!)
    const telegramRes = sendTelegramNotification_({
      type: state.nextType,
      fio: String(student.FIO),
      group: String(student.GROUP),
      date: now.dateStr,
      time: now.timeStr,
      keldiTime: keldiTimeForMsg,
      durationText: durationText,
      latitude: lat,
      longitude: lng,
      gpsAccuracy: acc,
      gpsStatus: gpsStatus
    }, photoBlob, settings);

    // 6. Google Sheets ga yozish
    const recordId = 'ATT_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    appendRows_(APP_CONFIG.SHEETS.ATTENDANCE, [{
      ID: recordId,
      STUDENT_ID: String(student.ID),
      FIO: String(student.FIO),
      GROUP: String(student.GROUP),
      DATE: now.dateStr,
      TYPE: state.nextType,
      TIME: now.timeStr,
      LATITUDE: lat,
      LONGITUDE: lng,
      GPS_ACCURACY: acc,
      PHOTO_URL: savedPhoto.photoUrl,
      FACE_VERIFIED: 'TRUE',
      GPS_STATUS: gpsStatus,
      MAPS_URL: mapsUrl,
      MATCH_DISTANCE: String(faceCheck.minDistance),
      LIVENESS_PASSED: settings.LIVENESS_ENABLED ? 'TRUE' : 'SKIPPED',
      DURATION_TEXT: durationText,
      TELEGRAM_SENT: telegramRes.sent ? 'TRUE' : 'FALSE',
      TELEGRAM_ERROR: telegramRes.sent ? '' : String(telegramRes.reason || ''),
      CLIENT_REQ_ID: clientReqId
    }]);

    // Agar bir martalik qayta kirish ruxsatidan foydalanilgan bo'lsa, uni yopamiz
    if (state.usedOneTimeApproval) {
      updateRowByIndex_(APP_CONFIG.SHEETS.STUDENTS, student._rowIndex, {
        REENTRY_APPROVED_DATE: ''
      });
    }

    // 7. Audit Log
    writeAuditLog_(student.LOGIN, 'ATTENDANCE_' + state.nextType, {
      recordId: recordId,
      group: student.GROUP,
      time: now.timeStr,
      gpsStatus: gpsStatus,
      matchDistance: faceCheck.minDistance,
      telegramSent: telegramRes.sent,
      telegramError: telegramRes.reason || ''
    });

    return {
      ok: true,
      record: {
        id: recordId,
        type: state.nextType,
        fio: String(student.FIO),
        group: String(student.GROUP),
        date: now.dateStr,
        time: now.timeStr,
        keldiTime: keldiTimeForMsg,
        durationText: durationText,
        latitude: lat,
        longitude: lng,
        gpsAccuracy: acc,
        gpsStatus: gpsStatus,
        mapsUrl: mapsUrl,
        photoFileId: savedPhoto.fileId,
        matchDistance: faceCheck.minDistance,
        telegramSent: telegramRes.sent,
        telegramError: telegramRes.reason || ''
      },
      dashboard: buildStudentDashboardData_(student, settings)
    };
  });
}

function buildStudentDashboardData_(student, settingsObj) {
  const settings = settingsObj || getSettings_();
  const now = nowTashkent_();

  const allAttendance = readAllRows_(APP_CONFIG.SHEETS.ATTENDANCE);
  const myHistory = [];
  const todayRecords = [];

  for (let i = 0; i < allAttendance.length; i++) {
    const r = allAttendance[i];
    if (String(r.STUDENT_ID) !== String(student.ID)) continue;
    const item = {
      id: String(r.ID),
      date: normalizeDateStr_(r.DATE),
      type: String(r.TYPE || '').trim().toUpperCase(),
      time: normalizeTimeStr_(r.TIME),
      latitude: r.LATITUDE !== '' ? String(r.LATITUDE) : '',
      longitude: r.LONGITUDE !== '' ? String(r.LONGITUDE) : '',
      gpsAccuracy: r.GPS_ACCURACY !== '' ? String(r.GPS_ACCURACY) : '',
      gpsStatus: String(r.GPS_STATUS || ''),
      mapsUrl: String(r.MAPS_URL || ''),
      photoFileId: String(r.PHOTO_URL || '').replace(/^drive:\/\//, ''),
      faceVerified: String(r.FACE_VERIFIED || '') === 'TRUE',
      durationText: String(r.DURATION_TEXT || ''),
      telegramSent: String(r.TELEGRAM_SENT || '') === 'TRUE'
    };
    myHistory.push(item);
    if (item.date === now.dateStr) {
      todayRecords.push(item);
    }
  }

  todayRecords.sort(function (a, b) {
    return (parseTimeToSeconds_(a.time) || 0) - (parseTimeToSeconds_(b.time) || 0);
  });

  myHistory.reverse();

  const todaySummary = summarizeTodayAttendance_(todayRecords);
  const nextState = determineNextAttendanceState_(todayRecords, student, settings, now.dateStr);

  return {
    student: {
      id: String(student.ID),
      fio: String(student.FIO),
      group: String(student.GROUP),
      login: String(student.LOGIN),
      status: String(student.STATUS),
      hasFaceTemplate: Boolean(String(student.FACE_TEMPLATE || '').trim()),
      hasConsent: Boolean(String(student.CONSENT_AT || '').trim()),
      consentAt: String(student.CONSENT_AT || ''),
      refPhotoId: String(student.REF_PHOTO_ID || '')
    },
    todayDate: now.dateStr,
    todaySummary: todaySummary,
    nextAction: nextState,
    history: myHistory.slice(0, 100),
    publicSettings: getPublicSettings_(settings)
  };
}

function getStudentDashboard_(token) {
  const session = requireAuth_(token, 'STUDENT');
  return buildStudentDashboardData_(session._student);
}
