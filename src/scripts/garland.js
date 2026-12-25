// The string of lights along the top of the desk: swags of wire between pins, with a bulb
// every few centimetres. A bulb rocks when the cursor brushes it. The twinkle is CSS.
(() => {
  const root = document.querySelector('[data-garland]');
  if (!root) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const NS = 'http://www.w3.org/2000/svg';
  // the same "random" string on every visit
  const rnd = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

  let bulbs = [], width = 0;
  function build() {
    const W = root.clientWidth;
    if (!W || W === width) return;
    width = W;
    const small = W <= 760;
    const swags = Math.max(2, Math.round(W / (small ? 190 : 330)));
    const step = W / swags, top = small ? 5 : 8, gap = small ? 44 : 62;
    root.replaceChildren();
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', W);
    svg.setAttribute('height', 80);
    root.append(svg);
    const pinY = (i) => top + (rnd(i, 1) - 0.5) * 6;
    let d = '';
    bulbs = [];
    for (let i = 0; i < swags; i++) {
      const x0 = i * step, x1 = x0 + step, y0 = pinY(i), y1 = pinY(i + 1);
      const sag = (small ? 17 : 34) * (0.8 + rnd(i, 2) * 0.45);
      const at = (t) => ({ x: x0 + step * t, y: y0 + (y1 - y0) * t + 4 * sag * t * (1 - t) });
      d += `${i ? '' : `M${x0} ${y0.toFixed(1)}`}Q${(x0 + x1) / 2} ${((y0 + y1) / 2 + 2 * sag).toFixed(1)} ${x1} ${y1.toFixed(1)}`;
      const n = Math.max(2, Math.round(step / gap));
      for (let k = 0; k < n; k++) {
        const p = at((k + 0.5) / n), id = i * 20 + k;
        const el = document.createElement('i');
        el.className = 'bulb';
        const a = (rnd(id, 3) - 0.5) * 44;
        el.style.cssText = `left:${p.x.toFixed(1)}px;top:${p.y.toFixed(1)}px;--beat:${(3 + rnd(id, 4) * 4).toFixed(2)}s;--late:-${(rnd(id, 5) * 7).toFixed(2)}s`;
        root.append(el);
        bulbs.push({ el, x: p.x, y: p.y, a, rest: a, v: 0 });
      }
    }
    for (const cls of ['garland__shade', 'garland__wire', 'garland__lit']) {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('class', cls);
      svg.append(path);
    }
    for (let i = 1; i < swags; i++) {
      const pin = document.createElement('i');
      pin.className = 'garland__pin';
      pin.style.cssText = `left:${(i * step).toFixed(1)}px;top:${pinY(i).toFixed(1)}px`;
      root.append(pin);
    }
    bulbs.forEach(draw);
    // snow.js lets the bulbs warm the snow around them
    root.bulbs = bulbs;
  }
  const draw = (b) => { b.el.style.transform = `rotate(${b.a.toFixed(1)}deg)`; };

  let raf = 0, last = 0;
  function step(now) {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    let busy = false;
    for (const b of bulbs) {
      if (b.a === b.rest && !b.v) continue;
      for (let i = 0; i < 4; i++) { b.v += (-130 * (b.a - b.rest) - 3.4 * b.v) * (dt / 4); b.a += b.v * (dt / 4); }
      if (Math.abs(b.a - b.rest) < 0.1 && Math.abs(b.v) < 1) { b.a = b.rest; b.v = 0; } else busy = true;
      draw(b);
    }
    raf = busy ? requestAnimationFrame(step) : 0;
  }
  let px = 0;
  addEventListener('pointermove', (e) => {
    const vx = e.clientX - px;
    px = e.clientX;
    if (reduce.matches || e.pointerType !== 'mouse') return;
    const y = e.clientY + scrollY - root.offsetTop;
    if (y < -10 || y > 90) return;
    for (const b of bulbs) {
      if (Math.abs(e.clientX - b.x) > 14 + Math.abs(vx) / 2 || Math.abs(y - b.y - 10) > 24) continue;
      b.v = Math.max(-420, Math.min(420, b.v - vx * 26));
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
    }
  }, { passive: true });

  build();
  addEventListener('resize', build);
})();
