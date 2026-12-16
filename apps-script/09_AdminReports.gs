/**
 * IBA PRACTICE CONTROL — Admin dashboard, statistika, xarita va himoyalangan rasm moduli
 */

function getAdminDashboard_(token, filters) {
  requireAuth_(token, 'ADMIN');
  const now = nowTashkent_();
  const f = filters || {};
  const targetDate = f.date ? normalizeDateStr_(f.date) : now.dateStr;
  const groupFilter = String(f.group || '').trim();
  const searchFilter = String(f.search || '').trim().toLowerCase();
  const typeFilter = String(f.type || '').trim().toUpperCase();
  const gpsFilter = String(f.gpsFilter || 'ALL').trim().toUpperCase();

  const students = readAllRows_(APP_CONFIG.SHEETS.STUDENTS).filter(function (s) {
    return s.STATUS !== 'DELETED';
  });
  const groups = readAllRows_(APP_CONFIG.SHEETS.GROUPS);
  const allAttendance = readAllRows_(APP_CONFIG.SHEETS.ATTENDANCE);
  const settings = getSettings_();

  // Kunlik statistika (targetDate bo'yicha)
  const activeStudents = students.filter(s => s.STATUS === 'ACTIVE' && (!groupFilter || String(s.GROUP).trim() === groupFilter));
  const studentLatestToday = {};
  const studentKeldiToday = {};
  const studentKetdiToday = {};
  const arrivedMap = {};
  const checkedOutMap = {};
  let withGpsRecords = 0;
  let withoutGpsRecords = 0;
  const hourlyKeldi = {};
  const hourlyKetdi = {};

  const dayRecordsAll = [];

  for (let i = 0; i < allAttendance.length; i++) {
    const r = allAttendance[i];
    const rDate = normalizeDateStr_(r.DATE);
    if (rDate !== targetDate) continue;
    const rGroup = String(r.GROUP || '').trim();
    if (groupFilter && rGroup !== groupFilter) continue;

    const rType = String(r.TYPE || '').trim().toUpperCase();
    const rTime = normalizeTimeStr_(r.TIME);
    const sid = String(r.STUDENT_ID);
    const hasGps = Boolean(r.LATITUDE !== '' && r.LONGITUDE !== '' && r.LATITUDE !== null && r.LONGITUDE !== null);

    const rec = {
      id: String(r.ID),
      studentId: sid,
      fio: String(r.FIO),
      group: rGroup,
      date: rDate,
      type: rType,
      time: rTime,
      latitude: hasGps ? String(r.LATITUDE) : '',
      longitude: hasGps ? String(r.LONGITUDE) : '',
      gpsAccuracy: r.GPS_ACCURACY !== '' ? String(r.GPS_ACCURACY) : '',
      photoFileId: String(r.PHOTO_URL || '').replace(/^drive:\/\//, ''),
      faceVerified: String(r.FACE_VERIFIED || '') === 'TRUE',
      gpsStatus: String(r.GPS_STATUS || (hasGps ? 'OK' : 'N/A')),
      mapsUrl: String(r.MAPS_URL || (hasGps ? ('https://www.google.com/maps?q=' + r.LATITUDE + ',' + r.LONGITUDE) : '')),
      matchDistance: String(r.MATCH_DISTANCE || ''),
      livenessPassed: String(r.LIVENESS_PASSED || ''),
      durationText: String(r.DURATION_TEXT || ''),
      telegramSent: String(r.TELEGRAM_SENT || '') === 'TRUE',
      telegramError: String(r.TELEGRAM_ERROR || ''),
      hasGps: hasGps
    };
    dayRecordsAll.push(rec);

    if (hasGps) withGpsRecords++;
    else withoutGpsRecords++;

    const hourKey = rTime.slice(0, 2);
    if (hourKey) {
      if (rType === 'KELDI') hourlyKeldi[hourKey] = (hourlyKeldi[hourKey] || 0) + 1;
      if (rType === 'KETDI') hourlyKetdi[hourKey] = (hourlyKetdi[hourKey] || 0) + 1;
    }

    if (rType === 'KELDI') {
      arrivedMap[sid] = true;
      if (!studentKeldiToday[sid]) studentKeldiToday[sid] = rec;
    } else if (rType === 'KETDI') {
      checkedOutMap[sid] = true;
      studentKetdiToday[sid] = rec;
    }

    const prev = studentLatestToday[sid];
    if (!prev || (parseTimeToSeconds_(rTime) || 0) >= (parseTimeToSeconds_(prev.time) || 0)) {
      studentLatestToday[sid] = rec;
    }
  }

  let currentlyInPractice = 0;
  Object.keys(studentLatestToday).forEach(function (sid) {
    if (studentLatestToday[sid].type === 'KELDI') currentlyInPractice++;
  });

  const arrivedCount = Object.keys(arrivedMap).length;
  const checkedOutCount = Object.keys(checkedOutMap).length;
  const totalActive = activeStudents.length;
  const notArrivedCount = Math.max(0, totalActive - arrivedCount);

  // Guruhlar bo'yicha statistika
  const groupBreakdown = {};
  activeStudents.forEach(function (st) {
    const g = String(st.GROUP || '').trim();
    if (!groupBreakdown[g]) {
      groupBreakdown[g] = { group: g, total: 0, arrived: 0, inPractice: 0, checkedOut: 0 };
    }
    groupBreakdown[g].total += 1;
    const sid = String(st.ID);
    if (arrivedMap[sid]) groupBreakdown[g].arrived += 1;
    if (checkedOutMap[sid]) groupBreakdown[g].checkedOut += 1;
    if (studentLatestToday[sid] && studentLatestToday[sid].type === 'KELDI') {
      groupBreakdown[g].inPractice += 1;
    }
  });

  // Filtrlangan jadval yozuvlari
  const filteredRecords = dayRecordsAll.filter(function (rec) {
    if (typeFilter && rec.type !== typeFilter) return false;
    if (gpsFilter === 'WITH_GPS' && !rec.hasGps) return false;
    if (gpsFilter === 'WITHOUT_GPS' && rec.hasGps) return false;
    if (searchFilter) {
      const hay = (rec.fio + ' ' + rec.group).toLowerCase();
      if (hay.indexOf(searchFilter) === -1) return false;
    }
    return true;
  });

  filteredRecords.sort(function (a, b) {
    return (parseTimeToSeconds_(b.time) || 0) - (parseTimeToSeconds_(a.time) || 0);
  });

  // Xarita nuqtalari (kelgan va ketgan nuqtalar alohida hamda talaba ma'lumotlari bilan)
  const mapMarkers = filteredRecords.map(function (rec) {
    const keldi = studentKeldiToday[rec.studentId];
    const ketdi = studentKetdiToday[rec.studentId];
    let latNum = rec.latitude ? Number(rec.latitude) : null;
    let lngNum = rec.longitude ? Number(rec.longitude) : null;
    // Agar KETDI va KELDI aynan bir xil koordinatada bo'lsa, xaritada ikkala marker ham bosilishi uchun ~4m ajratish
    if (rec.type === 'KETDI' && keldi && keldi.hasGps && rec.hasGps &&
        String(keldi.latitude) === String(rec.latitude) &&
        String(keldi.longitude) === String(rec.longitude)) {
      latNum = Math.round((latNum + 0.00004) * 1000000) / 1000000;
      lngNum = Math.round((lngNum + 0.00004) * 1000000) / 1000000;
    }
    return {
      id: rec.id,
      studentId: rec.studentId,
      fio: rec.fio,
      group: rec.group,
      type: rec.type,
      time: rec.time,
      keldiTime: keldi ? keldi.time : '',
      ketdiTime: ketdi ? ketdi.time : '',
      latitude: latNum,
      longitude: lngNum,
      gpsAccuracy: rec.gpsAccuracy,
      gpsStatus: rec.gpsStatus,
      mapsUrl: rec.mapsUrl,
      photoFileId: rec.photoFileId,
      hasGps: rec.hasGps
    };
  });

  return {
    targetDate: targetDate,
    todayDate: now.dateStr,
    stats: {
      totalStudents: totalActive,
      blockedStudents: students.filter(s => s.STATUS === 'BLOCKED').length,
      arrivedToday: arrivedCount,
      notArrivedToday: notArrivedCount,
      checkedOutToday: checkedOutCount,
      currentlyInPractice: currentlyInPractice,
      withGpsCount: withGpsRecords,
      withoutGpsCount: withoutGpsRecords
    },
    hourlyStats: {
      keldi: hourlyKeldi,
      ketdi: hourlyKetdi
    },
    groupStats: Object.keys(groupBreakdown).map(k => groupBreakdown[k]),
    groups: groups.map(g => String(g.GROUP_NAME || '').trim()).filter(Boolean),
    records: filteredRecords,
    mapMarkers: mapMarkers,
    publicSettings: getPublicSettings_(settings)
  };
}

function getAdminSettings_(token) {
  requireAuth_(token, 'ADMIN');
  const s = getSettings_();
  const props = PropertiesService.getScriptProperties();
  const botToken = String(props.getProperty(APP_CONFIG.PROP_KEYS.TELEGRAM_BOT_TOKEN) || '').trim();
  const maskedToken = botToken
    ? (botToken.slice(0, 6) + '••••••' + botToken.slice(-4))
    : '';

  return {
    gpsEnabled: s.GPS_ENABLED,
    telegramEnabled: s.TELEGRAM_ENABLED,
    telegramAdminId: s.TELEGRAM_ADMIN_ID,
    telegramTokenConfigured: Boolean(botToken),
    telegramTokenMasked: maskedToken,
    faceMatchThreshold: s.FACE_MATCH_THRESHOLD,
    livenessEnabled: s.LIVENESS_ENABLED,
    reentryPolicy: s.REENTRY_POLICY,
    googleMapsApiKey: s.GOOGLE_MAPS_API_KEY
  };
}

function updateAdminSettings_(token, payload) {
  return withScriptLock_(function () {
    const session = requireAuth_(token, 'ADMIN');
    const p = payload || {};

    const saved = saveSettings_({
      GPS_ENABLED: p.gpsEnabled,
      TELEGRAM_ENABLED: p.telegramEnabled,
      TELEGRAM_ADMIN_ID: p.telegramAdminId,
      FACE_MATCH_THRESHOLD: p.faceMatchThreshold,
      LIVENESS_ENABLED: p.livenessEnabled,
      REENTRY_POLICY: p.reentryPolicy,
      GOOGLE_MAPS_API_KEY: p.googleMapsApiKey
    });

    if (p.telegramBotToken && String(p.telegramBotToken).trim() !== '') {
      const cleanToken = String(p.telegramBotToken).trim();
      PropertiesService.getScriptProperties().setProperty(
        APP_CONFIG.PROP_KEYS.TELEGRAM_BOT_TOKEN,
        cleanToken
      );
    }

    writeAuditLog_(session.login, 'SETTINGS_UPDATED', {
      gpsEnabled: saved.GPS_ENABLED,
      telegramEnabled: saved.TELEGRAM_ENABLED,
      livenessEnabled: saved.LIVENESS_ENABLED,
      faceMatchThreshold: saved.FACE_MATCH_THRESHOLD,
      reentryPolicy: saved.REENTRY_POLICY,
      botTokenUpdated: Boolean(p.telegramBotToken && String(p.telegramBotToken).trim())
    });

    return getAdminSettings_(token);
  });
}

function getAuditLogs_(token, payload) {
  requireAuth_(token, 'ADMIN');
  const limit = Math.min(Number((payload && payload.limit) || 150), 500);
  const rows = readAllRows_(APP_CONFIG.SHEETS.AUDIT_LOGS);
  rows.reverse();
  return rows.slice(0, limit).map(function (r) {
    return {
      id: String(r.ID || ''),
      user: String(r.USER || ''),
      action: String(r.ACTION || ''),
      date: normalizeDateStr_(r.DATE),
      time: normalizeTimeStr_(r.TIME),
      details: String(r.DETAILS || '')
    };
  });
}

/**
 * Maxfiy rasmlarni faqat vakolatli Admin yoki rasm egasi bo'lgan Talabaga qaytarish
 */
function getSecurePhoto_(token, payload) {
  const session = requireAuth_(token);
  const fileId = String((payload && payload.fileId) || '').trim();
  if (!fileId) throw new Error('Rasm ID ko\'rsatilmagan.');

  if (session.role !== 'ADMIN') {
    const student = session._student;
    let allowed = String(student.REF_PHOTO_ID || '') === fileId;
    if (!allowed) {
      const attendance = readAllRows_(APP_CONFIG.SHEETS.ATTENDANCE);
      for (let i = 0; i < attendance.length; i++) {
        if (String(attendance[i].STUDENT_ID) === String(student.ID) &&
            String(attendance[i].PHOTO_URL || '').replace(/^drive:\/\//, '') === fileId) {
          allowed = true;
          break;
        }
      }
    }
    if (!allowed) {
      throw new Error('FORBIDDEN: Boshqa talabaning rasmiga kirish taqiqlangan.');
    }
  }

  const file = DriveApp.getFileById(fileId);
  const blob = file.getBlob();
  const b64 = Utilities.base64Encode(blob.getBytes());
  const mime = blob.getContentType() || 'image/jpeg';
  return {
    ok: true,
    fileId: fileId,
    dataUrl: 'data:' + mime + ';base64,' + b64
  };
}
