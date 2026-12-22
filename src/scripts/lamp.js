// The lamp's pull chain: a verlet rope of beads hanging from the top bar.
// Pull it far enough, or just click it, and the lamp switches. The state lives on
// <html data-lamp> and in localStorage; desk.js listens for "lampchange".
(() => {
  const lamp = document.querySelector('[data-lamp-chain]');
  const knob = lamp && lamp.querySelector('[data-lamp-knob]');
  if (!knob) return;

  const LAMP_KEY = 'pliffdax:desk:lamp'; // also read in Base.astro before first paint
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  const isOn = () => root.dataset.lamp !== 'off';
  const sync = () => {
    knob.setAttribute('aria-pressed', String(isOn()));
    knob.title = isOn() ? 'Turn the lamp off' : 'Turn the lamp on';
  };
  const flick = () => {
    if (isOn()) root.dataset.lamp = 'off';
    else delete root.dataset.lamp;
    try { localStorage.setItem(LAMP_KEY, isOn() ? 'on' : 'off'); } catch {}
    sync();
    document.dispatchEvent(new CustomEvent('lampchange'));
  };

  // ---------------------------------------------------------------- rope
  const BEAD = 6;
  const GRAVITY = 2600;
  const PULL = 20; // how far past its length the chain clicks
  const REACH = 44; // and how far it stretches at most
  const DT = 1 / 120;

  let points = [], beads = [], length = 0;
  const build = () => {
    const want = parseFloat(getComputedStyle(lamp).getPropertyValue('--chain')) || 96;
    const n = Math.round(want / BEAD);
    if (points.length === n + 1) return;
    for (const el of beads) el.remove();
    length = n * BEAD;
    points = Array.from({ length: n + 1 }, (_, i) => ({ x: 0, y: i * BEAD, px: 0, py: i * BEAD }));
    beads = points.slice(0, -1).map(() => {
      const el = document.createElement('i');
      el.className = 'lamp__bead';
      lamp.insertBefore(el, knob);
      return el;
    });
  };

  const draw = () => {
    beads.forEach((el, i) => { el.style.transform = `translate(${points[i].x.toFixed(1)}px, ${points[i].y.toFixed(1)}px)`; });
    const end = points[points.length - 1], prev = points[points.length - 3];
    const lean = (Math.atan2(prev.x - end.x, end.y - prev.y) * 180) / Math.PI;
    knob.style.transform = `translate(${end.x.toFixed(1)}px, ${end.y.toFixed(1)}px) rotate(${lean.toFixed(1)}deg)`;
  };

  let raf = 0, last = 0, debt = 0, still = 0;
  let hold = null; // where the hand has the knob, in the lamp's coordinates
  const kick = () => {
    still = 0;
    if (raf || reduce.matches) return;
    last = performance.now();
    raf = requestAnimationFrame(step);
  };

  function tick() {
    const end = points.length - 1;
    for (let i = 1; i <= end; i++) {
      const p = points[i];
      const vx = (p.x - p.px) * 0.984, vy = (p.y - p.py) * 0.984;
      p.px = p.x; p.py = p.y;
      p.x += vx; p.y += vy + GRAVITY * DT * DT;
    }
    for (let k = 0; k < 24; k++) {
      if (hold) { points[end].x = hold.x; points[end].y = hold.y; }
      for (let i = 0; i < end; i++) {
        const a = points[i], b = points[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.001;
        const f = (d - BEAD) / d;
        const wa = i === 0 ? 0 : 0.5, wb = 1 - wa;
        a.x += dx * f * wa; a.y += dy * f * wa;
        b.x -= dx * f * wb; b.y -= dy * f * wb;
      }
    }
    if (hold) { points[end].x = hold.x; points[end].y = hold.y; }
  }

  function step(now) {
    debt = Math.min(0.05, debt + (now - last) / 1000);
    last = now;
    while (debt >= DT) { tick(); debt -= DT; }
    draw();
    const moving = points.some((p) => Math.abs(p.x - p.px) > 0.02 || Math.abs(p.y - p.py) > 0.2);
    still = moving || hold ? 0 : still + 1;
    raf = still > 20 ? 0 : requestAnimationFrame(step);
  }

  const nudge = (vx, from = 0) => {
    points.forEach((p, i) => { if (i > from) p.px -= (vx * i) / points.length; });
    kick();
  };

  // ---------------------------------------------------------------- hand
  let grab = null, skipClick = false;
  const local = (e) => {
    const r = lamp.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  knob.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || grab) return;
    skipClick = false;
    if (reduce.matches) return;
    const at = local(e), end = points[points.length - 1];
    grab = { id: e.pointerId, dx: end.x - at.x, dy: end.y - at.y, sx: e.clientX, sy: e.clientY, armed: true };
    knob.setPointerCapture(e.pointerId);
  });

  knob.addEventListener('pointermove', (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    if (!hold && Math.hypot(e.clientX - grab.sx, e.clientY - grab.sy) < 4) return;
    skipClick = true;
    const at = local(e);
    const x = at.x + grab.dx, y = at.y + grab.dy;
    const d = Math.hypot(x, y) || 1;
    // past its length the chain gives less and less
    const over = Math.max(0, d - length);
    const reach = Math.min(d, length) + REACH * (1 - Math.exp(-over / REACH));
    hold = { x: (x / d) * reach, y: (y / d) * reach };
    if (grab.armed && reach > length + PULL) { grab.armed = false; flick(); }
    else if (!grab.armed && reach < length + PULL * 0.4) grab.armed = true;
    kick();
  });

  const drop = (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    grab = null;
    hold = null;
    kick();
  };
  knob.addEventListener('pointerup', drop);
  knob.addEventListener('pointercancel', drop);
  knob.addEventListener('lostpointercapture', drop);

  // a click, or Enter / Space, gives the chain a short tug
  knob.addEventListener('click', () => {
    if (skipClick) { skipClick = false; return; }
    flick();
    if (reduce.matches) return;
    const end = points[points.length - 1];
    hold = { x: end.x, y: end.y + PULL * 0.7 };
    kick();
    setTimeout(() => { if (!grab) hold = null; }, 90);
  });

  // the cursor brushes the chain as it passes
  let seen = null;
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || grab || reduce.matches) return;
    const was = seen;
    seen = { x: e.clientX, y: e.clientY };
    if (!was || e.clientY > 180) return;
    const at = local(e), wasX = at.x - (e.clientX - was.x);
    const i = Math.round(at.y / BEAD);
    if (i < 2 || i >= points.length + 2) return;
    const p = points[Math.min(i, points.length - 1)];
    if ((wasX - p.x) * (at.x - p.x) < 0) nudge(Math.max(-1.6, Math.min(1.6, (at.x - wasX) * 0.07)));
  }, { passive: true });

  matchMedia('(max-width: 760px)').addEventListener('change', () => { build(); draw(); });

  lamp.hidden = false;
  build();
  draw();
  sync();
  setTimeout(() => nudge(1.1), 1500); // a small sway says "I'm here"
})();
