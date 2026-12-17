/**
 * frontend/ fayllarini Google Apps Script uchun yagona apps-script/Index.html ga yig'ish skripti
 */
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const frontendDir = path.join(rootDir, 'frontend');
const outPath = path.join(rootDir, 'apps-script', 'Index.html');

let html = fs.readFileSync(path.join(frontendDir, 'index.html'), 'utf8');

// Apps Script HtmlService da <base href="/"> ni olib tashlash
html = html.replace(/\s*<base href="\/">\s*/i, '\n');

// Apps Script HtmlService uchun vendor/face-api.js ni CDN ga almashtirish
html = html.replace(
  /<script\s+src="vendor\/face-api\.js"(?:\s+defer)?><\/script>/i,
  '<script src="https://unpkg.com/@vladmandic/face-api@1/dist/face-api.js"></script>'
);

// CSS ni inline qilish
const cssContent = fs.readFileSync(path.join(frontendDir, 'css', 'styles.css'), 'utf8');
html = html.replace(
  '<link rel="stylesheet" href="css/styles.css">',
  '<style>\n' + cssContent + '\n</style>'
);

// JS fayllarni tartib bilan inline qilish
const jsFiles = [
  'js/config.js',
  'js/api.js',
  'js/face-id.js',
  'js/gps-map.js',
  'js/excel.js',
  'js/student-ui.js',
  'js/admin-ui.js',
  'js/app.js'
];

jsFiles.forEach(function (relPath) {
  const fullPath = path.join(frontendDir, relPath);
  const jsCode = fs.readFileSync(fullPath, 'utf8').replace(/<\/script>/gi, '<\\/script>');
  const re = new RegExp('<script\\s+src="' + relPath.replace(/\./g, '\\.') + '"(?:\\s+defer)?><\\/script>', 'i');
  if (!re.test(html)) {
    throw new Error('Tag topilmadi: ' + relPath);
  }
  html = html.replace(re, '<script>\n' + jsCode + '\n</script>');
});

fs.writeFileSync(outPath, html, 'utf8');
console.log('✅ apps-script/Index.html muvaffaqiyatli yaratildi (' + Math.round(html.length / 1024) + ' KB)');
