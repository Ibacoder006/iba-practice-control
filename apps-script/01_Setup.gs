/**
 * IBA PRACTICE CONTROL — Tizimni birinchi ishga tushirish (SETUP_SYSTEM)
 * Qayta ishga tushirilganda mavjud ma'lumotlarni saqlab qoladi (o'chirmaydi).
 */

function SETUP_SYSTEM() {
  return withScriptLock_(function () {
    const props = PropertiesService.getScriptProperties();

    // 1. Spreadsheet topish yoki yaratish
    let ss = null;
    try {
      ss = SpreadsheetApp.getActiveSpreadsheet();
    } catch (e) {
      ss = null;
    }
    if (!ss) {
      const savedId = props.getProperty(APP_CONFIG.PROP_KEYS.SPREADSHEET_ID);
      if (savedId) {
        try {
          ss = SpreadsheetApp.openById(savedId);
        } catch (e) {
          ss = null;
        }
      }
    }
    if (!ss) {
      ss = SpreadsheetApp.create('IBA_PRACTICE_CONTROL_DB');
      props.setProperty(APP_CONFIG.PROP_KEYS.SPREADSHEET_ID, ss.getId());
    } else {
      props.setProperty(APP_CONFIG.PROP_KEYS.SPREADSHEET_ID, ss.getId());
    }

    // 2. Barcha 5 ta zarur varaqni yaratish (mavjud bo'lsa ma'lumotlarni o'chirmaydi)
    const sheetOrder = [
      APP_CONFIG.SHEETS.STUDENTS,
      APP_CONFIG.SHEETS.GROUPS,
      APP_CONFIG.SHEETS.ATTENDANCE,
      APP_CONFIG.SHEETS.SETTINGS,
      APP_CONFIG.SHEETS.AUDIT_LOGS
    ];

    sheetOrder.forEach(function (name) {
      ensureSheetWithHeaders_(ss, name, APP_CONFIG.HEADERS[name]);
    });

    // Standart bo'sh "Sheet1" / "Лист1" varaq bo'lsa va boshqa varaqlar mavjud bo'lsa o'chirishga urinish
    const defaultSheet = ss.getSheetByName('Sheet1') || ss.getSheetByName('Лист1');
    if (defaultSheet && defaultSheet.getLastRow() === 0 && ss.getSheets().length > 1) {
      try {
        ss.deleteSheet(defaultSheet);
      } catch (e) {}
    }

    // 3. SETTINGS varag'ida boshlang'ich sozlamalar bo'lmasa yozish
    const settingsSheet = ss.getSheetByName(APP_CONFIG.SHEETS.SETTINGS);
    if (settingsSheet.getLastRow() < 2) {
      saveSettings_(APP_CONFIG.DEFAULT_SETTINGS);
    }

    // 4. HMAC kaliti va Admin hisobi (ScriptProperties)
    getOrCreateHmacSecret_();

    if (!props.getProperty(APP_CONFIG.PROP_KEYS.ADMIN_LOGIN)) {
      props.setProperty(APP_CONFIG.PROP_KEYS.ADMIN_LOGIN, APP_CONFIG.DEFAULT_ADMIN_LOGIN);
    }
    if (!props.getProperty(APP_CONFIG.PROP_KEYS.ADMIN_PASSWORD_HASH)) {
      const adminHash = hashPassword_(APP_CONFIG.DEFAULT_ADMIN_PASS);
      props.setProperty(APP_CONFIG.PROP_KEYS.ADMIN_PASSWORD_HASH, adminHash);
    }

    // 5. Maxfiy Google Drive rasm papkasi
    const photoFolder = getOrCreateRootPhotoFolder_();

    // 6. Audit log
    writeAuditLog_('SYSTEM', 'SETUP_SYSTEM', {
      spreadsheetId: ss.getId(),
      spreadsheetUrl: ss.getUrl(),
      driveFolderId: photoFolder.getId()
    });

    const summary = {
      ok: true,
      spreadsheetId: ss.getId(),
      spreadsheetUrl: ss.getUrl(),
      driveFolderId: photoFolder.getId(),
      adminLogin: props.getProperty(APP_CONFIG.PROP_KEYS.ADMIN_LOGIN),
      message: 'IBA PRACTICE CONTROL muvaffaqiyatli sozlandi. Mavjud ma\'lumotlar saqlab qolindi.'
    };
    Logger.log(JSON.stringify(summary, null, 2));
    return summary;
  });
}

/**
 * Apps Script muharriridan admin parolini tiklash uchun yordamchi funksiya
 */
function RESET_ADMIN_PASSWORD(newPassword) {
  const pwd = String(newPassword || APP_CONFIG.DEFAULT_ADMIN_PASS).trim();
  if (pwd.length < 6) {
    throw new Error('Admin paroli kamida 6 ta belgidan iborat bo\'lishi kerak.');
  }
  const props = PropertiesService.getScriptProperties();
  props.setProperty(APP_CONFIG.PROP_KEYS.ADMIN_PASSWORD_HASH, hashPassword_(pwd));
  writeAuditLog_('SYSTEM', 'ADMIN_PASSWORD_RESET', 'Admin paroli yangilandi');
  return { ok: true, message: 'Admin paroli muvaffaqiyatli yangilandi.' };
}
