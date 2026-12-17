/**
 * IBA PRACTICE CONTROL — To'liq avtomatlashtirilgan backend & integratsiya test to'plami
 * 15 ta sinov ssenariysi + xavfsizlik + Excel + LockService + Telegram + Face ID + GPS tekshiruvlari
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const assert = require('assert');

const rootDir = path.resolve(__dirname, '..');
const gasDir = path.join(rootDir, 'apps-script');

function createGasSandbox() {
  const scriptProps = {};
  const driveFiles = {};
  const driveFolders = {};
  const telegramRequests = [];
  let telegramForceFail = false;
  let lockCount = 0;
  let lockBalance = 0;
  let activeSpreadsheet = null;
  let virtualTimeMs = new Date('2026-12-16T08:25:34+05:00').getTime();

  function makeBlob(bytesBuf, contentType, name) {
    const buf = Buffer.isBuffer(bytesBuf) ? bytesBuf : Buffer.from(String(bytesBuf), 'utf8');
    return {
      _buf: buf,
      getBytes: function () { return Array.from(buf).map(b => (b > 127 ? b - 256 : b)); },
      getDataAsString: function (enc) { return buf.toString((enc || 'utf8').toLowerCase().replace('-', '')); },
      getContentType: function () { return contentType || 'application/octet-stream'; },
      getName: function () { return name || 'blob'; }
    };
  }

  function createSheetObj(name) {
    const grid = [];
    const sheetObj = {
      _name: name,
      _grid: grid,
      getName: () => name,
      getLastRow: () => grid.length,
      getLastColumn: () => grid.reduce((m, r) => Math.max(m, r.length), 0),
      setFrozenRows: () => {},
      autoResizeColumns: () => {},
      deleteRow: (rowIdx) => { grid.splice(rowIdx - 1, 1); },
      getRange: (row, col, numRows = 1, numCols = 1) => {
        const rangeObj = {
          setBackground: () => rangeObj,
          setFontColor: () => rangeObj,
          setFontWeight: () => rangeObj,
          setHorizontalAlignment: () => rangeObj,
          setNumberFormat: () => rangeObj,
          setValue: (v) => {
            while (grid.length < row) grid.push([]);
            while (grid[row - 1].length < col) grid[row - 1].push('');
            grid[row - 1][col - 1] = v;
            return rangeObj;
          },
          getValues: () => {
            const out = [];
            for (let r = 0; r < numRows; r++) {
              const rowData = grid[row - 1 + r] || [];
              const slice = [];
              for (let c = 0; c < numCols; c++) {
                const v = rowData[col - 1 + c];
                slice.push(v === undefined ? '' : v);
              }
              out.push(slice);
            }
            return out;
          },
          setValues: (vals) => {
            for (let r = 0; r < vals.length; r++) {
              const targetR = row - 1 + r;
              while (grid.length <= targetR) grid.push([]);
              for (let c = 0; c < vals[r].length; c++) {
                const targetC = col - 1 + c;
                while (grid[targetR].length <= targetC) grid[targetR].push('');
                grid[targetR][targetC] = vals[r][c];
              }
            }
            return rangeObj;
          }
        };
        return rangeObj;
      }
    };
    return sheetObj;
  }

  function createSpreadsheetObj(id) {
    const sheets = [createSheetObj('Sheet1')];
    return {
      _id: id,
      getId: () => id,
      getUrl: () => 'https://docs.google.com/spreadsheets/d/' + id,
      getSheets: () => sheets.slice(),
      getSheetByName: (n) => sheets.find(s => s.getName() === n) || null,
      insertSheet: (n) => {
        const s = createSheetObj(n);
        sheets.push(s);
        return s;
      },
      deleteSheet: (s) => {
        const idx = sheets.indexOf(s);
        if (idx !== -1) sheets.splice(idx, 1);
      }
    };
  }

  function makeFolder(id, name) {
    const children = [];
    const folder = {
      _id: id,
      _access: 'PRIVATE',
      getId: () => id,
      getName: () => name,
      isTrashed: () => false,
      setSharing: (acc) => { folder._access = acc; },
      getFoldersByName: (sub) => {
        const matches = children.filter(c => c.getName() === sub);
        let idx = 0;
        return { hasNext: () => idx < matches.length, next: () => matches[idx++] };
      },
      createFolder: (sub) => {
        const f = makeFolder('FLD_' + crypto.randomUUID().slice(0, 8), sub);
        children.push(f);
        driveFolders[f.getId()] = f;
        return f;
      },
      createFile: (blob) => {
        const fid = 'FILE_' + crypto.randomUUID().slice(0, 12);
        const fileObj = {
          _id: fid,
          _blob: blob,
          _access: 'PRIVATE',
          getId: () => fid,
          setSharing: (acc) => { fileObj._access = acc; },
          getBlob: () => blob
        };
        driveFiles[fid] = fileObj;
        return fileObj;
      }
    };
    driveFolders[id] = folder;
    return folder;
  }

  const rootFolders = [];

  const sandbox = {
    console: console,
    Math: Math,
    Date: class extends Date {
      constructor(...args) {
        if (args.length === 0) super(virtualTimeMs);
        else super(...args);
      }
      static now() { return virtualTimeMs; }
    },
    Logger: { log: () => {} },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => activeSpreadsheet,
      create: (title) => {
        const ss = createSpreadsheetObj('SS_' + crypto.randomUUID().slice(0, 8));
        activeSpreadsheet = ss;
        return ss;
      },
      openById: (id) => {
        if (activeSpreadsheet && activeSpreadsheet.getId() === id) return activeSpreadsheet;
        return null;
      }
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (Object.prototype.hasOwnProperty.call(scriptProps, k) ? scriptProps[k] : null),
        setProperty: (k, v) => { scriptProps[k] = String(v); }
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => {
          lockCount++;
          lockBalance++;
          return true;
        },
        releaseLock: () => {
          lockBalance--;
        }
      })
    },
    DriveApp: {
      Access: { PRIVATE: 'PRIVATE' },
      Permission: { NONE: 'NONE' },
      getFolderById: (id) => driveFolders[id] || null,
      getFoldersByName: (name) => {
        const m = rootFolders.filter(f => f.getName() === name);
        let i = 0;
        return { hasNext: () => i < m.length, next: () => m[i++] };
      },
      createFolder: (name) => {
        const f = makeFolder('FLD_' + crypto.randomUUID().slice(0, 8), name);
        rootFolders.push(f);
        return f;
      },
      getFileById: (id) => {
        if (!driveFiles[id]) throw new Error('File not found: ' + id);
        return driveFiles[id];
      }
    },
    UrlFetchApp: {
      fetch: (url, opts) => {
        telegramRequests.push({ url: url, opts: opts });
        if (telegramForceFail) {
          return {
            getResponseCode: () => 502,
            getContentText: () => JSON.stringify({ ok: false, description: 'Simulated Telegram outage' })
          };
        }
        return {
          getResponseCode: () => 200,
          getContentText: () => JSON.stringify({ ok: true, result: { message_id: telegramRequests.length } })
        };
      }
    },
    ContentService: {
      MimeType: { JSON: 'JSON' },
      createTextOutput: (txt) => {
        const out = { _text: txt, setMimeType: () => out, getContent: () => txt };
        return out;
      }
    },
    HtmlService: {
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
      createTemplateFromFile: (name) => ({
        evaluate: () => {
          const evalObj = {
            setTitle: () => evalObj,
            addMetaTag: () => evalObj,
            setXFrameOptionsMode: () => evalObj,
            getContent: () => fs.readFileSync(path.join(gasDir, name + '.html'), 'utf8')
          };
          return evalObj;
        }
      })
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      getUuid: () => crypto.randomUUID(),
      newBlob: (data, ct, name) => {
        if (Array.isArray(data)) {
          const u8 = Buffer.from(data.map(b => (b < 0 ? b + 256 : b)));
          return makeBlob(u8, ct, name);
        }
        return makeBlob(data, ct, name);
      },
      computeDigest: (alg, str) => {
        const hash = crypto.createHash('sha256').update(String(str), 'utf8').digest();
        return Array.from(hash).map(b => (b > 127 ? b - 256 : b));
      },
      computeHmacSha256Signature: (data, key) => {
        const mac = crypto.createHmac('sha256', String(key)).update(String(data), 'utf8').digest();
        return Array.from(mac).map(b => (b > 127 ? b - 256 : b));
      },
      base64Encode: (bytes) => {
        const buf = Buffer.from(bytes.map(b => (b < 0 ? b + 256 : b)));
        return buf.toString('base64');
      },
      base64EncodeWebSafe: (bytes) => {
        const buf = Buffer.from(bytes.map(b => (b < 0 ? b + 256 : b)));
        return buf.toString('base64url');
      },
      base64Decode: (b64) => {
        const buf = Buffer.from(b64, 'base64');
        return Array.from(buf).map(b => (b > 127 ? b - 256 : b));
      },
      base64DecodeWebSafe: (b64) => {
        const buf = Buffer.from(b64, 'base64url');
        return Array.from(buf).map(b => (b > 127 ? b - 256 : b));
      },
      formatDate: (dateObj, tz, fmt) => {
        // Asia/Tashkent UTC+5
        const t = new Date(dateObj.getTime() + 5 * 3600 * 1000);
        const yyyy = String(t.getUTCFullYear());
        const MM = String(t.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(t.getUTCDate()).padStart(2, '0');
        const HH = String(t.getUTCHours()).padStart(2, '0');
        const mm = String(t.getUTCMinutes()).padStart(2, '0');
        const ss = String(t.getUTCSeconds()).padStart(2, '0');
        return fmt
          .replace('yyyy', yyyy)
          .replace('MM', MM)
          .replace('dd', dd)
          .replace('HH', HH)
          .replace('mm', mm)
          .replace('ss', ss);
      }
    }
  };

  vm.createContext(sandbox);
  const gsFiles = fs.readdirSync(gasDir).filter(f => f.endsWith('.gs')).sort();
  gsFiles.forEach(file => {
    const code = fs.readFileSync(path.join(gasDir, file), 'utf8');
    vm.runInContext(code, sandbox, { filename: file });
  });

  return {
    vm: sandbox,
    setTime: (iso) => { virtualTimeMs = new Date(iso).getTime(); },
    setTelegramFail: (flag) => { telegramForceFail = Boolean(flag); },
    getTelegramRequests: () => telegramRequests,
    getScriptProps: () => scriptProps,
    getDriveFiles: () => driveFiles,
    getLockStats: () => ({ lockCount, lockBalance }),
    getSpreadsheet: () => activeSpreadsheet
  };
}

function makeFakeDescriptor(seed, noiseScale = 0) {
  const vec = [];
  for (let i = 0; i < 128; i++) {
    const base = Math.sin((seed + 1) * (i + 1) * 0.37) * 0.14;
    const noise = noiseScale ? (Math.cos(i * 1.9 + seed) * noiseScale) : 0;
    vec.push(Math.round((base + noise) * 100000) / 100000);
  }
  return vec;
}

const SAMPLE_JPEG_B64 = 'data:image/jpeg;base64,' + Buffer.from('FAKE_HIGH_QUALITY_JPEG_BYTES_' + 'X'.repeat(200)).toString('base64');

function callApi(ctx, action, token, payload) {
  const res = ctx.vm.handleApiRequest({ action, token, payload });
  return res;
}

function runAllTests() {
  console.log('🚀 IBA PRACTICE CONTROL — To\'liq test jarayoni boshlandi...\n');
  const env = createGasSandbox();

  // 1. SETUP_SYSTEM() va qayta ishga tushirishda ma'lumotlar saqlanishi
  const setup1 = env.vm.SETUP_SYSTEM();
  assert.strictEqual(setup1.ok, true);
  const ss = env.getSpreadsheet();
  ['STUDENTS', 'GROUPS', 'ATTENDANCE', 'SETTINGS', 'AUDIT_LOGS'].forEach(name => {
    assert(ss.getSheetByName(name), 'Missing sheet: ' + name);
  });
  console.log('✅ [1] SETUP_SYSTEM 5 ta jadval va maxfiy Drive papkasini yaratdi.');

  // Admin login
  const appConfig = vm.runInContext('APP_CONFIG', env.vm);
  const adminLoginRes = callApi(env, 'login', '', {
    login: 'admin',
    password: appConfig.DEFAULT_ADMIN_PASS
  });
  assert.strictEqual(adminLoginRes.ok, true);
  const adminToken = adminLoginRes.data.token;
  assert.strictEqual(adminLoginRes.data.user.role, 'ADMIN');
  console.log('✅ [2] Admin autentifikatsiyasi (salted hash + HMAC token) ishladi.');

  // 2. Yangi guruh yaratish
  const grpRes = callApi(env, 'saveGroup', adminToken, {
    groupName: '101-26',
    description: 'Tibbiyot amaliyoti 1-guruh'
  });
  assert.strictEqual(grpRes.ok, true);
  console.log('✅ [3] Yangi guruh (101-26) yaratildi.');

  // 3. 100 ta talabani batch (Excel import simulyatsiyasi) orqali yuklash
  const batch100 = [];
  for (let i = 1; i <= 100; i++) {
    batch100.push({ fio: 'Talaba Testov ' + String(i).padStart(3, '0'), groupName: '101-26' });
  }
  const t0 = Date.now();
  const regBatchRes = callApi(env, 'registerStudents', adminToken, {
    groupName: '101-26',
    students: batch100
  });
  const dt = Date.now() - t0;
  assert.strictEqual(regBatchRes.ok, true);
  assert.strictEqual(regBatchRes.data.count, 100);
  const creds = regBatchRes.data.credentials;
  assert.strictEqual(creds[0].login, '10126_001');
  assert.strictEqual(creds[99].login, '10126_100');
  // Parol ochiq matnda bazada yo'qligini tekshirish
  const studentsSheet = ss.getSheetByName('STUDENTS')._grid;
  assert.strictEqual(studentsSheet.length, 101); // 1 header + 100 rows
  assert(studentsSheet[1][4].startsWith('sha256$'), 'Password must be salted hash!');
  assert(!studentsSheet[1][4].includes(creds[0].password), 'Plain password must never be stored!');
  console.log(`✅ [4] 100 ta talaba (${dt}ms) unikal login (10126_001..10126_100) va salted xesh bilan ro'yxatdan o'tdi.`);

  // SETUP_SYSTEM qayta chaqirilganda mavjud 100 ta talaba o'chib ketmasligi
  env.vm.SETUP_SYSTEM();
  assert.strictEqual(ss.getSheetByName('STUDENTS')._grid.length, 101);
  console.log('✅ [5] SETUP_SYSTEM qayta ishga tushirilganda mavjud 100 ta talaba saqlanib qoldi.');

  // 4. Talaba login orqali kirishi + noto'g'ri parol rad etilishi
  const badLogin = callApi(env, 'login', '', { login: creds[0].login, password: 'WrongPassword!' });
  assert.strictEqual(badLogin.ok, false);

  const stLoginRes = callApi(env, 'login', '', { login: creds[0].login, password: creds[0].password });
  assert.strictEqual(stLoginRes.ok, true);
  const st1Token = stLoginRes.data.token;
  assert.strictEqual(stLoginRes.data.user.role, 'STUDENT');

  // Talaba admin API ga kira olmasligi
  const forbiddenRes = callApi(env, 'adminDashboard', st1Token, {});
  assert.strictEqual(forbiddenRes.ok, false);
  assert(forbiddenRes.error.includes('FORBIDDEN'));
  console.log('✅ [6] Talaba login qildi, noto\'g\'ri parol va ruxsatsiz admin endpointi rad etildi.');

  // 5. Biometrik rozilik va Face ID 3-burchakdan ro'yxatdan o'tish
  const noConsentReg = callApi(env, 'registerFace', st1Token, {
    descriptors: [makeFakeDescriptor(1)],
    photoBase64: SAMPLE_JPEG_B64
  });
  assert.strictEqual(noConsentReg.ok, false);
  assert(noConsentReg.error.includes('CONSENT_REQUIRED'));

  const consentRes = callApi(env, 'saveConsent', st1Token, { accepted: true });
  assert.strictEqual(consentRes.ok, true);

  const face1Front = makeFakeDescriptor(1, 0);
  const face1Left = makeFakeDescriptor(1, 0.015);
  const face1Right = makeFakeDescriptor(1, -0.015);
  const regFaceRes = callApi(env, 'registerFace', st1Token, {
    descriptors: [face1Front, face1Left, face1Right],
    angles: ['FRONT', 'LEFT', 'RIGHT'],
    photoBase64: SAMPLE_JPEG_B64
  });
  assert.strictEqual(regFaceRes.ok, true);
  assert.strictEqual(regFaceRes.data.descriptorCount, 3);
  console.log('✅ [7] Rozilik olindi va 3 burchakli Face ID biometrik shabloni saqlandi.');

  // Boshqa talaba (2-talaba) ham ro'yxatdan o'tadi (parallel va rasm izolyatsiyasi uchun)
  const st2Login = callApi(env, 'login', '', { login: creds[1].login, password: creds[1].password });
  const st2Token = st2Login.data.token;
  callApi(env, 'saveConsent', st2Token, { accepted: true });
  callApi(env, 'registerFace', st2Token, {
    descriptors: [makeFakeDescriptor(99)],
    angles: ['FRONT'],
    photoBase64: SAMPLE_JPEG_B64
  });

  // Talaba 2 Talaba 1 ning rasmiga kira olmasligi
  const crossPhoto = callApi(env, 'getPhoto', st2Token, { fileId: regFaceRes.data.refPhotoId });
  assert.strictEqual(crossPhoto.ok, false);
  assert(crossPhoto.error.includes('FORBIDDEN'));

  // Admin talaba login/parolini tiklashi (UPDATE_CREDENTIALS) va takroriy loginni rad etish
  const dupLoginAttempt = callApi(env, 'updateStudent', adminToken, {
    studentId: creds[2].id,
    actionType: 'UPDATE_CREDENTIALS',
    newLogin: creds[0].login,
    newPassword: 'TestPass123'
  });
  assert.strictEqual(dupLoginAttempt.ok, false);
  const updCredRes = callApi(env, 'updateStudent', adminToken, {
    studentId: creds[2].id,
    actionType: 'UPDATE_CREDENTIALS',
    newLogin: 'custom_10126_003',
    newPassword: 'NewPass2026'
  });
  assert.strictEqual(updCredRes.ok, true);
  const customLoginCheck = callApi(env, 'login', '', { login: 'custom_10126_003', password: 'NewPass2026' });
  assert.strictEqual(customLoginCheck.ok, true);
  console.log('✅ [8] Biometrik rasm izolyatsiyasi va Login/Parol tiklash (UPDATE_CREDENTIALS) tasdiqlandi.');

  // 6. Telegram sozlamalarini yoqish (Token ScriptProperties da, frontendga ko'rinmasligi shart!)
  const updSet = callApi(env, 'updateSettings', adminToken, {
    gpsEnabled: true,
    telegramEnabled: true,
    telegramBotToken: '123456:TEST_SECRET_TOKEN_XYZ',
    telegramAdminId: '987654321',
    livenessEnabled: true,
    faceMatchThreshold: 0.48
  });
  assert.strictEqual(updSet.ok, true);
  assert.strictEqual(updSet.data.telegramTokenConfigured, true);
  assert(!JSON.stringify(updSet.data).includes('TEST_SECRET_TOKEN_XYZ'), 'Bot token leaked to frontend!');
  assert(!JSON.stringify(stLoginRes.data).includes('TEST_SECRET_TOKEN_XYZ'), 'Bot token leaked to student!');
  console.log('✅ [9] Telegram Bot Token ScriptProperties da maxfiy saqlandi (frontendda ko\'rinmaydi).');

  // 7. Boshqa odamning yuzi bilan kirish rad etilishi
  const spoofFaceRes = callApi(env, 'submitAttendance', st1Token, {
    clientRequestId: 'REQ_SPOOF_FACE',
    descriptor: makeFakeDescriptor(99), // Talaba 2 yuzi!
    photoBase64: SAMPLE_JPEG_B64,
    liveness: { passed: true, blinkDetected: true, headTurnDetected: true, framesAnalyzed: 10, frameMotionVariance: 2.1 },
    gps: { latitude: 38.86, longitude: 65.79, accuracy: 12 },
    gpsStatus: 'OK'
  });
  assert.strictEqual(spoofFaceRes.ok, false);
  assert(spoofFaceRes.error.includes('FACE_MISMATCH'));
  console.log('✅ [10] Boshqa odamning yuzi bilan kirish rad etildi (FACE_MISMATCH).');

  // 8. Rasm bilan aldashga qarshi Liveness detection rad etilishi (bosh burish / jonli harakat yo'q -> rasm!)
  const spoofPhotoRes = callApi(env, 'submitAttendance', st1Token, {
    clientRequestId: 'REQ_SPOOF_LIVENESS_1',
    descriptor: makeFakeDescriptor(1, 0.005),
    photoBase64: SAMPLE_JPEG_B64,
    liveness: { passed: true, headTurnDetected: false, framesAnalyzed: 10, frameMotionVariance: 0 },
    gps: { latitude: 38.86, longitude: 65.79, accuracy: 12 },
    gpsStatus: 'OK'
  });
  assert.strictEqual(spoofPhotoRes.ok, false);
  assert(spoofPhotoRes.error.includes('LIVENESS_FAILED'));
  console.log('✅ [11] Rasm/ekran bilan aldash urinishi Liveness Detection orqali rad etildi.');

  // 9. Birinchi muvaffaqiyatli tekshiruv — KELDI + GPS + Telegram rasm
  env.setTime('2026-12-16T08:25:34+05:00');
  const keldiRes = callApi(env, 'submitAttendance', st1Token, {
    clientRequestId: 'REQ_KELDI_1',
    descriptor: makeFakeDescriptor(1, 0.005),
    photoBase64: SAMPLE_JPEG_B64,
    liveness: { passed: true, headTurnDetected: true, framesAnalyzed: 12, frameMotionVariance: 3.4 },
    gps: { latitude: 38.8600, longitude: 65.7900, accuracy: 14 },
    gpsStatus: 'OK'
  });
  assert.strictEqual(keldiRes.ok, true);
  assert.strictEqual(keldiRes.data.record.type, 'KELDI');
  assert.strictEqual(keldiRes.data.record.time, '08:25:34');
  assert.strictEqual(keldiRes.data.record.mapsUrl, 'https://www.google.com/maps?q=38.86,65.79');
  assert.strictEqual(keldiRes.data.record.telegramSent, true);
  assert(keldiRes.data.dashboard && keldiRes.data.dashboard.todaySummary.keldiTime === '08:25:34');

  // Double-tap (bir vaqtda 2 marta bosilganda) bloklanishi
  const doubleTapSameReq = callApi(env, 'submitAttendance', st1Token, {
    clientRequestId: 'REQ_KELDI_1',
    descriptor: makeFakeDescriptor(1, 0.005),
    photoBase64: SAMPLE_JPEG_B64,
    liveness: { passed: true, headTurnDetected: true, framesAnalyzed: 12, frameMotionVariance: 3.4 },
    gps: { latitude: 38.8600, longitude: 65.7900, accuracy: 14 },
    gpsStatus: 'OK'
  });
  assert.strictEqual(doubleTapSameReq.ok, false);
  assert(doubleTapSameReq.error.includes('DUPLICATE_REQUEST'));

  env.setTime('2026-12-16T08:25:36+05:00');
  const fastDoubleTap = callApi(env, 'submitAttendance', st1Token, {
    clientRequestId: 'REQ_FAST_2',
    descriptor: makeFakeDescriptor(1, 0.005),
    photoBase64: SAMPLE_JPEG_B64,
    liveness: { passed: true, headTurnDetected: true, framesAnalyzed: 12, frameMotionVariance: 3.4 },
    gps: { latitude: 38.8600, longitude: 65.7900, accuracy: 14 },
    gpsStatus: 'OK'
  });
  assert.strictEqual(fastDoubleTap.ok, false);
  assert(fastDoubleTap.error.includes('DUPLICATE_TAP'));

  const tgReqs = env.getTelegramRequests();
  assert.strictEqual(tgReqs.length, 1);
  assert(tgReqs[0].url.includes('/sendPhoto'));
  assert(tgReqs[0].opts.payload.caption.includes('KELDINGIZ'));
  assert(tgReqs[0].opts.payload.caption.includes('https://www.google.com/maps?q=38.86,65.79'));
  console.log('✅ [12] KELDI + GPS + Google Maps + Telegram sendPhoto + double-tap himoyasi tasdiqlandi.');

  // 10. Ikkinchi tekshiruv — KETDI + Davomiylik (8 soat 39 daqiqa) + Telegram
  env.setTime('2026-12-16T17:05:21+05:00');
  const ketdiRes = callApi(env, 'submitAttendance', st1Token, {
    clientRequestId: 'REQ_KETDI_1',
    descriptor: makeFakeDescriptor(1, -0.006),
    photoBase64: SAMPLE_JPEG_B64,
    liveness: { passed: true, headTurnDetected: true, framesAnalyzed: 11, frameMotionVariance: 2.9 },
    gps: { latitude: 38.8612, longitude: 65.7915, accuracy: 10 },
    gpsStatus: 'OK'
  });
  assert.strictEqual(ketdiRes.ok, true);
  assert.strictEqual(ketdiRes.data.record.type, 'KETDI');
  assert.strictEqual(ketdiRes.data.record.durationText, '8 soat 39 daqiqa');
  assert.strictEqual(tgReqs.length, 2);
  assert(tgReqs[1].opts.payload.caption.includes('KETDINGIZ'));
  assert(tgReqs[1].opts.payload.caption.includes('8 soat 39 daqiqa'));
  console.log('✅ [13] Ikkinchi tekshiruv KETDI (8 soat 39 daqiqa) va Telegram xabari yuborildi.');

  // 11. KETDI dan keyin uchinchi tekshiruv admin ruxsatisiz bloklanishi + ruxsatdan keyin ochilishi
  const thirdBlocked = callApi(env, 'submitAttendance', st1Token, {
    clientRequestId: 'REQ_3RD_BLOCKED',
    descriptor: makeFakeDescriptor(1, 0),
    photoBase64: SAMPLE_JPEG_B64,
    liveness: { passed: true, blinkDetected: true, headTurnDetected: true, framesAnalyzed: 10, frameMotionVariance: 2.0 },
    gps: null,
    gpsStatus: 'OK'
  });
  assert.strictEqual(thirdBlocked.ok, false);
  assert(thirdBlocked.error.includes('ALREADY_CHECKED_OUT'));

  // Admin bir martalik qayta KELDI ruxsatini beradi
  callApi(env, 'updateStudent', adminToken, {
    studentId: stLoginRes.data.user.id,
    actionType: 'APPROVE_REENTRY'
  });
  env.setTime('2026-12-16T18:00:00+05:00');
  const thirdAllowed = callApi(env, 'submitAttendance', st1Token, {
    clientRequestId: 'REQ_3RD_ALLOWED',
    descriptor: makeFakeDescriptor(1, 0),
    photoBase64: SAMPLE_JPEG_B64,
    liveness: { passed: true, blinkDetected: true, headTurnDetected: true, framesAnalyzed: 10, frameMotionVariance: 2.0 },
    gps: null,
    gpsStatus: 'DENIED'
  });
  assert.strictEqual(thirdAllowed.ok, true);
  assert.strictEqual(thirdAllowed.data.record.type, 'KELDI');
  assert.strictEqual(thirdAllowed.data.record.gpsStatus, 'DENIED');
  console.log('✅ [14] Ketma-ket takroriy kirish bloklandi, faqat Admin ruxsati bilan qayta KELDI ochildi.');

  // 12. Telegram xatosi davomatni bekor qilmasligi + Qayta yuborish (resendTelegram)
  callApi(env, 'updateSettings', adminToken, { gpsEnabled: false });
  env.setTelegramFail(true);
  const st2Keldi = callApi(env, 'submitAttendance', st2Token, {
    clientRequestId: 'REQ_ST2_KELDI',
    descriptor: makeFakeDescriptor(99, 0.004),
    photoBase64: SAMPLE_JPEG_B64,
    liveness: { passed: true, blinkDetected: true, headTurnDetected: true, framesAnalyzed: 9, frameMotionVariance: 1.8 },
    gps: null,
    gpsStatus: 'DISABLED'
  });
  assert.strictEqual(st2Keldi.ok, true);
  assert.strictEqual(st2Keldi.data.record.gpsStatus, 'DISABLED');
  assert.strictEqual(st2Keldi.data.record.telegramSent, false);

  // Telegram tiklanib qayta yuborish bosilganda
  env.setTelegramFail(false);
  const resendRes = callApi(env, 'resendTelegram', adminToken, { recordId: st2Keldi.data.record.id });
  assert.strictEqual(resendRes.ok, true);

  // Admin Dashboard statistikasi (16.12.2026) va xarita nuqtalari tekshiruvi
  const dash = callApi(env, 'adminDashboard', adminToken, { date: '2026-12-16' });
  assert.strictEqual(dash.ok, true);
  assert.strictEqual(dash.data.stats.totalStudents, 100);
  assert.strictEqual(dash.data.stats.arrivedToday, 2);
  assert.strictEqual(dash.data.stats.notArrivedToday, 98);
  assert.strictEqual(dash.data.stats.currentlyInPractice, 2);
  assert.strictEqual(dash.data.stats.withGpsCount, 2);
  assert.strictEqual(dash.data.mapMarkers.length, 4);

  // Admin paroli o'zgartirilganda eski token bekor bo'lishi
  const pwdChange = callApi(env, 'changeAdminPassword', adminToken, {
    currentPassword: appConfig.DEFAULT_ADMIN_PASS,
    newPassword: 'NewStrongPass2026!'
  });
  assert.strictEqual(pwdChange.ok, true);
  const oldTokenCheck = callApi(env, 'listGroups', adminToken, {});
  assert.strictEqual(oldTokenCheck.ok, false);
  assert(oldTokenCheck.error.includes('AUTH_REQUIRED'));

  // Sana almashganda (17.12.2026) eski token muddati tugaganini va yangi login bilan yangi KELDI boshlanishini tekshirish
  env.setTime('2026-12-17T08:15:00+05:00');
  const expiredCheck = callApi(env, 'studentDashboard', st2Token, {});
  assert.strictEqual(expiredCheck.ok, false);
  const st2NewDayLogin = callApi(env, 'login', '', { login: creds[1].login, password: creds[1].password });
  assert.strictEqual(st2NewDayLogin.ok, true);
  const nextDayKeldi = callApi(env, 'submitAttendance', st2NewDayLogin.data.token, {
    clientRequestId: 'REQ_NEXT_DAY',
    descriptor: makeFakeDescriptor(99, 0.002),
    photoBase64: SAMPLE_JPEG_B64,
    liveness: { passed: true, blinkDetected: true, headTurnDetected: true, framesAnalyzed: 9, frameMotionVariance: 1.9 },
    gps: null,
    gpsStatus: 'DISABLED'
  });
  assert.strictEqual(nextDayKeldi.ok, true);
  assert.strictEqual(nextDayKeldi.data.record.date, '17.12.2026');
  assert.strictEqual(nextDayKeldi.data.record.type, 'KELDI');

  // LockService balansini tekshirish
  const locks = env.getLockStats();
  assert(locks.lockCount > 0);
  assert.strictEqual(locks.lockBalance, 0, 'Unbalanced LockService release!');

  // doGet & doPost router tekshiruvi
  const healthRes = JSON.parse(env.vm.doGet({ parameter: { action: 'health' } }).getContent());
  assert.strictEqual(healthRes.ok, true);
  const htmlOut = env.vm.doGet({ parameter: {} }).getContent();
  assert(htmlOut.includes('IBA PRACTICE CONTROL'));

  console.log('✅ [15] Telegram qayta yuborish, sana almashishi, admin parol sessiya himoyasi, GPS=OFF va Dashboard tasdiqlandi.');
  console.log('\n🎉 BARCHA 15 TA ASOSIY TEST MUVAFFAQIYATLI O\'TDI!');
}

async function testVercelProxy() {
  const proxyHandler = require(path.join(rootDir, 'api', 'proxy.js'));
  const makeMockRes = () => {
    const resObj = { statusCode: 200, headers: {}, body: null, ended: false };
    return {
      _out: resObj,
      setHeader: (k, v) => { resObj.headers[k] = v; },
      status: (c) => {
        resObj.statusCode = c;
        return {
          json: (b) => { resObj.body = b; return resObj; },
          end: () => { resObj.ended = true; return resObj; }
        };
      }
    };
  };

  // 0. Vercel deployment tuzilmasi va outputDirectory tekshiruvi
  const vercelCfg = JSON.parse(fs.readFileSync(path.join(rootDir, 'vercel.json'), 'utf8'));
  const outDir = path.join(rootDir, vercelCfg.outputDirectory || 'frontend');
  assert(fs.existsSync(path.join(outDir, 'index.html')), 'Missing index.html in Vercel outputDirectory');
  assert(fs.existsSync(path.join(outDir, 'css', 'styles.css')), 'Missing css/styles.css');
  assert(fs.existsSync(path.join(outDir, 'vendor', 'face-api.js')), 'Missing vendor/face-api.js');
  assert(fs.existsSync(path.join(outDir, 'models', 'tiny_face_detector_model.bin')), 'Missing face models');
  assert(fs.existsSync(path.join(rootDir, 'api', 'proxy.js')), 'Missing api/proxy.js');

  // OPTIONS preflight
  const rOpt = makeMockRes();
  await proxyHandler({ method: 'OPTIONS' }, rOpt);
  assert.strictEqual(rOpt._out.statusCode, 204);

  // 1. Env var bo'lmaganda 503 va health gasConfigured=false
  delete process.env.GAS_WEBAPP_URL;
  const rHealth1 = makeMockRes();
  await proxyHandler({ method: 'GET' }, rHealth1);
  assert.strictEqual(rHealth1._out.body.gasConfigured, false);

  const rPostMissing = makeMockRes();
  await proxyHandler({ method: 'POST', body: { action: 'ping' } }, rPostMissing);
  assert.strictEqual(rPostMissing._out.statusCode, 503);

  // 2. Noto'g'ri domenli GAS_WEBAPP_URL SSRF himoyasi
  process.env.GAS_WEBAPP_URL = 'https://evil.example.com/hook';
  const rHealthBad = makeMockRes();
  await proxyHandler({ method: 'GET' }, rHealthBad);
  assert.strictEqual(rHealthBad._out.body.gasConfigured, false);

  // 3. To'g'ri Google Apps Script URL bilan proxy forwarding
  process.env.GAS_WEBAPP_URL = 'https://script.google.com/macros/s/AKfycbTest123/exec';
  const rHealthOk = makeMockRes();
  await proxyHandler({ method: 'GET' }, rHealthOk);
  assert.strictEqual(rHealthOk._out.body.gasConfigured, true);

  const origFetch = global.fetch;
  global.fetch = async (url, init) => {
    assert.strictEqual(url, 'https://script.google.com/macros/s/AKfycbTest123/exec');
    assert.strictEqual(init.headers['Content-Type'], 'text/plain;charset=utf-8');
    return { status: 200, text: async () => JSON.stringify({ ok: true, data: { proxied: true } }) };
  };
  try {
    const rPostOk = makeMockRes();
    await proxyHandler({ method: 'POST', body: JSON.stringify({ action: 'ping' }) }, rPostOk);
    assert.strictEqual(rPostOk._out.statusCode, 200);
    assert.strictEqual(rPostOk._out.body.data.proxied, true);
  } finally {
    global.fetch = origFetch;
    delete process.env.GAS_WEBAPP_URL;
  }
  console.log('✅ [16] Vercel Serverless Proxy (api/proxy.js) va SSRF himoyasi tasdiqlandi.');
}

runAllTests();
testVercelProxy().then(() => {
  console.log('\n🎉 BARCHA 16 TA TEST MUVAFFAQIYATLI O\'TDI!');
}).catch(err => {
  console.error(err);
  process.exit(1);
});
