/* Moves the film with the page and keeps every label on one exact point of its building.
   pins.js holds, for both films, where that point is in each frame and the outline of the building,
   so a label is only shown where it doesn't cover the stop. Nothing here loads from another site. */
(() => {
  const root = document.documentElement, $ = id => document.getElementById(id);
  if (!root.classList.contains('film')) return;
  const FRAMES = 1200, PART = 150, FPS = 30, BANDS = 16, STEP = 3;
  const NAMES = ['gothic', 'cathedral', 'batllo', 'pedrera', 'sagrada'];
  const stops = [...document.querySelectorAll('.stops li')].map((li, i) => ({
    key: NAMES[i], name: li.querySelector('h3').textContent, visit: li.dataset.visit, next: li.dataset.next, drive: li.dataset.drive
  }));
  const tour = $('tour'), stage = $('stage'), film = $('film'), title = $('title'), counter = $('counter'), label = $('label'), end = $('end'), line = $('line'), dot = $('dot'), ring = $('ring');
  const ease = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const clamp = (a, x, b) => Math.max(a, Math.min(b, x));

  let set, parts = [], shown = null, W = 0, H = 0, box, places = [], clock = [], scroll = [], total = 0;

  /* ---- Film parts: fetched nearest first, and only the ones around the visitor keep a decoder ---- */
  const makeParts = () => {
    parts.forEach(p => { p.dead = true; drop(p); });
    shown = null;
    parts = Array.from({ length: FRAMES / PART }, (_, i) => ({ i, blob: null, v: null, ready: false, busy: false, failed: 0, frame: null }));
  };
  const drop = p => { if (!p.v) return; URL.revokeObjectURL(p.v.src); p.v.removeAttribute('src'); p.v.load(); p.v.remove(); p.v = null; p.ready = false; p.frame = null; };
  const load = p => {
    p.busy = true;
    fetch(`film/${set}-${p.i}.mp4`).then(r => r.ok ? r.blob() : Promise.reject(r.status)).then(b => { p.blob = b; })
      .catch(() => { p.failed++; if (p.i === 0 && p.failed > 2 && !shown) stop(); })
      .finally(() => { p.busy = false; });
  };
  const watch = p => {
    const v = p.v;
    if (!v.requestVideoFrameCallback) return;
    const seen = (_, m) => { if (p.v !== v) return; p.frame = Math.floor(m.mediaTime * FPS + .01); v.requestVideoFrameCallback(seen); };
    v.requestVideoFrameCallback(seen);
  };
  const open = p => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(p.blob);
    p.v = v;
    v.addEventListener('loadeddata', () => { p.ready = true; }, { once: true });
    film.append(v); watch(p);
    // iPhone and iPad only decode after the video has been started once.
    if (matchMedia('(pointer: coarse)').matches) v.play().then(() => v.pause()).catch(() => {});
  };
  const frameOf = p => p.i * PART + clamp(0, p.frame ?? Math.round(p.v.currentTime * FPS - .5), PART - 1);
  const seek = want => {
    const c = clamp(0, Math.floor(want / PART), parts.length - 1);
    let busy = parts.filter(p => p.busy).length;
    for (const i of [c, c + 1, c - 1, c + 2]) { const p = parts[i]; if (p && busy < 2 && !p.blob && !p.busy && p.failed < 4) { load(p); busy++; } }
    for (const p of parts) {
      const near = Math.abs(p.i - c) <= 1;
      if (near && p.blob && !p.v) open(p);
      else if (!near && p.v && p !== shown) drop(p);
    }
    for (const i of [c - 1, c, c + 1]) {
      const p = parts[i];
      if (!p || !p.ready) continue;
      if (i === c && p !== shown && (!shown || !p.v.seeking && Math.abs(frameOf(p) - want) < Math.abs(frameOf(shown) - want) + 1)) {
        p.v.classList.add('on'); shown?.v?.classList.remove('on'); shown = p;
      }
      const t = (clamp(0, Math.floor(want) - i * PART, PART - 1) + .5) / FPS;
      if (!p.v.seeking && Math.abs(p.v.currentTime - t) > .012) p.v.currentTime = t;
    }
  };

  /* ---- Scroll: the film slows down at each stop ---- */
  const makeScroll = () => {
    const w = new Float32Array(FRAMES).fill(1.5), P = FILM[set];
    const near = { gothic: 4.6, cathedral: 2.5, batllo: 3.6, pedrera: 4.6, sagrada: 1.9 };
    for (const k of NAMES) { const a = P[k].from, b = a + P[k].at.length - 1; for (let f = a; f <= b; f++) w[f] = near[k]; }
    scroll = [0];
    for (let f = 0; f < FRAMES - 1; f++) { let s = 0, n = 0; for (let j = Math.max(0, f - 8); j <= Math.min(FRAMES - 1, f + 8); j++) { s += w[j]; n++; } scroll.push(scroll[f] + s / n); }
    total = scroll[FRAMES - 1];
    tour.style.height = `calc(${Math.round(total)}vh + 100svh)`;
  };
  const toFrame = t => { const x = t * total; let a = 0, b = FRAMES - 1; while (b - a > 1) { const m = (a + b) >> 1; scroll[m] <= x ? a = m : b = m; } return a + (x - scroll[a]) / (scroll[b] - scroll[a]); };

  /* ---- Labels: choose the place where the stop stays uncovered the longest ---- */
  const fill = s => {
    $('lk').textContent = `Stop ${stops.indexOf(s) + 1} of ${stops.length}`; $('ln').textContent = s.name;
    $('lv').textContent = s.visit; $('lt').textContent = s.next; $('ld').textContent = s.drive;
  };
  const toScreen = ([x, y]) => [box.x + x * box.w, box.y + y * box.h];
  const covers = (r, rows, gap) => {
    for (let i = 0; i < BANDS; i++) {
      const b = rows[i]; if (!b) continue;
      const y0 = box.y + i * box.h / BANDS, y1 = y0 + box.h / BANDS;
      if (y1 > r.y - gap && y0 < r.y + r.h + gap && box.x + b[1] * box.w > r.x - gap && box.x + b[0] * box.w < r.x + r.w + gap) return true;
    }
    return false;
  };
  const crosses = (r, rows, p) => { // share of the pointer line that runs over the building
    const a = from(r, p); let n = 0;
    for (let i = 1; i < 20; i++) { const x = a[0] + (p[0] - a[0]) * i / 20, y = a[1] + (p[1] - a[1]) * i / 20, b = rows[clamp(0, Math.floor((y - box.y) / box.h * BANDS), BANDS - 1)]; if (b && x > box.x + b[0] * box.w && x < box.x + b[1] * box.w) n++; }
    return n / 19;
  };
  const from = (r, p) => set === 'tall' ? [clamp(r.x + 24, p[0], r.x + r.w - 24), r.y] : [p[0] < r.x ? r.x : p[0] > r.x + r.w ? r.x + r.w : clamp(r.x + 24, p[0], r.x + r.w - 24), p[0] < r.x || p[0] > r.x + r.w ? clamp(r.y + 26, p[1], r.y + r.h - 26) : p[1] < r.y ? r.y : r.y + r.h];
  const place = s => {
    const P = FILM[set][s.key]; fill(s);
    const w = label.offsetWidth, h = label.offsetHeight, side = clamp(12, W * .025, 56), top = $('nav').offsetHeight + 8, low = H - h - clamp(18, H * .035, 40);
    const spots = [];
    if (set === 'tall') spots.push({ x: (W - w) / 2, y: low });
    else for (let y = top; y <= low; y += 20) spots.push({ x: W - w - side, y }, { x: side, y });
    let best = null;
    for (const q of spots) {
      const r = { ...q, w, h }; let run = 0, a = 0, clear = [0, 0], cross = 0, far = 0; // longest clear run: start and length
      P.box.forEach((rows, i) => {
        const pt = toScreen(P.at[i * STEP]), ok = pt[0] > 8 && pt[0] < W - 8 && pt[1] > 4 && pt[1] < H - 8 && !covers(r, rows, 14) && !(pt[0] > r.x - 20 && pt[0] < r.x + r.w + 20 && pt[1] > r.y - 20 && pt[1] < r.y + r.h + 20);
        if (ok) { if (!run) a = i; run++; if (run > clear[1]) clear = [a, run]; cross += crosses(r, rows, pt); far += Math.hypot(pt[0] - r.x - w / 2, pt[1] - r.y - h / 2) / W; } else run = 0;
      });
      const n = P.box.length, score = clear[1] / n * 10 - (clear[1] ? cross / Math.max(1, clear[1]) * 14 + far / n * 2 : 0);
      if (clear[1] && (!best || score > best.score)) best = { ...r, score, a: P.from + clear[0] * STEP, b: Math.min(P.from + P.at.length - 1, P.from + (clear[0] + clear[1] - 1) * STEP + (clear[0] + clear[1] === n ? STEP : 0)) };
    }
    return best && best.b - best.a >= 9 ? { ...best, s, P } : null;
  };
  const layout = () => {
    const was = set; W = stage.clientWidth; H = stage.clientHeight; set = H > W ? 'tall' : 'wide';
    if (set !== was) { stage.dataset.set = set; makeParts(); makeScroll(); }
    // Same crop as the CSS: the wide film keeps its top edge, where the towers are.
    const A = set === 'tall' ? 9 / 16 : 16 / 9, w = Math.max(W, H * A), h = w / A;
    box = { w, h, x: (W - w) / 2, y: (H - h) * (set === 'tall' ? .4 : 0) };
    places = stops.map(place); card = -1;
    const t = FILM[set], at = (k, e) => e ? t[k].from + t[k].at.length - 1 : t[k].from;
    clock = [[150, 0], [at('gothic'), 17], [at('gothic', 1), 62], [at('cathedral'), 65], [at('cathedral', 1), 90], [at('batllo'), 101], [at('batllo', 1), 146], [at('pedrera'), 160], [at('pedrera', 1), 239], [at('sagrada'), 248], [at('sagrada', 1), 308], [1140, 326]];
  };
  const minutes = f => { if (f <= clock[0][0]) return 0; for (let i = 1; i < clock.length; i++) if (f <= clock[i][0]) { const [a, b] = [clock[i - 1], clock[i]]; return a[1] + (b[1] - a[1]) * (f - a[0]) / (b[0] - a[0]); } return 326; };

  const show = (e, o, y = 0) => { e.style.opacity = o; e.style.transform = y ? `translateY(${y}px)` : ''; e.style.visibility = o < .01 ? 'hidden' : 'visible'; };
  let cur = -1, last = 0, card = -1, alive = true;
  const tick = now => {
    if (!alive) return;
    requestAnimationFrame(tick);
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    const r = tour.getBoundingClientRect();
    if (r.bottom < -H) return;
    const t = clamp(0, -r.top / (r.height - H), 1);
    if (cur < 0 || Math.abs(t - cur) > .25) cur = t;
    cur += (t - cur) * (1 - Math.exp(-dt * 10)); if (Math.abs(t - cur) < .00003) cur = t;
    const want = toFrame(cur); seek(want);
    // Text follows the picture that is really on screen, not the scroll position, so a pointer never slides off its building.
    const f = shown?.v ? frameOf(shown) : want;
    film.classList.toggle('ready', !!shown);
    const a = 1 - ease(28, 78, want), e = ease(1150, 1184, want); show(title, a, -(1 - a) * 40); show(end, e, (1 - e) * 36);
    const m = Math.round(minutes(want)), hh = Math.floor(m / 60), mm = String(m % 60).padStart(2, '0');
    for (const n of document.querySelectorAll('[data-h]')) n.textContent = hh;
    for (const n of document.querySelectorAll('[data-m]')) n.textContent = mm;
    $('used').style.transform = `scaleX(${m / 360})`;
    const n = places.findIndex(p => p && f >= p.a && f <= p.b), p = places[n];
    let o = 0;
    if (p) {
      if (n !== card) { card = n; fill(p.s); label.style.left = `${p.x}px`; label.style.top = `${p.y}px`; }
      const edge = Math.min(5, (p.b - p.a) / 4); o = ease(p.a - .01, p.a + edge, f) * (1 - ease(p.b - edge, p.b + .01, f));
      const q = toScreen(p.P.at[Math.round(f) - p.P.from]), b = from(p, q), d = Math.hypot(q[0] - b[0], q[1] - b[1]) || 1, k = Math.max(0, d - 7) / d;
      line.setAttribute('x1', b[0]); line.setAttribute('y1', b[1]); line.setAttribute('x2', b[0] + (q[0] - b[0]) * k); line.setAttribute('y2', b[1] + (q[1] - b[1]) * k);
      for (const c of [dot, ring]) { c.setAttribute('cx', q[0]); c.setAttribute('cy', q[1]); }
      label.dataset.x = q[0].toFixed(1); label.dataset.y = q[1].toFixed(1);
    }
    show(label, o); $('wire').style.opacity = o;
    const c = ease(140, 175, want) * (1 - ease(1112, 1140, want)) * (1 - o); show(counter, c);
  };
  const stop = () => { alive = false; parts.forEach(p => { p.dead = true; drop(p); }); tour.style.height = ''; root.classList.remove('film'); };

  layout();
  let wait; addEventListener('resize', () => { if (!alive) return; clearTimeout(wait); wait = setTimeout(() => { if (stage.clientWidth !== W || Math.abs(stage.clientHeight - H) > 2) layout(); }, 120); });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', e => { if (e.matches) stop(); });
  document.fonts?.ready.then(() => alive && layout());
  requestAnimationFrame(tick);
  window.rondmereFilm = { get places() { return places; }, get shown() { return shown?.v ? frameOf(shown) : null; }, get set() { return set; }, get box() { return box; }, top: f => tour.offsetTop + scroll[f] / total * (tour.offsetHeight - H), covers };
})();
