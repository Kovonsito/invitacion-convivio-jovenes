(() => {
  const App = (window.InvitacionApp = window.InvitacionApp || {});

  const getDefaultInvitationUrl = () => {
    const isPublicHttp =
      /^https?:$/i.test(window.location.protocol) &&
      !/localhost|127\.0\.0\.1/i.test(window.location.hostname);
    return isPublicHttp
      ? new URL('./', window.location.href).href
      : App.config?.PUBLIC_URL || new URL('index.html', window.location.href).href;
  };

  const buildPersonalizedUrl = (baseUrl, name, phone) => {
    const query = [
      name ? `invitado=${encodeURIComponent(name)}` : '',
      phone ? `tel=${encodeURIComponent(phone)}` : '',
    ]
      .filter(Boolean)
      .join('&');

    if (!query) return baseUrl;
    const sep = baseUrl.includes('?') ? '&' : '?';
    return `${baseUrl}${sep}${query}`;
  };

  const initOrganizerTool = () => {
    const { copyText, cleanDigits } = App.utils;
    const baseInput = document.getElementById('org-base-url');
    const nameInput = document.getElementById('org-guest-name');
    const phoneInput = document.getElementById('org-guest-phone');
    const finalInput = document.getElementById('org-final-url');
    const previewLink = document.getElementById('org-preview-link');

    if (!baseInput || !nameInput || !phoneInput || !finalInput) return;

    const defaultBase = getDefaultInvitationUrl();
    baseInput.value = defaultBase;

    const syncUrl = () => {
      const base = baseInput.value.trim() || defaultBase;
      const finalUrl = buildPersonalizedUrl(base, nameInput.value.trim(), cleanDigits(phoneInput.value));
      finalInput.value = finalUrl;
      if (previewLink) previewLink.href = finalUrl;
    };

    [baseInput, nameInput, phoneInput].forEach((input) => input.addEventListener('input', syncUrl));

    document.getElementById('btn-copy-org-url')?.addEventListener('click', () => {
      copyText(finalInput.value, '¡Enlace personalizado copiado!');
    });

    syncUrl();
  };

  App.organizer = {
    buildPersonalizedUrl,
    initOrganizerTool,
  };

  window.addEventListener('DOMContentLoaded', () => {
    initOrganizerTool();
    App.snow?.initSnow();
  });
})();
