/**
 * IBA PRACTICE CONTROL — Talabalar va guruhlar boshqaruvi moduli
 */

function normalizeGroupCode_(groupName) {
  const cleaned = String(groupName || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  return cleaned || 'grp';
}

function recalculateGroupCountsInternal_() {
  const students = readAllRows_(APP_CONFIG.SHEETS.STUDENTS);
  const groups = readAllRows_(APP_CONFIG.SHEETS.GROUPS);
  const counts = {};

  students.forEach(function (st) {
    if (st.STATUS === 'DELETED') return;
    const g = String(st.GROUP || '').trim();
    if (!g) return;
    counts[g] = (counts[g] || 0) + 1;
  });

  const existingMap = {};
  groups.forEach(function (gr) {
    const name = String(gr.GROUP_NAME || '').trim();
    existingMap[name] = gr;
    const realCount = counts[name] || 0;
    if (String(gr.STUDENT_COUNT) !== String(realCount)) {
      updateRowByIndex_(APP_CONFIG.SHEETS.GROUPS, gr._rowIndex, {
        STUDENT_COUNT: String(realCount)
      });
    }
  });

  // Agar talabada bor guruh GROUPS varag'ida bo'lmasa yaratib qo'yish
  const now = nowTashkent_();
  const missingGroups = [];
  Object.keys(counts).forEach(function (gName) {
    if (!existingMap[gName]) {
      missingGroups.push({
        GROUP_ID: 'GRP_' + Utilities.getUuid().slice(0, 8).toUpperCase(),
        GROUP_NAME: gName,
        STUDENT_COUNT: String(counts[gName]),
        DESCRIPTION: '',
        CREATED_AT: now.dateStr + ' ' + now.timeStr
      });
    }
  });
  if (missingGroups.length > 0) {
    appendRows_(APP_CONFIG.SHEETS.GROUPS, missingGroups);
  }
}

function listGroups_(token) {
  requireAuth_(token, 'ADMIN');
  const groups = readAllRows_(APP_CONFIG.SHEETS.GROUPS);
  const students = readAllRows_(APP_CONFIG.SHEETS.STUDENTS);
  const counts = {};
  students.forEach(function (st) {
    if (st.STATUS === 'DELETED') return;
    const g = String(st.GROUP || '').trim();
    counts[g] = (counts[g] || 0) + 1;
  });

  return groups.map(function (g) {
    const name = String(g.GROUP_NAME || '').trim();
    return {
      groupId: String(g.GROUP_ID || ''),
      groupName: name,
      studentCount: counts[name] || 0,
      description: String(g.DESCRIPTION || ''),
      createdAt: String(g.CREATED_AT || '')
    };
  });
}

function saveGroup_(token, payload) {
  return withScriptLock_(function () {
    const session = requireAuth_(token, 'ADMIN');
    const groupId = String((payload && payload.groupId) || '').trim();
    const groupName = sanitizeSheetText_((payload && payload.groupName) || '');
    const description = sanitizeSheetText_((payload && payload.description) || '');

    if (!groupName) {
      throw new Error('Guruh nomini kiriting (masalan: 101-26).');
    }

    const groups = readAllRows_(APP_CONFIG.SHEETS.GROUPS);
    const duplicate = groups.find(function (g) {
      return String(g.GROUP_NAME || '').trim().toLowerCase() === groupName.toLowerCase() &&
        String(g.GROUP_ID) !== groupId;
    });
    if (duplicate) {
      throw new Error('"' + groupName + '" nomli guruh allaqachon mavjud.');
    }

    const now = nowTashkent_();
    if (groupId) {
      const existing = groups.find(g => String(g.GROUP_ID) === groupId);
      if (!existing) throw new Error('Guruh topilmadi.');
      const oldName = String(existing.GROUP_NAME || '').trim();
      updateRowByIndex_(APP_CONFIG.SHEETS.GROUPS, existing._rowIndex, {
        GROUP_NAME: groupName,
        DESCRIPTION: description
      });

      // Agar guruh nomi o'zgargan bo'lsa, talabalardagi GROUP ustunini ham yangilash
      if (oldName !== groupName) {
        const students = readAllRows_(APP_CONFIG.SHEETS.STUDENTS);
        students.forEach(function (st) {
          if (String(st.GROUP || '').trim() === oldName) {
            updateRowByIndex_(APP_CONFIG.SHEETS.STUDENTS, st._rowIndex, {
              GROUP: groupName
            });
          }
        });
      }
      writeAuditLog_(session.login, 'GROUP_UPDATED', { groupId: groupId, oldName: oldName, newName: groupName });
      recalculateGroupCountsInternal_();
      return { ok: true, groupId: groupId, groupName: groupName };
    } else {
      const newId = 'GRP_' + Utilities.getUuid().slice(0, 8).toUpperCase();
      appendRows_(APP_CONFIG.SHEETS.GROUPS, [{
        GROUP_ID: newId,
        GROUP_NAME: groupName,
        STUDENT_COUNT: '0',
        DESCRIPTION: description,
        CREATED_AT: now.dateStr + ' ' + now.timeStr
      }]);
      writeAuditLog_(session.login, 'GROUP_CREATED', { groupId: newId, groupName: groupName });
      return { ok: true, groupId: newId, groupName: groupName };
    }
  });
}

/**
 * Bitta yoki ko'plab talabalarni (100+ ham) avtomatik login/parol bilan ro'yxatdan o'tkazish
 */
function registerStudentsBatch_(token, payload) {
  return withScriptLock_(function () {
    const session = requireAuth_(token, 'ADMIN');
    const items = Array.isArray(payload && payload.students) ? payload.students : [];
    const defaultGroup = String((payload && payload.groupName) || '').trim();

    if (items.length === 0) {
      throw new Error('Kamida bitta talaba F.I.O. kiritilishi kerak.');
    }

    const existingStudents = readAllRows_(APP_CONFIG.SHEETS.STUDENTS);
    const usedLogins = {};
    const groupSeq = {};

    existingStudents.forEach(function (st) {
      const l = String(st.LOGIN || '').trim().toLowerCase();
      if (l) usedLogins[l] = true;
      const gCode = normalizeGroupCode_(st.GROUP);
      // Mavjud prefix bo'yicha eng katta raqamni topish
      const match = l.match(new RegExp('^' + gCode + '_(\\d+)$'));
      if (match) {
        const num = parseInt(match[1], 10);
        if (!groupSeq[gCode] || num > groupSeq[gCode]) {
          groupSeq[gCode] = num;
        }
      }
    });

    const now = nowTashkent_();
    const createdTimestamp = now.dateStr + ' ' + now.timeStr;
    const rowsToInsert = [];
    const credentialsList = [];

    for (let i = 0; i < items.length; i++) {
      const raw = items[i];
      const fio = sanitizeSheetText_((typeof raw === 'string' ? raw : raw.fio) || '');
      const groupName = sanitizeSheetText_((typeof raw === 'object' && raw.groupName) ? raw.groupName : defaultGroup);
      if (!fio) continue;
      if (!groupName) {
        throw new Error('Har bir talaba uchun guruh nomi ko\'rsatilishi shart (' + fio + ').');
      }

      const gCode = normalizeGroupCode_(groupName);
      let seq = groupSeq[gCode] || 0;
      let login = '';
      do {
        seq += 1;
        const padded = String(seq).padStart(3, '0');
        login = gCode + '_' + padded;
      } while (usedLogins[login.toLowerCase()]);

      groupSeq[gCode] = seq;
      usedLogins[login.toLowerCase()] = true;

      const plainPassword = generateSecurePassword_(8);
      const passwordHash = hashPassword_(plainPassword);
      const studentId = 'STD_' + Utilities.getUuid().slice(0, 8).toUpperCase();

      rowsToInsert.push({
        ID: studentId,
        FIO: fio,
        GROUP: groupName,
        LOGIN: login,
        PASSWORD_HASH: passwordHash,
        FACE_TEMPLATE: '',
        STATUS: 'ACTIVE',
        CREATED_AT: createdTimestamp,
        CONSENT_AT: '',
        REENTRY_APPROVED_DATE: '',
        REF_PHOTO_ID: ''
      });

      credentialsList.push({
        id: studentId,
        fio: fio,
        group: groupName,
        login: login,
        password: plainPassword
      });
    }

    if (rowsToInsert.length === 0) {
      throw new Error('Yaroqli talaba ma\'lumotlari topilmadi.');
    }

    appendRows_(APP_CONFIG.SHEETS.STUDENTS, rowsToInsert);
    recalculateGroupCountsInternal_();

    writeAuditLog_(session.login, 'STUDENTS_BATCH_CREATED', {
      count: rowsToInsert.length,
      defaultGroup: defaultGroup || 'MIXED'
    });

    return {
      ok: true,
      count: credentialsList.length,
      credentials: credentialsList
    };
  });
}

function listStudents_(token, filters) {
  requireAuth_(token, 'ADMIN');
  const rows = readAllRows_(APP_CONFIG.SHEETS.STUDENTS);
  const now = nowTashkent_();
  const groupFilter = String((filters && filters.group) || '').trim();
  const searchFilter = String((filters && filters.search) || '').trim().toLowerCase();
  const statusFilter = String((filters && filters.status) || '').trim().toUpperCase();

  const list = [];
  for (let i = 0; i < rows.length; i++) {
    const st = rows[i];
    if (st.STATUS === 'DELETED') continue;
    if (groupFilter && String(st.GROUP).trim() !== groupFilter) continue;
    if (statusFilter && String(st.STATUS).trim().toUpperCase() !== statusFilter) continue;
    if (searchFilter) {
      const hay = (String(st.FIO) + ' ' + String(st.LOGIN) + ' ' + String(st.GROUP)).toLowerCase();
      if (hay.indexOf(searchFilter) === -1) continue;
    }

    let faceCount = 0;
    if (st.FACE_TEMPLATE) {
      try {
        const parsed = JSON.parse(String(st.FACE_TEMPLATE));
        faceCount = Array.isArray(parsed.descriptors) ? parsed.descriptors.length : 0;
      } catch (e) {}
    }

    list.push({
      id: String(st.ID),
      fio: String(st.FIO),
      group: String(st.GROUP),
      login: String(st.LOGIN),
      status: String(st.STATUS || 'ACTIVE'),
      createdAt: String(st.CREATED_AT || ''),
      consentAt: String(st.CONSENT_AT || ''),
      hasFaceTemplate: faceCount > 0,
      faceVectorCount: faceCount,
      refPhotoId: String(st.REF_PHOTO_ID || ''),
      reentryApprovedToday: normalizeDateStr_(st.REENTRY_APPROVED_DATE) === now.dateStr
    });
  }
  return list;
}

function updateStudentAction_(token, payload) {
  return withScriptLock_(function () {
    const session = requireAuth_(token, 'ADMIN');
    const studentId = String((payload && payload.studentId) || '').trim();
    const actionType = String((payload && payload.actionType) || '').trim().toUpperCase();

    if (!studentId) throw new Error('Talaba ID ko\'rsatilmagan.');
    const student = findStudentById_(studentId);
    if (!student || student.STATUS === 'DELETED') {
      throw new Error('Talaba topilmadi.');
    }

    const now = nowTashkent_();
    let result = { ok: true, studentId: studentId };

    if (actionType === 'EDIT') {
      const updates = {};
      if (payload.fio && String(payload.fio).trim()) updates.FIO = String(payload.fio).trim();
      if (payload.group && String(payload.group).trim()) updates.GROUP = String(payload.group).trim();
      updateRowByIndex_(APP_CONFIG.SHEETS.STUDENTS, student._rowIndex, updates);
      recalculateGroupCountsInternal_();
      writeAuditLog_(session.login, 'STUDENT_EDITED', { studentId: studentId, updates: updates });
    } else if (actionType === 'BLOCK') {
      updateRowByIndex_(APP_CONFIG.SHEETS.STUDENTS, student._rowIndex, { STATUS: 'BLOCKED' });
      writeAuditLog_(session.login, 'STUDENT_BLOCKED', { studentId: studentId, login: student.LOGIN });
    } else if (actionType === 'UNBLOCK') {
      updateRowByIndex_(APP_CONFIG.SHEETS.STUDENTS, student._rowIndex, { STATUS: 'ACTIVE' });
      writeAuditLog_(session.login, 'STUDENT_UNBLOCKED', { studentId: studentId, login: student.LOGIN });
    } else if (actionType === 'DELETE') {
      updateRowByIndex_(APP_CONFIG.SHEETS.STUDENTS, student._rowIndex, {
        STATUS: 'DELETED',
        FACE_TEMPLATE: ''
      });
      recalculateGroupCountsInternal_();
      writeAuditLog_(session.login, 'STUDENT_DELETED', { studentId: studentId, login: student.LOGIN, fio: student.FIO });
    } else if (actionType === 'RESET_FACE') {
      updateRowByIndex_(APP_CONFIG.SHEETS.STUDENTS, student._rowIndex, {
        FACE_TEMPLATE: '',
        REF_PHOTO_ID: ''
      });
      writeAuditLog_(session.login, 'STUDENT_FACE_RESET', { studentId: studentId, login: student.LOGIN });
    } else if (actionType === 'APPROVE_REENTRY') {
      updateRowByIndex_(APP_CONFIG.SHEETS.STUDENTS, student._rowIndex, {
        REENTRY_APPROVED_DATE: now.dateStr
      });
      writeAuditLog_(session.login, 'STUDENT_REENTRY_APPROVED', { studentId: studentId, date: now.dateStr });
    } else if (actionType === 'RESET_PASSWORD') {
      const newPass = generateSecurePassword_(8);
      updateRowByIndex_(APP_CONFIG.SHEETS.STUDENTS, student._rowIndex, {
        PASSWORD_HASH: hashPassword_(newPass)
      });
      writeAuditLog_(session.login, 'STUDENT_PASSWORD_RESET', { studentId: studentId, login: student.LOGIN });
      result.newPassword = newPass;
      result.login = student.LOGIN;
      result.fio = student.FIO;
      result.group = student.GROUP;
    } else if (actionType === 'UPDATE_CREDENTIALS') {
      const requestedLogin = sanitizeSheetText_((payload && payload.newLogin) || '').replace(/\s+/g, '');
      const requestedPass = String((payload && payload.newPassword) || '');
      const finalLogin = requestedLogin || String(student.LOGIN);

      if (finalLogin.toLowerCase() === String(APP_CONFIG.DEFAULT_ADMIN_LOGIN).toLowerCase()) {
        throw new Error('Bu login tizim administratori uchun band qilingan.');
      }

      if (finalLogin.toLowerCase() !== String(student.LOGIN || '').trim().toLowerCase()) {
        const allRows = readAllRows_(APP_CONFIG.SHEETS.STUDENTS);
        const dup = allRows.find(function (r) {
          return String(r.ID) !== studentId &&
            r.STATUS !== 'DELETED' &&
            String(r.LOGIN || '').trim().toLowerCase() === finalLogin.toLowerCase();
        });
        if (dup) {
          throw new Error('"' + finalLogin + '" logini boshqa talabaga biriktirilgan.');
        }
      }

      if (requestedPass && requestedPass.length < 4) {
        throw new Error('Yangi parol kamida 4 ta belgidan iborat bo\'lishi kerak.');
      }
      const finalPass = requestedPass || generateSecurePassword_(8);
      updateRowByIndex_(APP_CONFIG.SHEETS.STUDENTS, student._rowIndex, {
        LOGIN: finalLogin,
        PASSWORD_HASH: hashPassword_(finalPass)
      });
      writeAuditLog_(session.login, 'STUDENT_CREDENTIALS_UPDATED', {
        studentId: studentId,
        oldLogin: student.LOGIN,
        newLogin: finalLogin
      });
      result.newPassword = finalPass;
      result.login = finalLogin;
      result.fio = student.FIO;
      result.group = student.GROUP;
    } else {
      throw new Error('Noma\'lum talaba amali: ' + actionType);
    }

    return result;
  });
}
