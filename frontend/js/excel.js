/**
 * IBA PRACTICE CONTROL — Excel (SheetJS .xlsx) import va eksport moduli
 */

window.IBA_EXCEL = (function () {
  let xlsxLoadPromise = null;

  function ensureXlsxLoaded() {
    if (typeof XLSX !== 'undefined') return Promise.resolve();
    if (xlsxLoadPromise) return xlsxLoadPromise;
    xlsxLoadPromise = new Promise(function (resolve, reject) {
      const urls = [
        'https://unpkg.com/xlsx@0.18.5/dist/xlsx.full.min.js',
        'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'
      ];
      let idx = 0;
      function tryNext() {
        if (idx >= urls.length) {
          xlsxLoadPromise = null;
          reject(new Error('Excel kutubxonasi (SheetJS) yuklanmadi.'));
          return;
        }
        const s = document.createElement('script');
        s.src = urls[idx++];
        s.async = true;
        s.onload = function () { resolve(); };
        s.onerror = function () { tryNext(); };
        document.head.appendChild(s);
      }
      tryNext();
    });
    return xlsxLoadPromise;
  }

  /**
   * Excel (.xlsx, .xls, .csv) fayldan talabalar ro'yxatini o'qish
   */
  async function parseStudentsFile(file, fallbackGroup) {
    await ensureXlsxLoaded();
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function (e) {
        try {
          const data = new Uint8Array(e.target.result);
          const workbook = XLSX.read(data, { type: 'array' });
          const firstSheetName = workbook.SheetNames[0];
          const sheet = workbook.Sheets[firstSheetName];
          const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

          if (!rows || rows.length === 0) {
            throw new Error('Excel fayl bo\'sh.');
          }

          // Sarlavha satrini aniqlash
          const firstRowLower = rows[0].map(function (c) { return String(c || '').trim().toLowerCase(); });
          let fioCol = -1;
          let groupCol = -1;
          let startRow = 0;

          firstRowLower.forEach(function (h, idx) {
            if (fioCol === -1 && (h.indexOf('f.i.o') !== -1 || h === 'fio' || h.indexOf('talaba') !== -1 || h.indexOf('ism') !== -1 || h === 'name' || h.indexOf('фио') !== -1)) {
              fioCol = idx;
            }
            if (groupCol === -1 && (h.indexOf('guruh') !== -1 || h === 'group' || h.indexOf('группа') !== -1)) {
              groupCol = idx;
            }
          });

          if (fioCol !== -1) {
            startRow = 1;
          } else {
            // Sarlavhasiz ro'yxat: 1-ustun F.I.O., 2-ustun (agar bo'lsa) Guruh
            fioCol = 0;
            if (rows[0].length > 1 && String(rows[0][1] || '').trim()) {
              groupCol = 1;
            }
          }

          const students = [];
          for (let r = startRow; r < rows.length; r++) {
            const row = rows[r];
            const fio = String(row[fioCol] || '').trim();
            if (!fio) continue;
            // Agar tasodifan tartib raqam bo'lsa va 2-ustunda FIO bo'lsa
            const grp = groupCol !== -1 ? String(row[groupCol] || '').trim() : '';
            students.push({
              fio: fio,
              groupName: grp || fallbackGroup || ''
            });
          }

          if (students.length === 0) {
            throw new Error('Faylda talaba F.I.O. lari topilmadi.');
          }
          resolve(students);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = function () {
        reject(new Error('Faylni o\'qishda xatolik yuz berdi.'));
      };
      reader.readAsArrayBuffer(file);
    });
  }

  /**
   * Login va parollarni Excel formatida yuklab olish
   */
  async function exportCredentialsExcel(credentials, filenamePrefix) {
    await ensureXlsxLoaded();
    if (!credentials || credentials.length === 0) {
      throw new Error('Eksport qilish uchun ma\'lumot yo\'q.');
    }

    const sheetData = credentials.map(function (c, idx) {
      return {
        '№': idx + 1,
        'F.I.O.': c.fio,
        'Guruh': c.group,
        'Login': c.login,
        'Parol': c.password
      };
    });

    const ws = XLSX.utils.json_to_sheet(sheetData);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 34 },
      { wch: 14 },
      { wch: 18 },
      { wch: 16 }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Login_Parollar');
    const dateStr = window.IBA_UTILS.todayIsoDate();
    XLSX.writeFile(wb, (filenamePrefix || 'IBA_Talabalar_Login_Parol') + '_' + dateStr + '.xlsx');
  }

  /**
   * Davomat hisobotini Excel formatida yuklab olish
   */
  async function exportAttendanceReport(records, targetDate) {
    await ensureXlsxLoaded();
    if (!records || records.length === 0) {
      throw new Error('Yuklab olish uchun davomat yozuvlari topilmadi.');
    }

    const sheetData = records.map(function (r, idx) {
      return {
        '№': idx + 1,
        'F.I.O.': r.fio,
        'Guruh': r.group,
        'Sana': r.date,
        'Holat': r.type,
        'Vaqt': r.time,
        'Davomiyligi': r.durationText || '',
        'Face ID': r.faceVerified ? 'Tasdiqlangan' : 'Yo\'q',
        'GPS holati': r.gpsStatus || '',
        'Latitude': r.latitude || '',
        'Longitude': r.longitude || '',
        'Aniqlik (m)': r.gpsAccuracy || '',
        'Google Maps': r.mapsUrl || ''
      };
    });

    const ws = XLSX.utils.json_to_sheet(sheetData);
    ws['!cols'] = [
      { wch: 5 }, { wch: 32 }, { wch: 12 }, { wch: 13 }, { wch: 10 },
      { wch: 11 }, { wch: 18 }, { wch: 14 }, { wch: 14 }, { wch: 13 },
      { wch: 13 }, { wch: 12 }, { wch: 44 }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Davomat_Hisoboti');
    XLSX.writeFile(wb, 'IBA_Davomat_Hisoboti_' + (targetDate || window.IBA_UTILS.todayIsoDate()) + '.xlsx');
  }

  async function downloadSampleImportTemplate() {
    await ensureXlsxLoaded();
    const sample = [
      { 'F.I.O.': 'Aliyev Ali Valiyevich', 'Guruh': '101-26' },
      { 'F.I.O.': 'Karimov Vali Akbarovich', 'Guruh': '101-26' },
      { 'F.I.O.': 'Toshmatova Madina Rustamovna', 'Guruh': '101-26' }
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    ws['!cols'] = [{ wch: 32 }, { wch: 14 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Talabalar_Namuna');
    XLSX.writeFile(wb, 'IBA_Talaba_Import_Namuna.xlsx');
  }

  return {
    parseStudentsFile: parseStudentsFile,
    exportCredentialsExcel: exportCredentialsExcel,
    exportAttendanceReport: exportAttendanceReport,
    downloadSampleImportTemplate: downloadSampleImportTemplate
  };
})();
