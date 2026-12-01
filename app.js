(() => {
  const STORAGE_KEY = 'subtitle-post-submissions-v1';
  const AUTH_KEY = 'subtitle-post-reviewer-v1';
  const AUTH_SESSION_KEY = 'subtitle-post-reviewer-session-v1';
  const modeToggle = document.querySelector('#mode-toggle');
  const heroSection = document.querySelector('.hero');
  const reviewSection = document.querySelector('#review');
  const list = document.querySelector('#submission-list');
  const empty = document.querySelector('#empty-state');
  const toast = document.querySelector('#toast');
  let activeFilter = 'all';
  let toastTimer;
  let authenticated = false;
  let authenticatedReviewer = null;
  let pendingRegisteredReviewer = null;

  function readSubmissions() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); }
    catch { return []; }
  }
  function saveSubmissions(items) { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); }
  function normalizeReviewer(value) { return String(value || '').trim().toLocaleLowerCase('ja-JP'); }
  function readReviewerAccounts() {
    try {
      const saved = JSON.parse(localStorage.getItem(AUTH_KEY) || '[]');
      if (Array.isArray(saved)) return saved;
      if (saved && saved.email && saved.salt && saved.passwordHash) {
        const migrated = [{ ...saved, handle: saved.handle || saved.email }];
        localStorage.setItem(AUTH_KEY, JSON.stringify(migrated));
        return migrated;
      }
    } catch { /* Treat damaged local data as an empty account list. */ }
    return [];
  }
  function saveReviewerAccounts(accounts) { localStorage.setItem(AUTH_KEY, JSON.stringify(accounts)); }
  function base64(bytes) { return btoa(String.fromCharCode(...new Uint8Array(bytes))); }
  async function hashPassword(password, salt) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, key, 256);
    return base64(bits);
  }
  function setAuthView(view = 'login') {
    authenticated = false;
    authenticatedReviewer = null;
    pendingRegisteredReviewer = null;
    document.querySelector('#review-dashboard').hidden = true;
    document.querySelector('#review-auth').hidden = false;
    document.querySelector('#auth-intro').hidden = false;
    const registering = view === 'register';
    document.querySelector('#auth-title').textContent = registering ? '確認者アカウント新規登録' : '確認者ログイン';
    document.querySelector('#auth-intro').textContent = registering
      ? '登録したハンドルネームを、投稿者へ確認者名として伝えてください。'
      : '提出物を確認するには、確認者アカウントでログインしてください。';
    document.querySelector('#auth-form').hidden = registering;
    document.querySelector('#auth-register-form').hidden = !registering;
    document.querySelector('#show-register').parentElement.hidden = registering;
    document.querySelector('#register-login-switch').hidden = !registering;
    document.querySelector('#register-success').hidden = true;
  }
  function showReviewerInbox(account) {
    authenticated = true;
    authenticatedReviewer = account;
    localStorage.setItem(AUTH_SESSION_KEY, account.email);
    document.querySelector('#review-auth').hidden = true;
    document.querySelector('#review-dashboard').hidden = false;
    document.querySelector('#signed-in-label').textContent = `確認者：${account.handle}（${account.email}）`;
    document.querySelector('#reviewer-handle-heading').textContent = `（${account.handle}）`;
    render();
  }
  function restoreReviewerSession() {
    const email = localStorage.getItem(AUTH_SESSION_KEY);
    if (!email) return false;
    const account = readReviewerAccounts().find(saved => saved.email === email);
    if (!account) {
      localStorage.removeItem(AUTH_SESSION_KEY);
      return false;
    }
    showReviewerInbox(account);
    return true;
  }
  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3000);
  }
  function formatDate(iso) {
    return new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  }
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }
  function render() {
    const items = authenticated && authenticatedReviewer
      ? readSubmissions().filter(item => normalizeReviewer(item.reviewer) === normalizeReviewer(authenticatedReviewer.handle))
      : [];
    items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const checkedCount = items.filter(item => item.checked).length;
    document.querySelector('#inbox-count').textContent = `${items.length} 件`;
    document.querySelector('#count-all').textContent = items.length;
    document.querySelector('#count-new').textContent = items.length - checkedCount;
    document.querySelector('#count-checked').textContent = checkedCount;
    const visible = items.filter(item => activeFilter === 'all' || (activeFilter === 'checked' ? item.checked : !item.checked));
    list.innerHTML = visible.map(item => `
      <article class="submission-card" data-id="${escapeHtml(item.id)}">
        <div>
          <div class="card-top"><span class="card-title">${escapeHtml(item.work)}</span><span class="status-badge ${item.checked ? 'checked' : ''}">${item.checked ? '確認済み' : '未確認'}</span></div>
          <div class="card-meta"><span>確認者 <b>${escapeHtml(item.reviewer || '未指定')}</b></span><span>提出者 <b>${escapeHtml(item.name)}</b></span><span>言語 <b>${escapeHtml(item.language)}</b></span><span>提出日時 <b>${escapeHtml(formatDate(item.createdAt))}</b></span>${item.contact ? `<span>連絡先 <b>${escapeHtml(item.contact)}</b></span>` : ''}</div>
          ${item.note ? `<p class="card-note">${escapeHtml(item.note)}</p>` : ''}
        </div>
        <details class="subtitle-preview"><summary>字幕テキストを表示</summary><pre>${escapeHtml(item.subtitle || '（字幕テキストなし）')}</pre></details>
        <div class="card-actions"><button class="small-action" data-action="toggle" data-id="${escapeHtml(item.id)}">${item.checked ? '未確認に戻す' : '確認済みにする'}</button><button class="small-action danger" data-action="delete" data-id="${escapeHtml(item.id)}">削除</button></div>
      </article>`).join('');
    empty.hidden = visible.length > 0;
  }
  function setMode(review) {
    heroSection.hidden = review;
    reviewSection.hidden = !review;
    document.querySelector('#mode-label').textContent = review ? 'トップへ戻る' : '字幕を確認する';
    modeToggle.setAttribute('aria-label', review ? 'トップへ戻る' : '字幕を確認する');
    if (review && !(authenticated && authenticatedReviewer) && !restoreReviewerSession()) setAuthView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  modeToggle.addEventListener('click', () => setMode(reviewSection.hidden));
  document.querySelector('#hero-review-toggle').addEventListener('click', () => setMode(true));
  document.querySelector('#brand-home').addEventListener('click', event => {
    event.preventDefault();
    setMode(false);
    heroSection.hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  document.querySelector('.footer-brand').addEventListener('click', event => {
    event.preventDefault();
    setMode(false);
    heroSection.hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  if (window.location.hash === '#review') setMode(true);
  document.querySelector('#show-register').addEventListener('click', () => setAuthView('register'));
  document.querySelector('#show-login').addEventListener('click', () => setAuthView('login'));
  document.querySelector('#continue-review').addEventListener('click', () => {
    if (!pendingRegisteredReviewer) return setAuthView('login');
    const account = pendingRegisteredReviewer;
    pendingRegisteredReviewer = null;
    showReviewerInbox(account);
  });
  document.querySelector('#auth-form').addEventListener('submit', async event => {
    event.preventDefault();
    const loginForm = event.currentTarget;
    const email = document.querySelector('#auth-email').value.trim().toLowerCase();
    const password = document.querySelector('#auth-password').value;
    const button = event.currentTarget.querySelector('.submit-button');
    if (!crypto.subtle) return showToast('このブラウザーでは安全な認証機能を利用できません。');
    button.disabled = true;
    document.querySelector('#auth-submit-label').textContent = '確認しています…';
    try {
      if (!password) throw new Error('メールアドレスまたはパスワードが違います。');
      const account = readReviewerAccounts().find(saved => saved.email === email);
      if (!account) throw new Error('メールアドレスまたはパスワードが違います。');
      const expected = Uint8Array.from(atob(account.passwordHash), char => char.charCodeAt(0));
      const salt = Uint8Array.from(atob(account.salt), char => char.charCodeAt(0));
      const actual = Uint8Array.from(atob(await hashPassword(password, salt)), char => char.charCodeAt(0));
      let difference = expected.length ^ actual.length;
      for (let i = 0; i < Math.max(expected.length, actual.length); i++) difference |= (expected[i] || 0) ^ (actual[i] || 0);
      if (difference !== 0) throw new Error('メールアドレスまたはパスワードが違います。');
      loginForm.reset();
      showReviewerInbox(account);
    } catch (error) {
      showToast(error.message || '認証に失敗しました。');
    } finally {
      button.disabled = false;
      document.querySelector('#auth-submit-label').textContent = 'ログイン';
    }
  });
  document.querySelector('#auth-register-form').addEventListener('submit', async event => {
    event.preventDefault();
    const registerForm = event.currentTarget;
    if (!registerForm.reportValidity()) return;
    if (!crypto.subtle) return showToast('このブラウザーでは安全な認証機能を利用できません。');
    const handle = document.querySelector('#auth-handle').value.trim();
    const email = document.querySelector('#auth-register-email').value.trim().toLowerCase();
    const password = document.querySelector('#auth-register-password').value;
    const confirmPassword = document.querySelector('#auth-register-confirm').value;
    if (!handle) return showToast('ハンドルネームを入力してください。');
    if (password.length < 12) return showToast('パスワードは12文字以上で設定してください。');
    if (password !== confirmPassword) return showToast('確認用パスワードが一致しません。');
    const button = event.currentTarget.querySelector('.submit-button');
    button.disabled = true;
    button.querySelector('span:first-child').textContent = '登録しています…';
    try {
      const accounts = readReviewerAccounts();
      if (accounts.some(account => account.email === email)) throw new Error('このメールアドレスは登録済みです。');
      if (accounts.some(account => normalizeReviewer(account.handle) === normalizeReviewer(handle))) throw new Error('このハンドルネームは登録済みです。');
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const account = { handle, email, salt: base64(salt), passwordHash: await hashPassword(password, salt) };
      accounts.push(account);
      saveReviewerAccounts(accounts);
      registerForm.reset();
      pendingRegisteredReviewer = account;
      document.querySelector('#auth-form').hidden = true;
      document.querySelector('#auth-register-form').hidden = true;
      document.querySelector('#show-register').parentElement.hidden = true;
      document.querySelector('#register-login-switch').hidden = true;
      document.querySelector('#auth-title').textContent = '登録完了';
      document.querySelector('#auth-intro').hidden = true;
      document.querySelector('#register-success').hidden = false;
      document.querySelector('#registered-handle').textContent = handle;
    } catch (error) {
      showToast(error.message || '登録に失敗しました。');
    } finally {
      button.disabled = false;
      button.querySelector('span:first-child').textContent = 'アカウントを作成';
    }
  });
  document.querySelector('#logout-button').addEventListener('click', () => {
    localStorage.removeItem(AUTH_SESSION_KEY);
    setAuthView();
    showToast('ログアウトしました。');
  });
  document.querySelectorAll('.filter-tab').forEach(button => button.addEventListener('click', () => {
    activeFilter = button.dataset.filter;
    document.querySelectorAll('.filter-tab').forEach(tab => tab.classList.toggle('active', tab === button));
    render();
  }));
  list.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const items = readSubmissions();
    const index = items.findIndex(item => item.id === button.dataset.id);
    if (index < 0) return;
    if (!authenticated || !authenticatedReviewer || normalizeReviewer(items[index].reviewer) !== normalizeReviewer(authenticatedReviewer.handle)) return;
    if (button.dataset.action === 'toggle') items[index].checked = !items[index].checked;
    if (button.dataset.action === 'delete') {
      if (!window.confirm('この提出物を削除しますか？')) return;
      items.splice(index, 1);
    }
    saveSubmissions(items); render();
  });
})();
