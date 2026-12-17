/**
 * IBA PRACTICE CONTROL — Admin Panel UI moduli
 */

window.IBA_ADMIN_UI = (function () {
  const esc = window.IBA_UTILS.esc;
  const toast = window.IBA_UTILS.toast;

  let activeTab = 'dashboard';
  let lastDashboardData = null;
  let lastCreatedCredentials = [];
  let mapSelectedStudentId = '';
  let dashFilters = {
    date: window.IBA_UTILS.todayIsoDate(),
    group: '',
    search: '',
    type: '',
    gpsFilter: 'ALL'
  };
  let studentFilters = {
    group: '',
    status: '',
    search: ''
  };

  function renderShell() {
    const root = document.getElementById('mainView');
    const tabs = [
      { id: 'dashboard', icon: '📊', label: 'Dashboard & Davomat' },
      { id: 'students', icon: '🎓', label: 'Talabalar & Excel' },
      { id: 'groups', icon: '👥', label: 'Guruhlar' },
      { id: 'map', icon: '🗺', label: 'Xarita (GPS)' },
      { id: 'recovery', icon: '🔑', label: 'Login / Parol tiklash' },
      { id: 'settings', icon: '⚙️', label: 'Sozlamalar' },
      { id: 'audit', icon: '🛡', label: 'Audit Jurnali' }
    ];

    const navHtml = tabs.map(function (t) {
      return `<button type="button" class="nav-tab ${activeTab === t.id ? 'active' : ''}" data-tab="${t.id}">${t.icon} ${esc(t.label)}</button>`;
    }).join('');

    root.innerHTML = `
      <div class="admin-layout">
        <aside class="admin-sidebar">${navHtml}</aside>
        <section class="main-content" id="adminTabBody">
          <div class="card" style="text-align:center;padding:40px;">Yuklanmoqda...</div>
        </section>
      </div>
    `;

    root.querySelectorAll('.nav-tab').forEach(function (btn) {
      btn.onclick = function () {
        activeTab = btn.getAttribute('data-tab');
        renderShell();
        loadActiveTab();
      };
    });
  }

  async function loadAndRender() {
    renderShell();
    await loadActiveTab();
  }

  async function loadActiveTab() {
    if (activeTab === 'dashboard') await loadDashboardTab();
    else if (activeTab === 'students') await loadStudentsTab();
    else if (activeTab === 'groups') await loadGroupsTab();
    else if (activeTab === 'map') await loadMapTab();
    else if (activeTab === 'recovery') await loadRecoveryTab();
    else if (activeTab === 'settings') await loadSettingsTab();
    else if (activeTab === 'audit') await loadAuditTab();
  }

  /* ==================== 1. DASHBOARD TAB ==================== */

  async function loadDashboardTab() {
    const body = document.getElementById('adminTabBody');
    try {
      const data = await window.IBA_API.call('adminDashboard', dashFilters);
      lastDashboardData = data;
      const st = data.stats;

      const groupOptions = (data.groups || []).map(function (g) {
        return `<option value="${esc(g)}" ${dashFilters.group === g ? 'selected' : ''}>${esc(g)}</option>`;
      }).join('');

      const groupBarsHtml = (data.groupStats || []).map(function (gs) {
        const pctArr = gs.total > 0 ? Math.round((gs.arrived / gs.total) * 100) : 0;
        return `
          <div class="bar-row">
            <div style="font-weight:700;color:var(--navy-900);">${esc(gs.group)}</div>
            <div class="bar-track" title="Kelganlar: ${gs.arrived}/${gs.total}">
              <div class="bar-fill-keldi" style="width:${pctArr}%"></div>
            </div>
            <div style="text-align:right;font-size:12px;color:var(--text-muted);">${gs.arrived}/${gs.total} (${pctArr}%)</div>
          </div>
        `;
      }).join('') || '<div style="color:var(--text-muted);font-size:13px;">Guruhlar bo‘yicha ma\'lumot yo‘q.</div>';

      // Soatlik grafik
      const hoursSet = {};
      Object.keys(data.hourlyStats.keldi || {}).forEach(function (h) { hoursSet[h] = true; });
      Object.keys(data.hourlyStats.ketdi || {}).forEach(function (h) { hoursSet[h] = true; });
      const hours = Object.keys(hoursSet).sort();
      let maxHourVal = 1;
      hours.forEach(function (h) {
        maxHourVal = Math.max(maxHourVal, (data.hourlyStats.keldi[h] || 0) + (data.hourlyStats.ketdi[h] || 0));
      });
      const hourlyBarsHtml = hours.map(function (h) {
        const k1 = data.hourlyStats.keldi[h] || 0;
        const k2 = data.hourlyStats.ketdi[h] || 0;
        const w1 = Math.round((k1 / maxHourVal) * 100);
        const w2 = Math.round((k2 / maxHourVal) * 100);
        return `
          <div class="bar-row">
            <div style="font-weight:600;">${esc(h)}:00</div>
            <div class="bar-track">
              <div class="bar-fill-keldi" style="width:${w1}%"></div>
              <div class="bar-fill-ketdi" style="width:${w2}%"></div>
            </div>
            <div style="text-align:right;font-size:12px;">🟢${k1} / 🔴${k2}</div>
          </div>
        `;
      }).join('') || '<div style="color:var(--text-muted);font-size:13px;">Ushbu sanada davomat faolligi yo‘q.</div>';

      const rowsHtml = (data.records || []).map(function (r) {
        const isKeldi = r.type === 'KELDI';
        let gpsCell = `<span class="badge badge-muted">${esc(r.gpsStatus)}</span>`;
        if (r.gpsStatus === 'DENIED') {
          gpsCell = '<span class="badge badge-warn">⚠️ Ruxsat berilmadi</span>';
        } else if (r.hasGps) {
          gpsCell = `<a href="${esc(r.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">📍 ${esc(r.latitude)}, ${esc(r.longitude)}</a>`;
        }
        return `
          <tr>
            <td><b>${esc(r.fio)}</b></td>
            <td><span class="badge badge-navy">${esc(r.group)}</span></td>
            <td><span class="badge ${isKeldi ? 'badge-keldi' : 'badge-ketdi'}">${esc(r.type)}</span></td>
            <td><b>${esc(r.time)}</b></td>
            <td>${esc(r.durationText || '—')}</td>
            <td>${gpsCell}</td>
            <td>${r.gpsAccuracy ? ('±' + esc(r.gpsAccuracy) + ' m') : '—'}</td>
            <td>
              ${r.telegramSent
                ? '<span class="badge badge-keldi">✅ Yuborilgan</span>'
                : `<button type="button" class="btn btn-outline btn-sm btn-resend-tg" data-id="${esc(r.id)}" title="${esc(r.telegramError || 'Yuborilmagan')}">📨 Qayta yuborish</button>`}
            </td>
            <td>
              ${r.photoFileId
                ? `<button type="button" class="btn btn-outline btn-sm btn-dash-photo" data-file-id="${esc(r.photoFileId)}">📷 Ko‘rish</button>`
                : '—'}
            </td>
          </tr>
        `;
      }).join('');

      body.innerHTML = `
        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-label">Jami faol talabalar</div>
            <div class="stat-value">${st.totalStudents}</div>
          </div>
          <div class="stat-card green">
            <div class="stat-label">Bugun kelganlar</div>
            <div class="stat-value">${st.arrivedToday}</div>
          </div>
          <div class="stat-card amber">
            <div class="stat-label">Hali kelmaganlar</div>
            <div class="stat-value">${st.notArrivedToday}</div>
          </div>
          <div class="stat-card red">
            <div class="stat-label">Ketganlar (KETDI)</div>
            <div class="stat-value">${st.checkedOutToday}</div>
          </div>
          <div class="stat-card blue">
            <div class="stat-label">Hozir amaliyotda</div>
            <div class="stat-value">${st.currentlyInPractice}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">GPS bilan qayd etilgan</div>
            <div class="stat-value">${st.withGpsCount}</div>
          </div>
        </div>

        <div class="charts-grid">
          <div class="card">
            <div class="card-header"><h3 class="card-title">👥 Guruhlar bo‘yicha kelish (%)</h3></div>
            <div class="bar-chart">${groupBarsHtml}</div>
          </div>
          <div class="card">
            <div class="card-header"><h3 class="card-title">🕒 Soatlik faollik (🟢 KELDI / 🔴 KETDI)</h3></div>
            <div class="bar-chart">${hourlyBarsHtml}</div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">📋 Davomat tarixi (${esc(data.targetDate)})</h3>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-outline btn-sm" id="btnDashRefresh">🔄 Yangilash</button>
              <button type="button" class="btn btn-keldi btn-sm" id="btnExportAttendanceExcel">📥 Excel hisobot</button>
            </div>
          </div>

          <div class="filter-bar">
            <input type="date" class="input" id="fDashDate" value="${esc(dashFilters.date)}">
            <select class="select" id="fDashGroup">
              <option value="">Barcha guruhlar</option>
              ${groupOptions}
            </select>
            <input type="text" class="input" id="fDashSearch" placeholder="F.I.O. bo'yicha qidirish..." value="${esc(dashFilters.search)}">
            <select class="select" id="fDashType">
              <option value="">KELDI va KETDI</option>
              <option value="KELDI" ${dashFilters.type === 'KELDI' ? 'selected' : ''}>Faqat KELDI</option>
              <option value="KETDI" ${dashFilters.type === 'KETDI' ? 'selected' : ''}>Faqat KETDI</option>
            </select>
            <select class="select" id="fDashGps">
              <option value="ALL" ${dashFilters.gpsFilter === 'ALL' ? 'selected' : ''}>GPS: Barchasi</option>
              <option value="WITH_GPS" ${dashFilters.gpsFilter === 'WITH_GPS' ? 'selected' : ''}>GPS mavjud</option>
              <option value="WITHOUT_GPS" ${dashFilters.gpsFilter === 'WITHOUT_GPS' ? 'selected' : ''}>GPS mavjud emas</option>
            </select>
          </div>

          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>F.I.O.</th>
                  <th>Guruh</th>
                  <th>Holat</th>
                  <th>Vaqt</th>
                  <th>Davomiyligi</th>
                  <th>GPS / Google Maps</th>
                  <th>Aniqlik</th>
                  <th>Telegram</th>
                  <th>Rasm</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml || '<tr><td colspan="9" style="text-align:center;color:var(--text-muted);padding:26px;">Tanlangan filtrlar bo‘yicha yozuvlar topilmadi.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;

      const applyFilters = function () {
        dashFilters.date = document.getElementById('fDashDate').value || window.IBA_UTILS.todayIsoDate();
        dashFilters.group = document.getElementById('fDashGroup').value;
        dashFilters.search = document.getElementById('fDashSearch').value;
        dashFilters.type = document.getElementById('fDashType').value;
        dashFilters.gpsFilter = document.getElementById('fDashGps').value;
        loadDashboardTab();
      };

      document.getElementById('fDashDate').onchange = applyFilters;
      document.getElementById('fDashGroup').onchange = applyFilters;
      document.getElementById('fDashType').onchange = applyFilters;
      document.getElementById('fDashGps').onchange = applyFilters;
      document.getElementById('fDashSearch').onkeydown = function (e) {
        if (e.key === 'Enter') applyFilters();
      };
      document.getElementById('btnDashRefresh').onclick = applyFilters;

      document.getElementById('btnExportAttendanceExcel').onclick = async function () {
        try {
          await window.IBA_EXCEL.exportAttendanceReport(data.records, data.targetDate);
          toast('Excel hisobot yuklab olindi.', 'success');
        } catch (err) {
          toast(err.message, 'error');
        }
      };

      body.querySelectorAll('.btn-dash-photo').forEach(function (btn) {
        btn.onclick = function () {
          window.IBA_STUDENT_UI.openPhotoPreviewModal(btn.getAttribute('data-file-id'));
        };
      });

      body.querySelectorAll('.btn-resend-tg').forEach(function (btn) {
        btn.onclick = async function () {
          const recId = btn.getAttribute('data-id');
          btn.disabled = true;
          btn.textContent = 'Yuborilmoqda...';
          try {
            const res = await window.IBA_API.call('resendTelegram', { recordId: recId });
            toast(res.message, 'success');
            await loadDashboardTab();
          } catch (err) {
            toast(err.message, 'error');
            btn.disabled = false;
            btn.textContent = '📨 Qayta yuborish';
          }
        };
      });
    } catch (err) {
      body.innerHTML = `<div class="card" style="color:var(--ketdi);">${esc(err.message)}</div>`;
    }
  }

  /* ==================== 2. STUDENTS & EXCEL TAB ==================== */

  async function loadStudentsTab() {
    const body = document.getElementById('adminTabBody');
    try {
      const results = await Promise.all([
        window.IBA_API.call('listStudents', studentFilters),
        window.IBA_API.call('listGroups')
      ]);
      const students = results[0] || [];
      const groups = results[1] || [];

      const groupOptions = groups.map(function (g) {
        return `<option value="${esc(g.groupName)}" ${studentFilters.group === g.groupName ? 'selected' : ''}>${esc(g.groupName)} (${g.studentCount})</option>`;
      }).join('');

      const credBannerHtml = lastCreatedCredentials.length > 0 ? `
        <div class="card" style="border:2px solid var(--keldi);background:var(--keldi-soft);">
          <div class="card-header">
            <div>
              <h3 class="card-title" style="color:var(--keldi-dark);">✅ ${lastCreatedCredentials.length} ta talaba yaratildi — Login va Parollar</h3>
              <div style="font-size:12.5px;color:#065f46;">Xavfsizlik uchun parollar bazada faqat xesh ko‘rinishida saqlanadi. Hozir Excelga yuklab oling!</div>
            </div>
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn btn-keldi btn-sm" id="btnDownloadCredsXlsx">📥 Excelga yuklab olish</button>
              <button type="button" class="btn btn-outline btn-sm" id="btnHideCreds">Yopish</button>
            </div>
          </div>
          <div class="table-wrap" style="max-height:220px;overflow-y:auto;background:#fff;">
            <table>
              <thead><tr><th>№</th><th>F.I.O.</th><th>Guruh</th><th>Login</th><th>Parol</th></tr></thead>
              <tbody>
                ${lastCreatedCredentials.map(function (c, i) {
                  return `<tr><td>${i + 1}</td><td>${esc(c.fio)}</td><td>${esc(c.group)}</td><td><code>${esc(c.login)}</code></td><td><code><b>${esc(c.password)}</b></code></td></tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : '';

      const rowsHtml = students.map(function (s) {
        const isBlocked = s.status === 'BLOCKED';
        return `
          <tr>
            <td>
              <div style="font-weight:700;">${esc(s.fio)}</div>
              <div style="font-size:12px;color:var(--text-muted);">Login: <code>${esc(s.login)}</code></div>
            </td>
            <td><span class="badge badge-navy">${esc(s.group)}</span></td>
            <td>
              ${s.hasFaceTemplate
                ? `<span class="badge badge-keldi">✅ Ro'yxatda (${s.faceVectorCount})</span>`
                : `<span class="badge badge-warn">⚠️ Ro'yxatdan o'tmagan</span>`}
            </td>
            <td>
              ${isBlocked
                ? '<span class="badge badge-ketdi">🔒 Bloklangan</span>'
                : '<span class="badge badge-keldi">Faol</span>'}
            </td>
            <td>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn btn-accent btn-sm btn-st-act" data-act="REG_FACE" data-id="${esc(s.id)}" data-fio="${esc(s.fio)}">📸 Yuz</button>
                <button type="button" class="btn btn-outline btn-sm btn-st-act" data-act="EDIT" data-id="${esc(s.id)}" data-fio="${esc(s.fio)}" data-grp="${esc(s.group)}">✏️</button>
                <button type="button" class="btn btn-outline btn-sm btn-st-act" data-act="RESET_PASSWORD" data-id="${esc(s.id)}" title="Parolni yangilash">🔑</button>
                <button type="button" class="btn btn-outline btn-sm btn-st-act" data-act="${isBlocked ? 'UNBLOCK' : 'BLOCK'}" data-id="${esc(s.id)}" title="${isBlocked ? 'Faollashtirish' : 'Bloklash'}">${isBlocked ? '🔓' : '🔒'}</button>
                <button type="button" class="btn btn-outline btn-sm btn-st-act" data-act="APPROVE_REENTRY" data-id="${esc(s.id)}" title="Bugun qayta KELDI ruxsati">🔁</button>
                ${s.hasFaceTemplate ? `<button type="button" class="btn btn-outline btn-sm btn-st-act" data-act="RESET_FACE" data-id="${esc(s.id)}" title="Yuz shablonini tozalash">🧹</button>` : ''}
                <button type="button" class="btn btn-danger-outline btn-sm btn-st-act" data-act="DELETE" data-id="${esc(s.id)}" data-fio="${esc(s.fio)}" title="O'chirish">🗑</button>
              </div>
            </td>
          </tr>
        `;
      }).join('');

      body.innerHTML = `
        ${credBannerHtml}

        <div class="charts-grid">
          <div class="card">
            <div class="card-header"><h3 class="card-title">➕ Talabalarni avtomatik ro‘yxatga olish</h3></div>
            <div class="form-group">
              <label>Guruh nomi (masalan: 101-26)</label>
              <input type="text" class="input" id="batchGroupInput" placeholder="101-26" list="existingGroupsDatalist">
              <datalist id="existingGroupsDatalist">
                ${groups.map(g => `<option value="${esc(g.groupName)}">`).join('')}
              </datalist>
            </div>
            <div class="form-group">
              <label>Talaba F.I.O. (har bir qatorga bitta talaba)</label>
              <textarea class="textarea" id="batchFioTextarea" placeholder="Aliyev Ali Valiyevich&#10;Karimov Vali Akbarovich"></textarea>
            </div>
            <button type="button" class="btn btn-primary" id="btnRegisterBatchText">⚡ Avtomatik login/parol yaratish</button>
          </div>

          <div class="card">
            <div class="card-header">
              <h3 class="card-title">📥 Excel orqali ko‘p talaba import qilish (100+)</h3>
              <button type="button" class="btn btn-outline btn-sm" id="btnDownloadSampleXlsx">📄 Namuna Excel</button>
            </div>
            <p style="font-size:13px;color:var(--text-muted);margin-top:0;">
              Excel faylda <b>F.I.O.</b> va ixtiyoriy <b>Guruh</b> ustunlari bo‘lishi mumkin. Agar faylda Guruh ustuni bo‘lmasa, quyidagi guruh qo‘llanadi.
            </p>
            <div class="form-group">
              <label>Standart guruh (agar Excelda ko‘rsatilmagan bo‘lsa)</label>
              <input type="text" class="input" id="excelFallbackGroup" placeholder="101-26" list="existingGroupsDatalist">
            </div>
            <div class="form-group">
              <label>Excel faylni tanlang (.xlsx, .xls, .csv)</label>
              <input type="file" class="input" id="excelFileInput" accept=".xlsx,.xls,.csv">
            </div>
            <button type="button" class="btn btn-accent" id="btnImportExcelSubmit">📤 Exceldan import qilish</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">🎓 Ro‘yxatdagi talabalar (${students.length})</h3>
            <button type="button" class="btn btn-outline btn-sm" id="btnRefreshStudents">🔄 Yangilash</button>
          </div>
          <div class="filter-bar">
            <select class="select" id="fStGroup">
              <option value="">Barcha guruhlar</option>
              ${groupOptions}
            </select>
            <select class="select" id="fStStatus">
              <option value="">Barcha holatlar</option>
              <option value="ACTIVE" ${studentFilters.status === 'ACTIVE' ? 'selected' : ''}>Faol</option>
              <option value="BLOCKED" ${studentFilters.status === 'BLOCKED' ? 'selected' : ''}>Bloklangan</option>
            </select>
            <input type="text" class="input" id="fStSearch" placeholder="F.I.O. yoki login qidirish..." value="${esc(studentFilters.search)}">
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>F.I.O. / Login</th>
                  <th>Guruh</th>
                  <th>Face ID</th>
                  <th>Holat</th>
                  <th>Amallar</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml || '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:24px;">Talabalar topilmadi.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;

      if (lastCreatedCredentials.length > 0) {
        document.getElementById('btnDownloadCredsXlsx').onclick = async function () {
          try {
            await window.IBA_EXCEL.exportCredentialsExcel(lastCreatedCredentials, 'IBA_Login_Parollar');
          } catch (err) {
            toast(err.message, 'error');
          }
        };
        document.getElementById('btnHideCreds').onclick = function () {
          lastCreatedCredentials = [];
          loadStudentsTab();
        };
      }

      document.getElementById('btnDownloadSampleXlsx').onclick = async function () {
        try {
          await window.IBA_EXCEL.downloadSampleImportTemplate();
        } catch (err) {
          toast(err.message, 'error');
        }
      };

      document.getElementById('btnRegisterBatchText').onclick = async function () {
        const gName = document.getElementById('batchGroupInput').value.trim();
        const lines = document.getElementById('batchFioTextarea').value
          .split(/\r?\n/)
          .map(function (l) { return l.trim(); })
          .filter(Boolean);
        if (!gName) return toast('Guruh nomini kiriting (masalan: 101-26).', 'error');
        if (lines.length === 0) return toast('Kamida bitta talaba F.I.O. kiriting.', 'error');

        const btn = document.getElementById('btnRegisterBatchText');
        btn.disabled = true;
        btn.textContent = 'Yaratilmoqda...';
        try {
          const res = await window.IBA_API.call('registerStudents', {
            groupName: gName,
            students: lines.map(function (fio) { return { fio: fio, groupName: gName }; })
          });
          lastCreatedCredentials = res.credentials || [];
          toast(res.count + ' ta talaba muvaffaqiyatli yaratildi!', 'success');
          await loadStudentsTab();
        } catch (err) {
          toast(err.message, 'error');
          btn.disabled = false;
          btn.textContent = '⚡ Avtomatik login/parol yaratish';
        }
      };

      document.getElementById('btnImportExcelSubmit').onclick = async function () {
        const fileInput = document.getElementById('excelFileInput');
        const fallbackGroup = document.getElementById('excelFallbackGroup').value.trim();
        if (!fileInput.files || !fileInput.files[0]) {
          return toast('Excel faylni tanlang.', 'error');
        }
        const btn = document.getElementById('btnImportExcelSubmit');
        btn.disabled = true;
        btn.textContent = 'Import qilinmoqda...';
        try {
          const parsed = await window.IBA_EXCEL.parseStudentsFile(fileInput.files[0], fallbackGroup);
          const res = await window.IBA_API.call('registerStudents', {
            groupName: fallbackGroup,
            students: parsed
          });
          lastCreatedCredentials = res.credentials || [];
          toast(res.count + ' ta talaba Exceldan import qilindi!', 'success');
          await loadStudentsTab();
        } catch (err) {
          toast(err.message, 'error');
          btn.disabled = false;
          btn.textContent = '📤 Exceldan import qilish';
        }
      };

      const applyStudentFilters = function () {
        studentFilters.group = document.getElementById('fStGroup').value;
        studentFilters.status = document.getElementById('fStStatus').value;
        studentFilters.search = document.getElementById('fStSearch').value;
        loadStudentsTab();
      };
      document.getElementById('fStGroup').onchange = applyStudentFilters;
      document.getElementById('fStStatus').onchange = applyStudentFilters;
      document.getElementById('fStSearch').onkeydown = function (e) { if (e.key === 'Enter') applyStudentFilters(); };
      document.getElementById('btnRefreshStudents').onclick = applyStudentFilters;

      body.querySelectorAll('.btn-st-act').forEach(function (btn) {
        btn.onclick = function () {
          handleStudentRowAction(btn);
        };
      });
    } catch (err) {
      body.innerHTML = `<div class="card" style="color:var(--ketdi);">${esc(err.message)}</div>`;
    }
  }

  async function handleStudentRowAction(btn) {
    const act = btn.getAttribute('data-act');
    const id = btn.getAttribute('data-id');
    const fio = btn.getAttribute('data-fio') || '';
    const grp = btn.getAttribute('data-grp') || '';

    try {
      if (act === 'REG_FACE') {
        const regData = await window.IBA_FACE.runRegistration(fio);
        await window.IBA_API.call('registerFace', Object.assign({ studentId: id }, regData));
        toast(fio + ' — Face ID shabloni saqlandi!', 'success');
        await loadStudentsTab();
      } else if (act === 'EDIT') {
        const newFio = prompt('Talaba F.I.O.:', fio);
        if (newFio === null) return;
        const newGrp = prompt('Guruh nomi:', grp);
        if (newGrp === null) return;
        await window.IBA_API.call('updateStudent', {
          studentId: id, actionType: 'EDIT', fio: newFio.trim(), group: newGrp.trim()
        });
        toast('Talaba ma\'lumotlari yangilandi.', 'success');
        await loadStudentsTab();
      } else if (act === 'DELETE') {
        if (!confirm('"' + fio + '" talabasini o‘chirishni tasdiqlaysizmi?')) return;
        await window.IBA_API.call('updateStudent', { studentId: id, actionType: 'DELETE' });
        toast('Talaba o‘chirildi.', 'success');
        await loadStudentsTab();
      } else if (act === 'RESET_PASSWORD') {
        if (!confirm('Ushbu talaba uchun yangi tasodifiy parol yaratilsinmi?')) return;
        const res = await window.IBA_API.call('updateStudent', { studentId: id, actionType: 'RESET_PASSWORD' });
        lastCreatedCredentials = [{
          id: id, fio: res.fio, group: res.group, login: res.login, password: res.newPassword
        }];
        toast('Yangi parol yaratildi! Jadval tepasida ko‘rsatildi.', 'success');
        await loadStudentsTab();
      } else {
        await window.IBA_API.call('updateStudent', { studentId: id, actionType: act });
        toast('Amal muvaffaqiyatli bajarildi.', 'success');
        await loadStudentsTab();
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  /* ==================== 3. GROUPS TAB ==================== */

  async function loadGroupsTab() {
    const body = document.getElementById('adminTabBody');
    try {
      const groups = await window.IBA_API.call('listGroups');
      const rowsHtml = (groups || []).map(function (g) {
        return `
          <tr>
            <td><b>${esc(g.groupName)}</b></td>
            <td><span class="badge badge-navy">${g.studentCount} ta talaba</span></td>
            <td>${esc(g.description || '—')}</td>
            <td>${esc(g.createdAt || '—')}</td>
            <td>
              <button type="button" class="btn btn-outline btn-sm btn-edit-group"
                data-id="${esc(g.groupId)}" data-name="${esc(g.groupName)}" data-desc="${esc(g.description)}">
                ✏️ Tahrirlash
              </button>
            </td>
          </tr>
        `;
      }).join('');

      body.innerHTML = `
        <div class="card">
          <div class="card-header"><h3 class="card-title">➕ Yangi guruh yaratish</h3></div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;align-items:end;">
            <div class="form-group" style="margin:0;">
              <label>Guruh nomi (masalan: 101-26)</label>
              <input type="text" class="input" id="newGroupName" placeholder="101-26">
            </div>
            <div class="form-group" style="margin:0;">
              <label>Izoh / Yo‘nalish (ixtiyoriy)</label>
              <input type="text" class="input" id="newGroupDesc" placeholder="Hamshiralik ishi 1-kurs">
            </div>
            <button type="button" class="btn btn-primary" id="btnCreateGroup">✅ Guruhni saqlash</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">👥 Mavjud guruhlar (${groups.length})</h3></div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Guruh nomi</th><th>Talabalar soni</th><th>Izoh</th><th>Yaratilgan</th><th>Amal</th></tr>
              </thead>
              <tbody>
                ${rowsHtml || '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:24px;">Guruhlar hali yaratilmagan.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;

      document.getElementById('btnCreateGroup').onclick = async function () {
        const name = document.getElementById('newGroupName').value.trim();
        const desc = document.getElementById('newGroupDesc').value.trim();
        if (!name) return toast('Guruh nomini kiriting.', 'error');
        try {
          await window.IBA_API.call('saveGroup', { groupName: name, description: desc });
          toast('Guruh yaratildi.', 'success');
          await loadGroupsTab();
        } catch (err) {
          toast(err.message, 'error');
        }
      };

      body.querySelectorAll('.btn-edit-group').forEach(function (btn) {
        btn.onclick = async function () {
          const gid = btn.getAttribute('data-id');
          const oldName = btn.getAttribute('data-name');
          const oldDesc = btn.getAttribute('data-desc') || '';
          const newName = prompt('Yangi guruh nomi:', oldName);
          if (newName === null) return;
          const newDesc = prompt('Izoh:', oldDesc);
          if (newDesc === null) return;
          try {
            await window.IBA_API.call('saveGroup', {
              groupId: gid, groupName: newName.trim(), description: newDesc.trim()
            });
            toast('Guruh yangilandi.', 'success');
            await loadGroupsTab();
          } catch (err) {
            toast(err.message, 'error');
          }
        };
      });
    } catch (err) {
      body.innerHTML = `<div class="card" style="color:var(--ketdi);">${esc(err.message)}</div>`;
    }
  }

  /* ==================== 4. MAP TAB ==================== */

  async function loadMapTab() {
    const body = document.getElementById('adminTabBody');
    try {
      const data = await window.IBA_API.call('adminDashboard', dashFilters);
      const allMarkers = data.mapMarkers || [];

      // Xaritadagi barcha talabalar ro'yxati (umumiy yoki bitta talabani tanlash uchun)
      const uniqueStudentsMap = {};
      allMarkers.forEach(function (m) {
        if (!uniqueStudentsMap[m.studentId]) {
          uniqueStudentsMap[m.studentId] = { id: m.studentId, fio: m.fio, group: m.group };
        }
      });
      const studentListForMap = Object.keys(uniqueStudentsMap).map(function (k) { return uniqueStudentsMap[k]; });
      studentListForMap.sort(function (a, b) { return a.fio.localeCompare(b.fio); });

      if (mapSelectedStudentId && !uniqueStudentsMap[mapSelectedStudentId]) {
        mapSelectedStudentId = '';
      }

      const displayedMarkers = mapSelectedStudentId
        ? allMarkers.filter(function (m) { return String(m.studentId) === String(mapSelectedStudentId); })
        : allMarkers;

      const withGps = displayedMarkers.filter(function (m) { return m.hasGps; });
      const withoutGps = displayedMarkers.filter(function (m) { return !m.hasGps; });
      const groupOptions = (data.groups || []).map(function (g) {
        return `<option value="${esc(g)}" ${dashFilters.group === g ? 'selected' : ''}>${esc(g)}</option>`;
      }).join('');
      const studentOptions = studentListForMap.map(function (st) {
        return `<option value="${esc(st.id)}" ${mapSelectedStudentId === st.id ? 'selected' : ''}>${esc(st.fio)} (${esc(st.group)})</option>`;
      }).join('');

      body.innerHTML = `
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">🗺 Talabalar amaliyot joylashuvi xaritasi (${esc(data.targetDate)})</h3>
              <div style="font-size:12.5px;color:var(--text-muted);" id="mapStatsLine">
                🟢 KELDI • 🔴 KETDI • Xaritada: <b>${withGps.length}</b> • Joylashuvsiz: <b>${withoutGps.length}</b>
              </div>
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="btnMapRefresh">🔄 Yangilash</button>
          </div>

          <div class="filter-bar">
            <input type="date" class="input" id="fMapDate" value="${esc(dashFilters.date)}">
            <select class="select" id="fMapGroup">
              <option value="">Barcha guruhlar</option>
              ${groupOptions}
            </select>
            <select class="select" id="fMapStudent">
              <option value="">Barcha talabalar (umumiy)</option>
              ${studentOptions}
            </select>
            <input type="text" class="input" id="fMapSearch" placeholder="F.I.O. qidirish..." value="${esc(dashFilters.search)}">
            <select class="select" id="fMapType">
              <option value="">KELDI va KETDI</option>
              <option value="KELDI" ${dashFilters.type === 'KELDI' ? 'selected' : ''}>Faqat KELDI</option>
              <option value="KETDI" ${dashFilters.type === 'KETDI' ? 'selected' : ''}>Faqat KETDI</option>
            </select>
          </div>

          <div id="adminMapCanvas" class="map-canvas"></div>
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">📍 Joylashuv mavjud bo‘lmagan yozuvlar (${withoutGps.length})</h3>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>F.I.O.</th><th>Guruh</th><th>Holat</th><th>Vaqt</th><th>Sabab</th></tr></thead>
              <tbody id="mapWithoutGpsBody">
                ${withoutGps.map(function (m) {
                  return `<tr>
                    <td><b>${esc(m.fio)}</b></td>
                    <td>${esc(m.group)}</td>
                    <td><span class="badge ${m.type === 'KELDI' ? 'badge-keldi' : 'badge-ketdi'}">${esc(m.type)}</span></td>
                    <td>${esc(m.time)}</td>
                    <td><span class="badge badge-warn">Joylashuv mavjud emas (${esc(m.gpsStatus)})</span></td>
                  </tr>`;
                }).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:18px;">Barcha yozuvlarda GPS koordinatalari mavjud.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;

      const applyMapFilters = function () {
        dashFilters.date = document.getElementById('fMapDate').value || window.IBA_UTILS.todayIsoDate();
        dashFilters.group = document.getElementById('fMapGroup').value;
        dashFilters.search = document.getElementById('fMapSearch').value;
        dashFilters.type = document.getElementById('fMapType').value;
        loadMapTab();
      };
      document.getElementById('fMapDate').onchange = applyMapFilters;
      document.getElementById('fMapGroup').onchange = applyMapFilters;
      document.getElementById('fMapType').onchange = applyMapFilters;
      document.getElementById('fMapSearch').onkeydown = function (e) { if (e.key === 'Enter') applyMapFilters(); };
      document.getElementById('btnMapRefresh').onclick = applyMapFilters;
      document.getElementById('fMapStudent').onchange = function () {
        mapSelectedStudentId = document.getElementById('fMapStudent').value;
        loadMapTab();
      };

      await window.IBA_GPS_MAP.renderMap(
        'adminMapCanvas',
        displayedMarkers,
        (data.publicSettings && data.publicSettings.googleMapsApiKey) || ''
      );
    } catch (err) {
      body.innerHTML = `<div class="card" style="color:var(--ketdi);">${esc(err.message)}</div>`;
    }
  }

  /* ==================== 4.5 RECOVERY (LOGIN / PAROL TIKLASH) TAB ==================== */

  async function loadRecoveryTab() {
    const body = document.getElementById('adminTabBody');
    try {
      const students = await window.IBA_API.call('listStudents', {});
      const activeList = (students || []).slice().sort(function (a, b) {
        return a.fio.localeCompare(b.fio);
      });

      const optionsHtml = activeList.map(function (s) {
        return `<option value="${esc(s.id)}" data-login="${esc(s.login)}" data-fio="${esc(s.fio)}" data-group="${esc(s.group)}">${esc(s.fio)} — ${esc(s.group)} (${esc(s.login)})</option>`;
      }).join('');

      body.innerHTML = `
        <div class="charts-grid">
          <div class="card">
            <div class="card-header"><h3 class="card-title">🔑 Talaba login va parolini tiklash</h3></div>
            <div class="form-group">
              <label>Talabani qidirish</label>
              <input type="text" class="input" id="recSearchInput" placeholder="F.I.O., guruh yoki login yozing...">
            </div>
            <div class="form-group">
              <label>Talabani tanlang</label>
              <select class="select" id="recStudentSelect">
                ${optionsHtml || '<option value="">Talabalar topilmadi</option>'}
              </select>
            </div>
            <div class="form-group">
              <label>Yangi login (o‘zgartirmasangiz eski login qoladi)</label>
              <input type="text" class="input" id="recNewLogin" placeholder="Masalan: 10126_001">
            </div>
            <div class="form-group">
              <label>Yangi parol (bo‘sh qoldirsangiz avtomatik xavfsiz parol yaratiladi)</label>
              <input type="text" class="input" id="recNewPassword" placeholder="Ixtiyoriy (kamida 4 ta belgi)">
            </div>
            <button type="button" class="btn btn-primary" id="btnApplyRecovery">✅ Login / Parolni yangilash</button>

            <div id="recResultBox" class="hidden" style="margin-top:16px;padding:14px;border-radius:12px;background:var(--keldi-soft);border:1.5px solid var(--keldi);">
              <div style="font-weight:800;color:var(--keldi-dark);margin-bottom:6px;">✅ Yangi kirish ma'lumotlari tayyor!</div>
              <div style="font-size:13.5px;line-height:1.6;">
                <div>👤 Talaba: <b id="recOutFio"></b> (<span id="recOutGroup"></span>)</div>
                <div>🔑 Login: <code id="recOutLogin" style="font-weight:800;"></code></div>
                <div>🔒 Parol: <code id="recOutPass" style="font-weight:800;"></code></div>
              </div>
              <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
                <button type="button" class="btn btn-outline btn-sm" id="btnCopyRecovered">📋 Nusxa olish</button>
                <button type="button" class="btn btn-keldi btn-sm" id="btnExportRecoveredXlsx">📥 Excelga yuklash</button>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-header"><h3 class="card-title">🛡 Admin parolini o‘zgartirish</h3></div>
            <p style="font-size:13px;color:var(--text-muted);margin-top:0;">
              Talaba login yoki parolini unutsa, chapdagi shakl orqali tiklab bering va yangi ma’lumotlarni talabaga Telegram (<code>@xitt_admin</code>) orqali yuboring.
            </p>
            <div class="form-group">
              <label>Joriy admin paroli</label>
              <input type="password" class="input" id="recCurAdminPwd">
            </div>
            <div class="form-group">
              <label>Yangi admin paroli (kamida 6 ta belgi)</label>
              <input type="password" class="input" id="recNewAdminPwd">
            </div>
            <button type="button" class="btn btn-accent" id="btnRecChangeAdminPwd">🔄 Admin parolini yangilash</button>
          </div>
        </div>
      `;

      const selectEl = document.getElementById('recStudentSelect');
      const loginInput = document.getElementById('recNewLogin');
      const searchInput = document.getElementById('recSearchInput');

      const syncLoginField = function () {
        const opt = selectEl.options[selectEl.selectedIndex];
        if (opt && opt.getAttribute('data-login')) {
          loginInput.value = opt.getAttribute('data-login');
        }
      };
      syncLoginField();
      selectEl.onchange = syncLoginField;

      searchInput.oninput = function () {
        const q = searchInput.value.trim().toLowerCase();
        const filtered = q
          ? activeList.filter(function (s) {
              return (s.fio + ' ' + s.group + ' ' + s.login).toLowerCase().indexOf(q) !== -1;
            })
          : activeList;
        selectEl.innerHTML = filtered.map(function (s) {
          return `<option value="${esc(s.id)}" data-login="${esc(s.login)}" data-fio="${esc(s.fio)}" data-group="${esc(s.group)}">${esc(s.fio)} — ${esc(s.group)} (${esc(s.login)})</option>`;
        }).join('') || '<option value="">Topilmadi</option>';
        syncLoginField();
      };

      let lastRecovered = null;
      document.getElementById('btnApplyRecovery').onclick = async function () {
        const studentId = selectEl.value;
        if (!studentId) return toast('Talabani tanlang.', 'error');
        const newLogin = loginInput.value.trim();
        const newPassword = document.getElementById('recNewPassword').value;
        const btn = document.getElementById('btnApplyRecovery');
        btn.disabled = true;
        btn.textContent = 'Saqlanmoqda...';
        try {
          const res = await window.IBA_API.call('updateStudent', {
            studentId: studentId,
            actionType: 'UPDATE_CREDENTIALS',
            newLogin: newLogin,
            newPassword: newPassword
          });
          lastRecovered = {
            fio: res.fio,
            group: res.group,
            login: res.login,
            password: res.newPassword
          };
          document.getElementById('recOutFio').textContent = res.fio;
          document.getElementById('recOutGroup').textContent = res.group;
          document.getElementById('recOutLogin').textContent = res.login;
          document.getElementById('recOutPass').textContent = res.newPassword;
          document.getElementById('recResultBox').classList.remove('hidden');
          document.getElementById('recNewPassword').value = '';
          toast('Login va parol yangilandi!', 'success');
        } catch (err) {
          toast(err.message, 'error');
        } finally {
          btn.disabled = false;
          btn.textContent = '✅ Login / Parolni yangilash';
        }
      };

      document.getElementById('btnCopyRecovered').onclick = function () {
        if (!lastRecovered) return;
        const txt = 'IBA PRACTICE CONTROL\nTalaba: ' + lastRecovered.fio +
          '\nLogin: ' + lastRecovered.login + '\nParol: ' + lastRecovered.password;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(function () {
            toast('Nusxa olindi!', 'success');
          }).catch(function () {});
        }
      };

      document.getElementById('btnExportRecoveredXlsx').onclick = async function () {
        if (!lastRecovered) return;
        try {
          await window.IBA_EXCEL.exportCredentialsExcel([lastRecovered], 'IBA_Tiklangan_Login_Parol');
        } catch (err) {
          toast(err.message, 'error');
        }
      };

      document.getElementById('btnRecChangeAdminPwd').onclick = async function () {
        const cur = document.getElementById('recCurAdminPwd').value;
        const nw = document.getElementById('recNewAdminPwd').value;
        try {
          await window.IBA_API.call('changeAdminPassword', { currentPassword: cur, newPassword: nw });
          toast('Admin paroli yangilandi.', 'success');
          document.getElementById('recCurAdminPwd').value = '';
          document.getElementById('recNewAdminPwd').value = '';
        } catch (err) {
          toast(err.message, 'error');
        }
      };
    } catch (err) {
      body.innerHTML = `<div class="card" style="color:var(--ketdi);">${esc(err.message)}</div>`;
    }
  }

  /* ==================== 5. SETTINGS TAB ==================== */

  async function loadSettingsTab() {
    const body = document.getElementById('adminTabBody');
    try {
      const s = await window.IBA_API.call('getSettings');

      body.innerHTML = `
        <div class="charts-grid">
          <div class="card">
            <div class="card-header"><h3 class="card-title">⚙️ Tizim sozlamalari (GPS, Face ID, Telegram)</h3></div>

            <div class="switch-row">
              <div>
                <div style="font-weight:700;">📍 GPS Nazorati</div>
                <div style="font-size:12.5px;color:var(--text-muted);">Yoqilsa, davomat vaqtida koordinatalar olinadi. O‘chirilsa, GPSsiz ishlaydi.</div>
              </div>
              <label class="toggle-switch">
                <input type="checkbox" id="setGpsEnabled" ${s.gpsEnabled ? 'checked' : ''}>
                <span class="toggle-slider"></span>
              </label>
            </div>

            <div class="switch-row">
              <div>
                <div style="font-weight:700;">🛡 Liveness Detection (Rasm bilan aldashga qarshi)</div>
                <div style="font-size:12.5px;color:var(--text-muted);">Ko‘z pirpiratish / bosh burish orqali haqiqiy odamni tekshirish.</div>
              </div>
              <label class="toggle-switch">
                <input type="checkbox" id="setLivenessEnabled" ${s.livenessEnabled ? 'checked' : ''}>
                <span class="toggle-slider"></span>
              </label>
            </div>

            <div class="switch-row">
              <div>
                <div style="font-weight:700;">📨 Telegram Xabarlari</div>
                <div style="font-size:12.5px;color:var(--text-muted);">Har bir KELDI va KETDI tasdiqlanganda administratorga rasm va ma'lumot yuborish.</div>
              </div>
              <label class="toggle-switch">
                <input type="checkbox" id="setTelegramEnabled" ${s.telegramEnabled ? 'checked' : ''}>
                <span class="toggle-slider"></span>
              </label>
            </div>

            <div class="form-group" style="margin-top:14px;">
              <label>Face ID moslik chegarasi (tavsiya: 0.45 – 0.50; kichik = qattiqroq)</label>
              <input type="number" step="0.01" min="0.30" max="0.65" class="input" id="setFaceThreshold" value="${esc(s.faceMatchThreshold)}">
            </div>

            <div class="form-group">
              <label>KETDI dan keyin qayta KELDI tartibi</label>
              <select class="select" id="setReentryPolicy">
                <option value="SINGLE_CYCLE" ${s.reentryPolicy === 'SINGLE_CYCLE' ? 'selected' : ''}>Faqat Admin ruxsati bilan (tavsiya etiladi)</option>
                <option value="ALLOW_REENTRY" ${s.reentryPolicy === 'ALLOW_REENTRY' ? 'selected' : ''}>Har doim ruxsat berish</option>
              </select>
            </div>

            <div class="form-group">
              <label>Google Maps JS API Key (ixtiyoriy; bo‘sh qolsa bepul interaktiv xarita ishlaydi)</label>
              <input type="text" class="input" id="setMapsApiKey" placeholder="AIzaSy..." value="${esc(s.googleMapsApiKey || '')}">
            </div>

            <button type="button" class="btn btn-primary" id="btnSaveSettings">💾 Sozlamalarni saqlash</button>
          </div>

          <div>
            <div class="card">
              <div class="card-header"><h3 class="card-title">🤖 Telegram Bot konfiguratsiyasi</h3></div>
              <p style="font-size:12.5px;color:var(--text-muted);margin-top:0;">
                Bot Token serverda <b>Script Properties</b> da maxfiy saqlanadi va frontend kodida ko‘rinmaydi.
              </p>
              <div class="form-group">
                <label>Telegram Bot Token ${s.telegramTokenConfigured ? ('(Saqlangan: ' + esc(s.telegramTokenMasked) + ')') : '(Hali kiritilmagan)'}</label>
                <input type="password" class="input" id="setTelegramToken" placeholder="Yangi Bot Token kiritish (o'zgartirish uchun)">
              </div>
              <div class="form-group">
                <label>Telegram Admin Chat ID</label>
                <input type="text" class="input" id="setTelegramAdminId" placeholder="Masalan: 123456789" value="${esc(s.telegramAdminId || '')}">
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-accent" id="btnSaveTelegram">💾 Telegramni saqlash</button>
                <button type="button" class="btn btn-outline" id="btnTestTelegram">📨 Test xabar yuborish</button>
              </div>
            </div>

            <div class="card">
              <div class="card-header"><h3 class="card-title">🔐 Admin parolini o‘zgartirish</h3></div>
              <div class="form-group">
                <label>Joriy parol</label>
                <input type="password" class="input" id="curAdminPwd">
              </div>
              <div class="form-group">
                <label>Yangi parol (kamida 6 ta belgi)</label>
                <input type="password" class="input" id="newAdminPwd">
              </div>
              <button type="button" class="btn btn-primary" id="btnChangeAdminPwd">🔄 Parolni yangilash</button>
            </div>
          </div>
        </div>
      `;

      const saveAllSettings = async function () {
        const payload = {
          gpsEnabled: document.getElementById('setGpsEnabled').checked,
          livenessEnabled: document.getElementById('setLivenessEnabled').checked,
          telegramEnabled: document.getElementById('setTelegramEnabled').checked,
          faceMatchThreshold: parseFloat(document.getElementById('setFaceThreshold').value) || 0.48,
          reentryPolicy: document.getElementById('setReentryPolicy').value,
          googleMapsApiKey: document.getElementById('setMapsApiKey').value.trim(),
          telegramAdminId: document.getElementById('setTelegramAdminId').value.trim(),
          telegramBotToken: document.getElementById('setTelegramToken').value.trim()
        };
        try {
          await window.IBA_API.call('updateSettings', payload);
          toast('Barcha sozlamalar saqlandi!', 'success');
          await loadSettingsTab();
        } catch (err) {
          toast(err.message, 'error');
        }
      };

      document.getElementById('btnSaveSettings').onclick = function () { return saveAllSettings(false); };
      document.getElementById('btnSaveTelegram').onclick = function () {
        const tgCheckbox = document.getElementById('setTelegramEnabled');
        const hasAdminId = Boolean(document.getElementById('setTelegramAdminId').value.trim());
        const hasNewTok = Boolean(document.getElementById('setTelegramToken').value.trim());
        if (tgCheckbox && !tgCheckbox.checked && hasAdminId && (hasNewTok || s.telegramTokenConfigured)) {
          tgCheckbox.checked = true;
        }
        return saveAllSettings(false);
      };

      document.getElementById('btnTestTelegram').onclick = async function () {
        try {
          const res = await window.IBA_API.call('testTelegram');
          toast(res.message, 'success');
        } catch (err) {
          toast(err.message, 'error');
        }
      };

      document.getElementById('btnChangeAdminPwd').onclick = async function () {
        const cur = document.getElementById('curAdminPwd').value;
        const nw = document.getElementById('newAdminPwd').value;
        try {
          await window.IBA_API.call('changeAdminPassword', { currentPassword: cur, newPassword: nw });
          toast('Admin paroli muvaffaqiyatli yangilandi.', 'success');
          document.getElementById('curAdminPwd').value = '';
          document.getElementById('newAdminPwd').value = '';
        } catch (err) {
          toast(err.message, 'error');
        }
      };
    } catch (err) {
      body.innerHTML = `<div class="card" style="color:var(--ketdi);">${esc(err.message)}</div>`;
    }
  }

  /* ==================== 6. AUDIT LOGS TAB ==================== */

  async function loadAuditTab() {
    const body = document.getElementById('adminTabBody');
    try {
      const logs = await window.IBA_API.call('getAuditLogs', { limit: 150 });
      body.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">🛡 Xavfsizlik va tizim Audit Jurnali (oxirgi ${logs.length} ta)</h3>
            <button type="button" class="btn btn-outline btn-sm" id="btnRefreshAudit">🔄 Yangilash</button>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Sana</th><th>Vaqt</th><th>Foydalanuvchi</th><th>Amal</th><th>Tafsilotlar</th></tr>
              </thead>
              <tbody>
                ${logs.map(function (l) {
                  return `
                    <tr>
                      <td>${esc(l.date)}</td>
                      <td>${esc(l.time)}</td>
                      <td><b>${esc(l.user)}</b></td>
                      <td><span class="badge badge-navy">${esc(l.action)}</span></td>
                      <td style="font-size:12px;color:var(--text-muted);max-width:420px;word-break:break-word;">${esc(l.details)}</td>
                    </tr>
                  `;
                }).join('') || '<tr><td colspan="5" style="text-align:center;padding:24px;">Audit yozuvlari yo‘q.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;
      document.getElementById('btnRefreshAudit').onclick = loadAuditTab;
    } catch (err) {
      body.innerHTML = `<div class="card" style="color:var(--ketdi);">${esc(err.message)}</div>`;
    }
  }

  return {
    loadAndRender: loadAndRender
  };
})();
