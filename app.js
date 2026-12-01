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

  function setAuthView() {
    authenticatedReviewer = null;
    document.querySelector('#review-dashboard').hidden = true;
    document.querySelector('#review-auth').hidden = false;
    document.querySelector('#auth-intro').hidden = false;
    document.querySelector('#auth-title').textContent = '確認者ログイン';
    document.querySelector('#auth-intro').textContent = '投稿を受け取るには、Googleアカウントでログインしてください。';
    document.querySelector('#reviewer-profile-setup').hidden = true;
    document.querySelector('#profile-setup-logout-wrap').hidden = true;
    document.querySelector('#google-oauth-button').hidden = false;
    document.querySelector('#oauth-hint').hidden = false;
    document.querySelector('#auth-local-note').hidden = false;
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
    document.querySelector('#reviewer-profile-setup').hidden = false;
    document.querySelector('#profile-setup-logout-wrap').hidden = false;
    document.querySelector('#google-oauth-button').hidden = true;
    document.querySelector('#oauth-hint').hidden = true;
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
    document.querySelector('#mode-label').textContent = review ? 'トップへ戻る' : '受け取る';
    modeToggle.setAttribute('aria-label', review ? 'トップへ戻る' : '受け取る');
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
      if (error.code === '23505') showToast('このハンドルネームはすでに使われています。別の名前をお試しください。');
      else if (error.code === '23503') showToast('古いログイン状態が残っています。下のボタンからログアウトし、Googleでログインし直してください。');
      else showToast(error.message || 'ハンドルネームを登録できませんでした。Supabaseの移行SQLが未実行の可能性があります。');
    } finally {
      button.disabled = false;
    }
  });

  document.querySelector('#profile-setup-logout').addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) return showToast(error.message || 'ログアウトできませんでした。');
    pendingProfileUser = null;
    document.querySelector('#oauth-handle').value = '';
    setAuthView();
    showToast('ログアウトしました。Googleログインをやり直してください。');
  });

  document.querySelector('#logout-button').addEventListener('click', async () => {
    const { error } = await supabase.auth.signOut();
    if (error) return showToast(error.message || 'ログアウトできませんでした。');
    setAuthView();
    showToast('ログアウトしました。');
  });

  const deleteAccountDialog = document.querySelector('#delete-account-dialog');
  const deleteAccountHandleInput = document.querySelector('#delete-account-handle');
  const confirmDeleteAccountButton = document.querySelector('#confirm-delete-account');
  document.querySelector('#delete-account-button').addEventListener('click', () => {
    if (!authenticatedReviewer) return showToast('ログイン状態を確認できません。再ログインしてください。');
    deleteAccountHandleInput.value = '';
    confirmDeleteAccountButton.disabled = true;
    deleteAccountDialog.showModal();
    deleteAccountHandleInput.focus();
  });
  document.querySelector('#cancel-delete-account').addEventListener('click', () => deleteAccountDialog.close());
  deleteAccountHandleInput.addEventListener('input', () => {
    confirmDeleteAccountButton.disabled = deleteAccountHandleInput.value.trim() !== authenticatedReviewer?.handle;
  });
  document.querySelector('#delete-account-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!authenticatedReviewer || deleteAccountHandleInput.value.trim() !== authenticatedReviewer.handle) return;
    confirmDeleteAccountButton.disabled = true;
    confirmDeleteAccountButton.textContent = '削除しています…';
    try {
      const { error } = await supabase.functions.invoke('delete-reviewer-account', { method: 'POST' });
      if (error) {
        let message = error.message || 'アカウントを削除できませんでした。';
        if (error.context && typeof error.context.json === 'function') {
          try {
            const details = await error.context.json();
            message = details.error || details.message || message;
          } catch {
            // Keep the SDK message when the response body is not JSON.
          }
        }
        throw new Error(message);
      }
      await supabase.auth.signOut({ scope: 'local' });
      authenticatedReviewer = null;
      cachedItems = [];
      deleteAccountDialog.close();
      setMode(false);
      setAuthView();
      showToast('確認者アカウントと宛先の提出物を削除しました。ハンドルネームは再利用できます。');
    } catch (error) {
      showToast(error.message || 'アカウントを削除できませんでした。時間をおいて再度お試しください。');
      confirmDeleteAccountButton.disabled = false;
    } finally {
      confirmDeleteAccountButton.textContent = 'アカウントと提出物を削除';
    }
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
