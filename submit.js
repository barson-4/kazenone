(() => {
  const STORAGE_KEY = 'subtitle-post-submissions-v1';
  const form = document.querySelector('#submission-form');
  const toast = document.querySelector('#toast');
  let toastTimer;

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3000);
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    const submitButton = form.querySelector('.submit-button');
    submitButton.disabled = true;
    submitButton.querySelector('span:first-child').textContent = '提出しています…';

    try {
      const data = new FormData(form);
      const submissions = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      submissions.push({
        id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        reviewer: data.get('reviewer').trim(),
        work: data.get('work').trim(),
        name: data.get('name').trim(),
        language: data.get('language'),
        contact: data.get('contact').trim(),
        note: data.get('note').trim(),
        subtitle: data.get('subtitle').trim(),
        createdAt: new Date().toISOString(),
        checked: false
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(submissions));
      form.reset();
      showToast('字幕を受け取りました。ありがとうございます。');
    } catch {
      showToast('保存できませんでした。内容を確認して再度お試しください。');
    } finally {
      submitButton.disabled = false;
      submitButton.querySelector('span:first-child').textContent = '字幕を提出する';
    }
  });
})();
