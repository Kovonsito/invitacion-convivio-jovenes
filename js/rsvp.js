(() => {
  const App = (window.InvitacionApp = window.InvitacionApp || {});

  const postToAppsScript = async (payload) => {
    const response = await fetch(App.config.APPS_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const result = await response.json();
    if (result?.status === 'error') {
      throw new Error(result.mensaje || 'Error en Apps Script');
    }
    return result;
  };

  const buildStatusQueryUrl = ({ invitado, telefono }) => {
    const params = new URLSearchParams();
    if (invitado) params.set('invitado', invitado);
    if (telefono) params.set('tel', telefono);
    return `${App.config.APPS_SCRIPT_URL}?${params.toString()}`;
  };

  const fetchGuestStatus = async (guestData) => {
    const response = await fetch(buildStatusQueryUrl(guestData), { method: 'GET' });
    if (!response.ok) return null;
    return response.json();
  };

  const requireGuestData = () => {
    const data = App.guest.getGuestData();
    if (data.invitado || data.telefono) return data;

    document.getElementById('guest-identity-box')?.classList.remove('hidden');
    document.getElementById('guest-name-input')?.focus();
    App.utils.showToast('Escribe tu nombre o WhatsApp arriba primero');
    return null;
  };

  const withButtonsDisabled = async (buttons, task) => {
    const activeButtons = buttons.filter(Boolean);
    activeButtons.forEach((btn) => { btn.disabled = true; });
    try {
      await task();
    } finally {
      activeButtons.forEach((btn) => { btn.disabled = false; });
    }
  };

  const updateRsvpButtonsStyle = (confirmacion) => {
    const btnYes = document.getElementById('btn-rsvp-yes');
    const btnNo = document.getElementById('btn-rsvp-no');
    if (!btnYes || !btnNo) return;

    const selected = confirmacion === 'Confirmado' ? btnYes : confirmacion === 'No asiste' ? btnNo : null;
    [btnYes, btnNo].forEach((btn) => {
      btn.classList.toggle('rsvp-selected', btn === selected);
      btn.classList.toggle('rsvp-dimmed', Boolean(selected) && btn !== selected);
      btn.setAttribute('aria-pressed', btn === selected ? 'true' : 'false');
    });
  };

  const applySwapState = (intercambio, confirmacion) => {
    const section = document.getElementById('seccion-intercambio');
    section?.classList.toggle('hidden', confirmacion === 'No asiste');
    if (intercambio === undefined) return;

    const btnYes = document.getElementById('btn-swap-yes');
    const btnNo = document.getElementById('btn-swap-no');
    const feedback = document.getElementById('swap-feedback');
    const details = document.getElementById('swap-details');
    const selected = intercambio === 'Participa' ? btnYes : intercambio === 'No participa' ? btnNo : null;

    [btnYes, btnNo].forEach((btn) => {
      if (!btn) return;
      btn.classList.toggle('rsvp-selected', btn === selected);
      btn.classList.toggle('rsvp-dimmed', Boolean(selected) && btn !== selected);
      btn.setAttribute('aria-pressed', btn === selected ? 'true' : 'false');
    });

    details?.classList.toggle('hidden', intercambio !== 'Participa');
    if (!feedback) return;
    if (intercambio === 'Participa') {
      feedback.classList.remove('hidden');
      feedback.innerHTML = '🎁 <strong>¡Participas en el intercambio!</strong> Recuerda llevar tu regalo sorpresa (mínimo $100) y un regalo de broma.';
    } else if (intercambio === 'No participa') {
      feedback.classList.remove('hidden');
      feedback.innerHTML = '📌 <strong>Respuesta registrada:</strong> No participarás en el intercambio. ¡Igual te esperamos!';
    } else {
      feedback.classList.add('hidden');
    }
  };

  const applyGuestState = ({ invitado, confirmacion = 'Pendiente', pago = 'Pendiente', intercambio }) => {
    const { escapeHtml } = App.utils;
    const rsvpFeedback = document.getElementById('rsvp-feedback');
    const paymentSection = document.getElementById('seccion-datos-pago');
    const confirmPaymentSection = document.getElementById('seccion-confirmacion-pago');
    const paymentFeedback = document.getElementById('payment-feedback');
    const btnPay = document.getElementById('btn-register-payment');

    updateRsvpButtonsStyle(confirmacion);
    applySwapState(intercambio, confirmacion);

    // 1. Estado de confirmación de asistencia
    if (confirmacion === 'Confirmado') {
      rsvpFeedback.classList.remove('hidden');
      rsvpFeedback.innerHTML = `✅ <strong>¡Asistencia confirmada!</strong> Te esperamos${invitado ? `, ${escapeHtml(invitado)}` : ''}.`;
    } else if (confirmacion === 'No asiste') {
      rsvpFeedback.classList.remove('hidden');
      rsvpFeedback.innerHTML = '📌 <strong>Respuesta registrada:</strong> Lamentamos que no puedas asistir esta vez.';
    } else {
      rsvpFeedback.classList.add('hidden');
    }

    // 2. Visibilidad de secciones de pago según confirmación y pago
    const isDeclined = confirmacion === 'No asiste' && pago !== 'Pagado';
    const isPaid = pago === 'Pagado';

    paymentSection?.classList.toggle('hidden', isDeclined || isPaid);
    confirmPaymentSection?.classList.toggle('hidden', isDeclined);

    // 3. Estado del botón y mensaje de pago
    if (isPaid) {
      paymentFeedback.classList.remove('hidden');
      paymentFeedback.innerHTML =
        '💸 <strong>¡Pago y asistencia registrados!</strong> Tu lugar está asegurado. Si aún no envías tu captura, puedes hacerlo abajo.';
      if (btnPay) {
        btnPay.disabled = true;
        btnPay.classList.add('opacity-70', 'cursor-default');
        btnPay.innerHTML = '<span>✅ Pago registrado</span>';
      }
    } else {
      paymentFeedback.classList.add('hidden');
      if (btnPay) {
        btnPay.disabled = false;
        btnPay.classList.remove('opacity-70', 'cursor-default');
        btnPay.innerHTML = '<span>💸 Ya realicé mi transferencia</span>';
      }
    }
  };

  const syncGuestStatusFromSheet = async () => {
    const guestData = App.guest.getGuestData();
    if (!guestData.invitado && !guestData.telefono) return;

    try {
      const result = await fetchGuestStatus(guestData);
      if (!result?.found) return;

      const resolvedName = result.invitado || guestData.invitado;
      const resolvedPhone = result.telefono || guestData.telefono;

      App.guest.applyGuestIdentity({ guest: resolvedName, phone: resolvedPhone });
      applyGuestState({
        invitado: resolvedName,
        confirmacion: result.confirmacion,
        intercambio: result.intercambio,
        pago: result.pago,
      });
    } catch {
      // Si falla la consulta (sin red o doGet aún no publicado), la invitación sigue operando normal
    }
  };

  const submitRsvp = async (valor) => {
    const guestData = requireGuestData();
    if (!guestData) return;

    const buttons = [
      document.getElementById('btn-rsvp-yes'),
      document.getElementById('btn-rsvp-no'),
    ];

    const alreadyPaid = document.getElementById('btn-register-payment')?.textContent.includes('Pago registrado');
    const pago = alreadyPaid ? 'Pagado' : 'Pendiente';
    const previous = document.querySelector('#btn-rsvp-yes.rsvp-selected')
      ? 'Confirmado'
      : document.querySelector('#btn-rsvp-no.rsvp-selected') ? 'No asiste' : 'Pendiente';

    // UI optimista: se refleja la respuesta al instante, sin esperar a Apps Script
    applyGuestState({ invitado: guestData.invitado, confirmacion: valor, pago });
    document.getElementById('rsvp-feedback')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    await withButtonsDisabled(buttons, async () => {
      try {
        await postToAppsScript({
          ...guestData,
          accion: 'confirmacion',
          valor,
        });
        App.guest.saveGuestIdentity(guestData);
        App.utils.showToast(valor === 'Confirmado' ? '¡Asistencia registrada!' : '¡Respuesta registrada!');
      } catch {
        applyGuestState({ invitado: guestData.invitado, confirmacion: previous, pago });
        App.utils.showToast('Error de conexión, intenta de nuevo');
      }
    });
  };
  const submitSwap = async (valor) => {
    const guestData = requireGuestData();
    if (!guestData) return;

    const buttons = [document.getElementById('btn-swap-yes'), document.getElementById('btn-swap-no')];
    const previous = document.querySelector('#btn-swap-yes.rsvp-selected')
      ? 'Participa'
      : document.querySelector('#btn-swap-no.rsvp-selected') ? 'No participa' : 'Pendiente';

    // UI optimista
    applySwapState(valor, 'Confirmado');

    await withButtonsDisabled(buttons, async () => {
      try {
        await postToAppsScript({ ...guestData, accion: 'intercambio', valor });
        App.guest.saveGuestIdentity(guestData);
        App.utils.showToast(valor === 'Participa' ? '¡Anotado en el intercambio!' : '¡Respuesta registrada!');
      } catch {
        applySwapState(previous, 'Confirmado');
        App.utils.showToast('Error de conexión, intenta de nuevo');
      }
    });
  };

  const submitPayment = async () => {
    const guestData = requireGuestData();
    if (!guestData) return;

    const btnPay = document.getElementById('btn-register-payment');
    let succeeded = false;

    await withButtonsDisabled([btnPay], async () => {
      try {
        await postToAppsScript({
          ...guestData,
          accion: 'pago',
          valor: 'Pagado',
        });
        succeeded = true;
      } catch {
        App.utils.showToast('Error de conexión, intenta de nuevo');
      }
    });

    if (succeeded) {
      App.guest.saveGuestIdentity(guestData);
      applyGuestState({
        invitado: guestData.invitado,
        confirmacion: 'Confirmado',
        pago: 'Pagado',
      });
      App.utils.showToast('¡Pago registrado en la lista!');
    }
  };

  const buildWhatsAppReceiptUrl = (invitado) => {
    const nombre = invitado || '[Escribe tu nombre]';
    const text = [
      '¡Hola! ✨ Envío mi comprobante de pago de *$200* para el *Convivio de Fin de Año* (Red de Jóvenes 1ra IAFCJ).',
      '',
      `👤 *Nombre:* ${nombre}`,
      '',
      'Adjunto mi captura ☺️✨',
    ].join('\n');

    return `https://api.whatsapp.com/send?phone=${App.config.TREASURER_WA}&text=${encodeURIComponent(text)}`;
  };

  const openWhatsAppReceipt = () => {
    const { invitado } = App.guest.getGuestData();
    window.open(buildWhatsAppReceiptUrl(invitado), '_blank', 'noopener,noreferrer');
  };

  const initRsvpActions = () => {
    const bindings = [
      ['btn-rsvp-yes', () => submitRsvp('Confirmado')],
      ['btn-rsvp-no', () => submitRsvp('No asiste')],
      ['btn-swap-yes', () => submitSwap('Participa')],
      ['btn-swap-no', () => submitSwap('No participa')],
      ['btn-register-payment', submitPayment],
      ['btn-whatsapp-receipt', openWhatsAppReceipt],
    ];

    bindings.forEach(([id, handler]) => {
      document.getElementById(id)?.addEventListener('click', handler);
    });
  };

  App.rsvp = {
    applyGuestState,
    syncGuestStatusFromSheet,
    submitRsvp,
    submitPayment,
    openWhatsAppReceipt,
    initRsvpActions,
  };
})();
