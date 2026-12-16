/**
 * IBA PRACTICE CONTROL — Server API aloqa moduli
 * Barcha ma'lumotlar Google Sheets + Apps Script serveridan olinadi (localStorage ishlatilmaydi).
 */

window.IBA_API = (function () {
  let authToken = '';
  const photoCache = new Map();

  try {
    authToken = sessionStorage.getItem('iba_session_token') || '';
  } catch (e) {}

  function setToken(token) {
    authToken = token || '';
    try {
      if (authToken) sessionStorage.setItem('iba_session_token', authToken);
      else sessionStorage.removeItem('iba_session_token');
    } catch (e) {}
  }

  function getToken() {
    return authToken;
  }

  function clearSession() {
    setToken('');
    photoCache.clear();
  }

  function callServer(action, payload) {
    const reqObj = {
      action: action,
      token: authToken,
      payload: payload || {}
    };

    // 1. Agar Apps Script HtmlService ichida ishlayotgan bo'lsa
    if (window.IBA_UTILS.isGasEmbedded()) {
      return new Promise(function (resolve, reject) {
        google.script.run
          .withSuccessHandler(function (res) {
            if (!res || res.ok !== true) {
              reject(new Error((res && res.error) || 'Server xatosi yuz berdi.'));
              return;
            }
            resolve(res.data);
          })
          .withFailureHandler(function (err) {
            reject(new Error((err && err.message) || String(err)));
          })
          .handleApiRequest(reqObj);
      });
    }

    // 2. Agar alohida HTTPS frontend sifatida Apps Script Web App (/exec) ga ulansa
    const endpoint = window.IBA_UTILS.getApiEndpoint();
    if (!endpoint) {
      return Promise.reject(new Error('API_URL_MISSING: Google Apps Script Web App havolasini kiriting.'));
    }

    return fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(reqObj)
    })
      .then(function (resp) {
        return resp.text().then(function (txt) {
          let parsed = null;
          try { parsed = JSON.parse(txt); } catch (e) {}
          if (!resp.ok) {
            throw new Error((parsed && parsed.error) || ('HTTP xatosi: ' + resp.status));
          }
          if (!parsed) {
            throw new Error('Serverdan noto‘g‘ri javob keldi.');
          }
          return parsed;
        });
      })
      .then(function (res) {
        if (!res || res.ok !== true) {
          throw new Error((res && res.error) || 'Server xatosi yuz berdi.');
        }
        return res.data;
      });
  }

  function fetchSecurePhoto(fileId) {
    if (!fileId) return Promise.resolve('');
    if (photoCache.has(fileId)) {
      return Promise.resolve(photoCache.get(fileId));
    }
    return callServer('getPhoto', { fileId: fileId }).then(function (res) {
      const dataUrl = res && res.dataUrl ? res.dataUrl : '';
      if (dataUrl) photoCache.set(fileId, dataUrl);
      return dataUrl;
    });
  }

  return {
    setToken: setToken,
    getToken: getToken,
    clearSession: clearSession,
    call: callServer,
    fetchSecurePhoto: fetchSecurePhoto
  };
})();
