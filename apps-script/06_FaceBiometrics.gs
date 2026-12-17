/**
 * IBA PRACTICE CONTROL — Server tomonidagi Face ID biometrik shablon va solishtirish moduli
 */

function validateDescriptor_(arr) {
  if (!Array.isArray(arr) || arr.length !== 128) {
    throw new Error('BIOMETRIC_INVALID: Yuz deskriptori 128 o\'lchamli vektor bo\'lishi shart.');
  }
  let normSq = 0;
  const cleaned = new Array(128);
  for (let i = 0; i < 128; i++) {
    const v = Number(arr[i]);
    if (!isFinite(v)) {
      throw new Error('BIOMETRIC_INVALID: Yuz vektorida noto\'g\'ri qiymat mavjud.');
    }
    cleaned[i] = Math.round(v * 1000000) / 1000000;
    normSq += cleaned[i] * cleaned[i];
  }
  if (normSq < 0.05) {
    throw new Error('BIOMETRIC_INVALID: Yuz vektori bo\'sh yoki sifatsiz.');
  }
  return cleaned;
}

function euclideanDistance_(a, b) {
  let sum = 0;
  for (let i = 0; i < 128; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

function registerFaceTemplate_(token, payload) {
  return withScriptLock_(function () {
    const session = requireAuth_(token);
    let targetStudentId = session.sub;

    if (session.role === 'ADMIN') {
      targetStudentId = String((payload && payload.studentId) || '').trim();
      if (!targetStudentId) {
        throw new Error('Admin yuz ro\'yxatga olishda talaba ID sini ko\'rsatishi kerak.');
      }
    }

    const student = findStudentById_(targetStudentId);
    if (!student || student.STATUS === 'DELETED') {
      throw new Error('Talaba topilmadi.');
    }
    if (student.STATUS === 'BLOCKED') {
      throw new Error('Bloklangan talaba uchun yuz ro\'yxatdan o\'tkazib bo\'lmaydi.');
    }

    // Talaba o'zi kirganda rozilik tekshiruvi
    if (session.role === 'STUDENT') {
      if (!String(student.CONSENT_AT || '').trim()) {
        throw new Error('CONSENT_REQUIRED: Avval biometrik ma\'lumotlarni qayta ishlashga rozilik bering.');
      }
      if (String(student.FACE_TEMPLATE || '').trim()) {
        throw new Error('FACE_ALREADY_REGISTERED: Yuzingiz allaqachon ro\'yxatdan o\'tgan. Qayta ro\'yxatdan o\'tish uchun administratorga murojaat qiling.');
      }
    }

    const rawDescriptors = payload && payload.descriptors;
    if (!Array.isArray(rawDescriptors) || rawDescriptors.length < 1) {
      throw new Error('Kamida 1 ta sifatli yuz shabloni yuborilishi shart.');
    }
    if (rawDescriptors.length > 5) {
      throw new Error('Deskriptorlar soni me\'yordan oshib ketdi.');
    }

    const validDescriptors = rawDescriptors.map(validateDescriptor_);

    // Bir nechta burchak bir xil shaxsga tegishli ekanini ichki tekshirish
    for (let i = 1; i < validDescriptors.length; i++) {
      const intraDist = euclideanDistance_(validDescriptors[0], validDescriptors[i]);
      if (intraDist > 0.62) {
        throw new Error('BIOMETRIC_INCONSISTENT: Ro\'yxatdan o\'tish davomida har xil yuzlar aniqlandi. Jarayonni qayta bajaring.');
      }
    }

    // Sifatli reference rasmni Drive ga maxfiy saqlash
    let refPhotoId = String(student.REF_PHOTO_ID || '');
    if (payload && payload.photoBase64) {
      const blob = decodeBase64PhotoToBlob_(
        payload.photoBase64,
        student.LOGIN + '_ref_' + Date.now() + '.jpg'
      );
      const saved = savePrivatePhotoToDrive_(blob, ['_REFERENCE', student.GROUP]);
      refPhotoId = saved.fileId;
    }

    const now = nowTashkent_();
    const templateObj = {
      v: 1,
      descriptors: validDescriptors,
      angles: Array.isArray(payload.angles) ? payload.angles : [],
      registeredAt: now.dateStr + ' ' + now.timeStr,
      registeredBy: session.login
    };

    updateRowByIndex_(APP_CONFIG.SHEETS.STUDENTS, student._rowIndex, {
      FACE_TEMPLATE: JSON.stringify(templateObj),
      REF_PHOTO_ID: refPhotoId
    });

    writeAuditLog_(session.login, 'FACE_TEMPLATE_REGISTERED', {
      studentId: student.ID,
      studentLogin: student.LOGIN,
      descriptorCount: validDescriptors.length,
      registeredByRole: session.role
    });

    return {
      ok: true,
      studentId: student.ID,
      descriptorCount: validDescriptors.length,
      refPhotoId: refPhotoId,
      message: 'Face ID biometrik shabloni muvaffaqiyatli saqlandi.'
    };
  });
}

function verifyStudentFaceAndLiveness_(student, liveDescriptorRaw, livenessProof, settings) {
  if (!String(student.FACE_TEMPLATE || '').trim()) {
    throw new Error('FACE_NOT_REGISTERED: Talaba yuzi hali ro\'yxatdan o\'tkazilmagan.');
  }

  let template;
  try {
    template = JSON.parse(String(student.FACE_TEMPLATE));
  } catch (e) {
    throw new Error('BIOMETRIC_CORRUPT: Saqlangan biometrik shablon o\'qib bo\'lmadi.');
  }

  if (!template || !Array.isArray(template.descriptors) || template.descriptors.length === 0) {
    throw new Error('FACE_NOT_REGISTERED: Yaroqli biometrik shablon topilmadi.');
  }

  // 1. Liveness detection server tekshiruvi (ko'z pirpiratish + bosh burish + jonli kadr harakati)
  if (settings.LIVENESS_ENABLED) {
    if (!livenessProof || livenessProof.passed !== true) {
      throw new Error('LIVENESS_FAILED: Haqiqiy inson tekshiruvi (Liveness Detection) tasdiqlanmadi. Rasm yoki ekran orqali kirish taqiqlangan.');
    }
    const frames = Number(livenessProof.framesAnalyzed || 0);
    const hasBlinkOrMouth = Boolean(livenessProof.blinkDetected || livenessProof.mouthActionDetected);
    const hasTurn = Boolean(livenessProof.headTurnDetected);
    const motionVar = Number(livenessProof.frameMotionVariance || 0);
    if (frames < 6 || !hasBlinkOrMouth || !hasTurn || motionVar <= 0) {
      throw new Error('LIVENESS_FAILED: Jonli tekshiruv to‘liq bajarilmadi (ko‘z pirpiratish va bosh burish talab etiladi).');
    }
  }

  // 2. Yuz vektorini solishtirish
  const liveVec = validateDescriptor_(liveDescriptorRaw);
  let minDistance = Infinity;
  let totalDist = 0;

  for (let i = 0; i < template.descriptors.length; i++) {
    const d = euclideanDistance_(liveVec, template.descriptors[i]);
    if (d < minDistance) minDistance = d;
    totalDist += d;
  }

  const avgDistance = totalDist / template.descriptors.length;
  const threshold = Number(settings.FACE_MATCH_THRESHOLD) || 0.48;
  const matched = minDistance <= threshold;

  return {
    matched: matched,
    minDistance: Math.round(minDistance * 10000) / 10000,
    avgDistance: Math.round(avgDistance * 10000) / 10000,
    threshold: threshold
  };
}
