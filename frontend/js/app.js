/**
 * IBA PRACTICE CONTROL — Asosiy ilova nazoratchisi (Bootstrap & Login)
 */

window.IBA_APP = (function () {
  const esc = window.IBA_UTILS.esc;
  const toast = window.IBA_UTILS.toast;

  async function init() {
    const token = window.IBA_API.getToken();
    if (token) {
      try {
        const profile = await window.IBA_API.call('getProfile');
        renderAppShell(profile.user, profile.initialDashboard);
        return;
      } catch (err) {
        window.IBA_API.clearSession();
      }
    }
    renderLoginView();
  }

  function renderLoginView() {
    const root = document.getElementById('appRoot');
    const embedded = window.IBA_UTILS.isGasEmbedded();
    const savedEndpoint = window.IBA_UTILS.getApiEndpoint();

    root.innerHTML = `
      <div class="login-shell">
        <div class="login-card">
          <div class="login-header">
            <div class="brand-shield">🏥</div>
            <h1>IBA PRACTICE CONTROL</h1>
            <p class="slogan">${esc(window.IBA_CONFIG.SLOGAN)}</p>
            <div class="inst-badge">${esc(window.IBA_CONFIG.INSTITUTION)}</div>
          </div>
          <div class="login-body">
            <form id="loginForm">
              <div class="form-group">
                <label for="loginInput">Login</label>
                <input type="text" class="input" id="loginInput" placeholder="Masalan: 10126_001 yoki admin" autocomplete="username" required>
              </div>
              <div class="form-group">
                <label for="passwordInput">Parol</label>
                <input type="password" class="input" id="passwordInput" placeholder="Parolingizni kiriting" autocomplete="current-password" required>
              </div>
              <button type="submit" class="btn btn-primary btn-lg" id="btnLoginSubmit" style="width:100%;">
                🔐 Tizimga kirish
              </button>
            </form>

            ${!embedded ? `
              <div class="api-config-box">
                <div id="proxyHealthBadge" style="font-size:12px;color:var(--text-muted);margin-bottom:8px;"></div>
                <details>
                  <summary style="cursor:pointer;font-size:12.5px;font-weight:700;color:var(--navy-800);">
                    ⚙️ Server ulanishi (Google Apps Script Web App URL)
                  </summary>
                  <div style="margin-top:10px;">
                    <input type="url" class="input" id="gasUrlInput"
                      placeholder="https://script.google.com/macros/s/.../exec"
                      value="${esc(savedEndpoint.endsWith('/api/proxy') || savedEndpoint.endsWith('/api') ? '' : savedEndpoint)}">
                    <div style="font-size:11.5px;color:var(--text-muted);margin-top:5px;">
                      Vercel Environment Variable (<code>GAS_WEBAPP_URL</code>) sozlangan bo‘lsa bo‘sh qoldiring.
                    </div>
                  </div>
                </details>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `;

    if (!embedded && savedEndpoint.endsWith('/api/proxy')) {
      fetch(savedEndpoint + '?health=1')
        .then(function (r) { return r.json(); })
        .then(function (h) {
          const badge = document.getElementById('proxyHealthBadge');
          if (!badge) return;
          if (h && h.gasConfigured) {
            badge.innerHTML = '<span class="badge badge-keldi">✅ Server (Vercel Proxy → Apps Script) ulangan</span>';
          } else {
            badge.innerHTML = '<span class="badge badge-warn">⚠️ Vercel da GAS_WEBAPP_URL hali sozlanmagan</span>';
          }
        })
        .catch(function () {});
    }

    const form = document.getElementById('loginForm');
    form.onsubmit = async function (e) {
      e.preventDefault();
      if (!embedded) {
        const urlEl = document.getElementById('gasUrlInput');
        if (urlEl && urlEl.value.trim()) {
          window.IBA_UTILS.setApiEndpoint(urlEl.value.trim());
        }
      }

      const login = document.getElementById('loginInput').value.trim();
      const password = document.getElementById('passwordInput').value;
      const btn = document.getElementById('btnLoginSubmit');
      btn.disabled = true;
      btn.textContent = 'Tekshirilmoqda...';

      try {
        const res = await window.IBA_API.call('login', { login: login, password: password });
        window.IBA_API.setToken(res.token);
        toast('Xush kelibsiz, ' + res.user.fio + '!', 'success');
        renderAppShell(res.user, res.initialDashboard);
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = '🔐 Tizimga kirish';
      }
    };
  }

  function renderAppShell(user, initialDashboard) {
    const root = document.getElementById('appRoot');
    const isAdmin = user.role === 'ADMIN';

    root.innerHTML = `
      <div class="app-shell">
        <header class="topbar">
          <div class="topbar-brand">
            <div class="topbar-logo">🏥</div>
            <div>
              <div class="topbar-title">IBA PRACTICE CONTROL</div>
              <div class="topbar-sub">${esc(window.IBA_CONFIG.INSTITUTION)}</div>
            </div>
          </div>
          <div class="topbar-right">
            <div class="user-chip">
              <span>${isAdmin ? '🛡' : '🎓'}</span>
              <span class="user-name-text">${esc(user.fio)}</span>
              <span style="opacity:0.75;font-size:11.5px;">(${esc(isAdmin ? 'ADMIN' : user.group)})</span>
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="btnLogout" style="background:rgba(255,255,255,0.12);color:#fff;border-color:rgba(255,255,255,0.25);">
              🚪 Chiqish
            </button>
          </div>
        </header>
        <main id="mainView"></main>
      </div>
    `;

    document.getElementById('btnLogout').onclick = function () {
      window.IBA_FACE.stopCamera();
      window.IBA_API.clearSession();
      renderLoginView();
    };

    if (isAdmin) {
      window.IBA_ADMIN_UI.loadAndRender();
    } else {
      window.IBA_STUDENT_UI.loadAndRender(initialDashboard);
    }
  }

  document.addEventListener('DOMContentLoaded', init);

  return {
    init: init,
    renderLoginView: renderLoginView
  };
})();
