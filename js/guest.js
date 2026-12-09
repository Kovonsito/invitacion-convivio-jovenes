(() => {
  const App = (window.InvitacionApp = window.InvitacionApp || {});
  const STORAGE_KEY = 'convivio_iafcj_guest_v1';

  const readGuestParams = (search) => {
    const params = new URLSearchParams(search);
    return {
      guest: (params.get('invitado') || params.get('nombre') || '').trim(),
      phone: (params.get('tel') || params.get('telefono') || '').trim(),
    };
  };

  const readStoredIdentity = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { guest: '', phone: '' };
      const parsed = JSON.parse(raw);
      return {
        guest: (parsed.invitado || '').trim(),
        phone: (parsed.telefono || '').trim(),
      };
    } catch {
      return { guest: '', phone: '' };
    }
  };

  const saveGuestIdentity = ({ invitado, telefono }) => {
    if (!invitado && !telefono) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ invitado, telefono }));
    } catch {
      // Ignorar si localStorage no está disponible
    }
  };

  const renderGreeting = (greetingEl, guest) => {
    if (!greetingEl) return;
    const { escapeHtml } = App.utils;
    if (guest) {
      greetingEl.innerHTML = `¡Hola, <strong class="text-white">${escapeHtml(guest)}</strong>!`;
      return;
    }
    greetingEl.textContent = '¡Hola!';
  };

  const syncIdentityBox = ({ guest, phone }) => {
    const identityBox = document.getElementById('guest-identity-box');
    const hintEl = document.getElementById('guest-identity-hint');
    const nameInput = document.getElementById('guest-name-input');
    const phoneInput = document.getElementById('guest-phone-input');
    if (!identityBox || !nameInput || !phoneInput) return;

    if (guest) nameInput.value = guest;
    if (phone) phoneInput.value = phone;

    if (guest && phone) {
      identityBox.classList.add('hidden');
      return;
    }

    if (phone && !guest) {
      phoneInput.classList.add('hidden');
      nameInput.classList.add('sm:col-span-2');
      nameInput.placeholder = 'Tu nombre completo (opcional)';
      if (hintEl) {
        hintEl.textContent = 'Si gustas, escribe tu nombre para personalizar tu saludo:';
      }
    }
  };

  // Igual que el "Mensaje general" de la hoja: sin identidad, se omite "Esta invitación es personal."
  const syncPersonalNote = ({ guest, phone }) => {
    document.getElementById('personal-note-lead')?.classList.toggle('hidden', !(guest || phone));
  };

  const applyGuestIdentity = ({ guest, phone }) => {
    renderGreeting(document.getElementById('personal-greeting-text'), guest);
    syncIdentityBox({ guest, phone });
    syncPersonalNote({ guest, phone });
  };

  const initUrlParams = () => {
    const urlParams = readGuestParams(window.location.search);
    const hasUrlParams = Boolean(urlParams.guest || urlParams.phone);
    const identity = hasUrlParams ? urlParams : readStoredIdentity();

    applyGuestIdentity(identity);
  };

  const getGuestData = () => ({
    invitado: document.getElementById('guest-name-input').value.trim(),
    telefono: App.utils.cleanDigits(document.getElementById('guest-phone-input').value),
  });

  App.guest = {
    readGuestParams,
    saveGuestIdentity,
    applyGuestIdentity,
    initUrlParams,
    getGuestData,
  };
})();
