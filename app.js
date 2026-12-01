(() => {
  const supabase = window.kazenoneSupabase;
  const modeToggle = document.querySelector('#mode-toggle');
  const heroSection = document.querySelector('.hero');
  const reviewSection = document.querySelector('#review');
  const list = document.querySelector('#submission-list');
  const empty = document.querySelector('#empty-state');
  const toast = document.querySelector('#toast');
  let activeFilter = 'all';
  let toastTimer;
  let authenticatedReviewer = null;
  let cachedItems = [];
  let pendingProfileUser = null;

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 4000);
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function formatDate(iso) {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? '日時不明' : new Intl.DateTimeFormat('ja-JP', {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    }).format(date);
  }

  function getSubmissionError(error) {
    if (error?.code === '42501') return 'データベースの権限設定が未完了です。設定SQLを実行したか確認してください。';
    return error?.message || '提出物を読み込めませんでした。時間をおいて再度お試しください。';
  }

  function setAuthView(view = 'login') {
    authenticatedReviewer = null;
    document.querySelector('#review-dashboard').hidden = true;
    document.querySelector('#review-auth').hidden = false;
    document.querySelector('#auth-intro').hidden = false;
    document.querySelector('#auth-title').textContent = view === 'register' ? '確認者アカウント新規登録' : '確認者ログイン';
    document.querySelector('#auth-intro').textContent = view === 'register'
      ? '登録したハンドルネームを、投稿者へ確認者名として伝えてください。'
      : '提出物を確認するには、確認者アカウントでログインしてください。';
    document.querySelector('#auth-form').hidden = view === 'register';
    document.querySelector('#auth-register-form').hidden = view !== 'register';
    document.querySelector('#reviewer-profile-setup').hidden = true;
    document.querySelector('#google-oauth-button').hidden = false;
    document.querySelector('#oauth-hint').hidden = false;
    document.querySelector('#auth-divider').hidden = false;
    document.querySelector('#auth-local-note').hidden = false;
    document.querySelector('#show-register').parentElement.hidden = view === 'register';
    document.querySelector('#register-login-switch').hidden = view !== 'register';
    document.querySelector('#register-success').hidden = true;
  }

  function showRegistrationSuccess(handle, hasSession) {
    document.querySelector('#auth-form').hidden = true;
    document.querySelector('#auth-register-form').hidden = true;
    document.querySelector('#show-register').parentElement.hidden = true;
    document.querySelector('#register-login-switch').hidden = true;
    document.querySelector('#auth-title').textContent = hasSession ? '登録完了' : '確認メールを送信しました';
    document.querySelector('#auth-intro').hidden = true;
    document.querySelector('#register-success-eyebrow').textContent = hasSession ? 'REGISTRATION COMPLETE' : 'CHECK YOUR EMAIL';
    document.querySelector('#register-success-title').textContent = hasSession ? 'アカウントを作成しました' : '確認メールを送信しました';
    document.querySelector('#register-success-description').textContent = hasSession
      ? '投稿者に次のハンドルネームを伝えてください。投稿時に同じ確認者名が指定された字幕が、あなたの確認画面に表示されます。'
      : 'Supabase Auth <noreply@mail.app.supabase.io> から確認メールが届きます。メール内のリンクで登録を確認してください。見つからない場合は迷惑メールもご確認ください。投稿者には次のハンドルネームを伝えてください。';
    document.querySelector('#registered-handle').textContent = handle;
    document.querySelector('#continue-review').hidden = !hasSession;
    document.querySelector('#register-return-login').hidden = hasSession;
    document.querySelector('#register-success').hidden = false;
    document.querySelector('#google-oauth-button').hidden = true;
    document.querySelector('#oauth-hint').hidden = true;
    document.querySelector('#auth-divider').hidden = true;
    document.querySelector('#auth-local-note').hidden = true;
  }

  async function fetchReviewerProfile(userId) {
    const { data, error } = await supabase
      .from('reviewer_profiles')
      .select('user_id, handle')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  function showProfileSetup(user) {
    pendingProfileUser = user;
    authenticatedReviewer = null;
    document.querySelector('#review-dashboard').hidden = true;
    document.querySelector('#review-auth').hidden = false;
    document.querySelector('#auth-title').textContent = '確認者名を登録';
    document.querySelector('#auth-intro').textContent = `Googleアカウント（${user.email || ''}）でログインしました。投稿者に伝える確認者ハンドルネームを設定してください。`;
    document.querySelector('#auth-intro').hidden = false;
    document.querySelector('#auth-form').hidden = true;
    document.querySelector('#auth-register-form').hidden = true;
    document.querySelector('#reviewer-profile-setup').hidden = false;
    document.querySelector('#show-register').parentElement.hidden = true;
    document.querySelector('#register-login-switch').hidden = true;
    document.querySelector('#register-success').hidden = true;
    document.querySelector('#google-oauth-button').hidden = true;
    document.querySelector('#oauth-hint').hidden = true;
    document.querySelector('#auth-divider').hidden = true;
    document.querySelector('#auth-local-note').hidden = true;
  }

  async function showReviewerInbox(profile, user) {
    authenticatedReviewer = profile;
    document.querySelector('#review-auth').hidden = true;
    document.querySelector('#review-dashboard').hidden = false;
    document.querySelector('#signed-in-label').textContent = `確認者：${profile.handle}（${user.email || ''}）`;
    document.querySelector('#reviewer-handle-heading').textContent = `（${profile.handle}）`;
    await render();
  }

  async function restoreReviewerSession() {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      showToast(error.message || 'ログイン状態を確認できませんでした。');
      return false;
    }
    if (!data.session?.user) return false;
    try {
      const profile = await fetchReviewerProfile(data.session.user.id);
      if (!profile) {
        showProfileSetup(data.session.user);
        return true;
      }
      await showReviewerInbox(profile, data.session.user);
      return true;
    } catch (profileError) {
      showToast(profileError.message || '確認者情報を読み込めませんでした。');
      return false;
    }
  }

  async function render() {
    if (!authenticatedReviewer) return;
    const { data, error } = await supabase
      .from('submissions')
      .select('id, reviewer_handle, work, submitter_name, language, contact, note, subtitle, checked, created_at')
      .order('created_at', { ascending: false });
    if (error) {
      showToast(getSubmissionError(error));
      cachedItems = [];
      return renderItems([]);
    }
    cachedItems = data || [];
    renderItems(cachedItems);
  }

  function renderItems(items) {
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
          <div class="card-meta"><span>確認者 <b>${escapeHtml(item.reviewer_handle)}</b></span><span>提出者 <b>${escapeHtml(item.submitter_name)}</b></span><span>言語 <b>${escapeHtml(item.language)}</b></span><span>提出日時 <b>${escapeHtml(formatDate(item.created_at))}</b></span>${item.contact ? `<span>連絡先 <b>${escapeHtml(item.contact)}</b></span>` : ''}</div>
          ${item.note ? `<p class="card-note">${escapeHtml(item.note)}</p>` : ''}
        </div>
        <details class="subtitle-preview"><summary>字幕テキストを表示</summary><pre>${escapeHtml(item.subtitle || '（字幕テキストなし）')}</pre></details>
        <div class="card-actions"><button class="small-action" data-action="toggle" data-id="${escapeHtml(item.id)}">${item.checked ? '未確認に戻す' : '確認済みにする'}</button><button class="small-action danger" data-action="delete" data-id="${escapeHtml(item.id)}">削除</button></div>
      </article>`).join('');
    empty.hidden = visible.length > 0;
  }

  async function setMode(review) {
    heroSection.hidden = review;
    reviewSection.hidden = !review;
    document.querySelector('#mode-label').textContent = review ? 'トップへ戻る' : '字幕を確認する';
    modeToggle.setAttribute('aria-label', review ? 'トップへ戻る' : '字幕を確認する');
    if (review && !authenticatedReviewer) {
      const restored = await restoreReviewerSession();
      if (!restored) setAuthView();
    }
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

  document.querySelector('#show-register').addEventListener('click', () => setAuthView('register'));
  document.querySelector('#show-login').addEventListener('click', () => setAuthView('login'));
  document.querySelector('#register-return-login').addEventListener('click', () => setAuthView('login'));
  document.querySelector('#continue-review').addEventListener('click', async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return setAuthView('login');
    try {
      const profile = await fetchReviewerProfile(data.user.id);
      if (!profile) return showProfileSetup(data.user);
      await showReviewerInbox(profile, data.user);
    } catch (profileError) {
      showToast(profileError.message || '確認者情報を読み込めませんでした。');
    }
  });

  document.querySelector('#google-oauth-button').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const redirectTo = new URL('./', window.location.href).href;
      window.sessionStorage.setItem('kazenone.review-after-oauth', '1');
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo }
      });
      if (error) throw error;
    } catch (error) {
      window.sessionStorage.removeItem('kazenone.review-after-oauth');
      showToast(error.message || 'Googleログインを開始できませんでした。');
      button.disabled = false;
    }
  });

  document.querySelector('#reviewer-profile-setup').addEventListener('submit', async event => {
    event.preventDefault();
    const handle = document.querySelector('#oauth-handle').value.trim();
    if (!pendingProfileUser || !handle) return showToast('確認者ハンドルネームを入力してください。');
    const button = event.currentTarget.querySelector('.submit-button');
    button.disabled = true;
    try {
      const { data, error } = await supabase.from('reviewer_profiles')
        .insert({ user_id: pendingProfileUser.id, handle })
        .select('user_id, handle').single();
      if (error) throw error;
      await showReviewerInbox(data, pendingProfileUser);
      showToast('確認者ハンドルネームを登録しました。');
    } catch (error) {
      showToast(error.code === '23505'
        ? 'このハンドルネームはすでに使われています。別の名前をお試しください。'
        : error.message || 'ハンドルネームを登録できませんでした。Supabaseの移行SQLが未実行の可能性があります。');
    } finally {
      button.disabled = false;
    }
  });

  document.querySelector('#auth-form').addEventListener('submit', async event => {
    event.preventDefault();
    const loginForm = event.currentTarget;
    const email = document.querySelector('#auth-email').value.trim().toLowerCase();
    const password = document.querySelector('#auth-password').value;
    const button = event.currentTarget.querySelector('.submit-button');
    button.disabled = true;
    document.querySelector('#auth-submit-label').textContent = '確認しています…';
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      const profile = await fetchReviewerProfile(data.user.id);
      if (!profile) {
        showProfileSetup(data.user);
        return;
      }
      loginForm.reset();
      await showReviewerInbox(profile, data.user);
    } catch (error) {
      showToast(error.message || 'ログインできませんでした。');
    } finally {
      button.disabled = false;
      document.querySelector('#auth-submit-label').textContent = 'ログイン';
    }
  });

  document.querySelector('#auth-register-form').addEventListener('submit', async event => {
    event.preventDefault();
    const registerForm = event.currentTarget;
    if (!registerForm.reportValidity()) return;
    const handle = document.querySelector('#auth-handle').value.trim();
    const email = document.querySelector('#auth-register-email').value.trim().toLowerCase();
    const password = document.querySelector('#auth-register-password').value;
    const confirmPassword = document.querySelector('#auth-register-confirm').value;
    if (!handle) return showToast('ハンドルネームを入力してください。');
    if (password.length < 12) return showToast('パスワードは12文字以上で設定してください。');
    if (password !== confirmPassword) return showToast('確認用パスワードが一致しません。');
    const button = registerForm.querySelector('.submit-button');
    button.disabled = true;
    button.querySelector('span:first-child').textContent = '登録しています…';
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}${window.location.pathname}`,
          data: { handle }
        }
      });
      if (error) throw error;
      registerForm.reset();
      showRegistrationSuccess(handle, Boolean(data.session));
    } catch (error) {
      const message = error.message || '登録に失敗しました。';
      showToast(message.includes('Database error saving new user')
        ? '登録できませんでした。確認者名が使用済みの場合は別の名前をお試しください。'
        : message);
    } finally {
      button.disabled = false;
      button.querySelector('span:first-child').textContent = 'アカウントを作成';
    }
  });

  document.querySelector('#logout-button').addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut();
    if (error) return showToast(error.message || 'ログアウトできませんでした。');
    setAuthView();
    showToast('ログアウトしました。');
  });

  document.querySelectorAll('.filter-tab').forEach(button => button.addEventListener('click', () => {
    activeFilter = button.dataset.filter;
    document.querySelectorAll('.filter-tab').forEach(tab => tab.classList.toggle('active', tab === button));
    renderItems(cachedItems);
  }));

  list.addEventListener('click', async event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const item = cachedItems.find(saved => saved.id === button.dataset.id);
    if (!item) return;
    if (button.dataset.action === 'delete' && !window.confirm('この提出物を削除しますか？')) return;
    button.disabled = true;
    const query = supabase.from('submissions');
    const result = button.dataset.action === 'toggle'
      ? await query.update({ checked: !item.checked }).eq('id', item.id).select('id').maybeSingle()
      : await query.delete().eq('id', item.id).select('id').maybeSingle();
    if (result.error) showToast(result.error.message || '更新できませんでした。');
    else if (!result.data) showToast('更新対象が見つかりませんでした。画面を更新してください。');
    else await render();
    button.disabled = false;
  });

  if (!supabase) {
    showToast('Supabaseの接続設定を読み込めません。ページを再読み込みしてください。');
    return;
  }
  const returnedFromOAuth = window.sessionStorage.getItem('kazenone.review-after-oauth') === '1';
  if (returnedFromOAuth) window.sessionStorage.removeItem('kazenone.review-after-oauth');
  if (returnedFromOAuth || window.location.hash === '#review' || window.location.hash.includes('access_token=') || new URLSearchParams(window.location.search).has('code')) setMode(true);
})();
