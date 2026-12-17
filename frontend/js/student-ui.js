/**
 * IBA PRACTICE CONTROL — Talaba shaxsiy kabineti UI moduli
 */

window.IBA_STUDENT_UI = (function () {
  const esc = window.IBA_UTILS.esc;
  const toast = window.IBA_UTILS.toast;

  let currentDashboard = null;
  let lastResultBanner = null;
  let isFaceBusy = false;

  async function loadAndRender() {
    const root = document.getElementById('mainView');
    root.innerHTML = '<div class="student-container"><div class="card" style="text-align:center;padding:40px;">Ma\'lumotlar yuklanmoqda...</div></div>';
    try {
      const data = await window.IBA_API.call('studentDashboard');
      currentDashboard = data;
      render(data);
    } catch (err) {
      root.innerHTML = `<div class="student-container"><div class="card" style="color:var(--ketdi);">${esc(err.message)}</div></div>`;
    }
  }

  function render(data) {
    const root = document.getElementById('mainView');
    const st = data.student;
    const sum = data.todaySummary;
    const next = data.nextAction;
    const pub = data.publicSettings || {};

    const initials = st.fio.split(' ').slice(0, 2).map(function (w) { return w[0] || ''; }).join('').toUpperCase();

    let statusBadge = '<span class="badge badge-muted">⏳ Hali kelmagan</span>';
    if (sum.statusCode === 'IN_PRACTICE') {
      statusBadge = '<span class="badge badge-keldi">🟢 Amaliyotda (KELDI)</span>';
    } else if (sum.statusCode === 'COMPLETED') {
      statusBadge = '<span class="badge badge-ketdi">🔴 Amaliyotdan ketgan (KETDI)</span>';
    }

    let actionBlockHtml = '';
    if (!st.hasConsent) {
      actionBlockHtml = `
        <div class="face-cta-card" style="border-color:var(--blue-accent);background:var(--blue-soft);">
          <h3 style="margin:0 0 8px;color:var(--navy-900);">📋 Biometrik va GPS ma'lumotlariga rozilik</h3>
          <p style="font-size:14px;color:var(--text-muted);max-width:560px;margin:0 auto 16px;">
            IBA PRACTICE CONTROL tizimida amaliyot davomatini Face ID orqali tasdiqlash uchun yuz biometrik shabloni,
            tasdiqlash rasmi va (agar administrator yoqqan bo‘lsa) faqat tekshiruv vaqtidagi GPS koordinatalaringiz qayta ishlanadi.
          </p>
          <button class="btn btn-accent btn-lg" id="btnAcceptConsent">✅ Shartlarga roziman va davom etaman</button>
        </div>
      `;
    } else if (!st.hasFaceTemplate) {
      actionBlockHtml = `
        <div class="face-cta-card" style="border-color:var(--warn);background:var(--warn-soft);">
          <h3 style="margin:0 0 8px;color:var(--navy-900);">📸 Birinchi marta Face ID ro‘yxatdan o‘tish</h3>
          <p style="font-size:14px;color:var(--text-muted);max-width:540px;margin:0 auto 16px;">
            Siz hali yuzingizni tizimga ro‘yxatdan o‘tkazmagansiz. Kamerani yoqib, yuzingizni to‘g‘ri, chap va o‘ng burchaklardan tasdiqlang.
          </p>
          <button class="btn btn-primary big-face-btn" id="btnRegisterMyFace">
            📷 Yuzni ro‘yxatdan o‘tkazish (Face ID)
          </button>
        </div>
      `;
    } else if (next.canCheckIn) {
      const isKeldi = next.nextType === 'KELDI';
      actionBlockHtml = `
        <div class="face-cta-card">
          <div style="font-size:13px;font-weight:700;color:var(--text-muted);margin-bottom:6px;">
            KEYINGI DAVOMAT BOSQICHI
          </div>
          <h2 style="margin:0 0 14px;color:var(--navy-900);">
            ${isKeldi ? 'Amaliyotga kelishni tasdiqlang' : 'Amaliyotdan ketishni tasdiqlang'}
          </h2>
          <button class="btn ${isKeldi ? 'btn-keldi' : 'btn-ketdi'} big-face-btn" id="btnSubmitFaceAttendance">
            ${isKeldi ? '🟢 FACE ID — KELDI' : '🔴 FACE ID — KETDI'}
          </button>
          <div style="margin-top:12px;font-size:12.5px;color:var(--text-muted);">
            ${pub.gpsEnabled ? '📍 GPS nazorati faol (faqat tasdiqlash vaqtida olinadi)' : '📍 GPS nazorati o‘chirilgan (GPSsiz tasdiqlanadi)'}
            ${pub.livenessEnabled ? ' • 🛡 Jonli yuz (Liveness) himoyasi faol' : ''}
          </div>
        </div>
      `;
    } else {
      actionBlockHtml = `
        <div class="face-cta-card" style="background:#f8fafc;">
          <div style="font-size:32px;margin-bottom:6px;">✅</div>
          <h3 style="margin:0 0 6px;color:var(--navy-900);">Bugungi amaliyot yakunlangan</h3>
          <p style="font-size:13.5px;color:var(--text-muted);margin:0;">
            ${esc(next.reason)}
          </p>
        </div>
      `;
    }

    let resultHtml = '';
    if (lastResultBanner) {
      const r = lastResultBanner;
      const isKeldi = r.type === 'KELDI';
      resultHtml = `
        <div class="result-banner ${isKeldi ? 'keldi' : 'ketdi'}" id="studentResultBanner">
          <div class="result-icon-circle">${isKeldi ? '✓' : '✕'}</div>
          <h2 style="margin:0;font-size:26px;font-weight:900;">
            ${isKeldi ? 'YASHIL BELGI — KELDI' : 'QIZIL BELGI — KETDI'}
          </h2>
          <div style="margin-top:6px;font-size:16px;font-weight:700;">${esc(r.fio)} (${esc(r.group)})</div>
          <div style="margin-top:4px;font-size:14px;opacity:0.95;">
            📅 ${esc(r.date)} • 🕒 Vaqt: <b>${esc(r.time)}</b>
            ${r.durationText ? (' • ⏱ Davomiyligi: <b>' + esc(r.durationText) + '</b>') : ''}
          </div>
          <div style="margin-top:6px;font-size:13px;opacity:0.9;">
            ${r.latitude ? ('📍 GPS: ' + esc(r.latitude) + ', ' + esc(r.longitude) + ' • ') : ('📍 GPS: ' + esc(r.gpsStatus) + ' • ')}
            ${r.telegramSent ? '📨 Telegramga yuborildi' : '✅ Serverda saqlandi (Telegram yuborilmadi)'}
          </div>
          ${r.previewDataUrl ? `<img class="result-photo-preview" src="${r.previewDataUrl}" alt="Tasdiqlangan rasm">` : ''}
        </div>
      `;
    }

    const historyRows = (data.history || []).map(function (h) {
      const isKeldi = h.type === 'KELDI';
      return `
        <tr>
          <td>${esc(h.date)}</td>
          <td><span class="badge ${isKeldi ? 'badge-keldi' : 'badge-ketdi'}">${esc(h.type)}</span></td>
          <td><b>${esc(h.time)}</b></td>
          <td>${esc(h.durationText || '—')}</td>
          <td>
            ${h.mapsUrl
              ? `<a href="${esc(h.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">🗺 Xarita</a>`
              : `<span class="badge badge-muted">${esc(h.gpsStatus || 'Yo\'q')}</span>`}
          </td>
          <td>
            ${h.photoFileId
              ? `<button type="button" class="btn btn-outline btn-sm btn-view-photo" data-file-id="${esc(h.photoFileId)}">📷 Ko‘rish</button>`
              : '—'}
          </td>
        </tr>
      `;
    }).join('');

    root.innerHTML = `
      <div class="student-container">
        ${resultHtml}

        <div class="student-hero">
          <div class="student-avatar" id="studentHeroAvatar">${esc(initials)}</div>
          <div style="flex:1;min-width:200px;">
            <div style="font-size:12px;color:#cbd5e1;font-weight:600;">TALABA SHAXSIY KABINETI</div>
            <h2 style="margin:4px 0 6px;font-size:21px;">${esc(st.fio)}</h2>
            <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
              <span class="badge badge-navy">👥 Guruh: ${esc(st.group)}</span>
              <span class="badge badge-navy">🔑 Login: ${esc(st.login)}</span>
              ${statusBadge}
            </div>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-label">Bugungi sana</div>
            <div class="stat-value" style="font-size:20px;">${esc(data.todayDate)}</div>
          </div>
          <div class="stat-card green">
            <div class="stat-label">Amaliyotga kelgan vaqti</div>
            <div class="stat-value" style="font-size:22px;">${esc(sum.keldiTime || '—')}</div>
          </div>
          <div class="stat-card red">
            <div class="stat-label">Amaliyotdan ketgan vaqti</div>
            <div class="stat-value" style="font-size:22px;">${esc(sum.ketdiTime || '—')}</div>
          </div>
          <div class="stat-card blue">
            <div class="stat-label">Jami amaliyot davomiyligi</div>
            <div class="stat-value" style="font-size:19px;">${esc(sum.totalDurationText || '0 daqiqa')}</div>
          </div>
        </div>

        ${actionBlockHtml}

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">📅 Oldingi davomatlar tarixi</h3>
            <button type="button" class="btn btn-outline btn-sm" id="btnRefreshStudent">🔄 Yangilash</button>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Sana</th>
                  <th>Holat</th>
                  <th>Vaqt</th>
                  <th>Davomiyligi</th>
                  <th>GPS / Xarita</th>
                  <th>Rasm</th>
                </tr>
              </thead>
              <tbody>
                ${historyRows || '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:24px;">Hozircha davomat yozuvlari yo‘q.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    // Talaba profil rasmini maxfiy Drive API dan yuklash
    if (st.refPhotoId) {
      window.IBA_API.fetchSecurePhoto(st.refPhotoId).then(function (url) {
        const av = document.getElementById('studentHeroAvatar');
        if (av && url) av.innerHTML = '<img src="' + url + '" alt="Talaba">';
      }).catch(function () {});
    }

    // Eventlar
    const btnConsent = document.getElementById('btnAcceptConsent');
    if (btnConsent) {
      btnConsent.onclick = handleAcceptConsent;
    }

    const btnRegFace = document.getElementById('btnRegisterMyFace');
    if (btnRegFace) {
      btnRegFace.onclick = handleRegisterMyFace;
    }

    const btnAttend = document.getElementById('btnSubmitFaceAttendance');
    if (btnAttend) {
      btnAttend.onclick = handleSubmitFaceAttendance;
    }

    const btnRefresh = document.getElementById('btnRefreshStudent');
    if (btnRefresh) {
      btnRefresh.onclick = loadAndRender;
    }

    root.querySelectorAll('.btn-view-photo').forEach(function (btn) {
      btn.onclick = function () {
        openPhotoPreviewModal(btn.getAttribute('data-file-id'));
      };
    });

    // Talaba kabineti ochilganda Face ID modellarini orqa fonda oldindan yuklab olish
    if (window.IBA_FACE && typeof window.IBA_FACE.ensureModelsLoaded === 'function') {
      window.IBA_FACE.ensureModelsLoaded().catch(function () {});
    }
  }

  async function handleAcceptConsent() {
    const btn = document.getElementById('btnAcceptConsent');
    btn.disabled = true;
    btn.textContent = 'Saqlanmoqda...';
    try {
      await window.IBA_API.call('saveConsent', { accepted: true });
      toast('Rozilik muvaffaqiyatli saqlandi.', 'success');
      await loadAndRender();
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
      btn.textContent = '✅ Shartlarga roziman va davom etaman';
    }
  }

  async function handleRegisterMyFace() {
    if (isFaceBusy) return;
    isFaceBusy = true;
    const btn = document.getElementById('btnRegisterMyFace');
    if (btn) btn.disabled = true;
    try {
      const regData = await window.IBA_FACE.runRegistration(currentDashboard.student.fio);
      toast('Biometrik shablon serverga yuklanmoqda...', 'info');
      await window.IBA_API.call('registerFace', regData);
      toast('Yuzingiz muvaffaqiyatli ro‘yxatdan o‘tkazildi!', 'success');
      await loadAndRender();
    } catch (err) {
      toast(err.message, 'error');
      if (btn) btn.disabled = false;
    } finally {
      isFaceBusy = false;
    }
  }

  async function handleSubmitFaceAttendance() {
    if (isFaceBusy) return;
    isFaceBusy = true;
    const pub = currentDashboard.publicSettings || {};
    const nextType = currentDashboard.nextAction.nextType;
    const btn = document.getElementById('btnSubmitFaceAttendance');
    if (btn) btn.disabled = true;

    const clientRequestId = 'REQ_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);

    try {
      // 1. Face ID + Liveness tekshiruvi
      const scanRes = await window.IBA_FACE.runAttendanceScan({
        livenessEnabled: pub.livenessEnabled !== false,
        nextType: nextType
      });

      if (btn) {
        btn.disabled = true;
        btn.textContent = pub.gpsEnabled ? '📍 GPS va server tasdiqlanmoqda...' : '⏳ Server tasdiqlamoqda...';
      }

      // 2. GPS faqat tekshiruv vaqtida olinadi (agar yoqilgan bo'lsa)
      const gpsRes = await window.IBA_GPS_MAP.captureOnDemandGps(Boolean(pub.gpsEnabled));
      if (pub.gpsEnabled && gpsRes.gpsStatus === 'DENIED') {
        toast('Diqqat: GPS ruxsati berilmadi (brauzer/tizim joylashuv sozlamasini tekshiring). Davomat GPSsiz saqlanmoqda.', 'warn');
      }

      // 3. Serverga yuborish
      const res = await window.IBA_API.call('submitAttendance', {
        clientRequestId: clientRequestId,
        descriptor: scanRes.descriptor,
        photoBase64: scanRes.photoBase64,
        liveness: scanRes.liveness,
        gps: gpsRes.gps,
        gpsStatus: gpsRes.gpsStatus
      });

      lastResultBanner = Object.assign({}, res.record, {
        previewDataUrl: scanRes.photoBase64
      });

      toast(
        res.record.type === 'KELDI'
          ? '🟢 KELDI muvaffaqiyatli qayd etildi!'
          : '🔴 KETDI muvaffaqiyatli qayd etildi!',
        'success'
      );
      await loadAndRender();
    } catch (err) {
      toast(err.message, 'error');
      if (btn) {
        btn.disabled = false;
        btn.textContent = nextType === 'KELDI' ? '🟢 FACE ID — KELDI' : '🔴 FACE ID — KETDI';
      }
    } finally {
      isFaceBusy = false;
    }
  }

  async function openPhotoPreviewModal(fileId) {
    if (!fileId) return;
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <div class="modal-box" style="max-width:440px;text-align:center;">
        <div class="modal-header">
          <h3 style="margin:0;">📷 Tasdiqlangan Face ID rasmi</h3>
          <button type="button" class="btn btn-outline btn-sm" id="closePhotoPreview">✕ Yopish</button>
        </div>
        <div id="photoPreviewBody" style="padding:20px;color:var(--text-muted);">Yuklanmoqda...</div>
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.querySelector('#closePhotoPreview').onclick = function () {
      wrap.remove();
    };
    try {
      const dataUrl = await window.IBA_API.fetchSecurePhoto(fileId);
      const body = wrap.querySelector('#photoPreviewBody');
      if (dataUrl) {
        body.style.padding = '0';
        body.innerHTML = `<img src="${dataUrl}" alt="Face ID" style="width:100%;border-radius:12px;display:block;">`;
      } else {
        body.textContent = 'Rasm topilmadi.';
      }
    } catch (err) {
      wrap.querySelector('#photoPreviewBody').textContent = err.message;
    }
  }

  return {
    loadAndRender: loadAndRender,
    openPhotoPreviewModal: openPhotoPreviewModal
  };
})();
