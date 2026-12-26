// Snow on the desk.
// - Ground: a height map (one number per ~3px cell) kept on the CPU and lit by a WebGL
//   shader from wherever the desk's light is. Pressing and dragging digs down to the
//   wood, a dragged card ploughs it and a card at rest leaves its print. It snows,
//   so every mark slowly fills up again.
// - Balls: a long stroke rolls the snow it digs up into a ball. It grows with what it picks
//   up, keeps rolling when let go, can be grabbed again, and bursts when thrown hard.
// - Air: flakes sink from the viewer to the desk. One that lands on a card melts there.
// Only the changed rectangle is uploaded and drawn again, so an untouched desk costs
// nothing but the flakes. Runs after desk.js and reads its bodies and light.
(() => {
  const ground = document.querySelector('[data-snow]');
  const air = document.querySelector('[data-flakes]');
  if (!ground || !air) return;
  const page = document.querySelector('.page');
  const desk = document.querySelector('[data-desk]');
  const engine = desk && desk.engine; // { bodies, light }
  const garland = document.querySelector('[data-garland]');
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const lampOn = () => root.dataset.lamp !== 'off';

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const rand = (lo, hi) => lo + Math.random() * (hi - lo);

  // ---------------------------------------------------------------- noise
  const hash = (x, y) => {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let u = x - xi, v = y - yi;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };

  // ---------------------------------------------------------------- height map
  const MAX = 4; // tallest pile; 1 is the usual depth
  let W = 0, H = 0, C = 3, gw = 0, gh = 0;
  let h = new Float32Array(0), rest = h, held = new Uint8Array(0), wall = new Uint32Array(0), bytes = held;
  let stamp = 0, healing = true;
  // changed cells since the last draw
  const dirty = { x0: 1e9, y0: 1e9, x1: -1, y1: -1 };
  const touch = (x0, y0, x1, y1) => {
    dirty.x0 = Math.min(dirty.x0, x0); dirty.y0 = Math.min(dirty.y0, y0);
    dirty.x1 = Math.max(dirty.x1, x1); dirty.y1 = Math.max(dirty.y1, y1);
  };
  const touchAll = () => touch(0, 0, gw - 1, gh - 1);

  // The big heading of /notes and /projects stands on swept wood: its box stays clear.
  function sweptBoxes() {
    if (!desk) return [];
    const top = page.getBoundingClientRect().top;
    return [...desk.querySelectorAll('.desk__shelf-head')].flatMap((el) => {
      const words = [...el.children].map((c) => {
        const range = document.createRange();
        range.selectNodeContents(c);
        return range.getBoundingClientRect(); // the words, not the full-width block
      }).filter((r) => r.width);
      if (!words.length) return [];
      return [{
        x0: Math.min(...words.map((r) => r.left)) - 22, y0: Math.min(...words.map((r) => r.top)) - top - 2,
        x1: Math.max(...words.map((r) => r.right)) + 22, y1: Math.max(...words.map((r) => r.bottom)) - top + 6,
      }];
    });
  }

  // How deep the snow lies when nobody touches it.
  function layRest() {
    const boxes = sweptBoxes();
    const barH = 56, narrow = W <= 760;
    for (let j = 0, i = 0; j < gh; j++) {
      const y = (j + 0.5) * C;
      for (let k = 0; k < gw; k++, i++) {
        const x = (k + 0.5) * C;
        const lump = noise(x / 46, y / 46) * 0.65 + noise(x / 13 + 9, y / 13) * 0.35;
        let v = 0.72 + noise(x / 170, y / 130) * 0.42 + lump * 0.16;
        // swept along the top, and melted in a half circle under the lamp
        v *= smooth(0, narrow ? 34 : 62, y - barH - (narrow ? 20 : 30) + (lump - 0.5) * 56);
        if (desk && !narrow) v *= smooth(0.72, 1.12, Math.hypot((x - W / 2) / 250, y / 178) + (lump - 0.5) * 0.36);
        for (const b of boxes) {
          const d = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1));
          if (d < 60) v *= smooth(4, 34, d + (lump - 0.5) * Math.min(d, 24) * 1.5);
        }
        rest[i] = v;
      }
    }
    writeYear();
  }

  // "2027", drawn with a finger where the desk is empty
  const DIGITS = {
    2: [[[0.03, 0.27], [0.12, 0.07], [0.33, 0], [0.54, 0.09], [0.57, 0.3], [0.42, 0.56], [0.2, 0.79], [0.01, 0.97], [0.24, 0.94], [0.44, 0.99], [0.66, 0.94]]],
    0: [[[0.36, 0.02], [0.14, 0.12], [0.02, 0.42], [0.06, 0.78], [0.27, 0.99], [0.5, 0.86], [0.6, 0.52], [0.53, 0.16], [0.33, 0.01], [0.2, 0.06]]],
    7: [[[0.01, 0.07], [0.3, 0.05], [0.62, 0.02]], [[0.62, 0.02], [0.46, 0.35], [0.32, 0.68], [0.25, 1.02]]],
  };
  function writeYear() {
    if (!desk || W <= 760 || desk.dataset.layout === 'tidy') return;
    const shelf = desk.dataset.layout === 'shelf';
    const dh = H - desk.offsetTop;
    const size = shelf ? clamp(dh * 0.24, 120, 230) : clamp(Math.min(dh * 0.15, W * 0.085), 74, 170);
    const cx = W * (shelf ? 0.5 : 0.572), cy = desk.offsetTop + dh * (shelf ? 0.74 : 0.505);
    const pitch = size * 0.92, tilt = -0.045, r = size * 0.088;
    const keep = h;
    h = rest;
    [2, 0, 2, 7].forEach((n, k) => {
      const ox = (k - 1.5) * pitch - size * 0.31, oy = -size / 2 + [0, 0.05, -0.02, 0.03][k] * size;
      for (const line of DIGITS[n]) {
        const at = (i) => line[clamp(i, 0, line.length - 1)];
        let px = null;
        for (let s = 0; s < line.length - 1; s++) for (let t = 0; t < 1; t += 0.05) {
          const [p0, p1, p2, p3] = [at(s - 1), at(s), at(s + 1), at(s + 2)];
          const q = [0, 1].map((c) => 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t * t * t));
          const x = ox + q[0] * size, y = oy + q[1] * size;
          const X = cx + x - y * tilt, Y = cy + y + x * tilt;
          if (px) dig(X, Y, r * (0.92 + noise(X / 20, Y / 20) * 0.2), 0.06, X - px[0], Y - px[1], 0.62);
          px = [X, Y];
        }
      }
    });
    h = keep;
  }

  // a round fingertip: scoops a bowl and pushes what was in it to the rim, mostly ahead
  function dig(x, y, r, floor, dx = 0, dy = 0, spill = 0.8, skipHeld = false) {
    const R = r * 1.75, len = Math.hypot(dx, dy) || 1;
    const x0 = Math.max(0, Math.floor((x - R) / C)), x1 = Math.min(gw - 1, Math.ceil((x + R) / C));
    const y0 = Math.max(0, Math.floor((y - R) / C)), y1 = Math.min(gh - 1, Math.ceil((y + R) / C));
    if (x0 > x1 || y0 > y1) return 0;
    let out = 0, sum = 0;
    for (let j = y0; j <= y1; j++) for (let k = x0; k <= x1; k++) {
      const d = Math.hypot((k + 0.5) * C - x, (j + 0.5) * C - y) / r;
      if (d >= 1) continue;
      const i = j * gw + k;
      if (skipHeld && held[i]) continue; // a ball rolls over the cards, not under them
      const bowl = floor + Math.max(0, h[i] - floor) * d * d * d;
      if (h[i] > bowl) { out += h[i] - bowl; h[i] = bowl; }
    }
    if (out < 0.02) return 0;
    const weight = (k, j) => {
      const ex = (k + 0.5) * C - x, ey = (j + 0.5) * C - y, d = Math.hypot(ex, ey) / r;
      if (d < 0.95 || d > 1.75) return 0;
      return (1 - Math.abs(d - 1.2) / 0.56) * (0.55 + 0.45 * ((ex * dx + ey * dy) / (len * d * r))) * (0.6 + hash(k, j) * 0.8);
    };
    for (let j = y0; j <= y1; j++) for (let k = x0; k <= x1; k++) sum += Math.max(0, weight(k, j));
    if (sum > 0) for (let j = y0; j <= y1; j++) for (let k = x0; k <= x1; k++) {
      const w = weight(k, j);
      if (w > 0) { const i = j * gw + k; h[i] = Math.min(MAX, h[i] + (out * spill * w) / sum); }
    }
    touch(x0, y0, x1, y1);
    healing = true;
    return out;
  }

  // piles steeper than snow can stand slide down; a card's edge holds them back
  function settle(x0, y0, x1, y1, times) {
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(gw - 2, x1); y1 = Math.min(gh - 2, y1);
    const T = 0.07 * C;
    for (let n = 0; n < times; n++) for (let j = y0; j <= y1; j++) for (let k = x0; k <= x1; k++) {
      const i = j * gw + k;
      if (wall[i] === stamp) continue;
      for (const o of [i + 1, i + gw]) {
        if (wall[o] === stamp) continue;
        const d = h[i] - h[o];
        if (d > T) { const m = (d - T) * 0.25; h[i] -= m; h[o] += m; }
        else if (d < -T) { const m = (-d - T) * 0.25; h[i] += m; h[o] -= m; }
      }
    }
    touch(x0, y0, x1 + 1, y1 + 1);
  }

  // Calls fn(cell, local x, local y) for the cells under a card lying at (x, y, r).
  function under(b, x, y, r, fn) {
    const oy = desk.offsetTop, ins = b.kind === 'projects' ? 22 : 0;
    const px = b.ox + x + b.w * 0.5, py = oy + b.oy + y + b.h * 0.4; // .item transform-origin
    const a = (r * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    const R = Math.hypot(b.w, b.h) * 0.62;
    const x0 = Math.max(0, Math.floor((px - R) / C)), x1 = Math.min(gw - 1, Math.ceil((px + R) / C));
    const y0 = Math.max(0, Math.floor((py - R) / C)), y1 = Math.min(gh - 1, Math.ceil((py + R) / C));
    for (let j = y0; j <= y1; j++) for (let k = x0; k <= x1; k++) {
      const dx = (k + 0.5) * C - px, dy = (j + 0.5) * C - py;
      const lx = cos * dx + sin * dy + b.w * 0.5, ly = -sin * dx + cos * dy + b.h * 0.4;
      if (lx > 1 && lx < b.w - 1 && ly > ins + 1 && ly < b.h - 1) fn(j * gw + k, lx, ly - ins, k, j);
    }
    return { x0, y0, x1, y1, cos, sin, h: b.h - ins };
  }

  const drop = (x, y, v) => {
    const k = Math.floor(x / C), j = Math.floor(y / C);
    if (k < 1 || j < 1 || k >= gw - 1 || j >= gh - 1) return;
    const i = j * gw + k;
    if (wall[i] === stamp) return;
    h[i] = Math.min(MAX, h[i] + v * 0.5);
    h[i + 1] += v * 0.125; h[i - 1] += v * 0.125; h[i + gw] += v * 0.125; h[i - gw] += v * 0.125;
  };

  // A dragged card is a shovel: what it runs over goes out through its leading edge.
  function plough(b, from) {
    const mx = b.x - from.x, my = b.y - from.y, len = Math.hypot(mx, my);
    if (len < 0.4) return;
    const n = Math.min(8, Math.ceil(len / 14)), ux = mx / len, uy = my / len;
    let moved = 0;
    for (let s = 1; s <= n; s++) {
      const x = from.x + (mx * s) / n, y = from.y + (my * s) / n;
      stamp++;
      const load = [];
      const box = under(b, x, y, b.r, (i, lx, ly, k, j) => {
        wall[i] = stamp;
        if (h[i] > 0.07) { load.push(k, j, lx, ly, h[i] - 0.05); h[i] = 0.05; }
      });
      const lux = box.cos * ux + box.sin * uy, luy = -box.sin * ux + box.cos * uy;
      for (let q = 0; q < load.length; q += 5) {
        const lx = load[q + 2], ly = load[q + 3], e = load[q + 4];
        const tx = lux > 1e-3 ? (b.w - lx) / lux : lux < -1e-3 ? -lx / lux : 1e9;
        const ty = luy > 1e-3 ? (box.h - ly) / luy : luy < -1e-3 ? -ly / luy : 1e9;
        const t = Math.min(tx, ty) + 2 + Math.random() * 15, side = (Math.random() - 0.5) * 16;
        drop((load[q] + 0.5) * C + ux * t - uy * side, (load[q + 1] + 0.5) * C + uy * t + ux * side, e * 0.8);
        moved += e;
        if (Math.random() < 0.004 * Math.min(1, len / 20)) {
          puff((load[q] + 0.5) * C + ux * t, (load[q + 1] + 0.5) * C + uy * t, ux * len * 9, uy * len * 9);
        }
      }
      if (load.length) settle(box.x0 - 12, box.y0 - 12, box.x1 + 12, box.y1 + 12, 3);
    }
    if (moved) healing = true;
  }

  // Cards at rest press the snow flat; it doesn't fill up again while they lie there.
  function press() {
    held.fill(0);
    for (const b of engine.bodies) {
      if (!b.lying) continue;
      const cx = b.ox + b.x + b.w / 2, cy = desk.offsetTop + b.oy + b.y + b.h / 2;
      const box = under(b, b.x, b.y, b.r, (i, lx, ly, k, j) => {
        held[i] = 1;
        // the paper's very edge doesn't press: no pit peeks out from under it
        const edge = Math.min(lx, ly, b.w - lx, b.h - ly);
        const flat = 0.3 + Math.max(0, h[i] - 0.3) * (1 - smooth(3, 15, edge));
        if (h[i] <= flat) return;
        const e = h[i] - flat;
        h[i] = flat;
        if (edge > 18) return;
        // a low rim where the edge came down
        const X = (k + 0.5) * C, Y = (j + 0.5) * C, d = Math.hypot(X - cx, Y - cy) || 1;
        const t = edge + 5 + Math.random() * 6;
        drop(X + ((X - cx) / d) * t * 1.3, Y + ((Y - cy) / d) * t * 1.3, e * 0.22);
      });
      touch(box.x0, box.y0, box.x1, box.y1);
    }
  }

  function watchCards() {
    if (!engine) return;
    let changed = false;
    for (const b of engine.bodies) {
      const speed = Math.hypot(b.v.x, b.v.y);
      const lying = !b.held && !b.away && !b.hid && !b.rest && speed < 30 && Math.hypot(b.t.x - b.x, b.t.y - b.y) < 3;
      const was = b.was;
      // under the hand, and while it still slides after the throw
      if (b.held) b.slides = true;
      else if (lying || b.away || b.rest || b.hid) { if (b.slides && was) plough(b, was); b.slides = false; }
      if (b.slides && was) plough(b, was);
      const key = lying ? `${Math.round(b.x)} ${Math.round(b.y)} ${Math.round(b.r)} ${b.w} ${b.h}` : '';
      if (key !== b.print) { b.print = key; b.lying = lying; changed = true; }
      b.was = { x: b.x, y: b.y };
    }
    if (changed) press();
  }

  // It keeps snowing: marks fill up, heaps sink.
  function heal(dt) {
    if (!healing) return;
    const up = dt / 70, down = dt / 24, melt = dt / 0.9;
    let x0 = gw, y0 = gh, x1 = -1, y1 = -1;
    const salt = (Math.random() * 1024) | 0;
    for (let j = 0, i = 0; j < gh; j++) for (let k = 0; k < gw; k++, i++) {
      const d = rest[i] - h[i];
      if (held[i] || (d < 0.012 && d > -0.012)) continue;
      const speck = ((Math.imul(i + salt, 40503) >>> 6) & 255) / 128; // 0..2, so it fills in specks
      h[i] += d * (d > 0 ? up * speck : rest[i] < 0.1 ? melt : down);
      if (k < x0) x0 = k; if (k > x1) x1 = k; if (j < y0) y0 = j; if (j > y1) y1 = j;
    }
    healing = x1 >= 0;
    if (healing) touch(x0, y0, x1, y1);
  }

  // ---------------------------------------------------------------- lighting
  const VERT = `#version 300 es
    in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;
  const FRAG = `#version 300 es
    precision highp float;
    uniform sampler2D heights, grain;
    uniform vec2 cells, size;
    uniform float cell, scale, spread;
    uniform vec3 lamp;
    uniform vec2 bulbs[40];
    uniform int lit;
    out vec4 color;
    const float DEPTH = 15.; // px of snow at height 1

    float raw(vec2 uv) { vec2 t = texture(heights, uv).rg; return (t.r * 256. + t.g) * ${(MAX * 255 / 65535).toFixed(8)}; }
    // cubic B-spline in four bilinear reads: no facets between cells
    float height(vec2 p) {
      vec2 q = p / cell - .5, i = floor(q), f = q - i;
      vec2 w0 = (1. - f) * (1. - f) * (1. - f) / 6.;
      vec2 w1 = 2. / 3. - f * f * (1. - f * .5);
      vec2 w3 = f * f * f / 6., w2 = 1. - w0 - w1 - w3;
      vec2 g0 = w0 + w1, g1 = w2 + w3;
      vec2 a = (i - .5 + w1 / g0) / cells, b = (i + 1.5 + w3 / g1) / cells;
      return g0.y * (g0.x * raw(a) + g1.x * raw(vec2(b.x, a.y))) + g1.y * (g0.x * raw(vec2(a.x, b.y)) + g1.x * raw(b));
    }

    void main() {
      vec2 p = vec2(gl_FragCoord.x, size.y * scale - gl_FragCoord.y) / scale;
      float h = height(p);
      vec4 g = texture(grain, p / 256.), g2 = texture(grain, p / 611. + .37);
      float body = smoothstep(.02, .35, h);

      const float E = 1.6;
      vec2 slope = vec2(height(p + vec2(E, 0.)) - height(p - vec2(E, 0.)), height(p + vec2(0., E)) - height(p - vec2(0., E))) * DEPTH / (2. * E);
      const float T = 1. / 256.;
      vec2 fine = vec2(texture(grain, p / 256. + vec2(T, 0.)).r - g.r, texture(grain, p / 256. + vec2(0., T)).r - g.r) * .8
                + vec2(texture(grain, p / 611. + .37 + vec2(T, 0.)).g - g2.g, texture(grain, p / 611. + .37 + vec2(0., T)).g - g2.g) * 1.3;
      vec3 n = normalize(vec3(-slope - fine * body, 1.));

      vec3 toLamp = lamp - vec3(p, h * DEPTH);
      float away = length(toLamp.xy);
      vec3 l = normalize(vec3(toLamp.xy, max(lamp.z, away * .42)));

      // what stands between this spot and the light
      vec2 dir = toLamp.xy / max(away, 1.);
      float climb = l.z / max(length(l.xy), .05), shade = 0.;
      for (int i = 1; i <= 6; i++) {
        float t = float(i) * 4.6 - 2.5 + g.b * 3.;
        shade = max(shade, (raw((p + dir * t) / (cells * cell)) - h) * DEPTH - t * climb);
      }
      shade = smoothstep(0., 5., shade);

      // hollows see less of the sky
      float r = 13.;
      vec2 k = 1. / (cells * cell);
      float around = (raw((p + vec2(r, 0.)) * k) + raw((p - vec2(r, 0.)) * k) + raw((p + vec2(0., r)) * k) + raw((p - vec2(0., r)) * k)) * .25;
      float open = clamp(1. - (around - h) * .75, .38, 1.12);

      float fall = 1. / (1. + pow(away / spread, 2.6));
      float key = max(dot(n, l), 0.);
      vec3 light = vec3(.056, .098, .205) * open * (.8 + .2 * n.z)
                 + vec3(1., .82, .6) * fall * 1.05 * key * (1. - shade * .85);
      for (int i = 0; i < lit; i++) {
        vec2 d = bulbs[i] - p;
        light += vec3(1., .5, .16) * .34 * exp(-dot(d, d) / 2600.) * (.35 + .65 * max(dot(n, normalize(vec3(d, 26.))), 0.));
      }
      // single crystals that catch the lamp
      vec3 facet = normalize(vec3(g.ba * 2. - 1., .8));
      float glint = smoothstep(.988, 1., dot(facet, normalize(l + vec3(0., 0., 1.))));
      vec3 snow = light * vec3(.95, .965, 1.) + glint * fall * vec3(1., .9, .76) * .5 * (1. - shade);

      vec2 c = p / size - .5;
      snow *= 1. - .5 * smoothstep(.36, .72, length(c * vec2(1., .82)));
      snow = pow(snow / (1. + snow * .18), vec3(1. / 2.2));
      snow += (g.b - .5) / 180.;

      float a = smoothstep(.05, .23, h + (g.r - .5) * .06 + (g2.g - .5) * .15);
      color = vec4(snow * a, a + (1. - a) * shade * .5);
    }`;

  const FLAKE_VERT = `#version 300 es
    in vec4 f; in vec2 m; uniform vec2 view; uniform float scale; uniform vec3 warm;
    out float alpha, kind; out vec3 tint; out vec2 turn; out float edge;
    void main() {
      gl_Position = vec4(f.x / view.x * 2. - 1., 1. - f.y / view.y * 2., 0., 1.);
      gl_PointSize = max(f.z * scale, 1.5);
      alpha = f.w; kind = m.x; turn = vec2(cos(m.y), sin(m.y));
      edge = 1.5 / gl_PointSize;
      tint = mix(vec3(.84, .89, 1.), vec3(1., .9, .76), warm.z / (1. + pow(distance(f.xy, warm.xy) / 420., 2.)));
    }`;
  const FLAKE_FRAG = `#version 300 es
    precision mediump float;
    in float alpha, kind; in vec3 tint; in vec2 turn; in float edge; out vec4 color;
    void main() {
      vec2 p = gl_PointCoord * 2. - 1.;
      float r = length(p), a;
      if (kind > .5) { // a crystal: six arms, each with a pair of twigs
        p = mat2(turn.x, -turn.y, turn.y, turn.x) * p;
        float s = 1.0472, t = mod(atan(p.y, p.x) + s * .5, s) - s * .5;
        vec2 q = r * vec2(cos(t), abs(sin(t)));
        float w = .045 + edge;
        a = smoothstep(w, w * .3, q.y) * step(q.x, .92);
        a = max(a, smoothstep(w, w * .3, abs(q.y - (q.x - .5) * .8)) * step(.5, q.x) * step(q.x, .78));
        a = max(a, smoothstep(w, w * .3, abs(q.y - (q.x - .22) * .8)) * step(.22, q.x) * step(q.x, .42));
      } else a = smoothstep(1., kind < -.5 ? .0 : .45, r);
      a *= alpha;
      color = vec4(tint * a, a);
    }`;

  // One ball: a lit, lumpy sphere and the shadow it throws, in units of its radius.
  const BALL_REACH = 2.5;
  const BALL_VERT = `#version 300 es
    uniform vec2 view, at; uniform float r; out vec2 p;
    void main() {
      p = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * ${BALL_REACH.toFixed(1)};
      vec2 q = (at + p * r) / view;
      gl_Position = vec4(q.x * 2. - 1., 1. - q.y * 2., 0., 1.);
    }`;
  const BALL_FRAG = `#version 300 es
    precision highp float;
    uniform float r, spread, seed;
    uniform vec3 lamp; // from the ball's centre, px
    uniform mat3 turn;
    in vec2 p; out vec4 color;

    float hash(vec3 c) { c = fract(c * vec3(.1031, .1030, .0973)); c += dot(c, c.yxz + 33.33); return fract((c.x + c.y) * c.z); }
    float noise(vec3 x) {
      vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
      vec2 o = vec2(0., 1.);
      return mix(mix(mix(hash(i), hash(i + o.yxx), f.x), mix(hash(i + o.xyx), hash(i + o.yyx), f.x), f.y),
                 mix(mix(hash(i + o.xxy), hash(i + o.yxy), f.x), mix(hash(i + o.xyy), hash(i + o.yyy), f.x), f.y), f.z);
    }
    // packed snow: broad dents that grow with the ball, clods and grain that don't
    float crust(vec3 b) {
      vec3 q = b * r + seed;
      return noise(b * 2.3 + seed) * r * .085 + noise(q / 11.) * 3.4 + noise(q / 3.6) * 1.1;
    }

    void main() {
      float d = length(p), away = length(lamp.xy);
      vec2 dir = lamp.xy / max(away, 1.);

      // the shadow: from the foot of the ball away from the light
      float len = clamp(away / max(lamp.z, 1.) * .55, .22, .95);
      float along = clamp(dot(p, -dir), 0., len);
      float dark = (1. - smoothstep(.62, 1.34 + along * .25, length(p + dir * along))) * .62;
      vec4 under = vec4(vec3(.035, .047, .133) * dark, dark);

      vec3 rim = transpose(turn) * vec3(p / max(d, .001), 0.);
      float R = .97 + (crust(rim) / r - .075) * .5;
      float e = d / R, soft = 1.2 / r;
      float a = 1. - smoothstep(1. - soft, 1. + soft, e);
      if (a <= 0.) { color = under; return; }

      vec3 n = vec3(p / R, sqrt(max(0., 1. - e * e)));
      vec3 b = transpose(turn) * n;
      float E = 1.3 / r, h = crust(b);
      vec3 g = vec3(crust(b + vec3(E, 0., 0.)), crust(b + vec3(0., E, 0.)), crust(b + vec3(0., 0., E))) - h;
      g = turn * (g / 1.3);
      vec3 m = normalize(n - (g - n * dot(g, n)) * .8);

      vec3 to = lamp - n * r;
      vec3 l = normalize(vec3(to.xy, max(to.z, length(to.xy) * .42)));
      float fall = 1. / (1. + pow(away / spread, 2.6));
      float key = max(dot(m, l), 0.) * smoothstep(-.15, .35, dot(n, l));
      float dent = smoothstep(-.02, .1, h / r);
      vec3 light = vec3(.056, .098, .205) * (.5 + .62 * n.z) * (.7 + .3 * dent)
                 + vec3(.05, .06, .1) * max(dot(m, normalize(vec3(-.3, -.6, .7))), 0.)
                 + vec3(1., .82, .6) * fall * 1.2 * key;
      vec3 snow = light * vec3(.95, .965, 1.);
      snow = pow(snow / (1. + snow * .18), vec3(1. / 2.2));
      snow += (hash(vec3(gl_FragCoord.xy, 1.)) - .5) / 180.;
      color = vec4(snow * a, a) + under * (1. - a);
    }`;

  function program(gl, vert, frag) {
    const pr = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(pr, s);
    }
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) console.error('snow:', gl.getProgramInfoLog(pr), gl.getAttachedShaders(pr).map((s) => gl.getShaderInfoLog(s)).join(''));
      return null;
    }
    gl.useProgram(pr);
    const u = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (o[k] = gl.getUniformLocation(pr, k))) });
    return { pr, u };
  }

  // a tile of grain: two scales of lumps, a dither value, a random facet
  function grainTile() {
    const n = 256, px = new Uint8Array(n * n * 4);
    const wrap = (x, y, s) => { // value noise that repeats every 256px
      const m = n / s, xi = Math.floor(x / s), yi = Math.floor(y / s);
      let u = x / s - xi, v = y / s - yi;
      u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      const at = (i, j) => hash(((i % m) + m) % m + s * 977, ((j % m) + m) % m);
      return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
    };
    for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) {
      px[i] = 255 * (wrap(x, y, 2) * 0.5 + wrap(x, y, 4) * 0.5);
      px[i + 1] = 255 * (wrap(x, y, 8) * 0.6 + wrap(x, y, 16) * 0.4);
      px[i + 2] = 255 * hash(x, y + 5000);
      px[i + 3] = 255 * hash(x + 7000, y);
    }
    return px;
  }

  let G = null, A = null, scale = 1;
  function initGround() {
    const gl = ground.getContext('webgl2', { alpha: true, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    const p = gl && program(gl, VERT, FRAG);
    if (!p) return null;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p.pr, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const tex = (unit, repeat) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    };
    tex(1, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, grainTile());
    gl.uniform1i(p.u.grain, 1);
    tex(0, false);
    gl.uniform1i(p.u.heights, 0);
    gl.enable(gl.SCISSOR_TEST);
    return { gl, u: p.u, fresh: true };
  }

  const lampAt = () => {
    if (!lampOn() && engine) return [engine.light.x, engine.light.y + desk.offsetTop, 105];
    return [W / 2, -30, 250];
  };
  let shone = '';

  function drawGround() {
    if (!G) return;
    const lamp = lampAt(), now = lamp.map((v) => Math.round(v)).join();
    if (now !== shone) { shone = now; touchAll(); }
    if (dirty.x1 < 0) return;
    const { gl, u } = G;
    const y0 = clamp(dirty.y0, 0, gh - 1), y1 = clamp(dirty.y1, 0, gh - 1);
    for (let i = y0 * gw, e = (y1 + 1) * gw; i < e; i++) {
      const v = (clamp(h[i], 0, MAX) / MAX) * 65535;
      bytes[i * 2] = v >> 8; bytes[i * 2 + 1] = v & 255;
    }
    if (G.fresh) {
      gl.viewport(0, 0, ground.width, ground.height);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, gw, gh, 0, gl.RG, gl.UNSIGNED_BYTE, bytes);
      gl.uniform2f(u.cells, gw, gh);
      gl.uniform2f(u.size, W, H);
      gl.uniform1f(u.cell, C);
      gl.uniform1f(u.scale, scale);
      gl.uniform1f(u.spread, clamp(W * 0.31, 250, 620));
      const bulbs = (garland && garland.bulbs) || [];
      const pts = bulbs.slice(0, 40).flatMap((b) => [b.x, garland.offsetTop + b.y + 12]);
      gl.uniform1i(u.lit, pts.length / 2);
      if (pts.length) gl.uniform2fv(u.bulbs, new Float32Array(pts));
      G.fresh = false;
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y0, gw, y1 - y0 + 1, gl.RG, gl.UNSIGNED_BYTE, bytes.subarray(y0 * gw * 2, (y1 + 1) * gw * 2));
    }
    gl.uniform3f(u.lamp, ...lamp);
    // neighbours see a change too: shadows reach ~28px
    const pad = 32, s = scale;
    const X0 = Math.floor((dirty.x0 * C - pad) * s), X1 = Math.ceil(((dirty.x1 + 1) * C + pad) * s);
    const Y0 = Math.floor((dirty.y0 * C - pad) * s), Y1 = Math.ceil(((dirty.y1 + 1) * C + pad) * s);
    gl.scissor(X0, ground.height - Y1, X1 - X0, Y1 - Y0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    dirty.x0 = dirty.y0 = 1e9; dirty.x1 = dirty.y1 = -1;
  }

  // ---------------------------------------------------------------- size
  let lastLayout = '';
  function fit() {
    const w = desk ? page.clientWidth : innerWidth;
    const t = desk ? page.offsetHeight : innerHeight;
    const boxes = desk ? `${desk.dataset.layout} ${desk.dataset.view}` : '';
    const same = w === W && t === H;
    if (!w || (same && boxes === lastLayout)) return;
    lastLayout = boxes;
    if (!same) {
      const old = { h, gw, gh, C, W };
      W = w; H = t;
      C = Math.max(3, Math.sqrt((W * H) / 230000));
      gw = Math.ceil(W / C); gh = Math.ceil(H / C);
      const n = gw * gh;
      h = new Float32Array(n); rest = new Float32Array(n);
      held = new Uint8Array(n); wall = new Uint32Array(n); bytes = new Uint8Array(n * 2);
      layRest();
      h.set(rest);
      // the page got longer or shorter: keep the snow that is on screen as it was
      if (old.W === W) for (let j = 0; j < gh; j++) for (let k = 0; k < gw; k++) {
        const a = Math.floor(((j + 0.5) * C) / old.C), b = Math.floor(((k + 0.5) * C) / old.C);
        if (a < old.gh && b < old.gw) h[j * gw + k] = old.h[a * old.gw + b];
      }
      scale = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(3.4e6 / (W * H)));
      ground.width = Math.round(W * scale); ground.height = Math.round(H * scale);
      ground.style.width = `${W}px`; ground.style.height = `${H}px`;
      if (G) G.fresh = true;
    } else layRest();
    if (engine) for (const b of engine.bodies) b.print = null; // press again
    for (const b of balls) { b.x = clamp(b.x, 0, W); b.y = clamp(b.y, TOP, H); }
    healing = true;
    touchAll();
  }

  // ---------------------------------------------------------------- air
  let vw = 0, vh = 0, flakes = [], data = new Float32Array(0);
  function initAir() {
    const gl = air.getContext('webgl2', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
    const p = gl && program(gl, FLAKE_VERT, FLAKE_FRAG);
    if (!p) return null;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    for (const [name, size, at] of [['f', 4, 0], ['m', 2, 16]]) {
      const loc = gl.getAttribLocation(p.pr, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 24, at);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // the balls take no attributes: their own empty vertex array keeps the flakes' one apart
    return { gl, u: p.u, pr: p.pr, ball: program(gl, BALL_VERT, BALL_FRAG), none: gl.createVertexArray() };
  }

  function fresh(f, anywhere) {
    f.life = rand(4.5, 10);
    f.age = anywhere ? rand(0, f.life) : 0;
    f.near = Math.random() ** 2.2; // how close to the viewer it starts
    f.vy = 26 + f.near * 46 + rand(0, 16);
    f.x = rand(-0.05, 1.05) * vw;
    f.y = rand(-0.35, 0.95) * vh;
    f.crystal = f.near > 0.3 && Math.random() < 0.2;
    f.size = f.crystal ? 11 + f.near * 8 : 3.4 + f.near * 13;
    f.phase = rand(0, 7); f.spin = rand(-0.7, 0.7);
    f.kx = f.ky = 0;
    f.card = null; f.dust = false;
    return f;
  }
  const dust = [];
  // powder thrown up by a card, in page coordinates
  function puff(x, y, vx, vy) {
    if (reduce.matches || dust.length > 160) return;
    dust.push({ x, y: y - (desk ? scrollY : 0), kx: vx * rand(0.3, 1) + rand(-50, 50), ky: vy * rand(0.3, 1) + rand(-50, 50), age: 0, life: rand(0.4, 1.1), size: rand(2, 7) });
  }

  function fitAir() {
    vw = innerWidth; vh = innerHeight;
    const s = Math.min(devicePixelRatio || 1, 2);
    air.width = Math.round(vw * s); air.height = Math.round(vh * s);
    const n = reduce.matches ? 0 : Math.round(clamp((vw * vh) / 8200, 46, 190));
    while (flakes.length < n) flakes.push(fresh({}, true));
    flakes.length = n;
    data = new Float32Array((n + 170) * 6);
    if (A) {
      A.gl.viewport(0, 0, air.width, air.height);
      if (A.ball) {
        A.gl.useProgram(A.ball.pr);
        A.gl.uniform2f(A.ball.u.view, vw, vh);
      }
      A.gl.useProgram(A.pr);
      A.gl.uniform2f(A.u.view, vw, vh);
      A.gl.uniform1f(A.u.scale, s);
    }
  }

  const cardAt = (x, y) => {
    let top = null;
    if (engine) for (const b of engine.bodies) {
      if (b.hid || b.away || (top && top.b.z > b.z)) continue;
      const dx = x - (b.ox + b.x + b.w * 0.5), dy = y - (b.oy + b.y + b.h * 0.4);
      const a = (b.r * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
      const lx = cos * dx + sin * dy, ly = -sin * dx + cos * dy;
      if (Math.abs(lx) < b.w * 0.5 - 3 && ly > -b.h * 0.4 + 3 && ly < b.h * 0.6 - 3) top = { b, lx, ly };
    }
    return top;
  };

  const wind = { x: 0, y: 0, vx: 0, vy: 0 };
  function drawAir(dt, now) {
    if (!A) return;
    const { gl, u } = A;
    const deskY = desk ? desk.offsetTop - scrollY : 0;
    const gust = Math.sin(now / 5200) * 9 + Math.sin(now / 1900) * 4;
    const blow = Math.hypot(wind.vx, wind.vy) > 60;
    let n = 0;
    const put = (x, y, size, alpha, kind, turn) => {
      data[n++] = x; data[n++] = y; data[n++] = size; data[n++] = alpha; data[n++] = kind; data[n++] = turn;
    };
    for (const f of flakes) {
      f.age += dt;
      const t = f.age / f.life;
      if (f.card) { // melting on a card
        const b = f.card, thrown = b.hid || b.away || Math.hypot(b.v.x, b.v.y) > 260;
        const a = (b.r * Math.PI) / 180, cos = Math.cos(a) * b.s, sin = Math.sin(a) * b.s;
        f.x = b.ox + b.x + b.w * 0.5 + cos * f.lx - sin * f.ly;
        f.y = deskY + b.oy + b.y + b.h * 0.4 + sin * f.lx + cos * f.ly;
        if (thrown || t >= 1) { fresh(f); continue; }
        put(f.x, f.y, f.size * (1 - t * 0.5), 0.95 * (1 - t * t), 0, 0);
        continue;
      }
      const sink = 1 - t; // height above the desk
      if (blow) {
        const d = Math.hypot(f.x - wind.x, f.y - wind.y);
        if (d < 130) { const k = (1 - d / 130) * dt * 5 * (0.4 + sink); f.kx += wind.vx * k * 0.55; f.ky += wind.vy * k * 0.55; }
      }
      const drag = Math.exp(-dt * 1.8);
      f.kx *= drag; f.ky *= drag;
      f.x += (gust * (0.4 + f.near) + Math.sin(now / 900 + f.phase) * (6 + f.near * 12) + f.kx) * dt;
      f.y += (f.vy * (0.35 + 0.65 * sink) + f.ky) * dt;
      if (f.x < -30) f.x += vw + 60; else if (f.x > vw + 30) f.x -= vw + 60;
      if (t >= 1 || f.y > vh + 20) {
        const on = desk && f.y < vh && cardAt(f.x, f.y - deskY);
        if (on) {
          f.card = on.b; f.lx = on.lx; f.ly = on.ly; f.age = 0; f.life = rand(2.5, 6);
          f.size = f.landed;
          continue;
        }
        const i = Math.floor((f.y + (desk ? scrollY : 0)) / C) * gw + Math.floor(f.x / C);
        if (f.x > 0 && f.x < W && i > gw && i < h.length - gw && !held[i] && h[i] < rest[i] - 0.05) {
          const k = i % gw, j = (i / gw) | 0;
          h[i] += 0.16; h[i + 1] += 0.06; h[i - 1] += 0.06; h[i + gw] += 0.06; h[i - gw] += 0.06;
          touch(Math.max(0, k - 1), j - 1, Math.min(gw - 1, k + 1), j + 1);
          healing = true;
        }
        fresh(f);
        continue;
      }
      // bigger, softer and fainter the higher it is
      f.landed = f.crystal ? 3.4 : 2.2 + f.near * 1.2;
      const size = f.landed + (f.size - f.landed) * sink;
      const alpha = Math.min(1, f.age * 1.6) * (f.crystal ? 0.7 : 0.92 - f.near * sink * 0.5);
      put(f.x, f.y, size, alpha, f.crystal && size > 7 ? 1 : f.near * sink > 0.3 ? -1 : 0, f.phase + now * 0.001 * f.spin);
    }
    for (let i = dust.length - 1; i >= 0; i--) {
      const f = dust[i];
      f.age += dt;
      if (f.age >= f.life) { dust.splice(i, 1); continue; }
      const drag = Math.exp(-dt * 4);
      f.kx *= drag; f.ky *= drag;
      f.x += f.kx * dt; f.y += f.ky * dt;
      put(f.x, f.y, f.size, 0.8 * (1 - f.age / f.life), f.size > 4 ? -1 : 0, 0);
    }
    const fade = Math.exp(-dt * 7);
    wind.vx *= fade; wind.vy *= fade;
    gl.clear(gl.COLOR_BUFFER_BIT);
    drawBalls();
    gl.uniform3f(u.warm, vw / 2, desk ? -scrollY : 0, lampOn() ? 1 : 0.4);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.POINTS, 0, n / 6);
  }

  // ---------------------------------------------------------------- snowballs
  const DEPTH = 15; // px of snow at height 1, as in the ground shader
  const BORN = 15; // radius at which a stroke's snow becomes a ball
  const TOP = 60; // the wood above this line belongs to the bar and the lights
  const balls = [];
  const volume = (r) => (4 / 3) * Math.PI * r ** 3;
  const biggest = () => clamp(Math.min(vw, vh) * 0.21, 70, 180);

  function makeBall(x, y, vol) {
    if (balls.length >= 9) burst(balls.find((b) => !b.held) || balls[0], 0, 0);
    const b = {
      x, y, vx: 0, vy: 0, vol, r: Math.cbrt(vol / volume(1)), show: 0, held: false, seed: rand(0, 90),
      turn: [1, 0, 0, 0, 1, 0, 0, 0, 1], // columns: where the ball's own axes point now
    };
    balls.push(b);
    return b;
  }

  // Moves a ball over the snow: it turns by the distance covered and packs on what it digs up.
  function rollBall(b, x, y) {
    x = clamp(x, b.r * 0.5, Math.max(b.r * 0.5, W - b.r * 0.5));
    y = clamp(y, TOP + b.r * 0.6, Math.max(TOP + b.r * 0.6, H - b.r * 0.5));
    const dx = x - b.x, dy = y - b.y, len = Math.hypot(dx, dy);
    if (len < 0.01) return;
    const ux = dx / len, uy = dy / len, a = len / b.r, cos = Math.cos(a), sin = Math.sin(a), t = b.turn;
    for (let c = 0; c < 9; c += 3) { // the top of the ball goes where the ball goes
      const z = t[c + 2], u = t[c] * ux + t[c + 1] * uy, u2 = u * cos + z * sin;
      t[c] += (u2 - u) * ux; t[c + 1] += (u2 - u) * uy; t[c + 2] = z * cos - u * sin;
      const k = 1 / Math.hypot(t[c], t[c + 1], t[c + 2]);
      t[c] *= k; t[c + 1] *= k; t[c + 2] *= k;
    }
    const full = b.r >= biggest(), track = b.r * 0.66;
    const n = clamp(Math.ceil(len / (track * 0.45)), 1, 40);
    let got = 0;
    for (let s = 1; s <= n; s++) got += dig(b.x + (dx * s) / n, b.y + (dy * s) / n, track, 0.07, dx, dy, full ? 0.85 : 0.18, true);
    if (got && !full) {
      b.vol += got * C * C * DEPTH * 0.82 * 1.5; // a bit more than it digs: big balls are the fun
      b.r = Math.cbrt(b.vol / volume(1));
    }
    const R = track * 1.8, x0 = Math.min(x, b.x) - R, y0 = Math.min(y, b.y) - R;
    stamp++;
    if (got) settle(Math.floor(x0 / C), Math.floor(y0 / C), Math.ceil((x0 + Math.abs(dx) + R * 2) / C), Math.ceil((y0 + Math.abs(dy) + R * 2) / C), 1);
    b.x = x; b.y = y;
  }

  // Falls apart into powder and a heap.
  function burst(b, vx, vy) {
    balls.splice(balls.indexOf(b), 1);
    const R = b.r * 1.5, k0 = Math.floor(b.x / C), j0 = Math.floor(b.y / C), n = Math.ceil(R / C);
    for (let j = Math.max(1, j0 - n); j <= Math.min(gh - 2, j0 + n); j++) for (let k = Math.max(1, k0 - n); k <= Math.min(gw - 2, k0 + n); k++) {
      const d = Math.hypot(k - k0, j - j0) * C / R, i = j * gw + k;
      if (d < 1 && !held[i]) h[i] = Math.min(MAX, h[i] + (1 - d * d) * (0.35 + hash(k, j) * 0.9) * Math.min(1.5, b.r / 45));
    }
    stamp++;
    settle(k0 - n - 3, j0 - n - 3, k0 + n + 3, j0 + n + 3, 3);
    healing = true;
    for (let i = 0; i < 26 + b.r * 0.5; i++) {
      const a = rand(0, 6.283), q = Math.sqrt(Math.random()) * b.r;
      puff(b.x + Math.cos(a) * q, b.y + Math.sin(a) * q, vx * 0.5 + Math.cos(a) * b.r * 7, vy * 0.5 + Math.sin(a) * b.r * 7);
    }
  }

  function stepBalls(dt) {
    for (const b of [...balls]) {
      b.show += (b.r - b.show) * (1 - Math.exp(-dt * 14));
      if (b.r - b.show < 0.05) b.show = b.r;
      if (b.held) continue;
      const v = Math.hypot(b.vx, b.vy);
      if (!v) continue;
      const slow = Math.max(0, Math.exp(-dt * 1.5) - (55 * dt) / v);
      b.vx *= slow; b.vy *= slow;
      const x = b.x + b.vx * dt, y = b.y + b.vy * dt;
      rollBall(b, x, y);
      const hitX = Math.abs(b.x - x) > 0.01, hitY = Math.abs(b.y - y) > 0.01;
      if ((hitX && Math.abs(b.vx) > 900) || (hitY && Math.abs(b.vy) > 900)) {
        burst(b, hitX ? -b.vx * 0.4 : b.vx, hitY ? -b.vy * 0.4 : b.vy);
        continue;
      }
      if (hitX) b.vx *= -0.35;
      if (hitY) b.vy *= -0.35;
    }
    // two balls on one desk touch where their radii say, seen from above
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i], b = balls[j];
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, gap = 2 * Math.sqrt(a.r * b.r) - d;
      if (gap <= 0) continue;
      const nx = dx / d, ny = dy / d, hit = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (hit > 1100 && !(a.held && b.held)) {
        const small = a.held ? b : b.held ? a : a.r < b.r ? a : b;
        burst(small, small.vx * 0.3, small.vy * 0.3);
        return;
      }
      const ma = a.held ? 1e9 : a.vol, mb = b.held ? 1e9 : b.vol, sum = ma + mb;
      if (hit > 0) {
        const p = 1.3 * hit;
        if (!a.held) { a.vx -= (p * mb / sum) * nx; a.vy -= (p * mb / sum) * ny; }
        if (!b.held) { b.vx += (p * ma / sum) * nx; b.vy += (p * ma / sum) * ny; }
      }
      if (!a.held) rollBall(a, a.x - (nx * gap * mb) / sum, a.y - (ny * gap * mb) / sum);
      if (!b.held) rollBall(b, b.x + (nx * gap * ma) / sum, b.y + (ny * gap * ma) / sum);
    }
  }

  const ballsMove = () => balls.some((b) => b.held || b.vx || b.vy || b.show !== b.r);

  function drawBalls() {
    if (!balls.length || !A.ball) return;
    const { gl, ball: { pr, u } } = A;
    const lamp = lampAt(), up = desk ? scrollY : 0;
    gl.useProgram(pr);
    gl.bindVertexArray(A.none);
    gl.uniform1f(u.spread, clamp(W * 0.31, 250, 620));
    for (const b of [...balls].sort((a, c) => a.r - c.r)) { // the taller one is nearer to the eye
      const y = b.y - up, reach = b.r * BALL_REACH;
      if (b.show < 1 || y < -reach || y > vh + reach) continue;
      gl.uniform2f(u.at, b.x, y);
      gl.uniform1f(u.r, b.show);
      gl.uniform1f(u.seed, b.seed);
      gl.uniform3f(u.lamp, lamp[0] - b.x, lamp[1] - b.y, lamp[2] + b.show * 0.6);
      gl.uniformMatrix3fv(u.turn, false, b.turn);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.bindVertexArray(null);
    gl.useProgram(A.pr);
  }

  // ---------------------------------------------------------------- hand
  let hand = null, digging = false;
  const onSnow = (e) => !(e.target.closest && e.target.closest('[data-item], .bar, .reader, .sheet-frame, a, button'));
  const poke = (x, y, from) => {
    const r = 13;
    const dx = from ? x - from.x : 0, dy = from ? y - from.y : 0, len = Math.hypot(dx, dy);
    const n = clamp(Math.ceil(len / (r * 0.4)), 1, 90);
    let got = 0;
    for (let s = 1; s <= n; s++) got += dig(x - dx * (1 - s / n), y - dy * (1 - s / n), r, 0.02, dx, dy);
    const X = Math.min(x, x - dx), Y = Math.min(y, y - dy);
    stamp++;
    settle(Math.floor((X - 30) / C), Math.floor((Y - 30) / C), Math.ceil((X + Math.abs(dx) + 30) / C), Math.ceil((Y + Math.abs(dy) + 30) / C), 1);
    if (len > 14 && Math.random() < 0.5) puff(x, y, dx * 9, dy * 9);
    return got;
  };

  let mine = null, clump = 0, swallow = false; // the ball in the hand, snow gathered by this stroke
  const ballAt = (e) => {
    if (!balls.length || (e.target.closest && e.target.closest('.bar, .reader, .sheet-frame'))) return null;
    const x = e.clientX, y = e.clientY + (desk ? scrollY : 0);
    return balls.filter((b) => Math.hypot(b.x - x, b.y - y) < b.r).sort((a, b) => b.r - a.r)[0] || null;
  };
  const cursor = (name) => { if ((root.dataset.ball || '') !== name) { if (name) root.dataset.ball = name; else delete root.dataset.ball; } };
  const take = (b, e) => {
    mine = b;
    b.held = true; b.vx = b.vy = 0;
    b.gx = b.x - e.clientX; b.gy = b.y - (e.clientY + (desk ? scrollY : 0));
    b.t = e.timeStamp;
    swallow = true; // letting go of a ball is not a click on what lies under it
    cursor('held');
  };
  // ahead of the desk's own handlers: a ball on top of a card is what gets grabbed
  addEventListener('pointerdown', (e) => {
    swallow = false;
    const b = e.button === 0 && !mine && ballAt(e);
    if (!b) return;
    e.stopPropagation();
    take(b, e);
    hand = { x: e.clientX, y: e.clientY + (desk ? scrollY : 0), t: e.timeStamp };
    wake();
  }, true);
  addEventListener('click', (e) => {
    if (!swallow) return;
    swallow = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !onSnow(e)) return;
    digging = true;
    clump = 0;
    hand = { x: e.clientX, y: e.clientY + (desk ? scrollY : 0) };
    poke(hand.x, hand.y, null);
    wake();
  }, { passive: true });
  addEventListener('pointermove', (e) => {
    const x = e.clientX, y = e.clientY + (desk ? scrollY : 0), was = hand;
    if (was) {
      const dt = Math.max(0.004, (e.timeStamp - (was.t || 0)) / 1000);
      wind.x = x; wind.y = e.clientY;
      wind.vx = clamp((x - was.x) / dt, -1500, 1500); wind.vy = clamp((y - was.y) / dt, -1500, 1500);
    }
    hand = { x, y, t: e.timeStamp };
    if (!(e.buttons & 1)) digging = false; // let go outside the window
    if (!(e.buttons & 1) && mine) lift(e);
    if (mine) {
      const dt = Math.max(0.004, (e.timeStamp - mine.t) / 1000), px = mine.x, py = mine.y;
      rollBall(mine, x + mine.gx, y + mine.gy);
      mine.vx = mine.vx * 0.5 + ((mine.x - px) / dt) * 0.5;
      mine.vy = mine.vy * 0.5 + ((mine.y - py) / dt) * 0.5;
      mine.t = e.timeStamp;
    } else if (digging) {
      clump += poke(x, y, was) * C * C * DEPTH * 0.2; // what the finger didn't push aside
      if (clump > volume(BORN)) {
        digging = false;
        take(makeBall(x, y, clump), e);
      }
    } else if (e.pointerType === 'mouse' && !e.buttons) cursor(ballAt(e) ? 'near' : '');
    wake();
  }, { passive: true });
  const lift = (e) => {
    digging = false;
    if (!mine) return;
    const b = mine, v = Math.hypot(b.vx, b.vy);
    mine = null;
    b.held = false;
    if (reduce.matches || v < 30 || (e && e.timeStamp - b.t > 90)) b.vx = b.vy = 0;
    else if (v > 2600) { b.vx *= 2600 / v; b.vy *= 2600 / v; }
    cursor('');
    wake();
  };
  addEventListener('pointerup', (e) => { lift(e); if (e.pointerType !== 'mouse') hand = null; });
  addEventListener('pointercancel', () => { lift(); hand = null; });
  document.addEventListener('pointerleave', () => { hand = null; });

  // ---------------------------------------------------------------- loop
  let raf = 0, last = 0, since = 0, awake = 0;
  const wake = () => {
    awake = performance.now() + 2500;
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  };
  function frame(now) {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    watchCards();
    stepBalls(dt);
    since += dt;
    if (since > 0.12) { heal(since); since = 0; }
    drawGround();
    drawAir(dt, now);
    raf = flakes.length || now < awake || healing || ballsMove() ? requestAnimationFrame(frame) : 0;
  }

  G = initGround();
  A = initAir();
  if (!G) { ground.remove(); air.remove(); return; }
  fit();
  fitAir();
  watchCards();
  drawGround();
  wake();

  if (desk) {
    // a layout or view switch changes the page's height and which words are on the desk
    new ResizeObserver(() => { fit(); drawGround(); wake(); }).observe(page);
    new MutationObserver(() => { fit(); wake(); }).observe(desk, { attributes: true, attributeFilter: ['data-layout', 'data-view'] });
    // the words move when the web fonts arrive
    if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(() => { lastLayout = ''; fit(); wake(); });
  }
  addEventListener('resize', () => { fit(); fitAir(); drawGround(); wake(); });
  document.addEventListener('lampchange', wake);
  if (desk) addEventListener('scroll', () => { if (balls.length) wake(); }, { passive: true });
  reduce.addEventListener('change', () => { fitAir(); wake(); });
  for (const [cv, again] of [[ground, () => { G = initGround(); touchAll(); }], [air, () => { A = initAir(); fitAir(); }]]) {
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (cv === ground) G = null; else A = null; });
    cv.addEventListener('webglcontextrestored', () => { again(); wake(); });
  }
})();
