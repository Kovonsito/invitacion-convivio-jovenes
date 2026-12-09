(() => {
  const App = (window.InvitacionApp = window.InvitacionApp || {});
  let toastTimer;

  const cleanDigits = (value) => (value ?? '').toString().replace(/\D/g, '');

  const escapeHtml = (str) => {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  };

  const showToast = (msg) => {
    const toast = document.getElementById('toast');
    const messageEl = document.getElementById('toast-message');
    if (!toast || !messageEl) return;

    messageEl.textContent = msg;
    toast.classList.remove('opacity-0', 'translate-y-4');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.add('opacity-0', 'translate-y-4');
    }, 2600);
  };

  const copyFallback = (text) => {
    const temp = document.createElement('textarea');
    temp.value = text;
    temp.style.position = 'fixed';
    temp.style.opacity = '0';
    document.body.appendChild(temp);
    temp.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(temp);
    return ok;
  };

  const copyText = async (text, message = '¡Copiado!') => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        showToast(message);
        return;
      }
      showToast(copyFallback(text) ? message : 'No se pudo copiar');
    } catch {
      showToast(copyFallback(text) ? message : 'No se pudo copiar');
    }
  };

  const initCopyButtons = () => {
    Array.from(document.querySelectorAll('[data-copy-text]')).forEach((button) => {
      button.addEventListener('click', () => {
        copyText(button.dataset.copyText, button.dataset.copyMessage || '¡Copiado!');
      });
    });
  };

  App.utils = {
    cleanDigits,
    escapeHtml,
    showToast,
    copyText,
    initCopyButtons,
  };
})();
