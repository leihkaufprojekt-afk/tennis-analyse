'use strict';
/*
 * Tennis-Analyse – Videos Bild für Bild ansehen, im Standbild einzeichnen,
 * optional ein zweites Video (Profi) daneben/darunter zum Vergleich.
 * Alles läuft lokal im Browser, es wird nichts hochgeladen.
 */

const $ = (s, root = document) => root.querySelector(s);
const body = document.body;
const seek = $('#seek');
const timeEl = $('#time');
const fpsBtn = $('#fps');

const FPS_CHOICES = [null, 24, 25, 30, 50, 60, 120, 240]; // null = automatisch erkennen
const COMMON_FPS = [24, 25, 30, 48, 50, 60, 90, 120, 240];
const hasRVFC = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;

const app = {
  tool: 'circle',
  color: '#ff3b30',
  active: 0,          // welches Video gerade bedient wird (0 = Spieler, 1 = Profi)
  coupled: false,     // beide Videos laufen gemeinsam
  offset: 0,          // Zeitversatz Profi − Spieler beim Koppeln
  layoutMode: 'auto', // 'auto' | 'row' (nebeneinander) | 'col' (untereinander)
  rate: 1,
  rec: false,
  scrubbing: false,
};
const history = []; // Reihenfolge der Zeichnungen (für „Rückgängig“ über beide Videos)

/* ======================= Ein Video samt Zeichenfläche ======================= */

class Pane {
  constructor(el, idx) {
    this.el = el;
    this.idx = idx;
    this.video = $('video', el);
    this.canvas = $('canvas', el);
    this.ctx = this.canvas.getContext('2d');
    this.frameEl = $('.frame', el);
    this.shapes = [];
    this.w = 0;
    this.h = 0;
    this.loaded = false;
    this.url = null;
    this.mirrored = false;
    this.fpsManual = null;
    this.seekBusy = false;
    this.seekStarted = 0;
    this.queued = null;
    this.resetFps();

    const v = this.video;
    v.addEventListener('loadedmetadata', () => {
      v.playbackRate = app.rate;
      v.defaultPlaybackRate = app.rate;
      applyLayout();
      this.layout();
      // Erstes Bild anzeigen (iOS zeigt sonst bis zum ersten Abspielen nur Schwarz)
      try { v.currentTime = 0.001; } catch (_) {}
      updateUI();
    });
    v.addEventListener('seeked', () => {
      if (this.queued != null) {
        const t = this.queued;
        this.queued = null;
        this.seekStarted = performance.now();
        v.currentTime = t;
      } else {
        this.seekBusy = false;
      }
      if (this === controller()) updateTime();
    });
    ['play', 'pause', 'ended'].forEach((ev) => v.addEventListener(ev, updatePlayState));
    v.addEventListener('timeupdate', () => { if (this === controller()) updateTime(); });

    // Safari meldet für jedes angezeigte Bild dessen genauen Zeitstempel
    if (hasRVFC) {
      const onFrame = (_now, meta) => {
        this.onFrame(meta);
        v.requestVideoFrameCallback(onFrame);
      };
      v.requestVideoFrameCallback(onFrame);
    }
    new ResizeObserver(() => this.layout()).observe(el);
  }

  load(file) {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(file);
    this.loadUrl(this.url);
  }

  loadUrl(url) {
    this.shapes = [];
    this.resetFps();
    this.loaded = true;
    this.el.hidden = false;
    this.video.src = url;
    this.video.load();
    updateUI();
  }

  unload() {
    this.video.pause();
    this.video.removeAttribute('src');
    this.video.load();
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    this.loaded = false;
    this.el.hidden = true;
    this.shapes = [];
    this.setMirror(false);
  }

  resetFps() {
    this.fpsDetected = null;
    this.lastMediaTime = null;
    this.frameIdx = null;
    this.lastMeta = null;
    this.samples = [];
  }

  fps() { return this.fpsManual || this.fpsDetected || 30; }
  time() { return this.video.currentTime || 0; }
  duration() { return this.video.duration || 0; }
  playing() { return !this.video.paused && !this.video.ended; }

  onFrame(meta) {
    this.lastMediaTime = meta.mediaTime;
    const lm = this.lastMeta;
    if (this.playing() && lm && meta.presentedFrames - lm.presentedFrames === 1) {
      const d = meta.mediaTime - lm.mediaTime;
      if (d > 0.002 && d < 0.2) {
        this.samples.push(d);
        if (this.samples.length > 90) this.samples.shift();
        if (this.samples.length >= 10) this.estimateFps();
      }
    }
    this.lastMeta = meta;
    if (this === controller()) {
      updateTime(meta.mediaTime);
      syncFollower();
    }
  }

  estimateFps() {
    const s = this.samples.slice().sort((a, b) => a - b);
    const f = 1 / s[Math.floor(s.length * 0.1)]; // kurze Abstände = echte Bildabstände
    const snap = COMMON_FPS.find((c) => Math.abs(f - c) / c < 0.05);
    const fps = snap || Math.round(f);
    if (fps !== this.fpsDetected) {
      this.fpsDetected = fps;
      updateFpsLabel();
    }
  }

  // Mehrere schnelle Sprünge werden gesammelt, damit Safari nicht überlastet wird
  seekTo(t) {
    const d = this.duration();
    if (!d) return;
    t = Math.max(0, Math.min(d - 0.001, t));
    if (this.seekBusy && performance.now() - this.seekStarted < 1000) { this.queued = t; return; }
    this.seekBusy = true;
    this.seekStarted = performance.now();
    this.video.currentTime = t;
  }

  // Ein Bild vor/zurück. Gibt die angesteuerte Zeit zurück.
  stepFrame(delta) {
    const v = this.video;
    if (!this.loaded || !v.duration) return null;
    if (!v.paused) v.pause();
    const fps = this.fps();
    if (this.frameIdx == null) {
      // Zeitstempel des angezeigten Bildes nur nehmen, wenn er wirklich zur aktuellen Position passt
      const lt = this.lastMediaTime;
      const ct = v.currentTime;
      const base = (lt != null && lt <= ct + 0.001 && ct - lt < 1.5 / fps) ? lt : ct;
      this.frameIdx = Math.floor(base * fps + 0.02);
    }
    const maxIdx = Math.max(0, Math.floor(v.duration * fps) - 1);
    this.frameIdx = Math.min(maxIdx, Math.max(0, this.frameIdx + delta));
    const t = (this.frameIdx + 0.5) / fps; // Mitte des Bildes = sicherer Treffer
    this.seekTo(t);
    return t;
  }

  // Zeichenfläche exakt über das Videobild legen
  layout() {
    if (this.el.hidden) return;
    const r = this.el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const pad = isTwo() ? 4 : 0; // Platz für den Rahmen „aktives Video“
    const vw = this.video.videoWidth || 16;
    const vh = this.video.videoHeight || 9;
    const s = Math.min((r.width - 2 * pad) / vw, (r.height - 2 * pad) / vh);
    const w = Math.max(1, Math.floor(vw * s));
    const h = Math.max(1, Math.floor(vh * s));
    this.frameEl.style.width = w + 'px';
    this.frameEl.style.height = h + 'px';
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = w;
    this.h = h;
    this.redraw();
  }

  setMirror(on) {
    this.mirrored = on;
    this.video.classList.toggle('mirrored', on);
  }

  redraw() {
    this.ctx.clearRect(0, 0, this.w, this.h);
    for (const s of this.shapes) this.drawShape(s);
    if (drawing && drawing.pane === this && drawing.shape.moved) this.drawShape(drawing.shape);
  }

  drawShape(s) {
    const { w, h, ctx } = this;
    const ax = s.a.x * w, ay = s.a.y * h, bx = s.b.x * w, by = s.b.y * h;
    const r = Math.hypot(bx - ax, by - ay);
    const lw = Math.max(3, Math.min(w, h) * 0.011);
    ctx.lineWidth = lw;
    ctx.strokeStyle = s.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = lw;
    ctx.beginPath();
    if (s.type === 'line') {
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
    } else if (s.type === 'circle') {
      ctx.arc(ax, ay, r, 0, Math.PI * 2);
    } else if (s.type === 'cross') {
      const k = r * Math.SQRT1_2;
      ctx.moveTo(ax - k, ay - k); ctx.lineTo(ax + k, ay + k);
      ctx.moveTo(ax + k, ay - k); ctx.lineTo(ax - k, ay + k);
    }
    ctx.stroke();
  }

  toNorm(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  }
}

let drawing = null; // { pane, shape } – Zeichnung, die gerade mit dem Finger gezogen wird
const panes = [new Pane($('#pane0'), 0), new Pane($('#pane1'), 1)];

/* ======================= Wer wird bedient? ======================= */

function isTwo() { return panes[0].loaded && panes[1].loaded; }
function isCoupled() { return app.coupled && isTwo(); }

function activePane() {
  const p = panes[app.active];
  if (p.loaded) return p;
  return panes.find((x) => x.loaded) || panes[0];
}

// Das Video, nach dem sich Zeitleiste & Anzeige richten
function controller() { return isCoupled() ? panes[0] : activePane(); }

function setActive(i) {
  if (app.active === i) return;
  app.active = i;
  updateUI();
}

/* ======================= Abspielen & Springen ======================= */

function safePlay(v) {
  const p = v.play();
  if (p && p.catch) p.catch(() => {});
}

function clearDrawings() {
  drawing = null;
  history.length = 0;
  panes.forEach((p) => { p.shapes = []; p.redraw(); });
}

function play() {
  // Beim Weiterlaufen werden die Zeichnungen automatisch gelöscht
  clearDrawings();
  panes.forEach((p) => { p.frameIdx = null; });
  if (isCoupled()) {
    const [a, b] = panes;
    const t = a.time() + app.offset;
    if (t >= 0 && t < b.duration()) {
      b.video.currentTime = t;
      safePlay(b.video);
    }
    safePlay(a.video);
  } else {
    const p = activePane();
    if (p.loaded) safePlay(p.video);
  }
}

function pauseAll() {
  panes.forEach((p) => p.video.pause());
  if (isCoupled()) alignFollower();
}

function anyPlaying() { return panes.some((p) => p.playing()); }

function togglePlay() {
  if (!panes.some((p) => p.loaded)) return;
  if (anyPlaying()) pauseAll(); else play();
}

// Profi-Video auf die passende Stelle zum Spieler-Video setzen
function alignFollower() {
  const [a, b] = panes;
  b.frameIdx = null;
  b.seekTo(a.time() + app.offset);
}

// Beim gemeinsamen Abspielen: Profi-Video nachführen, falls es auseinanderläuft
function syncFollower() {
  if (!isCoupled()) return;
  const [a, b] = panes;
  if (!a.playing()) return;
  const target = a.time() + app.offset;
  if (target < 0 || target >= b.duration()) {
    if (b.playing()) b.video.pause();
    return;
  }
  if (!b.playing() && !b.video.ended) safePlay(b.video);
  if (!b.video.seeking && Math.abs(b.time() - target) > 0.15) b.video.currentTime = target;
}

function step(delta) {
  if (isCoupled()) {
    const t = panes[0].stepFrame(delta);
    if (t == null) return;
    panes[1].video.pause();
    panes[1].frameIdx = null;
    panes[1].seekTo(t + app.offset);
    updateTime(t);
  } else {
    const t = activePane().stepFrame(delta);
    if (t != null) updateTime(t);
  }
}

function updatePlayState() {
  body.classList.toggle('playing', anyPlaying());
}

/* ======================= Bedienelemente ======================= */

$('#file0').addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  if (f) { panes[0].load(f); app.active = 0; updateUI(); }
  e.target.value = '';
});
$('#file1').addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  if (f) {
    panes[1].load(f);
    panes[1].video.muted = true; // iOS spielt nur ein Video mit Ton
    app.active = 1;
    app.coupled = false;
    updateUI();
  }
  e.target.value = '';
});

$('#play').addEventListener('click', togglePlay);

$('#mute').addEventListener('click', (e) => {
  const v = panes[0].video;
  v.muted = !v.muted;
  e.currentTarget.textContent = v.muted ? 'Ton aus' : 'Ton an';
});

$('#speeds').addEventListener('click', (e) => {
  const b = e.target.closest('[data-rate]');
  if (!b) return;
  document.querySelectorAll('#speeds .btn').forEach((x) => x.classList.toggle('on', x === b));
  app.rate = parseFloat(b.dataset.rate);
  panes.forEach((p) => { p.video.playbackRate = app.rate; p.video.defaultPlaybackRate = app.rate; });
});

function updateFpsLabel() {
  const p = controller();
  if (p.fpsManual) fpsBtn.textContent = p.fpsManual + ' fps';
  else fpsBtn.textContent = (p.fpsDetected ? p.fpsDetected : '30?') + ' fps (auto)';
}

fpsBtn.addEventListener('click', () => {
  const p = controller();
  const i = FPS_CHOICES.indexOf(p.fpsManual);
  p.fpsManual = FPS_CHOICES[(i + 1) % FPS_CHOICES.length];
  p.frameIdx = null;
  updateFpsLabel();
  updateTime();
});

// Gedrückt halten = wiederholt springen
function holdRepeat(btn, fn) {
  let t1 = null, t2 = null;
  const stop = () => { clearTimeout(t1); clearInterval(t2); t1 = t2 = null; };
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    stop();
    fn();
    t1 = setTimeout(() => { t2 = setInterval(fn, 90); }, 400);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => btn.addEventListener(ev, stop));
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}
holdRepeat($('#prev'), () => step(-1));
holdRepeat($('#next'), () => step(1));
holdRepeat($('#rprev'), () => step(-1));
holdRepeat($('#rnext'), () => step(1));

seek.addEventListener('input', () => {
  app.scrubbing = true;
  const t = parseFloat(seek.value);
  panes.forEach((p) => p.video.pause());
  const c = controller();
  c.frameIdx = null;
  c.seekTo(t);
  if (isCoupled()) { panes[1].frameIdx = null; panes[1].seekTo(t + app.offset); }
  updateTime(t);
});
seek.addEventListener('change', () => { app.scrubbing = false; });

function fmt(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2);
}

function updateTime(t) {
  const c = controller();
  if (t == null) t = c.time();
  const n = Math.floor(t * c.fps() + 0.02) + 1;
  timeEl.textContent = fmt(t) + ' · Bild ' + n;
  seek.max = c.duration() || 1;
  if (!app.scrubbing) seek.value = t;
}

/* ---------- Vergleich: Ansicht, Koppeln, Spiegeln, Profi entfernen ---------- */

const LAYOUT_LABEL = { auto: 'Ansicht: Auto', row: 'Nebeneinander', col: 'Untereinander' };

$('#layoutBtn').addEventListener('click', () => {
  const order = ['auto', 'row', 'col'];
  app.layoutMode = order[(order.indexOf(app.layoutMode) + 1) % order.length];
  applyLayout();
  updateUI();
});

$('#couple').addEventListener('click', () => {
  if (!isTwo()) return;
  if (app.coupled) {
    app.coupled = false;
  } else {
    panes.forEach((p) => { p.video.pause(); p.frameIdx = null; });
    app.offset = panes[1].time() - panes[0].time();
    app.coupled = true;
  }
  updateUI();
});

$('#mirror').addEventListener('click', () => {
  const p = activePane();
  p.setMirror(!p.mirrored);
  updateUI();
});

$('#removeProfi').addEventListener('click', () => {
  panes[1].unload();
  app.coupled = false;
  app.active = 0;
  applyLayout();
  updateUI();
});

// Automatisch die Anordnung wählen, bei der beide Videos zusammen am größten sind
function applyLayout() {
  let mode = app.layoutMode;
  if (mode === 'auto') {
    if (!isTwo()) {
      mode = 'row';
    } else {
      const r = $('#stage').getBoundingClientRect();
      const g = 6;
      const aspect = (p) => (p.video.videoWidth || 16) / (p.video.videoHeight || 9);
      const area = (W, H, a) => { const h = Math.min(H, W / a); return h * h * a; };
      const a0 = aspect(panes[0]), a1 = aspect(panes[1]);
      const row = area(r.width / 2 - g / 2, r.height, a0) + area(r.width / 2 - g / 2, r.height, a1);
      const col = area(r.width, r.height / 2 - g / 2, a0) + area(r.width, r.height / 2 - g / 2, a1);
      mode = row >= col ? 'row' : 'col';
    }
  }
  $('#panes').classList.toggle('col', mode === 'col');
}
new ResizeObserver(applyLayout).observe($('#stage'));

function updateUI() {
  const any = panes.some((p) => p.loaded);
  if (!panes[app.active].loaded) app.active = any ? panes.findIndex((p) => p.loaded) : 0;
  if (!isTwo()) app.coupled = false;
  body.classList.toggle('has-video', any);
  body.classList.toggle('two', isTwo());
  body.classList.toggle('coupled', isCoupled());
  panes.forEach((p, k) => p.el.classList.toggle('active', k === app.active));
  const cb = $('#couple');
  cb.classList.toggle('on', isCoupled());
  cb.textContent = isCoupled() ? 'Gekoppelt' : 'Koppeln';
  $('#mirror').classList.toggle('on', activePane().mirrored);
  $('#layoutBtn').textContent = LAYOUT_LABEL[app.layoutMode];
  updateFpsLabel();
  updateTime();
  updatePlayState();
}

/* ======================= Zeichnen ======================= */

// Werkzeugknöpfe gibt es zweimal (normale Steuerung + Aufnahme-Leiste) – beide bleiben synchron
document.addEventListener('click', (e) => {
  const b = e.target.closest('.tool');
  if (!b) return;
  app.tool = b.dataset.tool;
  app.color = b.dataset.color;
  document.querySelectorAll('.tool').forEach((x) =>
    x.classList.toggle('on', x.dataset.tool === app.tool && x.dataset.color === app.color));
});

function undo() {
  const p = history.pop();
  if (p) { p.shapes.pop(); p.redraw(); }
}
$('#undo').addEventListener('click', undo);
$('#clear').addEventListener('click', clearDrawings);

function commit(pane, s) {
  pane.shapes.push({ type: s.type, color: s.color, a: s.a, b: s.b });
  history.push(pane);
}

/*
 * Finger-Steuerung auf den Videos:
 *  - 1 Finger, Video läuft  → Video stoppt (Standbild)
 *  - 1 Finger, Standbild    → zeichnen (Kreis: von Mitte aus ziehen, Linie: ziehen,
 *                              Kreuz: tippen oder ziehen für Größe)
 *  - 2 Finger tippen        → Play / Pause
 *  - 2 Finger seitlich wischen → Bild für Bild vor/zurück
 *  - 2 Finger lange halten  → Aufnahme-Modus beenden
 */
const pointers = new Map();
let gesture = null;
let firstDown = null; // { wasPlaying }

function centroid() {
  let x = 0, y = 0;
  pointers.forEach((p) => { x += p.x; y += p.y; });
  return { x: x / pointers.size, y: y / pointers.size };
}

panes.forEach((pane) => {
  const cv = pane.canvas;

  cv.addEventListener('pointerdown', (e) => {
    if (!pane.loaded) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 1) {
      setActive(pane.idx);
      const wasPlaying = anyPlaying();
      firstDown = { wasPlaying };
      if (wasPlaying) pauseAll();
      const p = pane.toNorm(e);
      drawing = {
        pane,
        shape: { type: app.tool, color: app.color, a: p, b: p, moved: false, id: e.pointerId,
                 sx: e.clientX, sy: e.clientY, pausedHere: wasPlaying },
      };
    } else if (pointers.size === 2 && !gesture) {
      if (drawing) { const dp = drawing.pane; drawing = null; dp.redraw(); } // zweiter Finger = Geste
      const c = centroid();
      gesture = {
        start: performance.now(), cx: c.x, cy: c.y, moved: false, steps: 0, done: false,
        timer: setTimeout(() => {
          if (gesture && !gesture.moved) {
            gesture.done = true;
            if (app.rec) setRec(false);
          }
        }, 700),
      };
    }
  });

  cv.addEventListener('pointermove', (e) => {
    const pt = pointers.get(e.pointerId);
    if (!pt) return;
    pt.x = e.clientX;
    pt.y = e.clientY;

    if (gesture) {
      if (pointers.size < 2) return;
      const c = centroid();
      const dx = c.x - gesture.cx;
      if (Math.abs(dx) > 14 || Math.abs(c.y - gesture.cy) > 14) {
        gesture.moved = true;
        clearTimeout(gesture.timer);
      }
      const steps = Math.trunc(dx / 22);
      if (steps !== gesture.steps) {
        step(steps - gesture.steps);
        gesture.steps = steps;
      }
      return;
    }

    if (drawing && drawing.pane === pane && e.pointerId === drawing.shape.id) {
      const s = drawing.shape;
      s.b = pane.toNorm(e);
      if (Math.hypot(e.clientX - s.sx, e.clientY - s.sy) > 6) s.moved = true;
      pane.redraw();
    }
  });

  const endPointer = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);

    if (gesture) {
      if (pointers.size === 0) {
        clearTimeout(gesture.timer);
        const quick = performance.now() - gesture.start < 400;
        if (e.type === 'pointerup' && !gesture.moved && !gesture.done && quick) {
          // War das Video beim Antippen gelaufen, ist es jetzt schon gestoppt → so lassen
          if (!(firstDown && firstDown.wasPlaying)) play();
        }
        gesture = null;
      }
      return;
    }

    if (drawing && drawing.pane === pane && e.pointerId === drawing.shape.id) {
      const s = drawing.shape;
      drawing = null;
      if (e.type === 'pointerup') {
        if (s.moved) {
          commit(pane, s);
        } else if (s.type === 'cross' && !s.pausedHere) {
          // Kreuz per Tippen: Standardgröße
          const r = Math.min(pane.w, pane.h) * 0.04;
          s.b = { x: s.a.x + r / pane.w, y: s.a.y };
          commit(pane, s);
        }
      }
      pane.redraw();
    }
  };
  cv.addEventListener('pointerup', endPointer);
  cv.addEventListener('pointercancel', endPointer);
});

/* ======================= Aufnahme-Modus ======================= */

function setRec(on) {
  app.rec = on;
  body.classList.toggle('rec', on);
}
$('#recBtn').addEventListener('click', () => setRec(true));

$('#recbar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  if (act === 'play') togglePlay();
  else if (act === 'undo') undo();
  else if (act === 'clear') clearDrawings();
  else if (act === 'exit') setRec(false);
});

/* ======================= iOS: Zoomen der Seite verhindern ======================= */

['gesturestart', 'gesturechange', 'gestureend'].forEach((ev) =>
  document.addEventListener(ev, (e) => e.preventDefault()));

/* ======================= Offline-Fähigkeit (PWA) ======================= */

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

updateUI();

// Für Tests im Browser
window.__app = { app, panes, step, play, togglePlay };
