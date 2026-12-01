(() => {
  const STORAGE_KEY = 'subtitle-post-submissions-v1';
  const AUTH_KEY = 'subtitle-post-reviewer-v1';
  const form = document.querySelector('#submission-form');
  const modeToggle = document.querySelector('#mode-toggle');
  const submitSection = document.querySelector('.submit-section');
  const reviewSection = document.querySelector('#review');
  const list = document.querySelector('#submission-list');
  const empty = document.querySelector('#empty-state');
  const toast = document.querySelector('#toast');
  let activeFilter = 'all';
  let toastTimer;
  let authSetupMode = false;
  let authenticated = false;

  function readSubmissions() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); }
    catch { return []; }
  }
  function saveSubmissions(items) { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); }
  function base64(bytes) { return btoa(String.fromCharCode(...new Uint8Array(bytes))); }
  async function hashPassword(password, salt) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, key, 256);
    return base64(bits);
  }
  function setAuthView() {
    authenticated = false;
    document.querySelector('#review-dashboard').hidden = true;
    document.querySelector('#review-auth').hidden = false;
    const account = localStorage.getItem(AUTH_KEY);
    authSetupMode = !account;
    document.querySelector('#auth-title').textContent = authSetupMode ? '確認者アカウントを設定' : '確認者ログイン';
    document.querySelector('#auth-intro').textContent = authSetupMode
      ? 'このブラウザーで確認画面を使うためのアカウントを作成します。'
      : '提出物を確認するには、確認者アカウントでログインしてください。';
    document.querySelector('#auth-submit-label').textContent = authSetupMode ? 'アカウントを設定' : 'ログイン';
    document.querySelector('#password-hint').hidden = !authSetupMode;
    document.querySelector('#password-confirm-field').hidden = !authSetupMode;
    document.querySelector('#auth-password').autocomplete = authSetupMode ? 'new-password' : 'current-password';
    document.querySelector('#auth-password-confirm').required = authSetupMode;
  }
  function showReviewerInbox(email) {
    authenticated = true;
    document.querySelector('#review-auth').hidden = true;
    document.querySelector('#review-dashboard').hidden = false;
    document.querySelector('#signed-in-label').textContent = `ログイン中：${email}`;
    render();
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
    const items = readSubmissions().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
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
          <div class="card-meta">${item.recipient ? `<span>支援対象者 <b>${escapeHtml(item.recipient)}</b></span>` : ''}<span>提出者 <b>${escapeHtml(item.name)}</b></span><span>言語 <b>${escapeHtml(item.language)}</b></span><span>提出日時 <b>${escapeHtml(formatDate(item.createdAt))}</b></span>${item.contact ? `<span>連絡先 <b>${escapeHtml(item.contact)}</b></span>` : ''}</div>
          ${item.note ? `<p class="card-note">${escapeHtml(item.note)}</p>` : ''}
        </div>
        <details class="subtitle-preview"><summary>字幕テキストを表示</summary><pre>${escapeHtml(item.subtitle || '（字幕テキストなし）')}</pre></details>
        <div class="card-actions"><button class="small-action" data-action="toggle" data-id="${escapeHtml(item.id)}">${item.checked ? '未確認に戻す' : '確認済みにする'}</button><button class="small-action danger" data-action="delete" data-id="${escapeHtml(item.id)}">削除</button></div>
      </article>`).join('');
    empty.hidden = visible.length > 0;
  }
  function setMode(review) {
    submitSection.hidden = review;
    reviewSection.hidden = !review;
    document.querySelector('#mode-label').textContent = review ? '投稿フォームへ戻る' : '確認する方はこちら';
    modeToggle.setAttribute('aria-label', review ? '投稿フォームへ戻る' : '確認画面へ切り替え');
    if (review) setAuthView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  modeToggle.addEventListener('click', () => setMode(reviewSection.hidden));
  document.querySelector('#auth-form').addEventListener('submit', async event => {
    event.preventDefault();
    const email = document.querySelector('#auth-email').value.trim().toLowerCase();
    const password = document.querySelector('#auth-password').value;
    const confirmPassword = document.querySelector('#auth-password-confirm').value;
    const button = event.currentTarget.querySelector('.submit-button');
    if (!crypto.subtle) return showToast('このブラウザーでは安全な認証機能を利用できません。');
    if (password.length < 12) return showToast('パスワードは12文字以上で設定してください。');
    if (authSetupMode && password !== confirmPassword) return showToast('確認用パスワードが一致しません。');
    button.disabled = true;
    document.querySelector('#auth-submit-label').textContent = '確認しています…';
    try {
      const account = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null');
      if (authSetupMode) {
        if (account) throw new Error('すでに確認者アカウントが設定されています。');
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const passwordHash = await hashPassword(password, salt);
        localStorage.setItem(AUTH_KEY, JSON.stringify({ email, salt: base64(salt), passwordHash }));
        document.querySelector('#auth-form').reset();
        showReviewerInbox(email);
        showToast('確認者アカウントを設定しました。');
      } else {
        if (!account || email !== account.email) throw new Error('メールアドレスまたはパスワードが違います。');
        const expected = Uint8Array.from(atob(account.passwordHash), char => char.charCodeAt(0));
        const salt = Uint8Array.from(atob(account.salt), char => char.charCodeAt(0));
        const actual = Uint8Array.from(atob(await hashPassword(password, salt)), char => char.charCodeAt(0));
        let difference = expected.length ^ actual.length;
        for (let i = 0; i < Math.max(expected.length, actual.length); i++) difference |= (expected[i] || 0) ^ (actual[i] || 0);
        if (difference !== 0) throw new Error('メールアドレスまたはパスワードが違います。');
        document.querySelector('#auth-form').reset();
        showReviewerInbox(email);
      }
    } catch (error) {
      showToast(error.message || '認証に失敗しました。');
    } finally {
      button.disabled = false;
      document.querySelector('#auth-submit-label').textContent = authSetupMode ? 'アカウントを設定' : 'ログイン';
    }
  });
  document.querySelector('#logout-button').addEventListener('click', () => {
    setAuthView();
    showToast('ログアウトしました。');
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const submitButton = form.querySelector('.submit-button');
    submitButton.disabled = true;
    submitButton.querySelector('span:first-child').textContent = '提出しています…';
    try {
      const data = new FormData(form);
      const submission = {
        id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        work: data.get('work').trim(), name: data.get('name').trim(), recipient: data.get('recipient').trim(), language: data.get('language'),
        contact: data.get('contact').trim(), note: data.get('note').trim(),
        subtitle: data.get('subtitle').trim(), createdAt: new Date().toISOString(), checked: false
      };
      const submissions = readSubmissions();
      submissions.push(submission);
      saveSubmissions(submissions);
      form.reset();
      showToast('字幕を受け取りました。ありがとうございます。');
    } catch {
      showToast('保存できませんでした。ファイルを小さくして再度お試しください。');
    } finally {
      submitButton.disabled = false;
      submitButton.querySelector('span:first-child').textContent = '字幕を提出する';
    }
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
    if (button.dataset.action === 'toggle') items[index].checked = !items[index].checked;
    if (button.dataset.action === 'delete') {
      if (!window.confirm('この提出物を削除しますか？')) return;
      items.splice(index, 1);
    }
    saveSubmissions(items); render();
  });
})();
