/**
 * IBA PRACTICE CONTROL — Mahalliy (localhost) to'liq ishlaydigan server
 * Frontend + Apps Script (.gs) backend + Doimiy fayl bazasi (local-data/) + Real Telegram HTTPS
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');
const GAS_DIR = path.join(ROOT_DIR, 'apps-script');
const DATA_DIR = path.join(ROOT_DIR, 'local-data');
const PHOTOS_DIR = path.join(DATA_DIR, 'photos');
const DB_FILE = path.join(DATA_DIR, 'db.json');

fs.mkdirSync(PHOTOS_DIR, { recursive: true });

function loadDb() {
  if (fs.existsSync(DB_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    } catch (e) {}
  }
  return {
    spreadsheetId: 'LOCAL_SS_01',
    sheets: {},
    scriptProps: {},
    driveFolders: {},
    driveFiles: {}
  };
}

let db = loadDb();

function saveDb() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

function makeBlob(bytesBuf, contentType, name) {
  const buf = Buffer.isBuffer(bytesBuf) ? bytesBuf : Buffer.from(String(bytesBuf || ''), 'utf8');
  return {
    _buf: buf,
    getBytes: function () { return Array.from(buf).map(b => (b > 127 ? b - 256 : b)); },
    getDataAsString: function (enc) { return buf.toString((enc || 'utf8').toLowerCase().replace('-', '')); },
    getContentType: function () { return contentType || 'application/octet-stream'; },
    getName: function () { return name || 'blob'; }
  };
}

function getSheetWrapper(name) {
  if (!db.sheets[name]) db.sheets[name] = [];
  const grid = db.sheets[name];

  return {
    getName: () => name,
    getLastRow: () => grid.length,
    getLastColumn: () => grid.reduce((m, r) => Math.max(m, r.length), 0),
    setFrozenRows: () => {},
    autoResizeColumns: () => {},
    deleteRow: (rowIdx) => {
      grid.splice(rowIdx - 1, 1);
      saveDb();
    },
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
          saveDb();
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
          saveDb();
          return rangeObj;
        }
      };
      return rangeObj;
    }
  };
}

function getSpreadsheetWrapper() {
  return {
    getId: () => db.spreadsheetId,
    getUrl: () => 'local://' + DB_FILE,
    getSheets: () => Object.keys(db.sheets).map(getSheetWrapper),
    getSheetByName: (n) => (db.sheets[n] ? getSheetWrapper(n) : null),
    insertSheet: (n) => {
      if (!db.sheets[n]) db.sheets[n] = [];
      saveDb();
      return getSheetWrapper(n);
    },
    deleteSheet: (s) => {
      delete db.sheets[s.getName()];
      saveDb();
    }
  };
}

function getFolderWrapper(folderId) {
  const meta = db.driveFolders[folderId];
  if (!meta) return null;
  return {
    getId: () => folderId,
    getName: () => meta.name,
    isTrashed: () => false,
    setSharing: (acc) => { meta.access = acc; saveDb(); },
    getFoldersByName: (sub) => {
      const matches = Object.keys(db.driveFolders)
        .filter(id => db.driveFolders[id].parentId === folderId && db.driveFolders[id].name === sub)
        .map(getFolderWrapper);
      let idx = 0;
      return { hasNext: () => idx < matches.length, next: () => matches[idx++] };
    },
    createFolder: (sub) => {
      const id = 'FLD_' + crypto.randomUUID().slice(0, 8);
      db.driveFolders[id] = { name: sub, parentId: folderId, access: 'PRIVATE' };
      saveDb();
      return getFolderWrapper(id);
    },
    createFile: (blob) => {
      const fid = 'FILE_' + crypto.randomUUID().slice(0, 12);
      const filename = fid + '.jpg';
      const filePath = path.join(PHOTOS_DIR, filename);
      fs.writeFileSync(filePath, blob._buf);
      db.driveFiles[fid] = {
        filename: filename,
        contentType: blob.getContentType(),
        folderId: folderId,
        access: 'PRIVATE'
      };
      saveDb();
      return {
        getId: () => fid,
        setSharing: (acc) => { db.driveFiles[fid].access = acc; saveDb(); },
        getBlob: () => makeBlob(fs.readFileSync(filePath), db.driveFiles[fid].contentType, filename)
      };
    }
  };
}

function syncHttpsFetch(url, opts) {
  const method = (opts && opts.method ? String(opts.method) : 'get').toUpperCase();
  let bodyBuffer = Buffer.alloc(0);
  const headers = Object.assign({}, (opts && opts.headers) || {});

  if (opts && opts.payload !== undefined) {
    if (typeof opts.payload === 'string') {
      bodyBuffer = Buffer.from(opts.payload, 'utf8');
      if (opts.contentType) headers['Content-Type'] = opts.contentType;
    } else if (opts.payload && typeof opts.payload === 'object') {
      const boundary = '----IBABoundary' + crypto.randomBytes(12).toString('hex');
      const parts = [];
      Object.keys(opts.payload).forEach((key) => {
        const val = opts.payload[key];
        if (val && typeof val === 'object' && val._buf) {
          parts.push(Buffer.from(
            `--${boundary}\r\nContent-Disposition: form-data; name="${key}"; filename="${val.getName()}"\r\nContent-Type: ${val.getContentType()}\r\n\r\n`,
            'utf8'
          ));
          parts.push(val._buf);
          parts.push(Buffer.from('\r\n', 'utf8'));
        } else {
          parts.push(Buffer.from(
            `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${String(val)}\r\n`,
            'utf8'
          ));
        }
      });
      parts.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
      bodyBuffer = Buffer.concat(parts);
      headers['Content-Type'] = 'multipart/form-data; boundary=' + boundary;
    }
  }
  headers['Content-Length'] = bodyBuffer.length;

  const helperScript = `
    const https = require('https');
    const chunks = [];
    process.stdin.on('data', c => chunks.push(c));
    process.stdin.on('end', () => {
      const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const req = https.request(input.url, { method: input.method, headers: input.headers }, res => {
        const resChunks = [];
        res.on('data', d => resChunks.push(d));
        res.on('end', () => {
          process.stdout.write(JSON.stringify({
            status: res.statusCode,
            body: Buffer.concat(resChunks).toString('utf8')
          }));
        });
      });
      req.on('error', err => {
        process.stdout.write(JSON.stringify({ status: 500, body: JSON.stringify({ ok: false, description: err.message }) }));
      });
      if (input.bodyB64) req.write(Buffer.from(input.bodyB64, 'base64'));
      req.end();
    });
  `;

  try {
    const out = execFileSync(process.execPath, ['-e', helperScript], {
      input: JSON.stringify({
        url: url,
        method: method,
        headers: headers,
        bodyB64: bodyBuffer.toString('base64')
      }),
      timeout: 15000,
      maxBuffer: 10 * 1024 * 1024
    }).toString('utf8');
    const parsed = JSON.parse(out);
    return {
      getResponseCode: () => parsed.status,
      getContentText: () => parsed.body
    };
  } catch (err) {
    return {
      getResponseCode: () => 500,
      getContentText: () => JSON.stringify({ ok: false, description: err.message })
    };
  }
}

function createGasContext() {
  const sandbox = {
    console: console,
    Math: Math,
    Date: Date,
    Logger: { log: (m) => console.log('[GAS]', m) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => getSpreadsheetWrapper(),
      create: () => getSpreadsheetWrapper(),
      openById: () => getSpreadsheetWrapper()
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (Object.prototype.hasOwnProperty.call(db.scriptProps, k) ? db.scriptProps[k] : null),
        setProperty: (k, v) => { db.scriptProps[k] = String(v); saveDb(); }
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        releaseLock: () => {}
      })
    },
    DriveApp: {
      Access: { PRIVATE: 'PRIVATE' },
      Permission: { NONE: 'NONE' },
      getFolderById: (id) => getFolderWrapper(id),
      getFoldersByName: (name) => {
        const matches = Object.keys(db.driveFolders)
          .filter(id => !db.driveFolders[id].parentId && db.driveFolders[id].name === name)
          .map(getFolderWrapper);
        let i = 0;
        return { hasNext: () => i < matches.length, next: () => matches[i++] };
      },
      createFolder: (name) => {
        const id = 'FLD_' + crypto.randomUUID().slice(0, 8);
        db.driveFolders[id] = { name: name, parentId: null, access: 'PRIVATE' };
        saveDb();
        return getFolderWrapper(id);
      },
      getFileById: (fid) => {
        const meta = db.driveFiles[fid];
        if (!meta) throw new Error('Rasm topilmadi: ' + fid);
        const filePath = path.join(PHOTOS_DIR, meta.filename);
        if (!fs.existsSync(filePath)) throw new Error('Rasm fayli mavjud emas.');
        return {
          getId: () => fid,
          setSharing: (acc) => { meta.access = acc; saveDb(); },
          getBlob: () => makeBlob(fs.readFileSync(filePath), meta.contentType, meta.filename)
        };
      }
    },
    UrlFetchApp: {
      fetch: syncHttpsFetch
    },
    ContentService: {
      MimeType: { JSON: 'JSON' },
      createTextOutput: (txt) => ({ _text: txt, setMimeType: function () { return this; }, getContent: () => txt })
    },
    HtmlService: {
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
      createTemplateFromFile: (name) => ({
        evaluate: () => ({
          setTitle: function () { return this; },
          addMetaTag: function () { return this; },
          setXFrameOptionsMode: function () { return this; },
          getContent: () => fs.readFileSync(path.join(GAS_DIR, name + '.html'), 'utf8')
        })
      })
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      getUuid: () => crypto.randomUUID(),
      newBlob: (data, ct, name) => {
        if (Array.isArray(data)) {
          return makeBlob(Buffer.from(data.map(b => (b < 0 ? b + 256 : b))), ct, name);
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
      base64Encode: (bytes) => Buffer.from(bytes.map(b => (b < 0 ? b + 256 : b))).toString('base64'),
      base64EncodeWebSafe: (bytes) => Buffer.from(bytes.map(b => (b < 0 ? b + 256 : b))).toString('base64url'),
      base64Decode: (b64) => Array.from(Buffer.from(b64, 'base64')).map(b => (b > 127 ? b - 256 : b)),
      base64DecodeWebSafe: (b64) => Array.from(Buffer.from(b64, 'base64url')).map(b => (b > 127 ? b - 256 : b)),
      formatDate: (dateObj, tz, fmt) => {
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
  const gsFiles = fs.readdirSync(GAS_DIR).filter(f => f.endsWith('.gs')).sort();
  gsFiles.forEach(file => {
    vm.runInContext(fs.readFileSync(path.join(GAS_DIR, file), 'utf8'), sandbox, { filename: file });
  });
  return sandbox;
}

const gasVm = createGasContext();
const setupRes = gasVm.SETUP_SYSTEM();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml'
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'POST' && urlPath === '/api') {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      let bodyObj = {};
      try {
        bodyObj = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: 'Noto\'g\'ri JSON' }));
        return;
      }
      const result = gasVm.handleApiRequest(bodyObj);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      res.end(JSON.stringify(result));
    });
    return;
  }

  // Statik fayllar (frontend/)
  let relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const safePath = path.normalize(path.join(FRONTEND_DIR, relPath));
  if (!safePath.startsWith(FRONTEND_DIR) || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
    return;
  }

  const ext = path.extname(safePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store'
  });
  fs.createReadStream(safePath).pipe(res);
});

const PORTS = process.env.PORT ? [Number(process.env.PORT)] : [8080, 8081, 8787];
function tryListen(idx) {
  if (idx >= PORTS.length) {
    console.error('❌ Bo\'sh port topilmadi.');
    process.exit(1);
  }
  const port = PORTS[idx];
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      tryListen(idx + 1);
    } else {
      console.error(err);
      process.exit(1);
    }
  });
  server.listen(port, '127.0.0.1', () => {
    console.log('====================================================');
    console.log('🏥 IBA PRACTICE CONTROL — Localhost server ishga tushdi!');
    console.log('🌐 Manzil:   http://localhost:' + port);
    console.log('🔐 Admin:    login = admin | parol = IBA_Admin_2026!');
    console.log('💾 Baza:     ' + DB_FILE);
    console.log('====================================================');
    if (setupRes && setupRes.ok) {
      console.log('✅ Tizim jadvallari tayyor.');
    }
  });
}

tryListen(0);
