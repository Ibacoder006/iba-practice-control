/**
 * IBA PRACTICE CONTROL — Xavfsizlik, kriptografiya, sessiya va blokirovka moduli
 */

function bytesToHex_(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    const v = (bytes[i] < 0 ? bytes[i] + 256 : bytes[i]).toString(16);
    hex += (v.length === 1 ? '0' : '') + v;
  }
  return hex;
}

function timingSafeEqual_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function generateRandomHex_(byteLen) {
  const chars = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < byteLen * 2; i++) {
    // Utilities.getUuid() dan entropiya qo'shish
    if (i % 32 === 0) {
      const uuidHash = Utilities.computeDigest(
        Utilities.DigestAlgorithm.SHA_256,
        Utilities.getUuid() + ':' + Date.now() + ':' + Math.random(),
        Utilities.Charset.UTF_8
      );
      const h = bytesToHex_(uuidHash);
      out += h;
      i += h.length - 1;
      continue;
    }
    out += chars[Math.floor(Math.random() * 16)];
  }
  return out.slice(0, byteLen * 2);
}

/**
 * Xavfsiz o'qilishi oson tasodifiy parol generatsiyasi (masalan: K7mP9xQ2)
 */
function generateSecurePassword_(length) {
  const len = length || 8;
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const all = upper + lower + digits;

  const seedBytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    Utilities.getUuid() + '|' + Date.now() + '|' + Math.random(),
    Utilities.Charset.UTF_8
  );

  const pick = (charset, idx) => {
    const b = seedBytes[idx % seedBytes.length];
    const u = (b < 0 ? b + 256 : b) ^ Math.floor(Math.random() * 256);
    return charset[u % charset.length];
  };

  const chars = [
    pick(upper, 0),
    pick(lower, 1),
    pick(digits, 2),
    pick(upper, 3)
  ];
  for (let i = 4; i < len; i++) {
    chars.push(pick(all, i));
  }
  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

/**
 * Salt + iteratsiyali SHA-256 parol xeshlash: format "sha256$iter$salt$hash"
 */
function hashPassword_(plainPassword, existingSalt, iterations) {
  if (!plainPassword || typeof plainPassword !== 'string') {
    throw new Error('Parol bo\'sh bo\'lishi mumkin emas');
  }
  const salt = existingSalt || generateRandomHex_(16);
  const iter = iterations || APP_CONFIG.PASSWORD_ITERATIONS;
  let current = salt + ':' + plainPassword;
  for (let i = 0; i < iter; i++) {
    const digest = Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      current + ':' + salt,
      Utilities.Charset.UTF_8
    );
    current = bytesToHex_(digest);
  }
  return 'sha256$' + iter + '$' + salt + '$' + current;
}

function verifyPassword_(plainPassword, storedHash) {
  if (!plainPassword || !storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'sha256') return false;
  const iter = parseInt(parts[1], 10);
  const salt = parts[2];
  if (!iter || !salt) return false;
  const computed = hashPassword_(plainPassword, salt, iter);
  return timingSafeEqual_(computed, storedHash);
}

function getOrCreateHmacSecret_() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty(APP_CONFIG.PROP_KEYS.AUTH_HMAC_SECRET);
  if (!secret) {
    secret = generateRandomHex_(32);
    props.setProperty(APP_CONFIG.PROP_KEYS.AUTH_HMAC_SECRET, secret);
  }
  return secret;
}

function getAdminPwdVersion_() {
  const props = PropertiesService.getScriptProperties();
  const h = String(props.getProperty(APP_CONFIG.PROP_KEYS.ADMIN_PASSWORD_HASH) || '');
  return h.slice(-12);
}

/**
 * HMAC-SHA256 imzolangan sessiya tokeni yaratish
 */
function createSessionToken_(payload) {
  const secret = getOrCreateHmacSecret_();
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload = {
    sub: payload.sub,
    role: payload.role,
    login: payload.login,
    fio: payload.fio || '',
    group: payload.group || '',
    pver: payload.role === 'ADMIN' ? getAdminPwdVersion_() : '',
    iat: nowSec,
    exp: nowSec + APP_CONFIG.SESSION_TTL_SECONDS,
    jti: Utilities.getUuid()
  };
  const bodyB64 = Utilities.base64EncodeWebSafe(
    Utilities.newBlob(JSON.stringify(fullPayload)).getBytes()
  ).replace(/=+$/, '');
  const sigBytes = Utilities.computeHmacSha256Signature(bodyB64, secret);
  const sigB64 = Utilities.base64EncodeWebSafe(sigBytes).replace(/=+$/, '');
  return bodyB64 + '.' + sigB64;
}

/**
 * Tokenni tekshirish va foydalanuvchi ma'lumotlarini qaytarish
 */
function verifySessionToken_(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const bodyB64 = parts[0];
  const sigB64 = parts[1];
  const secret = getOrCreateHmacSecret_();
  const expectedSigBytes = Utilities.computeHmacSha256Signature(bodyB64, secret);
  const expectedSigB64 = Utilities.base64EncodeWebSafe(expectedSigBytes).replace(/=+$/, '');
  if (!timingSafeEqual_(sigB64, expectedSigB64)) return null;

  try {
    const padded = bodyB64 + '==='.slice((bodyB64.length + 3) % 4);
    const jsonStr = Utilities.newBlob(Utilities.base64DecodeWebSafe(padded)).getDataAsString('UTF-8');
    const data = JSON.parse(jsonStr);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!data.exp || data.exp < nowSec) return null;
    return data;
  } catch (err) {
    return null;
  }
}

/**
 * So'rov uchun autentifikatsiya va rol tekshiruvi
 */
function requireAuth_(token, requiredRole) {
  const session = verifySessionToken_(token);
  if (!session) {
    throw new Error('AUTH_REQUIRED: Sessiya tugagan yoki noto\'g\'ri. Qayta tizimga kiring.');
  }
  if (requiredRole && session.role !== requiredRole) {
    throw new Error('FORBIDDEN: Bu amal uchun ruxsat yo\'q.');
  }
  if (session.role === 'ADMIN') {
    const currentVer = getAdminPwdVersion_();
    if (session.pver && currentVer && !timingSafeEqual_(session.pver, currentVer)) {
      throw new Error('AUTH_REQUIRED: Admin paroli o\'zgartirilgan. Qayta tizimga kiring.');
    }
  }
  if (session.role === 'STUDENT') {
    const student = findStudentById_(session.sub);
    if (!student) {
      throw new Error('AUTH_INVALID: Talaba topilmadi.');
    }
    if (student.STATUS === 'BLOCKED' || student.STATUS === 'DELETED') {
      throw new Error('ACCOUNT_BLOCKED: Sizning akkauntingiz bloklangan. Administratorga murojaat qiling.');
    }
    session._student = student;
  }
  return session;
}

/**
 * Ko'p foydalanuvchili parallel so'rovlarda ma'lumot to'qnashmasligi uchun LockService
 */
function withScriptLock_(fn) {
  const lock = LockService.getScriptLock();
  const acquired = lock.tryLock(APP_CONFIG.LOCK_TIMEOUT_MS);
  if (!acquired) {
    throw new Error('SERVER_BUSY: Server hozir band, iltimos bir necha soniyadan so\'ng qayta urinib ko\'ring.');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function nowTashkent_() {
  const now = new Date();
  return {
    dateObj: now,
    iso: Utilities.formatDate(now, APP_CONFIG.TIMEZONE, "yyyy-MM-dd'T'HH:mm:ss"),
    dateStr: Utilities.formatDate(now, APP_CONFIG.TIMEZONE, 'dd.MM.yyyy'),
    dateKey: Utilities.formatDate(now, APP_CONFIG.TIMEZONE, 'yyyy-MM-dd'),
    timeStr: Utilities.formatDate(now, APP_CONFIG.TIMEZONE, 'HH:mm:ss')
  };
}

/**
 * Sana formatlarini normallashtirish (dd.MM.yyyy va yyyy-MM-dd orasida)
 */
function normalizeDateStr_(val) {
  if (!val) return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, APP_CONFIG.TIMEZONE, 'dd.MM.yyyy');
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const p = s.split('-');
    return p[2] + '.' + p[1] + '.' + p[0];
  }
  return s;
}

function normalizeTimeStr_(val) {
  if (!val) return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, APP_CONFIG.TIMEZONE, 'HH:mm:ss');
  }
  return String(val).trim();
}

/**
 * Google Sheets formula injection (=, +, -, @) va boshqaruv belgilaridan himoya
 */
function sanitizeSheetText_(val) {
  const s = String(val || '').replace(/[\r\n\t]+/g, ' ').trim();
  if (!s) return '';
  if (/^[=+\-@]/.test(s)) {
    return "'" + s;
  }
  return s;
}
