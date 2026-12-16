/**
 * IBA PRACTICE CONTROL — HTTP API va HtmlService marshrutizatori
 */

function doGet(e) {
  const params = (e && e.parameter) || {};
  if (params.action === 'health') {
    const now = nowTashkent_();
    return ContentService
      .createTextOutput(JSON.stringify({
        ok: true,
        app: APP_CONFIG.APP_NAME,
        institution: APP_CONFIG.INSTITUTION,
        serverTime: now.iso
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // Agar Apps Script Web App URL to'g'ridan-to'g'ri brauzerda ochilsa, to'liq UI ni yuklash
  const template = HtmlService.createTemplateFromFile('Index');
  return template.evaluate()
    .setTitle('IBA PRACTICE CONTROL — Face ID Davomat Tizimi')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doPost(e) {
  let req = {};
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    req = JSON.parse(raw);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: 'Noto\'g\'ri JSON so\'rov formati.' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const result = handleApiRequest(req);
  return ContentService
    .createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * google.script.run hamda doPost uchun yagona API kirish nuqtasi
 */
function handleApiRequest(req) {
  try {
    const action = String((req && req.action) || '').trim();
    const token = String((req && req.token) || '').trim();
    const payload = (req && req.payload) || {};

    let data;
    switch (action) {
      case 'ping':
        data = { pong: true, time: nowTashkent_().iso };
        break;
      case 'login':
        data = loginUser_(payload);
        break;
      case 'getProfile':
        data = getSessionProfile_(token);
        break;
      case 'saveConsent':
        data = saveBiometricConsent_(token, payload);
        break;
      case 'changeAdminPassword':
        data = changeAdminPassword_(token, payload);
        break;
      case 'registerFace':
        data = registerFaceTemplate_(token, payload);
        break;
      case 'submitAttendance':
        data = submitFaceAttendance_(token, payload);
        break;
      case 'studentDashboard':
        data = getStudentDashboard_(token);
        break;
      case 'adminDashboard':
        data = getAdminDashboard_(token, payload);
        break;
      case 'listGroups':
        data = listGroups_(token);
        break;
      case 'saveGroup':
        data = saveGroup_(token, payload);
        break;
      case 'registerStudents':
        data = registerStudentsBatch_(token, payload);
        break;
      case 'listStudents':
        data = listStudents_(token, payload);
        break;
      case 'updateStudent':
        data = updateStudentAction_(token, payload);
        break;
      case 'getSettings':
        data = getAdminSettings_(token);
        break;
      case 'updateSettings':
        data = updateAdminSettings_(token, payload);
        break;
      case 'testTelegram':
        data = testTelegramConnection_(token);
        break;
      case 'resendTelegram':
        data = resendTelegramNotification_(token, payload);
        break;
      case 'getAuditLogs':
        data = getAuditLogs_(token, payload);
        break;
      case 'getPhoto':
        data = getSecurePhoto_(token, payload);
        break;
      default:
        throw new Error('Noma\'lum API amali: ' + action);
    }

    return { ok: true, data: data };
  } catch (err) {
    return {
      ok: false,
      error: err && err.message ? String(err.message) : String(err)
    };
  }
}
