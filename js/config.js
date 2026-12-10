(() => {
  const App = (window.InvitacionApp = window.InvitacionApp || {});

  App.config = {
    PUBLIC_URL: 'https://invitacion-convivio-jovenes.vercel.app/',
    APPS_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbwiFNBgu0cj0jZc831yDYUjnYavMuPhtYxs2qDuEtqmwLPreV4eJFBIWNUlwm9kjLQDUA/exec',
    // Opcional: ruta a un MP3 propio (ej. 'assets/navidad.mp3'). Vacío = melodía navideña sintetizada.
    MUSIC_URL: '',
    TREASURER_WA: '523112552421',
    // Sábado 12 de Diciembre del 2026 a las 19:00 hrs (Tepic UTC-07:00)
    EVENT_DATE_ISO: '2026-12-12T19:00:00-07:00',
  };
})();
