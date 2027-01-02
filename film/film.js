/* Moves the film with the page and shows each stop's name in the same letters as the time.
   pins.js holds, for both films, when each stop is on screen and the outline of its building,
   so a name is only shown where it doesn't cover the stop. Nothing here loads from another site. */
(() => {
  const root = document.documentElement, $ = id => document.getElementById(id);
  if (!root.classList.contains('film')) return;
  const FRAMES = 1200, PART = 150, FPS = 30, BANDS = 16, STEP = 3;
  const NAMES = ['gothic', 'cathedral', 'batllo', 'pedrera', 'sagrada'];
  const stops = [...document.querySelectorAll('.stops li')].map((li, i) => ({
    key: NAMES[i], name: li.querySelector('h3').textContent, visit: li.dataset.visit
  }));
  const tour = $('tour'), stage = $('stage'), film = $('film'), title = $('title'), counter = $('counter'), label = $('stop'), end = $('end'), route = $('route'), here = $('here'), dots = [...route.querySelectorAll('circle:not(.here)')], legs = [...$('gold').children], hint = $('hint'), past = $('past');
  const reach = [17, 65, 101, 160, 248, 326], leave = [62, 90, 146, 239, 308]; // minutes from the ship
  const ease = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const clamp = (a, x, b) => Math.max(a, Math.min(b, x));

  let set, parts = [], shown = null, W = 0, H = 0, box, places = [], time, clock = [], scroll = [], total = 0;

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
  // iPhone and iPad only decode after the video has been started once.
  const wake = v => { if (matchMedia('(pointer: coarse)').matches) v.play().then(() => { if (!run || run.q?.v !== v) v.pause(); }).catch(() => {}); };
  const open = p => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(p.blob);
    p.v = v;
    v.addEventListener('loadeddata', () => { p.ready = true; }, { once: true });
    film.append(v); watch(p);
    wake(v);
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

  /* ---- Skipping: a short film of the whole day, slow at both ends. fast-*.json tells which film frame each of its pictures shows ---- */
  const SPEED = 60, GLIDE = .95, EARLY = .5; // pictures a second; seconds the page glides, and how long before the end it starts
  let fast = null, run = null;
  const loadFast = () => {
    const q = fast = { set, v: document.createElement('video'), at: null, ready: false };
    q.v.className = 'fast'; q.v.muted = true; q.v.playsInline = true; q.v.preload = 'auto';
    q.v.addEventListener('loadeddata', () => { q.ready = true; }, { once: true });
    const ok = r => r.ok ? r : Promise.reject(r.status);
    Promise.all([fetch(`film/fast-${set}.json`).then(r => ok(r).json()), fetch(`film/fast-${set}.mp4`).then(r => ok(r).blob())])
      .then(([at, b]) => { if (fast !== q) return; q.at = at; q.v.src = URL.createObjectURL(b); film.append(q.v); wake(q.v); }).catch(() => {});
  };
  const dropFast = () => { if (!fast) return; URL.revokeObjectURL(fast.v.src); fast.v.remove(); fast = null; };
  const go = y => scrollTo({ top: y, behavior: 'instant' });
  const target = () => $('when').getBoundingClientRect().top + scrollY;
  const arrive = () => { root.classList.remove('racing'); run = null; $('first').focus({ preventScroll: true }); };
  // Without the short film, the page fades to the next part.
  const fade = () => {
    run = null; root.classList.remove('racing');
    document.body.animate([{ opacity: 1 }, { opacity: 0 }], 220).finished.then(() => { go(target()); cur = 1; arrive(); document.body.animate([{ opacity: 0 }, { opacity: 1 }], 320); });
  };
  const skip = e => {
    if (!alive || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault(); if (run) return;
    const from = toFrame(cur), q = fast;
    if (from > 1120) { run = { f: from, glide: performance.now(), y: tour.offsetTop + tour.offsetHeight - H, on: false }; return; }
    if (!q?.ready) return fade();
    const i = Math.max(0, q.at.findIndex(f => f >= from)), me = run = { f: from, q, i, start: performance.now(), glide: 0, y: 0, on: false };
    q.v.pause(); q.v.currentTime = (i + .5) / SPEED; q.v.playbackRate = i > 20 ? .4 : 1;
    q.v.play().then(() => { if (run !== me) return; me.on = true; me.start = performance.now(); q.v.classList.add('on'); root.classList.add('racing'); }).catch(() => { if (run === me) fade(); });
  };
  // One step of skipping. Gives the film frame on screen.
  const race = now => {
    const r = run, v = r.q?.v;
    if (r.on) {
      if (r.i > 20) v.playbackRate = Math.min(1, .4 + (now - r.start) / 900);
      r.f = r.q.at[Math.min(r.q.at.length - 1, Math.floor(v.currentTime * SPEED))];
      const left = v.ended ? 0 : (v.duration - v.currentTime) / v.playbackRate;
      if (!r.glide && left < EARLY) { r.glide = now; r.y = tour.offsetTop + tour.offsetHeight - H; root.classList.remove('racing'); }
      if (!r.glide) go(frameTop(r.f));
    }
    if (r.glide) {
      const k = clamp(0, (now - r.glide) / GLIDE / 1000, 1), y = target(); go(r.y + (y - r.y) * k * k * (3 - 2 * k));
      if (k === 1) { const f = r.f; arrive(); cur = 1; return f; }
    } else if (now - r.start > 6000) fade(); // the short film got stuck
    return r.f;
  };
  // Scrolling, touching or a key gives the page back at the same place in the film.
  const halt = e => {
    if (!run || e.repeat || e.type === 'pointerdown' && past.contains(e.target)) return;
    const { f, glide, q } = run; run = null; root.classList.remove('racing'); q?.v.pause();
    if (!glide) { go(frameTop(f)); cur = scroll[Math.round(f)] / total; }
  };
  for (const n of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(n, halt, { passive: true });
  past.addEventListener('click', skip);

  /* ---- The dot: a white disc lying on the road at the tip of the line. It is drawn here, not filmed, so it goes on winking when the film rests.
     It is always 3 metres wide, so only distance makes it look bigger or smaller.
     Each frame has its place, its size, the camera's zoom and tilt, and a small picture of what stands in front of it. ---- */
  const canvas = $('dot'), pen = canvas.getContext('2d'), REACH = 3.5 * 1.12, WINK = 2600;
  let dot = null;
  const loadDot = () => {
    const d = dot = { rows: null, half: 0, img: new Image() };
    d.img.src = `film/dot-${set}.webp`;
    Promise.all([fetch(`film/dot-${set}.json`).then(r => r.ok ? r.json() : Promise.reject(r.status)), d.img.decode()])
      .then(([rows]) => { d.half = Math.max(...rows.map(q => q[5] < 0 ? 0 : REACH * q[2] * q[3] / 1e9)); d.rows = rows; sizeDot(); }).catch(() => {});
  };
  const sizeDot = () => {
    if (!dot?.rows) return;
    const w = Math.ceil(dot.half * box.w) * 2, h = Math.ceil(w * 2 / 3), k = Math.min(2, devicePixelRatio || 1);
    dot.w = w; dot.h = h; dot.k = k; canvas.width = w * k; canvas.height = h * k; canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
  };
  const drawDot = (f, now) => {
    const q = dot?.rows?.[f], on = q && q[5] >= 0;
    canvas.style.visibility = on ? 'visible' : 'hidden';
    if (!on) return;
    const x = q[0] / 20000, y = q[1] / 20000, K = q[2] / 1e5, g = q[3] / 1e4, s = q[4] / 1e4, c = Math.sqrt(1 - s * s), A = box.w / box.h;
    const px = box.x + x * box.w, py = box.y + y * box.h;
    canvas.style.transform = `translate(${px - dot.w / 2}px, ${py - dot.h / 2}px)`;
    // A circle on the road (radius r, height h, both in dot sizes) as the film's camera sees it.
    const circle = (r, h) => {
      for (let i = 0; i <= 48; i++) {
        const a = i / 24 * Math.PI, u = r * Math.cos(a), v = r * Math.sin(a), d = 1 + K * (v * c - h * s);
        const X = ((x - .5 + K * g * u) / d + .5) * box.w + box.x - px, Y = (.5 - (.5 - y + K * g * A * (v * s + h * c)) / d) * box.h + box.y - py;
        i ? pen.lineTo(X, Y) : pen.moveTo(X, Y);
      }
      pen.closePath();
    };
    const fill = (style, alpha, path, rule = 'nonzero') => { pen.fillStyle = style; pen.globalAlpha = alpha; pen.beginPath(); path(); pen.fill(rule); };
    const cut = path => { pen.globalCompositeOperation = 'destination-out'; fill('#000', 1, path); pen.globalCompositeOperation = 'source-over'; };
    const p = now % WINK / WINK, wink = .5 + .5 * Math.cos(2 * Math.PI * p), R = 1 + 2.3 * p, high = .13;
    pen.setTransform(dot.k, 0, 0, dot.k, dot.w * dot.k / 2, dot.h * dot.k / 2);
    pen.globalCompositeOperation = 'source-over'; pen.clearRect(-dot.w, -dot.h, dot.w * 2, dot.h * 2);
    for (const r of [1.5, 1.38, 1.26, 1.14]) fill('#0c101e', .14, () => circle(r, 0));
    for (const b of [.14, .09, .045]) fill('#fff', (1 - p) ** 1.3 * .42, () => { circle(R + b, 0); circle(Math.max(.01, R - b), 0); }, 'evenodd');
    const body = () => { for (let i = 0; i <= 6; i++) circle(1, high * i / 6); }, top = () => circle(1, high);
    cut(body); fill('#96a0b6', .55 + .45 * wink, body);
    cut(top); fill('#fff', .35 + .65 * wink, top);
    // Keep only what nothing stands in front of.
    const hx = REACH * K * g * box.w, hy = hx * 2 / 3, [tx, ty, tw] = q.slice(5);
    pen.globalAlpha = 1; pen.globalCompositeOperation = 'destination-in';
    pen.drawImage(dot.img, tx + .5, ty + .5, tw - 1, tw * 2 / 3 - 1, -hx, -hy, hx * 2, hy * 2);
  };

  /* ---- Scroll: the film slows down at each stop ---- */
  const makeScroll = () => {
    const w = new Float32Array(FRAMES).fill(1.5), P = FILM[set];
    const near = { gothic: 4.6, cathedral: 2.5, batllo: 3.6, pedrera: 4.6, sagrada: 1.9 };
    for (const k of NAMES) { const a = P[k].from, b = a + P[k].n - 1; for (let f = a; f <= b; f++) w[f] = near[k]; }
    scroll = [0];
    for (let f = 0; f < FRAMES - 1; f++) { let s = 0, n = 0; for (let j = Math.max(0, f - 8); j <= Math.min(FRAMES - 1, f + 8); j++) { s += w[j]; n++; } scroll.push(scroll[f] + s / n); }
    total = scroll[FRAMES - 1];
    tour.style.height = `calc(${Math.round(total)}vh + 100svh)`;
  };
  const frameTop = f => tour.offsetTop + scroll[Math.round(f)] / total * (tour.offsetHeight - H);
  const toFrame = t => { const x = t * total; let a = 0, b = FRAMES - 1; while (b - a > 1) { const m = (a + b) >> 1; scroll[m] <= x ? a = m : b = m; } return a + (x - scroll[a]) / (scroll[b] - scroll[a]); };

  /* ---- Labels: choose the place where the stop stays uncovered the longest ---- */
  const fill = s => { $('stop-name').textContent = s.name.replace(' - ', '\u00a0- '); $('stop-visit').textContent = `Visit ${s.visit}`; };
  const covers = (r, rows, gap) => {
    for (let i = 0; i < BANDS; i++) {
      const b = rows[i]; if (!b) continue;
      const y0 = box.y + i * box.h / BANDS, y1 = y0 + box.h / BANDS;
      if (y1 > r.y - gap && y0 < r.y + r.h + gap && box.x + b[1] * box.w > r.x - gap && box.x + b[0] * box.w < r.x + r.w + gap) return true;
    }
    return false;
  };
  const place = s => {
    const P = FILM[set][s.key]; fill(s);
    label.style.left = label.style.bottom = label.style.transform = ''; // measure and start from the place the CSS gives it
    // The letters are narrower than their box when a name takes two lines.
    const lines = [...label.children].flatMap(e => { const g = document.createRange(); g.selectNodeContents(e); return [...g.getClientRects()]; });
    const w = Math.ceil(Math.max(...lines.map(q => q.right)) - label.getBoundingClientRect().left), h = label.offsetHeight, x = label.offsetLeft, y = label.offsetTop;
    // On computers: bottom left, beside the map, or above it.
    const spots = set === 'tall' ? [{ x, y }] : [{ x, y }, { x: route.offsetLeft - w - 28, y }, { x: W - w - x, y: route.offsetTop - h - 24 }];
    let best = null;
    for (const q of spots) {
      const r = { ...q, w, h }; let run = 0, a = 0, clear = [0, 0]; // longest clear run: start and length
      P.box.forEach((rows, i) => {
        if (covers(r, rows, 14)) { run = 0; return; }
        if (!run) a = i; run++; if (run > clear[1]) clear = [a, run];
      });
      // Casa Batlló's neighbour on the left looks like a stop too, so its name goes on the right when that gives enough time to read.
      const n = P.box.length, score = clear[1] + (s.key === 'batllo' && q.x > x && clear[1] > n * .4 ? n : 0);
      if (clear[1] && (!best || score > best.score)) best = { ...r, score, a: P.from + clear[0] * STEP, b: Math.min(P.from + P.n - 1, P.from + (clear[0] + clear[1] - 1) * STEP + (clear[0] + clear[1] === n ? STEP : 0)) };
    }
    return best && best.b - best.a >= 9 ? { ...best, s, P } : null;
  };
  const layout = () => {
    const was = set; W = stage.clientWidth; H = stage.clientHeight; set = H > W ? 'tall' : 'wide';
    if (set !== was) { stage.dataset.set = set; makeParts(); makeScroll(); loadDot(); run = null; root.classList.remove('racing'); dropFast(); }
    // Same crop as the CSS: the wide film keeps its top edge, where the towers are.
    const A = set === 'tall' ? 9 / 16 : 16 / 9, w = Math.max(W, H * A), h = w / A;
    box = { w, h, x: (W - w) / 2, y: (H - h) * (set === 'tall' ? .4 : 0) };
    sizeDot(); places = stops.map(place); card = -1;
    time = { x: counter.offsetLeft, y: counter.offsetTop, w: counter.offsetWidth, h: counter.offsetHeight };
    const t = FILM[set], at = (k, e) => e ? t[k].from + t[k].n - 1 : t[k].from;
    clock = [[150, 0], ...NAMES.flatMap((k, i) => [[at(k), reach[i]], [at(k, 1), leave[i]]]), [1140, reach[5]]];
  };
  const minutes = f => { if (f <= clock[0][0]) return 0; for (let i = 1; i < clock.length; i++) if (f <= clock[i][0]) { const [a, b] = [clock[i - 1], clock[i]]; return a[1] + (b[1] - a[1]) * (f - a[0]) / (b[0] - a[0]); } return reach[5]; };

  const show = (e, o, y = 0) => { e.style.opacity = o; e.style.transform = y ? `translateY(${y}px)` : ''; e.style.visibility = o < .01 ? 'hidden' : 'visible'; };
  let cur = -1, last = 0, card = -1, away = 0, alive = true;
  const tick = now => {
    if (!alive) return;
    requestAnimationFrame(tick);
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    const r = tour.getBoundingClientRect();
    if (r.bottom < -H) return;
    const t = clamp(0, -r.top / (r.height - H), 1);
    if (cur < 0 || Math.abs(t - cur) > .25) cur = t;
    cur += (t - cur) * (1 - Math.exp(-dt * 10)); if (Math.abs(t - cur) < .00003) cur = t;
    const racing = !!run, want = racing ? race(now) : toFrame(cur);
    // After skipping the film is out of sight, so nothing more is fetched until the visitor comes back to it.
    if (!racing && r.bottom > 1) seek(want);
    if (!fast && shown) loadFast();
    // The short film's picture stays until the real film shows the same place.
    const cover = fast?.v.classList.contains('on');
    if (cover && !racing && shown?.v && !shown.v.seeking && Math.abs(frameOf(shown) - want) < 3) fast.v.classList.remove('on');
    // Labels follow the picture that is really on screen, not the scroll position.
    const f = shown?.v && !racing && !cover ? frameOf(shown) : want;
    film.classList.toggle('ready', !!shown); drawDot(!racing && !cover && (shown || want < 1) ? Math.floor(f) : -1, now);
    const a = 1 - ease(28, 78, want), e = racing ? 0 : ease(1150, 1184, want); show(hint, 1 - ease(2, 18, want)); show(past, racing ? 0 : 1 - ease(1130, 1150, want)); show(title, a, -(1 - a) * 40); show(end, e, (1 - e) * 36);
    const m = Math.round(minutes(f)), hh = Math.floor(m / 60), mm = String(m % 60).padStart(2, '0');
    for (const n of document.querySelectorAll('[data-h]')) n.textContent = hh;
    for (const n of document.querySelectorAll('[data-m]')) n.textContent = mm;
    // Gold follows the travel and rests at each stop, and the gold dot is where you are.
    let spot = [legs[0], 0];
    legs.forEach((l, i) => { const from = i ? leave[i - 1] : 0, g = clamp(0, (minutes(f) - from) / (reach[i] - from), 1); l.style.strokeDashoffset = 1 - g; l.style.visibility = g ? 'inherit' : 'hidden'; if (g) spot = [l, g]; });
    const q = spot[0].getPointAtLength(spot[1] * spot[0].getTotalLength()); here.setAttribute('cx', q.x); here.setAttribute('cy', q.y);
    dots.forEach((d, i) => d.classList.toggle('on', minutes(f) >= reach[i]));
    const n = racing ? -1 : places.findIndex(p => p && f >= p.a && f <= p.b), p = places[n];
    let o = 0;
    if (p) {
      if (n !== card) { card = n; fill(p.s); label.style.left = `${p.x}px`; label.style.bottom = `${H - p.y - p.h}px`; }
      const edge = Math.min(5, (p.b - p.a) / 4); o = ease(p.a - .01, p.a + edge, f) * (1 - ease(p.b - edge, p.b + .01, f));
    }
    // One after the other, so the time and the name never lie on top of each other.
    show(label, Math.max(0, 2 * o - 1));
    const c = ease(140, 175, want) * (1 - ease(1112, 1140, want)) * Math.max(0, 1 - 2 * o); away = clamp(0, away + (!racing && hides(f) ? dt : -dt) * 4, 1); show(counter, c * (1 - away)); show(route, ease(140, 175, want) * (set === 'tall' ? 1 - ease(1138, 1150, want) : 1));
  };
  // The time also steps aside while it would cover a stop.
  const hides = f => NAMES.some(k => { const P = FILM[set][k], i = f - P.from; return i >= 0 && i < P.n && covers(time, P.box[Math.min(P.box.length - 1, Math.round(i / STEP))], 0); });
  const stop = () => { alive = false; run = null; root.classList.remove('racing'); dropFast(); parts.forEach(p => { p.dead = true; drop(p); }); tour.style.height = ''; root.classList.remove('film'); };

  layout();
  let wait; addEventListener('resize', () => { if (!alive) return; clearTimeout(wait); wait = setTimeout(() => { if (stage.clientWidth !== W || Math.abs(stage.clientHeight - H) > 2) layout(); }, 120); });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', e => { if (e.matches) stop(); });
  document.fonts?.ready.then(() => alive && layout());
  requestAnimationFrame(tick);
  window.rondmereFilm = { get places() { return places; }, get shown() { return shown?.v ? frameOf(shown) : null; }, get set() { return set; }, get box() { return box; }, get run() { return run; }, get fast() { return fast; }, top: frameTop, covers };
})();
