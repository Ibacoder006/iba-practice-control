/**
 * IBA PRACTICE CONTROL — Frontend Konfiguratsiya va Yordamchilar
 */

window.IBA_CONFIG = {
  APP_NAME: 'IBA PRACTICE CONTROL',
  SLOGAN: 'Talabalar amaliyoti — Face ID, GPS va avtomatik nazorat.',
  INSTITUTION: 'Xalqaro Innovatsion Tibbiyot Texnikumi',
  // Agar tashqi HTTPS hosting (GitHub Pages / Vercel / Cloudflare Pages) da ishlatsangiz,
  // shu yerga Google Apps Script Web App (/exec) havolasini yozing:
  GAS_WEBAPP_URL: '',
  FACE_MODEL_URLS: [
    '/models',
    'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1/model',
    'https://unpkg.com/@vladmandic/face-api@1/model'
  ]
};

window.IBA_UTILS = {
  esc: function (str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  toast: function (message, type) {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    el.textContent = message;
    container.appendChild(el);
    setTimeout(function () {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 260);
    }, 4200);
  },

  isGasEmbedded: function () {
    return typeof google !== 'undefined' && google.script && google.script.run;
  },

  getApiEndpoint: function () {
    const urlParams = new URLSearchParams(window.location.search);
    const fromParam = urlParams.get('api');
    if (fromParam) {
      try { sessionStorage.setItem('iba_gas_url', fromParam); } catch (e) {}
      return fromParam.trim();
    }
    try {
      const fromSess = sessionStorage.getItem('iba_gas_url');
      if (fromSess) return fromSess.trim();
    } catch (e) {}
    const configured = String(window.IBA_CONFIG.GAS_WEBAPP_URL || '').trim();
    if (configured) return configured;
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return window.location.origin + '/api';
    }
    // Vercel yoki boshqa HTTPS hosting: same-origin Serverless Proxy (/api/proxy)
    return window.location.origin + '/api/proxy';
  },

  setApiEndpoint: function (url) {
    const clean = String(url || '').trim();
    window.IBA_CONFIG.GAS_WEBAPP_URL = clean;
    try {
      if (clean) sessionStorage.setItem('iba_gas_url', clean);
      else sessionStorage.removeItem('iba_gas_url');
    } catch (e) {}
  },

  todayIsoDate: function () {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }
};
