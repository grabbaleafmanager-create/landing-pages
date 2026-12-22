// Animated cigar smoke drawn on a canvas over the video.
(() => {
  const SETTINGS = {
    sources: [0.12, 0.88], // horizontal positions the smoke rises from (0 = left, 1 = right)
    rate: 14,              // puffs per second, per source
    opacity: 0.11,         // peak opacity of one puff
    rise: 90,              // upward speed, px per second
    life: 8,               // seconds a puff lasts
  };

  const canvas = document.getElementById('smoke');
  const ctx = canvas.getContext('2d');
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // Pre-render a few ragged puffs so each frame only has to stamp images.
  const sprites = Array.from({ length: 6 }, () => {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    for (let i = 0; i < 28; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.random() * size * 0.27;
      const x = size / 2 + Math.cos(angle) * dist;
      const y = size / 2 + Math.sin(angle) * dist;
      const r = size * (0.08 + Math.random() * 0.14);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, 'rgba(222, 220, 216, 0.22)');
      grad.addColorStop(1, 'rgba(222, 220, 216, 0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
    }
    return c;
  });

  let width = 0, height = 0;
  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  const puffs = [];
  function spawn(source, age = 0) {
    puffs.push({
      x: source * width + (Math.random() - 0.5) * 30,
      age,
      life: SETTINGS.life * (0.7 + Math.random() * 0.6),
      speed: SETTINGS.rise * (0.7 + Math.random() * 0.6),
      drift: (Math.random() - 0.5) * 24,
      phase: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.5,
      sprite: sprites[Math.floor(Math.random() * sprites.length)],
    });
  }

  // Start with smoke already in the air.
  for (const source of SETTINGS.sources) {
    for (let i = 0; i < SETTINGS.rate * SETTINGS.life; i++) spawn(source, i / SETTINGS.rate);
  }

  let last = performance.now();
  let due = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (window.scrollY >= height) return; // covered by the section below

    due += dt * SETTINGS.rate;
    while (due >= 1) {
      SETTINGS.sources.forEach((source) => spawn(source));
      due -= 1;
    }

    ctx.clearRect(0, 0, width, height);
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) { puffs.splice(i, 1); continue; }

      // Narrow stream at the bottom that curls and spreads as it rises.
      const sway = Math.sin(p.age * 1.1 + p.phase * 0.3 + now / 2400) * 90 * t;
      const x = p.x + sway + p.drift * p.age;
      const y = height + 20 - p.speed * p.age;
      const size = 40 + 380 * t;

      ctx.globalAlpha = Math.min(t * 8, 1) * (1 - t) ** 1.5 * SETTINGS.opacity * 3;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p.phase + p.spin * p.age);
      ctx.drawImage(p.sprite, -size / 2, -size / 2, size, size);
      ctx.restore();
    }
  }
  requestAnimationFrame(frame);
})();
