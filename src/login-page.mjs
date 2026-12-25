export function renderLoginPage({ dual = false, hasViewer = false, hasError = false } = {}) {
  const initialError = hasError
    ? hasError === 'locked'
      ? '登录失败次数过多，请稍后再试'
      : '账号或密码不正确，请重新输入'
    : ''
  const roleSwitch = dual
    ? `<div class="roles" role="tablist" aria-label="登录身份">
        <button type="button" class="roleBtn active" data-role="family" role="tab" aria-selected="true">族人查阅</button>
        <button type="button" class="roleBtn" data-role="admin" role="tab" aria-selected="false">管理修谱</button>
        ${hasViewer ? '<button type="button" class="roleBtn" data-role="custom" role="tab" aria-selected="false">其他账号</button>' : ''}
      </div>`
    : ''
  const userField = dual
    ? `<label class="field" id="userField" hidden>
        <span>登录账号</span>
        <input id="username" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" value="family" placeholder="请输入分配的账号" />
      </label>`
    : '<input id="username" name="username" type="hidden" value="family" />'
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='12' fill='%23a83c32'/%3E%3Ctext x='50%25' y='54%25' dominant-baseline='middle' text-anchor='middle' fill='%23fffaf0' font-size='36' font-family='serif'%3E%E8%B0%B1%3C/text%3E%3C/svg%3E" />
  <title>在线族谱 · 访问验证</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f6f2e8;
      --paper: #fffdf7;
      --ink: #1f2b26;
      --muted: #666c63;
      --line: #ded5c2;
      --accent: #1e4b40;
      --accent-hover: #173a32;
      --seal: #a83c32;
      --danger: #9f2d24;
      --danger-bg: #fdf1ef;
      --shadow: 0 18px 46px rgba(31, 43, 38, 0.12);
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #111b1b;
        --paper: #192625;
        --ink: #efe7d6;
        --muted: #a6afa7;
        --line: #324441;
        --accent: #d8b57c;
        --accent-hover: #e5c690;
        --seal: #c14e41;
        --danger: #f0a199;
        --danger-bg: #3a1f1d;
        --shadow: 0 22px 54px rgba(0, 0, 0, 0.45);
      }
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      min-height: 100%;
      background:
        radial-gradient(ellipse at top right, rgba(30, 75, 64, 0.09), transparent 52%),
        radial-gradient(ellipse at bottom left, rgba(168, 60, 50, 0.07), transparent 48%),
        var(--bg);
      color: var(--ink);
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    body {
      min-height: 100dvh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: max(20px, env(safe-area-inset-top)) max(18px, env(safe-area-inset-right)) max(24px, env(safe-area-inset-bottom)) max(18px, env(safe-area-inset-left));
    }
    .card {
      width: 100%;
      max-width: 400px;
      background: var(--paper);
      border: 1px solid var(--line);
      border-radius: 16px;
      padding: 34px 26px 28px;
      box-shadow: var(--shadow);
      position: relative;
      overflow: hidden;
    }
    .card::before {
      content: '';
      position: absolute;
      inset: 8px;
      border: 1px solid color-mix(in srgb, var(--line) 65%, transparent);
      border-radius: 10px;
      pointer-events: none;
    }
    .brand {
      text-align: center;
      margin-bottom: 24px;
      position: relative;
    }
    .seal {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 50px;
      height: 50px;
      border-radius: 10px;
      background: var(--seal);
      color: #fffaf0;
      font-family: "Songti SC", "STSong", "Noto Serif SC", Georgia, serif;
      font-size: 28px;
      font-weight: 700;
      letter-spacing: 0;
      box-shadow: 0 6px 16px rgba(168, 60, 50, 0.28);
      margin-bottom: 14px;
    }
    h1 {
      margin: 0;
      font-family: "Songti SC", "STSong", "Noto Serif SC", Georgia, serif;
      font-size: 26px;
      font-weight: 700;
      letter-spacing: 0.14em;
    }
    .subtitle {
      margin: 8px 0 0;
      font-size: 13px;
      color: var(--muted);
      letter-spacing: 0.04em;
    }
    form {
      display: grid;
      gap: 16px;
      position: relative;
    }
    .roles {
      display: flex;
      gap: 6px;
      padding: 4px;
      border-radius: 10px;
      background: color-mix(in srgb, var(--bg) 80%, var(--paper));
      border: 1px solid var(--line);
    }
    .roleBtn {
      flex: 1;
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 14px;
      font-weight: 500;
      padding: 9px 6px;
      border-radius: 7px;
      cursor: pointer;
      transition: background 0.16s, color 0.16s;
      white-space: nowrap;
    }
    .roleBtn.active {
      background: var(--paper);
      color: var(--ink);
      font-weight: 600;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
    }
    .field {
      display: grid;
      gap: 7px;
      font-size: 13px;
      color: var(--muted);
    }
    .field[hidden] { display: none; }
    .pwdWrap {
      position: relative;
      display: flex;
      align-items: center;
    }
    input[type="text"],
    input[type="password"] {
      width: 100%;
      font-size: 16px;
      line-height: 1.4;
      padding: 12px 14px;
      border: 1px solid var(--line);
      border-radius: 10px;
      background: var(--bg);
      color: var(--ink);
      outline: none;
      transition: border-color 0.15s, box-shadow 0.15s;
    }
    .pwdWrap input { padding-right: 60px; }
    input:focus {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent);
    }
    .togglePwd {
      position: absolute;
      right: 8px;
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 13px;
      padding: 8px 10px;
      cursor: pointer;
      border-radius: 6px;
    }
    .togglePwd:active { opacity: 0.7; }
    .error {
      margin: 0;
      padding: 10px 12px;
      border-radius: 9px;
      background: var(--danger-bg);
      color: var(--danger);
      font-size: 13px;
      line-height: 1.45;
      border: 1px solid color-mix(in srgb, var(--danger) 28%, transparent);
    }
    .error[hidden] { display: none; }
    .submit {
      width: 100%;
      border: none;
      border-radius: 10px;
      background: var(--accent);
      color: #fffdf7;
      font-size: 16px;
      font-weight: 600;
      letter-spacing: 0.12em;
      padding: 13px 16px;
      cursor: pointer;
      transition: background 0.15s, opacity 0.15s;
      margin-top: 2px;
    }
    @media (prefers-color-scheme: dark) {
      .submit { color: #162221; }
    }
    .submit:hover:not(:disabled) { background: var(--accent-hover); }
    .submit:disabled { opacity: 0.6; cursor: default; }
    .tip {
      margin: 18px 0 0;
      text-align: center;
      font-size: 12px;
      color: var(--muted);
      line-height: 1.5;
      position: relative;
    }
  </style>
</head>
<body>
  <main class="card">
    <div class="brand">
      <div class="seal" aria-hidden="true">谱</div>
      <h1>在线族谱</h1>
      <p class="subtitle">家族私有档案 · 请输入口令进入查阅</p>
    </div>
    <form id="loginForm" method="post" action="/api/login" novalidate>
      ${roleSwitch}
      ${userField}
      <label class="field">
        <span>访问密码</span>
        <div class="pwdWrap">
          <input id="password" name="password" type="password" autocomplete="current-password" required placeholder="请输入访问密码" autofocus />
          <button type="button" id="togglePwd" class="togglePwd" aria-label="显示或隐藏密码">显示</button>
        </div>
      </label>
      <p id="errorBox" class="error" role="alert" ${initialError ? '' : 'hidden'}>${initialError}</p>
      <button type="submit" id="submitBtn" class="submit">进入族谱</button>
    </form>
    <p class="tip">验证通过后本设备将保持登录状态 30 天，可在页面右上角随时退出切换。</p>
  </main>
  <script src="/login.js" defer></script>
</body>
</html>`
}

export function renderLoginScript() {
  return `(() => {
  const form = document.getElementById('loginForm');
  const userInput = document.getElementById('username');
  const userField = document.getElementById('userField');
  const pwdInput = document.getElementById('password');
  const toggleBtn = document.getElementById('togglePwd');
  const errorBox = document.getElementById('errorBox');
  const submitBtn = document.getElementById('submitBtn');
  const roleBtns = Array.from(document.querySelectorAll('.roleBtn'));
  let lockTimer = null;

  const showError = (msg) => {
    errorBox.textContent = msg;
    errorBox.hidden = !msg;
  };

  const startCooldown = (seconds, baseMsg) => {
    if (lockTimer) clearInterval(lockTimer);
    let left = Math.max(1, Math.ceil(Number(seconds) || 60));
    submitBtn.disabled = true;
    const render = () => {
      showError(baseMsg + '（请等待 ' + left + ' 秒后重试）');
      if (left <= 0) {
        clearInterval(lockTimer);
        lockTimer = null;
        submitBtn.disabled = false;
        showError('');
      }
      left--;
    };
    render();
    lockTimer = setInterval(render, 1000);
  };

  roleBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      roleBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      const role = btn.getAttribute('data-role');
      if (role === 'custom') {
        if (userField) userField.hidden = false;
        userInput.value = '';
        userInput.focus();
      } else {
        if (userField) userField.hidden = true;
        userInput.value = role;
        pwdInput.focus();
      }
      showError('');
    });
  });

  if (toggleBtn && pwdInput) {
    toggleBtn.addEventListener('click', () => {
      const shown = pwdInput.type === 'text';
      pwdInput.type = shown ? 'password' : 'text';
      toggleBtn.textContent = shown ? '显示' : '隐藏';
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submitBtn.disabled) return;
    const username = (userInput ? userInput.value : 'family').trim();
    const password = pwdInput.value;
    if (userField && !userField.hidden && !username) {
      showError('请输入登录账号');
      userInput.focus();
      return;
    }
    if (!password) {
      showError('请输入访问密码');
      pwdInput.focus();
      return;
    }
    showError('');
    submitBtn.disabled = true;
    submitBtn.textContent = '验证中…';
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      let data = null;
      try { data = await res.json(); } catch {}
      if (res.ok) {
        location.replace('/');
        return;
      }
      if (res.status === 429) {
        const retry = res.headers.get('Retry-After');
        startCooldown(retry, typeof data === 'string' ? data : '登录失败次数过多，请稍后再试');
      } else {
        showError(typeof data === 'string' ? data : '账号或密码不正确');
        pwdInput.select();
      }
    } catch {
      showError('网络连接异常，请稍后重试');
    } finally {
      if (!lockTimer) submitBtn.disabled = false;
      submitBtn.textContent = '进入族谱';
    }
  });
})();
`
}
