(() => {
  const supabase = window.kazenoneSupabase;
  const form = document.querySelector('#submission-form');
  const toast = document.querySelector('#toast');
  let toastTimer;

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 4000);
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    if (!supabase) return showToast('Supabaseに接続できません。ページを再読み込みしてください。');

    const submitButton = form.querySelector('.submit-button');
    submitButton.disabled = true;
    submitButton.querySelector('span:first-child').textContent = '提出しています…';

    try {
      const data = new FormData(form);
      const reviewerHandle = data.get('reviewer').trim().toLowerCase();
      if (/\s/u.test(data.get('reviewer'))) throw new Error('依頼者ハンドルネームに空白は使えません。小文字で入力してください。');
      const submission = {
        reviewer_handle: reviewerHandle,
        work: data.get('work').trim(),
        submitter_name: data.get('name').trim(),
        language: data.get('language'),
        contact: data.get('contact').trim(),
        note: data.get('note').trim(),
        subtitle: data.get('subtitle').trim()
      };
      const { error } = await supabase.from('submissions').insert(submission);
      if (error) {
        if (error.message?.includes('REVIEWER_HANDLE_INVALID')) throw new Error('依頼者ハンドルネームに空白は使えません。小文字で入力してください。');
        if (error.message?.includes('REVIEWER_HANDLE_NOT_FOUND')) throw new Error('登録されていない依頼者ハンドルネームです。依頼者に確認してください。');
        if (error.code === '42501') throw new Error('データベースの設定がまだ完了していません。設定SQLを実行したか確認してください。');
        throw error;
      }
      form.reset();
      showToast('投稿を受け取りました。ありがとうございました。');
    } catch (error) {
      showToast(error.message || '保存できませんでした。内容を確認して再度お試しください。');
    } finally {
      submitButton.disabled = false;
      submitButton.querySelector('span:first-child').textContent = '字幕を提出する';
    }
  });
})();
