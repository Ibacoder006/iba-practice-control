/**
 * IBA PRACTICE CONTROL — Telegram Bot API integratsiyasi
 * Bot token faqat ScriptProperties da saqlanadi, frontendga hech qachon yuborilmaydi.
 */

function formatTelegramCaption_(record) {
  const isKeldi = record.type === 'KELDI';
  const lines = [];

  if (isKeldi) {
    lines.push('🟢 TALABA AMALIYOTGA KELDI');
    lines.push('');
    lines.push('👤 F.I.O.: ' + record.fio);
    lines.push('👥 Guruh: ' + record.group);
    lines.push('📅 Sana: ' + record.date);
    lines.push('🕘 Vaqt: ' + record.time);
  } else {
    lines.push('🔴 TALABA AMALIYOTDAN KETDI');
    lines.push('');
    lines.push('👤 F.I.O.: ' + record.fio);
    lines.push('👥 Guruh: ' + record.group);
    lines.push('📅 Sana: ' + record.date);
    lines.push('🕔 Ketgan vaqti: ' + record.time);
    if (record.keldiTime) {
      lines.push('🕘 Kelgan vaqti: ' + record.keldiTime);
    }
    if (record.durationText) {
      lines.push('⏱ Amaliyotda bo‘lgan vaqti: ' + record.durationText);
    }
  }

  if (record.latitude && record.longitude) {
    const lat = Number(record.latitude).toFixed(6);
    const lng = Number(record.longitude).toFixed(6);
    const acc = record.gpsAccuracy ? (' (±' + Math.round(Number(record.gpsAccuracy)) + ' m)') : '';
    lines.push('📍 GPS: ' + lat + ', ' + lng + acc);
    lines.push('🗺 Xaritada ko‘rish:');
    lines.push('https://www.google.com/maps?q=' + record.latitude + ',' + record.longitude);
  } else if (record.gpsStatus === 'DENIED') {
    lines.push('📍 GPS: Talaba joylashuvga ruxsat bermadi');
  } else if (record.gpsStatus === 'DISABLED') {
    lines.push('📍 GPS: Tizimda o‘chirilgan');
  } else {
    lines.push('📍 GPS: Aniqlanmadi (' + (record.gpsStatus || 'N/A') + ')');
  }

  lines.push('');
  lines.push(isKeldi ? '📸 Face ID orqali tasdiqlandi.' : '📸 Face ID tasdiqlangan rasm.');

  return lines.join('\n');
}

function sendTelegramNotification_(record, photoBlob, settings) {
  const s = settings || getSettings_();
  if (!s.TELEGRAM_ENABLED) {
    return { sent: false, reason: 'TELEGRAM_DISABLED' };
  }

  const props = PropertiesService.getScriptProperties();
  const botToken = String(props.getProperty(APP_CONFIG.PROP_KEYS.TELEGRAM_BOT_TOKEN) || '').trim();
  const chatId = String(s.TELEGRAM_ADMIN_ID || '').trim();

  if (!botToken || !chatId) {
    writeAuditLog_('SYSTEM', 'TELEGRAM_SKIPPED', 'Bot token yoki Admin Chat ID kiritilmagan');
    return { sent: false, reason: 'MISSING_CONFIG' };
  }

  const caption = formatTelegramCaption_(record);

  try {
    if (photoBlob) {
      const url = 'https://api.telegram.org/bot' + botToken + '/sendPhoto';
      const response = UrlFetchApp.fetch(url, {
        method: 'post',
        payload: {
          chat_id: chatId,
          caption: caption,
          photo: photoBlob
        },
        muteHttpExceptions: true
      });
      const code = response.getResponseCode();
      const bodyText = response.getContentText();
      if (code >= 200 && code < 300) {
        return { sent: true, mode: 'sendPhoto' };
      }
      // Agar sendPhoto xato bersa (masalan chat_id yoki rasm), matnli xabar yuborib ko'ramiz
      Logger.log('Telegram sendPhoto failed (' + code + '): ' + bodyText);
    }

    const msgUrl = 'https://api.telegram.org/bot' + botToken + '/sendMessage';
    const msgResp = UrlFetchApp.fetch(msgUrl, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        chat_id: chatId,
        text: caption,
        disable_web_page_preview: false
      }),
      muteHttpExceptions: true
    });
    const msgCode = msgResp.getResponseCode();
    if (msgCode >= 200 && msgCode < 300) {
      return { sent: true, mode: 'sendMessage' };
    }
    writeAuditLog_('SYSTEM', 'TELEGRAM_ERROR', 'HTTP ' + msgCode + ': ' + msgResp.getContentText());
    return { sent: false, reason: 'HTTP_' + msgCode };
  } catch (err) {
    writeAuditLog_('SYSTEM', 'TELEGRAM_EXCEPTION', String(err));
    return { sent: false, reason: String(err) };
  }
}

function testTelegramConnection_(token) {
  const session = requireAuth_(token, 'ADMIN');
  const settings = getSettings_();
  const props = PropertiesService.getScriptProperties();
  const botToken = String(props.getProperty(APP_CONFIG.PROP_KEYS.TELEGRAM_BOT_TOKEN) || '').trim();
  const chatId = String(settings.TELEGRAM_ADMIN_ID || '').trim();

  if (!botToken) throw new Error('Telegram Bot Token kiritilmagan.');
  if (!chatId) throw new Error('Telegram Admin ID kiritilmagan.');

  const now = nowTashkent_();
  const url = 'https://api.telegram.org/bot' + botToken + '/sendMessage';
  const resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      chat_id: chatId,
      text: '✅ IBA PRACTICE CONTROL — Telegram bot ulanishi muvaffaqiyatli tekshirildi!\n📅 ' +
        now.dateStr + ' 🕘 ' + now.timeStr
    }),
    muteHttpExceptions: true
  });

  const code = resp.getResponseCode();
  const body = JSON.parse(resp.getContentText() || '{}');
  if (code < 200 || code >= 300 || !body.ok) {
    throw new Error('Telegram xatosi: ' + (body.description || ('HTTP ' + code)));
  }

  writeAuditLog_(session.login, 'TELEGRAM_TEST_OK', { chatId: chatId });
  return { ok: true, message: 'Test xabari Telegram ga yuborildi!' };
}

/**
 * Xatolik sabab yuborilmay qolgan Telegram xabarini qayta yuborish
 */
function resendTelegramNotification_(token, payload) {
  return withScriptLock_(function () {
    const session = requireAuth_(token, 'ADMIN');
    const recordId = String((payload && payload.recordId) || '').trim();
    if (!recordId) throw new Error('Davomat yozuvi ID si ko\'rsatilmagan.');

    const settings = getSettings_();
    if (!settings.TELEGRAM_ENABLED) {
      throw new Error('Avval Sozlamalarda Telegram xabarlarini yoqing.');
    }

    const allRows = readAllRows_(APP_CONFIG.SHEETS.ATTENDANCE);
    const target = allRows.find(function (r) { return String(r.ID) === recordId; });
    if (!target) throw new Error('Davomat yozuvi topilmadi.');

    const rType = String(target.TYPE || '').trim().toUpperCase();
    const rDate = normalizeDateStr_(target.DATE);
    const rTime = normalizeTimeStr_(target.TIME);

    let keldiTime = '';
    if (rType === 'KETDI') {
      const sameDayKeldi = allRows.filter(function (r) {
        return String(r.STUDENT_ID) === String(target.STUDENT_ID) &&
          normalizeDateStr_(r.DATE) === rDate &&
          String(r.TYPE || '').trim().toUpperCase() === 'KELDI';
      });
      if (sameDayKeldi.length > 0) {
        keldiTime = normalizeTimeStr_(sameDayKeldi[sameDayKeldi.length - 1].TIME);
      }
    }

    let photoBlob = null;
    const fileId = String(target.PHOTO_URL || '').replace(/^drive:\/\//, '').trim();
    if (fileId) {
      try {
        photoBlob = DriveApp.getFileById(fileId).getBlob();
      } catch (e) {}
    }

    const tgRes = sendTelegramNotification_({
      type: rType,
      fio: String(target.FIO),
      group: String(target.GROUP),
      date: rDate,
      time: rTime,
      keldiTime: keldiTime,
      durationText: String(target.DURATION_TEXT || ''),
      latitude: target.LATITUDE !== '' ? String(target.LATITUDE) : '',
      longitude: target.LONGITUDE !== '' ? String(target.LONGITUDE) : '',
      gpsAccuracy: target.GPS_ACCURACY !== '' ? String(target.GPS_ACCURACY) : '',
      gpsStatus: String(target.GPS_STATUS || '')
    }, photoBlob, settings);

    if (!tgRes.sent) {
      updateRowByIndex_(APP_CONFIG.SHEETS.ATTENDANCE, target._rowIndex, {
        TELEGRAM_SENT: 'FALSE',
        TELEGRAM_ERROR: String(tgRes.reason || 'RESEND_FAILED')
      });
      throw new Error('Telegramga qayta yuborish muvaffaqiyatsiz: ' + (tgRes.reason || 'Xato'));
    }

    updateRowByIndex_(APP_CONFIG.SHEETS.ATTENDANCE, target._rowIndex, {
      TELEGRAM_SENT: 'TRUE',
      TELEGRAM_ERROR: ''
    });
    writeAuditLog_(session.login, 'TELEGRAM_RESENT_OK', { recordId: recordId, fio: target.FIO });
    return { ok: true, recordId: recordId, message: 'Telegram xabari muvaffaqiyatli qayta yuborildi!' };
  });
}
