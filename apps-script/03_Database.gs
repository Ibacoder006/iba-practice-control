/**
 * IBA PRACTICE CONTROL — Google Sheets ma'lumotlar bazasi va Google Drive saqlash qatlami
 */

let _cachedSs = null;

function getScriptCacheSafe_() {
  try {
    return typeof CacheService !== 'undefined' ? CacheService.getScriptCache() : null;
  } catch (e) {
    return null;
  }
}

function getSpreadsheet_() {
  if (_cachedSs) return _cachedSs;
  let ss = null;
  try {
    ss = SpreadsheetApp.getActiveSpreadsheet();
  } catch (e) {
    ss = null;
  }
  if (!ss) {
    const ssId = PropertiesService.getScriptProperties().getProperty(APP_CONFIG.PROP_KEYS.SPREADSHEET_ID);
    if (ssId) {
      ss = SpreadsheetApp.openById(ssId);
    }
  }
  if (!ss) {
    throw new Error('DB_NOT_INITIALIZED: Ma\'lumotlar bazasi topilmadi. Avval SETUP_SYSTEM() funksiyasini ishga tushiring.');
  }
  _cachedSs = ss;
  return ss;
}

function getSheet_(name) {
  const ss = getSpreadsheet_();
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    // Agar varaq yo'q bo'lsa avtomatik yaratamiz (mavjud ma'lumotlarga tegmasdan)
    sheet = ensureSheetWithHeaders_(ss, name, APP_CONFIG.HEADERS[name]);
  }
  return sheet;
}

function ensureSheetWithHeaders_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  let isNew = false;
  if (!sheet) {
    sheet = ss.insertSheet(name);
    isNew = true;
  }
  const lastRow = sheet.getLastRow();
  if (lastRow === 0 && headers && headers.length > 0) {
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setValues([headers]);
    headerRange
      .setBackground('#0F2744')
      .setFontColor('#FFFFFF')
      .setFontWeight('bold')
      .setHorizontalAlignment('center');
    sheet.setFrozenRows(1);
    isNew = true;
  } else if (headers && headers.length > 0) {
    // Yangi ustunlar qo'shilgan bo'lsa, mavjud ma'lumotlarni o'chirmasdan oxiriga qo'shish
    const existingCols = sheet.getLastColumn();
    const existingHeaders = existingCols > 0
      ? sheet.getRange(1, 1, 1, existingCols).getValues()[0].map(String)
      : [];
    for (let i = 0; i < headers.length; i++) {
      if (existingHeaders.indexOf(headers[i]) === -1) {
        const nextCol = sheet.getLastColumn() + 1;
        const cell = sheet.getRange(1, nextCol);
        cell.setValue(headers[i])
          .setBackground('#0F2744')
          .setFontColor('#FFFFFF')
          .setFontWeight('bold')
          .setHorizontalAlignment('center');
      }
    }
  }
  if (isNew && headers && headers.length > 0) {
    try {
      sheet.autoResizeColumns(1, Math.min(headers.length, 12));
    } catch (e) {}
  }
  return sheet;
}

/**
 * Varaqdan barcha satrlarni obyektlar massiviga o'qish
 */
function readAllRows_(sheetName) {
  const sheet = getSheet_(sheetName);
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];
  const values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = values[0].map(h => String(h).trim());
  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const rowArr = values[r];
    // Bo'sh satrlarni o'tkazib yuborish
    const hasAny = rowArr.some(c => c !== '' && c !== null && c !== undefined);
    if (!hasAny) continue;
    const obj = { _rowIndex: r + 1 };
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = rowArr[c];
    }
    rows.push(obj);
  }
  return rows;
}

/**
 * Obyekt ko'rinishidagi satrni varaq ustunlariga moslab qo'shish
 */
function appendRows_(sheetName, objects) {
  if (!objects || objects.length === 0) return;
  const sheet = getSheet_(sheetName);
  const lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim());

  const matrix = objects.map(obj => {
    return headers.map(h => {
      const val = obj[h];
      return val === undefined || val === null ? '' : val;
    });
  });

  const startRow = sheet.getLastRow() + 1;
  const targetRange = sheet.getRange(startRow, 1, matrix.length, headers.length);
  // Google Sheets "101-26" yoki "08:25:34" kabi matnlarni sanaga aylantirib yubormasligi uchun Plain Text format
  targetRange.setNumberFormat('@');
  targetRange.setValues(matrix);
}

/**
 * Bitta satrni yangilash (_rowIndex bo'yicha)
 */
function updateRowByIndex_(sheetName, rowIndex, updates) {
  const sheet = getSheet_(sheetName);
  const lastCol = sheet.getLastColumn();
  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim());
  const rowRange = sheet.getRange(rowIndex, 1, 1, headers.length);
  const current = rowRange.getValues()[0];

  for (let c = 0; c < headers.length; c++) {
    const key = headers[c];
    if (Object.prototype.hasOwnProperty.call(updates, key)) {
      current[c] = updates[key] === undefined || updates[key] === null ? '' : updates[key];
    }
  }
  rowRange.setNumberFormat('@');
  rowRange.setValues([current]);
}

function deleteRowByIndex_(sheetName, rowIndex) {
  const sheet = getSheet_(sheetName);
  sheet.deleteRow(rowIndex);
}

/* ==================== QIDIRUV YORDAMCHILARI ==================== */

function findStudentById_(studentId) {
  const rows = readAllRows_(APP_CONFIG.SHEETS.STUDENTS);
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i].ID) === String(studentId)) return rows[i];
  }
  return null;
}

function findStudentByLogin_(login) {
  const normalized = String(login || '').trim().toLowerCase();
  const rows = readAllRows_(APP_CONFIG.SHEETS.STUDENTS);
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i].LOGIN || '').trim().toLowerCase() === normalized) return rows[i];
  }
  return null;
}

function getSettings_() {
  const cache = getScriptCacheSafe_();
  if (cache) {
    try {
      const cachedJson = cache.get('IBA_SETTINGS_V1');
      if (cachedJson) return JSON.parse(cachedJson);
    } catch (e) {}
  }

  const rows = readAllRows_(APP_CONFIG.SHEETS.SETTINGS);
  const def = APP_CONFIG.DEFAULT_SETTINGS;
  const row = rows[0] || {};
  const toBool = (v, fallback) => {
    if (v === '' || v === undefined || v === null) return fallback;
    if (typeof v === 'boolean') return v;
    return String(v).trim().toUpperCase() === 'TRUE' || String(v).trim() === '1';
  };
  const threshold = parseFloat(row.FACE_MATCH_THRESHOLD);
  const result = {
    GPS_ENABLED: toBool(row.GPS_ENABLED, def.GPS_ENABLED),
    TELEGRAM_ENABLED: toBool(row.TELEGRAM_ENABLED, def.TELEGRAM_ENABLED),
    TELEGRAM_ADMIN_ID: String(row.TELEGRAM_ADMIN_ID || '').trim(),
    FACE_MATCH_THRESHOLD: isNaN(threshold) ? def.FACE_MATCH_THRESHOLD : threshold,
    LIVENESS_ENABLED: toBool(row.LIVENESS_ENABLED, def.LIVENESS_ENABLED),
    REENTRY_POLICY: String(row.REENTRY_POLICY || def.REENTRY_POLICY).trim() || 'SINGLE_CYCLE',
    GOOGLE_MAPS_API_KEY: String(row.GOOGLE_MAPS_API_KEY || '').trim()
  };
  if (cache) {
    try { cache.put('IBA_SETTINGS_V1', JSON.stringify(result), 300); } catch (e) {}
  }
  return result;
}

function saveSettings_(newSettings) {
  const sheet = getSheet_(APP_CONFIG.SHEETS.SETTINGS);
  const current = getSettings_();
  const merged = {
    GPS_ENABLED: newSettings.GPS_ENABLED !== undefined ? Boolean(newSettings.GPS_ENABLED) : current.GPS_ENABLED,
    TELEGRAM_ENABLED: newSettings.TELEGRAM_ENABLED !== undefined ? Boolean(newSettings.TELEGRAM_ENABLED) : current.TELEGRAM_ENABLED,
    TELEGRAM_ADMIN_ID: newSettings.TELEGRAM_ADMIN_ID !== undefined ? String(newSettings.TELEGRAM_ADMIN_ID).trim() : current.TELEGRAM_ADMIN_ID,
    FACE_MATCH_THRESHOLD: newSettings.FACE_MATCH_THRESHOLD !== undefined ? Number(newSettings.FACE_MATCH_THRESHOLD) : current.FACE_MATCH_THRESHOLD,
    LIVENESS_ENABLED: newSettings.LIVENESS_ENABLED !== undefined ? Boolean(newSettings.LIVENESS_ENABLED) : current.LIVENESS_ENABLED,
    REENTRY_POLICY: newSettings.REENTRY_POLICY !== undefined ? String(newSettings.REENTRY_POLICY).trim() : current.REENTRY_POLICY,
    GOOGLE_MAPS_API_KEY: newSettings.GOOGLE_MAPS_API_KEY !== undefined ? String(newSettings.GOOGLE_MAPS_API_KEY).trim() : current.GOOGLE_MAPS_API_KEY
  };

  const valuesObj = {
    GPS_ENABLED: merged.GPS_ENABLED ? 'TRUE' : 'FALSE',
    TELEGRAM_ENABLED: merged.TELEGRAM_ENABLED ? 'TRUE' : 'FALSE',
    TELEGRAM_ADMIN_ID: merged.TELEGRAM_ADMIN_ID,
    FACE_MATCH_THRESHOLD: String(merged.FACE_MATCH_THRESHOLD),
    LIVENESS_ENABLED: merged.LIVENESS_ENABLED ? 'TRUE' : 'FALSE',
    REENTRY_POLICY: merged.REENTRY_POLICY,
    GOOGLE_MAPS_API_KEY: merged.GOOGLE_MAPS_API_KEY
  };

  if (sheet.getLastRow() < 2) {
    appendRows_(APP_CONFIG.SHEETS.SETTINGS, [valuesObj]);
  } else {
    updateRowByIndex_(APP_CONFIG.SHEETS.SETTINGS, 2, valuesObj);
  }
  const cache = getScriptCacheSafe_();
  if (cache) {
    try { cache.remove('IBA_SETTINGS_V1'); } catch (e) {}
  }
  return merged;
}

/* ==================== AUDIT LOG ==================== */

function writeAuditLog_(user, action, details) {
  try {
    const now = nowTashkent_();
    appendRows_(APP_CONFIG.SHEETS.AUDIT_LOGS, [{
      ID: 'LOG_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      USER: String(user || 'SYSTEM'),
      ACTION: String(action || ''),
      DATE: now.dateStr,
      TIME: now.timeStr,
      DETAILS: typeof details === 'string' ? details : JSON.stringify(details || {})
    }]);
  } catch (e) {
    // Audit log xatosi asosiy jarayonni to'xtatmasligi kerak, lekin Logger ga yoziladi
    Logger.log('Audit log error: ' + e);
  }
}

/* ==================== GOOGLE DRIVE MAXFIY RASM SAQLASH ==================== */

function getOrCreateRootPhotoFolder_() {
  const props = PropertiesService.getScriptProperties();
  let folderId = props.getProperty(APP_CONFIG.PROP_KEYS.DRIVE_FOLDER_ID);
  if (folderId) {
    try {
      const f = DriveApp.getFolderById(folderId);
      if (f && !f.isTrashed()) return f;
    } catch (e) {}
  }
  const existing = DriveApp.getFoldersByName(APP_CONFIG.DRIVE_FOLDER_NAME);
  let folder;
  if (existing.hasNext()) {
    folder = existing.next();
  } else {
    folder = DriveApp.createFolder(APP_CONFIG.DRIVE_FOLDER_NAME);
  }
  try {
    // Maxfiy kirish — umumiy havola o'chirilgan
    folder.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  } catch (e) {}
  props.setProperty(APP_CONFIG.PROP_KEYS.DRIVE_FOLDER_ID, folder.getId());
  return folder;
}

function getOrCreateSubFolder_(parentFolder, name) {
  const safeName = String(name || 'OTHER').replace(/[\\/:*?"<>|]/g, '_');
  const cache = getScriptCacheSafe_();
  const cacheKey = 'FLD_' + parentFolder.getId() + '_' + safeName;
  if (cache) {
    try {
      const cachedId = cache.get(cacheKey);
      if (cachedId) {
        const cf = DriveApp.getFolderById(cachedId);
        if (cf && !cf.isTrashed()) return cf;
      }
    } catch (e) {}
  }
  const iter = parentFolder.getFoldersByName(safeName);
  const sub = iter.hasNext() ? iter.next() : parentFolder.createFolder(safeName);
  if (cache) {
    try { cache.put(cacheKey, sub.getId(), 21600); } catch (e) {}
  }
  return sub;
}

/**
 * Base64 rasmni JPEG Blob ga aylantirish va Google Drive ga maxfiy saqlash
 */
function decodeBase64PhotoToBlob_(photoBase64, filename) {
  if (!photoBase64 || typeof photoBase64 !== 'string') {
    throw new Error('Rasm ma\'lumoti topilmadi.');
  }
  const clean = photoBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  const bytes = Utilities.base64Decode(clean);
  return Utilities.newBlob(bytes, 'image/jpeg', filename || ('face_' + Date.now() + '.jpg'));
}

function savePrivatePhotoToDrive_(photoBlob, subPathParts) {
  const root = getOrCreateRootPhotoFolder_();
  let current = root;
  if (Array.isArray(subPathParts)) {
    for (let i = 0; i < subPathParts.length; i++) {
      current = getOrCreateSubFolder_(current, subPathParts[i]);
    }
  }
  // Root papka PRIVATE bo'lgani uchun ichki fayllar avtomatik yopiq bo'ladi (qo'shimcha RPC shart emas)
  const file = current.createFile(photoBlob);
  return {
    fileId: file.getId(),
    photoUrl: 'drive://' + file.getId()
  };
}
