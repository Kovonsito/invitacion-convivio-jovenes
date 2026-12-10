(() => {
  const App = (window.InvitacionApp = window.InvitacionApp || {});

  // "We Wish You a Merry Christmas" (dominio público) sintetizada con Web Audio: sin archivos ni licencias.
  // Si prefieres un MP3 propio, súbelo a /assets y pon su ruta en config.js → MUSIC_URL.
  const NOTE = { D4: 293.66, E4: 329.63, F4s: 369.99, G4: 392, A4: 440, B4: 493.88, C5: 523.25 };
  const MELODY = [
    ['D4', 1],
    ['G4', 1], ['G4', 0.5], ['A4', 0.5], ['G4', 0.5], ['F4s', 0.5],
    ['E4', 1], ['E4', 1], ['E4', 1],
    ['A4', 1], ['A4', 0.5], ['B4', 0.5], ['A4', 0.5], ['G4', 0.5],
    ['F4s', 1], ['D4', 1], ['D4', 1],
    ['B4', 1], ['B4', 0.5], ['C5', 0.5], ['B4', 0.5], ['A4', 0.5],
    ['G4', 1], ['E4', 1], ['D4', 0.5], ['D4', 0.5],
    ['E4', 1], ['A4', 1], ['F4s', 1],
    ['G4', 2],
  ];
  const BEAT = 0.42; // segundos por tiempo
  const LOOP_GAP = 2.5; // pausa entre repeticiones
  const VOLUME = 0.16;

  const state = { ctx: null, master: null, timer: null, audioEl: null, muted: false, started: false };

  const playBell = (freq, when, dur) => {
    const { ctx, master } = state;
    [[1, 1], [2, 0.25], [3, 0.08]].forEach(([mult, gainMult]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq * mult;
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(gainMult * 0.9, when + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.5);
      osc.connect(gain).connect(master);
      osc.start(when);
      osc.stop(when + dur + 0.6);
    });
  };

  const scheduleLoop = () => {
    const { ctx } = state;
    let t = ctx.currentTime + 0.1;
    MELODY.forEach(([name, beats]) => {
      const dur = beats * BEAT;
      playBell(NOTE[name], t, dur);
      t += dur;
    });
    const loopMs = (t - ctx.currentTime + LOOP_GAP) * 1000;
    state.timer = setTimeout(scheduleLoop, loopMs);
  };

  const startSynth = () => {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    state.ctx = state.ctx || new Ctx();
    if (!state.master) {
      state.master = state.ctx.createGain();
      state.master.gain.value = state.muted ? 0 : VOLUME;
      state.master.connect(state.ctx.destination);
    }
    state.ctx.resume?.();
    if (!state.timer) scheduleLoop();
  };

  const startFile = (url) => {
    state.audioEl = state.audioEl || Object.assign(new Audio(url), { loop: true, volume: 0.5 });
    state.audioEl.muted = state.muted;
    return state.audioEl.play().catch(() => startSynth());
  };

  const updateToggle = () => {
    const btn = document.getElementById('btn-music-toggle');
    if (!btn) return;
    btn.textContent = state.muted ? '🔇' : '🔊';
    btn.setAttribute('aria-label', state.muted ? 'Activar música' : 'Silenciar música');
  };

  const play = () => {
    if (state.started) return;
    state.started = true;
    const url = App.config?.MUSIC_URL;
    if (url) startFile(url);
    else startSynth();
    document.getElementById('btn-music-toggle')?.classList.remove('hidden');
    updateToggle();
  };

  const toggleMute = () => {
    state.muted = !state.muted;
    if (state.master) state.master.gain.value = state.muted ? 0 : VOLUME;
    if (state.audioEl) state.audioEl.muted = state.muted;
    updateToggle();
  };

  const initIntro = () => {
    const overlay = document.getElementById('intro-overlay');
    const openBtn = document.getElementById('btn-open-invitation');
    document.getElementById('btn-music-toggle')?.addEventListener('click', toggleMute);

    const revealInvitation = () => {
      document.body.classList.add('is-open');
      if (!overlay) return;
      overlay.classList.add('is-leaving');
      setTimeout(() => overlay.remove(), 900);
    };

    if (!overlay || !openBtn) {
      document.body.classList.add('is-open');
      return;
    }

    document.body.classList.add('is-locked');
    openBtn.addEventListener('click', () => {
      document.body.classList.remove('is-locked');
      play(); // el clic es el gesto que permite reproducir audio en PC y móvil
      revealInvitation();
    });
  };

  // Pausar al salir de la pestaña (móvil) y reanudar al volver
  document.addEventListener('visibilitychange', () => {
    if (!state.started) return;
    if (document.hidden) {
      state.ctx?.suspend?.();
      state.audioEl?.pause();
    } else if (!state.muted || state.ctx) {
      state.ctx?.resume?.();
      state.audioEl?.play().catch(() => {});
    }
  });

  App.music = { play, toggleMute, initIntro };
})();
