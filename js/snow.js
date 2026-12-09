(() => {
  const App = (window.InvitacionApp = window.InvitacionApp || {});

  const createFlake = (w, h) => ({
    x: Math.random() * w,
    y: Math.random() * h,
    r: Math.random() * 2.2 + 0.8,
    vy: Math.random() * 0.55 + 0.25,
    vx: (Math.random() - 0.5) * 0.3,
    alpha: Math.random() * 0.5 + 0.2,
    gold: Math.random() > 0.82,
  });

  const advanceFlake = (flake, w, h) => {
    const nextY = flake.y + flake.vy;
    const nextX = flake.x + flake.vx;
    return {
      ...flake,
      y: nextY > h ? -4 : nextY,
      x: nextY > h ? Math.random() * w : nextX > w ? 0 : nextX < 0 ? w : nextX,
    };
  };

  const drawFlake = (ctx, flake) => {
    ctx.beginPath();
    ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
    ctx.fillStyle = flake.gold ? `rgba(245, 200, 92, ${flake.alpha})` : `rgba(255, 255, 255, ${flake.alpha})`;
    ctx.fill();
  };

  const initSnow = () => {
    const canvas = document.getElementById('snow-canvas');
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const getSize = () => ({ w: window.innerWidth, h: window.innerHeight });

    let { w, h } = getSize();
    const resize = () => {
      ({ w, h } = getSize());
      canvas.width = w;
      canvas.height = h;
    };

    resize();
    window.addEventListener('resize', resize);

    let flakes = Array.from({ length: Math.min(50, Math.floor(w / 18)) }, () => createFlake(w, h));

    const frame = () => {
      ctx.clearRect(0, 0, w, h);
      flakes = flakes.map((flake) => {
        drawFlake(ctx, flake);
        return advanceFlake(flake, w, h);
      });
      requestAnimationFrame(frame);
    };

    frame();
  };

  App.snow = {
    initSnow,
  };
})();
