(() => {
  const App = (window.InvitacionApp = window.InvitacionApp || {});

  const padTwo = (value) => String(value).padStart(2, '0');

  const getRemainingTime = (targetMs, nowMs = Date.now()) => {
    const diff = targetMs - nowMs;
    if (diff <= 0) return null;

    return {
      days: Math.floor(diff / (1000 * 60 * 60 * 24)),
      hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
      minutes: Math.floor((diff / 1000 / 60) % 60),
      seconds: Math.floor((diff / 1000) % 60),
    };
  };

  const renderCountdown = (remaining) => {
    if (!remaining) {
      document.getElementById('countdown-grid').innerHTML =
        '<div class="col-span-4 py-2 px-3 rounded-xl bg-gold-400/20 border border-gold-400/40 text-gold-200 font-bold text-xs">¡Hoy es el convivio! Nos vemos a las 7:00 PM 🎉</div>';
      return;
    }

    const fields = [
      ['cd-days', remaining.days],
      ['cd-hours', remaining.hours],
      ['cd-minutes', remaining.minutes],
      ['cd-seconds', remaining.seconds],
    ];

    fields.forEach(([id, val]) => {
      document.getElementById(id).textContent = padTwo(val);
    });
  };

  const initCountdown = () => {
    const targetMs = new Date(App.config.EVENT_DATE_ISO).getTime();
    const tick = () => renderCountdown(getRemainingTime(targetMs));

    tick();
    setInterval(tick, 1000);
  };

  App.countdown = {
    getRemainingTime,
    initCountdown,
  };
})();
