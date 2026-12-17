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
            <div id="loginHelpNotice" class="hidden" style="margin-top:14px;padding:12px 14px;border-radius:10px;background:var(--ketdi-soft);border:1px solid var(--ketdi-border);font-size:13px;color:var(--ketdi-dark);text-align:center;">
              <div id="loginErrText" style="font-weight:700;margin-bottom:4px;"></div>
              <a href="https://t.me/xitt_admin" target="_blank" rel="noopener noreferrer" style="color:var(--navy-900);font-weight:800;text-decoration:underline;">
                📩 Admin bilan bog‘laning (@xitt_admin)
              </a>
            </div>
            <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);text-align:center;font-size:13px;color:var(--text-muted);">
              Login yoki parolni unutdingizmi?<br>
              <a href="https://t.me/xitt_admin" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:4px;color:var(--blue-accent);font-weight:700;text-decoration:none;">
                ✈️ Admin bilan bog‘laning (@xitt_admin)
              </a>
            </div>
          </div>
        </div>
      </div>
    `;

    const form = document.getElementById('loginForm');
    form.onsubmit = async function (e) {
      e.preventDefault();
      const login = document.getElementById('loginInput').value.trim();
      const password = document.getElementById('passwordInput').value;
      const btn = document.getElementById('btnLoginSubmit');
      const helpNotice = document.getElementById('loginHelpNotice');
      const errText = document.getElementById('loginErrText');
      if (helpNotice) helpNotice.classList.add('hidden');
      btn.disabled = true;
      btn.textContent = 'Tekshirilmoqda...';

      try {
        const res = await window.IBA_API.call('login', { login: login, password: password });
        window.IBA_API.setToken(res.token);
        toast('Xush kelibsiz, ' + res.user.fio + '!', 'success');
        renderAppShell(res.user, res.initialDashboard);
      } catch (err) {
        toast(err.message, 'error');
        if (helpNotice && errText) {
          errText.textContent = err.message;
          helpNotice.classList.remove('hidden');
        }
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
