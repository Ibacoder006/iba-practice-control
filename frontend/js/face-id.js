/**
 * IBA PRACTICE CONTROL — Real Face ID (face-api.js) va Liveness Detection moduli
 */

window.IBA_FACE = (function () {
  let modelsLoaded = false;
  let modelsLoadingPromise = null;
  let activeStream = null;
  let activeLoopTimer = null;
  let activeSessionId = 0;

  function withTimeout(promise, ms, msg) {
    let timer;
    return Promise.race([
      promise,
      new Promise(function (_, reject) {
        timer = setTimeout(function () { reject(new Error(msg)); }, ms);
      })
    ]).finally(function () {
      clearTimeout(timer);
    });
  }

  async function ensureModelsLoaded(onProgress) {
    if (modelsLoaded) return;
    if (modelsLoadingPromise) return modelsLoadingPromise;

    if (typeof faceapi === 'undefined') {
      throw new Error('face-api.js kutubxonasi yuklanmadi. Internet ulanishini tekshiring.');
    }

    modelsLoadingPromise = (async function () {
      const urls = (window.IBA_UTILS && window.IBA_UTILS.isGasEmbedded())
        ? window.IBA_CONFIG.FACE_MODEL_URLS.filter(function (u) { return u.indexOf('http') === 0; })
        : window.IBA_CONFIG.FACE_MODEL_URLS;

      let lastErr = null;
      for (let i = 0; i < urls.length; i++) {
        const base = urls[i];
        try {
          if (onProgress) onProgress('Face ID neyron modellari yuklanmoqda...');
          await withTimeout(Promise.all([
            faceapi.nets.tinyFaceDetector.loadFromUri(base),
            faceapi.nets.faceLandmark68Net.loadFromUri(base),
            faceapi.nets.faceRecognitionNet.loadFromUri(base)
          ]), 18000, 'Model yuklash vaqti tugadi (' + base + ')');
          modelsLoaded = true;
          return;
        } catch (err) {
          lastErr = err;
        }
      }
      modelsLoadingPromise = null;
      throw new Error('Face ID modellarini yuklab bo\'lmadi: ' + (lastErr ? lastErr.message : 'Noma\'lum xato'));
    })();

    return modelsLoadingPromise;
  }

  function ptDist(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function eyeAspectRatio(pts) {
    // pts: 6 ta ko'z nuqtasi
    const v1 = ptDist(pts[1], pts[5]);
    const v2 = ptDist(pts[2], pts[4]);
    const h = ptDist(pts[0], pts[3]);
    if (h <= 0.0001) return 0.3;
    return (v1 + v2) / (2.0 * h);
  }

  function analyzeFaceGeometry(detection, videoEl) {
    const box = detection.detection.box;
    const score = detection.detection.score;
    const positions = detection.landmarks.positions;

    const vw = videoEl.videoWidth || 640;
    const vh = videoEl.videoHeight || 480;
    const widthRatio = box.width / vw;
    const centerX = (box.x + box.width / 2) / vw;
    const centerY = (box.y + box.height / 2) / vh;

    // 68-nuqtali landmarklar: 1 = chap yonoq, 15 = o'ng yonoq, 30 = burun uchi
    const jawLeft = positions[1];
    const jawRight = positions[15];
    const noseTip = positions[30];
    const dLeft = Math.max(1, noseTip.x - jawLeft.x);
    const dRight = Math.max(1, jawRight.x - noseTip.x);
    const yawRatio = (dRight - dLeft) / (dRight + dLeft);

    // Ko'zlar: 36..41 va 42..47
    const leftEye = positions.slice(36, 42);
    const rightEye = positions.slice(42, 48);
    const ear = (eyeAspectRatio(leftEye) + eyeAspectRatio(rightEye)) / 2;

    // Og'iz nisbati (MAR): 62 (yuqori ichki lab), 66 (pastki ichki lab), 60-64 (burchaklar)
    const mouthV = ptDist(positions[62], positions[66]);
    const mouthH = Math.max(1, ptDist(positions[60], positions[64]));
    const mar = mouthV / mouthH;

    return {
      score: score,
      widthRatio: widthRatio,
      centerX: centerX,
      centerY: centerY,
      yawRatio: yawRatio,
      ear: ear,
      mar: mar,
      box: box,
      positions: positions
    };
  }

  function computeFrameStats(videoEl, offscreenCanvas, prevFrameBytes) {
    const w = 64;
    const h = 48;
    offscreenCanvas.width = w;
    offscreenCanvas.height = h;
    const ctx = offscreenCanvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(videoEl, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;

    let lumSum = 0;
    let diffSum = 0;
    const currentLuma = new Uint8Array(w * h);

    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const luma = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
      currentLuma[p] = luma;
      lumSum += luma;
      if (prevFrameBytes) {
        diffSum += Math.abs(luma - prevFrameBytes[p]);
      }
    }

    const avgBrightness = lumSum / (w * h);
    const motionDiff = prevFrameBytes ? (diffSum / (w * h)) : 0;
    return {
      avgBrightness: avgBrightness,
      motionDiff: motionDiff,
      lumaBuffer: currentLuma
    };
  }

  function captureHighQualityJpeg(videoEl) {
    const maxW = 960;
    const vw = videoEl.videoWidth || 640;
    const vh = videoEl.videoHeight || 480;
    const scale = vw > maxW ? (maxW / vw) : 1;
    const cw = Math.round(vw * scale);
    const ch = Math.round(vh * scale);

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    // Saqlanadigan rasm tabiiy (ko'zgusiz) yo'nalishda bo'lishi uchun to'g'ridan-to'g'ri chizamiz
    ctx.drawImage(videoEl, 0, 0, cw, ch);
    return canvas.toDataURL('image/jpeg', 0.92);
  }

  function drawOverlay(canvasEl, videoEl, geo) {
    if (!canvasEl || !videoEl.videoWidth) return;
    canvasEl.width = videoEl.videoWidth;
    canvasEl.height = videoEl.videoHeight;
    const ctx = canvasEl.getContext('2d');
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    if (!geo) return;

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    const b = geo.box;
    ctx.strokeRect(b.x, b.y, b.width, b.height);

    ctx.fillStyle = '#10b981';
    for (let i = 0; i < geo.positions.length; i += 2) {
      const p = geo.positions[i];
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  async function openCameraStream(videoEl) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Brauzeringiz kamera API sini qo\'llab-quvvatlamaydi yoki HTTPS ulanish talab qilinadi.');
    }
    const candidates = [
      { video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
      { video: { facingMode: 'user' }, audio: false },
      { video: true, audio: false }
    ];
    let stream = null;
    let lastErr = null;
    for (let i = 0; i < candidates.length; i++) {
      try {
        stream = await navigator.mediaDevices.getUserMedia(candidates[i]);
        break;
      } catch (err) {
        lastErr = err;
        if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
          throw new Error('Kamera ruxsati berilmadi. Brauzer manzil satridan kameraga ruxsat bering.');
        }
        if (err && err.name === 'NotFoundError') {
          throw new Error('Qurilmada kamera topilmadi.');
        }
      }
    }
    if (!stream) {
      if (lastErr && lastErr.name === 'NotReadableError') {
        throw new Error('Kamera boshqa dastur tomonidan band qilingan. Uni yopib qayta urining.');
      }
      throw new Error('Kamerani ishga tushirib bo\'lmadi: ' + (lastErr ? lastErr.message : 'Noma\'lum xato'));
    }
    activeStream = stream;
    const metaReady = new Promise(function (resolve) {
      let done = false;
      const finish = function () {
        if (!done) {
          done = true;
          resolve();
        }
      };
      videoEl.addEventListener('loadedmetadata', finish, { once: true });
      videoEl.addEventListener('loadeddata', finish, { once: true });
      setTimeout(finish, 1200);
    });
    videoEl.srcObject = stream;
    videoEl.play().catch(function () {});
    await metaReady;
    return stream;
  }

  function stopCamera() {
    activeSessionId += 1;
    if (activeLoopTimer) {
      clearTimeout(activeLoopTimer);
      activeLoopTimer = null;
    }
    if (activeStream) {
      activeStream.getTracks().forEach(function (t) { t.stop(); });
      activeStream = null;
    }
  }

  function buildScannerModalHtml(title, subtitle, showSteps) {
    return `
      <div class="modal-backdrop" id="faceModalBackdrop">
        <div class="modal-box">
          <div class="modal-header">
            <div>
              <h3 style="margin:0;color:var(--navy-900);font-size:18px;">${window.IBA_UTILS.esc(title)}</h3>
              <div style="font-size:12.5px;color:var(--text-muted);margin-top:2px;">${window.IBA_UTILS.esc(subtitle)}</div>
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="faceCloseBtn">✕ Yopish</button>
          </div>
          <div class="scanner-stage">
            <video id="faceVideo" autoplay muted playsinline></video>
            <canvas id="faceOverlayCanvas"></canvas>
            <div class="scanner-oval-overlay">
              <div class="scanner-ring" id="faceScannerRing"></div>
            </div>
            <div class="scanner-scanline"></div>
          </div>
          ${showSteps ? `
            <div class="step-dots" id="faceRegSteps">
              <span class="step-dot active" data-step="0">1. To'g'ri</span>
              <span class="step-dot" data-step="1">2. Chapga</span>
              <span class="step-dot" data-step="2">3. O'ngga</span>
            </div>
          ` : ''}
          <div class="scanner-status-pill" id="faceStatusPill">Kamera ishga tushirilmoqda...</div>
          <div id="faceSubHint" style="text-align:center;font-size:12.5px;color:var(--text-muted);margin-top:8px;">
            Yuzingizni ramka markaziga joylashtiring va yorug'lik yetarli ekaniga ishonch hosil qiling.
          </div>
        </div>
      </div>
    `;
  }

  function openModalDOM(html) {
    closeModalDOM();
    const wrap = document.createElement('div');
    wrap.id = 'faceModalRoot';
    wrap.innerHTML = html;
    document.body.appendChild(wrap);
  }

  function closeModalDOM() {
    stopCamera();
    const existing = document.getElementById('faceModalRoot');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  }

  /**
   * 3 burchakdan haqiqiy yuzni ro'yxatdan o'tkazish (To'g'ri -> Chap -> O'ng)
   */
  async function runRegistration(studentLabel) {
    openModalDOM(buildScannerModalHtml(
      'Face ID — Yuzni ro\'yxatdan o\'tkazish',
      studentLabel || 'Biometrik shablon yaratish',
      true
    ));
    const sessionId = ++activeSessionId;

    const videoEl = document.getElementById('faceVideo');
    const canvasEl = document.getElementById('faceOverlayCanvas');
    const statusPill = document.getElementById('faceStatusPill');
    const subHint = document.getElementById('faceSubHint');
    const ringEl = document.getElementById('faceScannerRing');
    const closeBtn = document.getElementById('faceCloseBtn');

    return new Promise(async function (resolve, reject) {
      closeBtn.onclick = function () {
        closeModalDOM();
        reject(new Error('Yuzni ro\'yxatdan o\'tkazish bekor qilindi.'));
      };

      try {
        statusPill.textContent = '1/2: Kamera ruxsati so‘ralmoqda (Allow / Ruxsat bering)...';
        await withTimeout(openCameraStream(videoEl), 25000, 'Kamera ruxsati berilmadi yoki kamera javob bermadi.');
        if (sessionId !== activeSessionId) return;
        statusPill.textContent = '2/2: Face ID neyron modellari yuklanmoqda...';
        await ensureModelsLoaded(function (msg) { statusPill.textContent = msg; });
        if (sessionId !== activeSessionId) return;
        statusPill.textContent = 'Face ID tayyor! Yuz qidirilmoqda...';

        const detectorOpts = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 });
        const offscreen = document.createElement('canvas');
        let prevLuma = null;

        const steps = [
          {
            label: '1-bosqich: Kameraga to‘g‘ri qarang',
            check: function (g) { return Math.abs(g.yawRatio) <= 0.10; },
            angleName: 'FRONT'
          },
          {
            label: '2-bosqich: Boshingizni biroz CHAPGA buring',
            check: function (g) { return g.yawRatio <= -0.095; },
            angleName: 'LEFT'
          },
          {
            label: '3-bosqich: Boshingizni biroz O‘NGGA buring',
            check: function (g) { return g.yawRatio >= 0.095; },
            angleName: 'RIGHT'
          }
        ];

        const capturedDescriptors = [];
        const capturedAngles = [];
        let refPhotoBase64 = '';
        let stepIdx = 0;
        let holdFrames = 0;

        async function tick() {
          if (sessionId !== activeSessionId) return;
          try {
            const frameStats = computeFrameStats(videoEl, offscreen, prevLuma);
            prevLuma = frameStats.lumaBuffer;

            const det = await faceapi
              .detectSingleFace(videoEl, detectorOpts)
              .withFaceLandmarks();

            if (sessionId !== activeSessionId) return;

            if (!det) {
              ringEl.className = 'scanner-ring warn';
              drawOverlay(canvasEl, videoEl, null);
              statusPill.textContent = 'Yuz aniqlanmadi. Kameraga qarang.';
              holdFrames = 0;
              activeLoopTimer = setTimeout(tick, 90);
              return;
            }

            const geo = analyzeFaceGeometry(det, videoEl);
            drawOverlay(canvasEl, videoEl, geo);

            if (frameStats.avgBrightness < 28) {
              ringEl.className = 'scanner-ring warn';
              statusPill.textContent = 'Yorug‘lik yetarli emas. Yorug‘roq joyga o‘ting.';
              holdFrames = 0;
              activeLoopTimer = setTimeout(tick, 120);
              return;
            }

            if (geo.widthRatio < 0.12) {
              ringEl.className = 'scanner-ring warn';
              statusPill.textContent = 'Kameraga biroz yaqinroq keling.';
              holdFrames = 0;
              activeLoopTimer = setTimeout(tick, 90);
              return;
            }

            if (geo.score < 0.50) {
              ringEl.className = 'scanner-ring warn';
              statusPill.textContent = 'Yuz aniq ko‘rinmayapti. Harakatsiz turing.';
              holdFrames = 0;
              activeLoopTimer = setTimeout(tick, 90);
              return;
            }

            const currentStep = steps[stepIdx];
            statusPill.textContent = currentStep.label;

            if (currentStep.check(geo)) {
              holdFrames += 1;
              ringEl.className = 'scanner-ring ready';
              subHint.textContent = 'Ajoyib! Qimirlamang (' + holdFrames + '/2)...';

              if (holdFrames >= 2) {
                const fullDet = await faceapi
                  .detectSingleFace(videoEl, detectorOpts)
                  .withFaceLandmarks()
                  .withFaceDescriptor();
                if (sessionId !== activeSessionId) return;
                if (!fullDet || !fullDet.descriptor) {
                  holdFrames = 1;
                  activeLoopTimer = setTimeout(tick, 80);
                  return;
                }
                capturedDescriptors.push(Array.from(fullDet.descriptor));
                capturedAngles.push(currentStep.angleName);
                if (stepIdx === 0) {
                  refPhotoBase64 = captureHighQualityJpeg(videoEl);
                }

                // Step dot UI yangilash
                const dot = document.querySelector('#faceRegSteps .step-dot[data-step="' + stepIdx + '"]');
                if (dot) dot.className = 'step-dot done';

                stepIdx += 1;
                holdFrames = 0;

                if (stepIdx >= steps.length) {
                  statusPill.textContent = 'Biometrik shablon tayyor! Saqlanmoqda...';
                  closeModalDOM();
                  resolve({
                    descriptors: capturedDescriptors,
                    angles: capturedAngles,
                    photoBase64: refPhotoBase64
                  });
                  return;
                } else {
                  const nextDot = document.querySelector('#faceRegSteps .step-dot[data-step="' + stepIdx + '"]');
                  if (nextDot) nextDot.className = 'step-dot active';
                  subHint.textContent = 'Keyingi burchak uchun tayyorlaning...';
                }
              }
            } else {
              holdFrames = 0;
              ringEl.className = 'scanner-ring';
              subHint.textContent = stepIdx === 0
                ? 'Yuzingizni to‘g‘ri tuting.'
                : (stepIdx === 1 ? 'Boshingizni chapga biroz buring.' : 'Boshingizni o‘ngga biroz buring.');
            }
          } catch (loopErr) {
            closeModalDOM();
            reject(loopErr);
            return;
          }
          activeLoopTimer = setTimeout(tick, 110);
        }

        activeLoopTimer = setTimeout(tick, 180);
      } catch (err) {
        closeModalDOM();
        reject(err);
      }
    });
  }

  /**
   * Face ID + Anti-Spoof Liveness Detection bilan davomat tekshiruvi
   */
  async function runAttendanceScan(options) {
    const livenessEnabled = options && options.livenessEnabled !== false;
    const expectedAction = (options && options.nextType) || 'KELDI';

    openModalDOM(buildScannerModalHtml(
      'Face ID Tekshiruvi — ' + expectedAction,
      livenessEnabled ? 'Haqiqiy inson (Liveness) va biometrik tasdiqlash' : 'Biometrik tasdiqlash',
      false
    ));
    const sessionId = ++activeSessionId;

    const videoEl = document.getElementById('faceVideo');
    const canvasEl = document.getElementById('faceOverlayCanvas');
    const statusPill = document.getElementById('faceStatusPill');
    const subHint = document.getElementById('faceSubHint');
    const ringEl = document.getElementById('faceScannerRing');
    const closeBtn = document.getElementById('faceCloseBtn');

    return new Promise(async function (resolve, reject) {
      closeBtn.onclick = function () {
        closeModalDOM();
        reject(new Error('Face ID tekshiruvi bekor qilindi.'));
      };

      try {
        statusPill.textContent = '1/2: Kamera ruxsati so‘ralmoqda (Allow / Ruxsat bering)...';
        await withTimeout(openCameraStream(videoEl), 25000, 'Kamera ruxsati berilmadi yoki kamera javob bermadi.');
        if (sessionId !== activeSessionId) return;
        statusPill.textContent = '2/2: Face ID neyron modellari yuklanmoqda...';
        await ensureModelsLoaded(function (msg) { statusPill.textContent = msg; });
        if (sessionId !== activeSessionId) return;
        statusPill.textContent = 'Face ID tayyor! Yuz qidirilmoqda...';

        const detectorOpts = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 });
        const offscreen = document.createElement('canvas');
        let prevLuma = null;

        // 2-bosqichli kuchaytirilgan liveness sinovi: Ko'z pirpiratish + Tasodifiy bosh burish
        const turnDirections = ['TURN_LEFT', 'TURN_RIGHT'];
        const chosenTurn = turnDirections[Math.floor(Math.random() * turnDirections.length)];

        let framesAnalyzed = 0;
        let motionSamples = [];
        let earHistory = [];
        let blinkDipDetected = false;
        let blinkDetected = false;
        let mouthOpenDetected = false;
        let mouthActionDetected = false;
        let headTurnDetected = false;
        let challengePassed = !livenessEnabled;
        let straightHold = 0;
        const startTime = Date.now();

        async function tick() {
          if (sessionId !== activeSessionId) return;
          if (Date.now() - startTime > 55000) {
            closeModalDOM();
            reject(new Error('Tekshiruv vaqti tugadi (55 soniya). Qayta urinib ko‘ring.'));
            return;
          }

          try {
            const frameStats = computeFrameStats(videoEl, offscreen, prevLuma);
            prevLuma = frameStats.lumaBuffer;
            if (framesAnalyzed > 0) {
              motionSamples.push(frameStats.motionDiff);
            }

            // Liveness bosqichida tezkor 20+ FPS landmark aniqlash
            const det = await faceapi
              .detectSingleFace(videoEl, detectorOpts)
              .withFaceLandmarks();

            if (sessionId !== activeSessionId) return;

            if (!det) {
              ringEl.className = 'scanner-ring warn';
              drawOverlay(canvasEl, videoEl, null);
              statusPill.textContent = 'Yuz topilmadi. Kameraga to‘g‘ri qarang.';
              activeLoopTimer = setTimeout(tick, 80);
              return;
            }

            const geo = analyzeFaceGeometry(det, videoEl);
            drawOverlay(canvasEl, videoEl, geo);

            if (frameStats.avgBrightness < 28) {
              ringEl.className = 'scanner-ring warn';
              statusPill.textContent = 'Yorug‘lik juda past. Yorug‘roq joyga o‘ting.';
              activeLoopTimer = setTimeout(tick, 100);
              return;
            }
            if (geo.widthRatio < 0.12) {
              ringEl.className = 'scanner-ring warn';
              statusPill.textContent = 'Yuzingizni kameraga yaqinroq tuting.';
              activeLoopTimer = setTimeout(tick, 80);
              return;
            }

            framesAnalyzed += 1;
            earHistory.push(geo.ear);
            if (earHistory.length > 35) earHistory.shift();

            // Moslashuvchan ko'z pirpiratish (barqaror baseline o'rtacha EAR bilan)
            if (earHistory.length >= 3) {
              const sortedEar = earHistory.slice().sort(function (a, b) { return a - b; });
              // Yuqori 50% kadrlarning o'rtachasi (ochiq ko'z bazasi, tasodifiy sakrashlarsiz)
              const topSlice = sortedEar.slice(Math.floor(sortedEar.length / 2));
              const baselineEar = topSlice.reduce(function (s, v) { return s + v; }, 0) / topSlice.length;
              const closeThresh = Math.max(0.17, Math.min(0.255, baselineEar * 0.90));
              const openThresh = Math.max(0.19, baselineEar * 0.94);
              if (geo.ear <= closeThresh) {
                blinkDipDetected = true;
              }
              if (blinkDipDetected && geo.ear >= openThresh) {
                blinkDetected = true;
              }
            }

            // Og'iz ochib-yopish qo'shimcha jonlilik signali (10 soniyadan keyin fallback sifatida)
            if (geo.mar >= 0.28) {
              mouthOpenDetected = true;
            }
            if (mouthOpenDetected && geo.mar <= 0.18) {
              mouthActionDetected = true;
            }

            const elapsedSec = Math.floor((Date.now() - startTime) / 1000);
            const step1Passed = blinkDetected || (elapsedSec >= 10 && mouthActionDetected);

            if (!challengePassed) {
              ringEl.className = 'scanner-ring';
              if (!step1Passed) {
                if (blinkDipDetected) {
                  statusPill.textContent = '1/2 Jonlilik: Ko‘z yumilishi sezildi ✓ Endi oching!';
                  subHint.textContent = 'Ko‘zingizni oching — keyingi bosqichga o‘tiladi';
                } else {
                  statusPill.textContent = '1/2 Jonlilik: Ko‘zingizni 1 soniya yumib oching';
                  subHint.textContent = elapsedSec >= 7
                    ? 'Ko‘zingizni sekin yumib oching (yoki og‘zingizni ochib yoping)'
                    : 'Rasm va ekran orqali kirishga qarshi himoya faol';
                }
              } else if (!headTurnDetected) {
                if (chosenTurn === 'TURN_LEFT') {
                  statusPill.textContent = '2/2 Jonlilik: Boshingizni biroz CHAPGA buring';
                  subHint.textContent = '1-bosqich tasdiqlandi ✓ Endi boshingizni chapga buring';
                  if (geo.yawRatio <= -0.09 && framesAnalyzed >= 6) {
                    headTurnDetected = true;
                    challengePassed = true;
                  }
                } else {
                  statusPill.textContent = '2/2 Jonlilik: Boshingizni biroz O‘NGGA buring';
                  subHint.textContent = '1-bosqich tasdiqlandi ✓ Endi boshingizni o‘ngga buring';
                  if (geo.yawRatio >= 0.09 && framesAnalyzed >= 6) {
                    headTurnDetected = true;
                    challengePassed = true;
                  }
                }
              }
              activeLoopTimer = setTimeout(tick, 65);
              return;
            }

            // Challenge o'tgandan so'ng to'g'ri frontal kadr olish va 128-o'lchamli deskriptorni hisoblash
            if (Math.abs(geo.yawRatio) <= 0.12 && geo.score >= 0.50) {
              straightHold += 1;
              ringEl.className = 'scanner-ring ready';
              statusPill.textContent = 'Tasdiqlanmoqda... Qimirlamang';
              subHint.textContent = 'Yuqori sifatli kadr va yuz shabloni olinmoqda...';

              if (straightHold >= 2 && framesAnalyzed >= 6) {
                const avgMotion = motionSamples.length > 0
                  ? motionSamples.reduce(function (a, b) { return a + b; }, 0) / motionSamples.length
                  : 0;

                if (livenessEnabled && avgMotion < 0.15) {
                  closeModalDOM();
                  reject(new Error('LIVENESS_FAILED: Jonli kamera harakati aniqlanmadi (statik rasm rad etildi).'));
                  return;
                }

                const fullDet = await faceapi
                  .detectSingleFace(videoEl, detectorOpts)
                  .withFaceLandmarks()
                  .withFaceDescriptor();
                if (sessionId !== activeSessionId) return;
                if (!fullDet || !fullDet.descriptor) {
                  straightHold = 1;
                  activeLoopTimer = setTimeout(tick, 80);
                  return;
                }

                const photoBase64 = captureHighQualityJpeg(videoEl);
                const descriptor = Array.from(fullDet.descriptor);
                closeModalDOM();

                resolve({
                  descriptor: descriptor,
                  photoBase64: photoBase64,
                  liveness: {
                    passed: true,
                    challengeType: (blinkDetected ? 'BLINK+' : 'MOUTH+') + chosenTurn,
                    challengeMatched: true,
                    blinkDetected: blinkDetected,
                    mouthActionDetected: mouthActionDetected,
                    headTurnDetected: headTurnDetected,
                    framesAnalyzed: framesAnalyzed,
                    frameMotionVariance: Math.round(avgMotion * 1000) / 1000
                  }
                });
                return;
              }
            } else {
              straightHold = 0;
              ringEl.className = 'scanner-ring warn';
              statusPill.textContent = 'Endi kameraga TO‘G‘RI qarang';
              subHint.textContent = 'Yuzingizni to‘g‘rilang, tasdiqlash yakunlanmoqda';
            }
          } catch (err) {
            closeModalDOM();
            reject(err);
            return;
          }
          activeLoopTimer = setTimeout(tick, 65);
        }

        activeLoopTimer = setTimeout(tick, 180);
      } catch (err) {
        closeModalDOM();
        reject(err);
      }
    });
  }

  return {
    ensureModelsLoaded: ensureModelsLoaded,
    runRegistration: runRegistration,
    runAttendanceScan: runAttendanceScan,
    stopCamera: stopCamera
  };
})();
