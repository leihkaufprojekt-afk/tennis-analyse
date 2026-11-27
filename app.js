'use strict';
/*
 * Tennis-Analyse – Video Bild für Bild ansehen und im Standbild einzeichnen.
 * Alles läuft lokal im Browser, es wird nichts hochgeladen.
 */

const $ = (s) => document.querySelector(s);
const body = document.body;
const video = $('#video');
const canvas = $('#draw');
const ctx = canvas.getContext('2d');
const stage = $('#stage');
const frameEl = $('#frame');
const seek = $('#seek');
const timeEl = $('#time');
const fpsBtn = $('#fps');

const FPS_CHOICES = [null, 24, 25, 30, 50, 60, 120, 240]; // null = automatisch erkennen

const state = {
  tool: 'circle',
  color: '#ff3b30',
  shapes: [],        // fertige Zeichnungen (Koordinaten 0..1 relativ zum Videobild)
  current: null,     // Zeichnung, die gerade mit dem Finger gezogen wird
  w: 0, h: 0,        // angezeigte Videogröße in CSS-Pixeln
  fpsManual: null,
  fpsDetected: null,
  lastMediaTime: null, // Zeitstempel des gerade angezeigten Bildes (von Safari gemeldet)
  frameIdx: null,      // aktuelle Bildnummer beim Bild-für-Bild-Springen
  rec: false,
  scrubbing: false,
};

let objectUrl = null;

/* ---------------- Video laden ---------------- */

$('#file').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  loadVideo(URL.createObjectURL(file), true);
  e.target.value = '';
});

function loadVideo(url, revokable) {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = revokable ? url : null;
  state.shapes = [];
  state.current = null;
  resetFps();
  video.src = url;
  video.load();
  body.classList.add('has-video');
}

video.addEventListener('loadedmetadata', () => {
  video.playbackRate = currentRate();
  layout();
  // Erstes Bild anzeigen (iOS zeigt sonst bis zum ersten Abspielen nur Schwarz)
  try { video.currentTime = 0.001; } catch (_) {}
  seek.max = video.duration || 1;
  updateTime();
});

/* ---------------- Größe: Zeichenfläche exakt über dem Video ---------------- */

function layout() {
  const r = stage.getBoundingClientRect();
  const vw = video.videoWidth || 16;
  const vh = video.videoHeight || 9;
  const s = Math.min(r.width / vw, r.height / vh);
  const w = Math.max(1, Math.floor(vw * s));
  const h = Math.max(1, Math.floor(vh * s));
  frameEl.style.width = w + 'px';
  frameEl.style.height = h + 'px';
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  state.w = w;
  state.h = h;
  redraw();
}
new ResizeObserver(layout).observe(stage);
window.addEventListener('orientationchange', () => setTimeout(layout, 300));

/* ---------------- Abspielen ---------------- */

function play() {
  // Beim Weiterlaufen werden die Zeichnungen automatisch gelöscht
  state.shapes = [];
  state.current = null;
  state.frameIdx = null;
  redraw();
  const p = video.play();
  if (p && p.catch) p.catch(() => {});
}

function togglePlay() {
  if (!video.src) return;
  if (video.paused || video.ended) play(); else video.pause();
}

$('#play').addEventListener('click', togglePlay);
video.addEventListener('play', () => body.classList.add('playing'));
video.addEventListener('pause', () => body.classList.remove('playing'));
video.addEventListener('ended', () => body.classList.remove('playing'));

$('#mute').addEventListener('click', (e) => {
  video.muted = !video.muted;
  e.currentTarget.textContent = video.muted ? 'Ton aus' : 'Ton an';
});

/* ---------------- Geschwindigkeit ---------------- */

function currentRate() {
  const on = document.querySelector('#speeds .on');
  return on ? parseFloat(on.dataset.rate) : 1;
}

$('#speeds').addEventListener('click', (e) => {
  const b = e.target.closest('[data-rate]');
  if (!b) return;
  document.querySelectorAll('#speeds .btn').forEach((x) => x.classList.toggle('on', x === b));
  video.playbackRate = parseFloat(b.dataset.rate);
  video.defaultPlaybackRate = video.playbackRate;
});

/* ---------------- Bildrate (fps) erkennen ---------------- */

let lastMeta = null;
let samples = [];

function resetFps() {
  state.fpsDetected = null;
  state.lastMediaTime = null;
  state.frameIdx = null;
  lastMeta = null;
  samples = [];
  updateFpsLabel();
}

function getFps() {
  return state.fpsManual || state.fpsDetected || 30;
}

function updateFpsLabel() {
  if (state.fpsManual) fpsBtn.textContent = state.fpsManual + ' fps';
  else fpsBtn.textContent = (state.fpsDetected ? state.fpsDetected : '30?') + ' fps (auto)';
}

fpsBtn.addEventListener('click', () => {
  const i = FPS_CHOICES.indexOf(state.fpsManual);
  state.fpsManual = FPS_CHOICES[(i + 1) % FPS_CHOICES.length];
  state.frameIdx = null;
  updateFpsLabel();
  updateTime();
});

function estimateFps() {
  const s = samples.slice().sort((a, b) => a - b);
  const d = s[Math.floor(s.length * 0.1)]; // kurze Abstände = echte Bildabstände
  const f = 1 / d;
  const common = [24, 25, 30, 48, 50, 60, 90, 120, 240];
  const snap = common.find((c) => Math.abs(f - c) / c < 0.05);
  const fps = snap || Math.round(f);
  if (fps !== state.fpsDetected) {
    state.fpsDetected = fps;
    updateFpsLabel();
  }
}

// Safari meldet für jedes angezeigte Bild dessen genauen Zeitstempel
if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
  const onFrame = (_now, meta) => {
    state.lastMediaTime = meta.mediaTime;
    if (!video.paused && lastMeta && meta.presentedFrames - lastMeta.presentedFrames === 1) {
      const d = meta.mediaTime - lastMeta.mediaTime;
      if (d > 0.002 && d < 0.2) {
        samples.push(d);
        if (samples.length > 90) samples.shift();
        if (samples.length >= 10) estimateFps();
      }
    }
    lastMeta = meta;
    updateTime(meta.mediaTime);
    video.requestVideoFrameCallback(onFrame);
  };
  video.requestVideoFrameCallback(onFrame);
}

/* ---------------- Springen (Bild für Bild & Zeitleiste) ---------------- */

let seekBusy = false;
let seekStarted = 0;
let queuedTime = null;

// Mehrere schnelle Sprünge werden gesammelt, damit Safari nicht überlastet wird
function seekTo(t) {
  if (seekBusy && performance.now() - seekStarted < 1000) { queuedTime = t; return; }
  seekBusy = true;
  seekStarted = performance.now();
  video.currentTime = t;
}

video.addEventListener('seeked', () => {
  if (queuedTime != null) {
    const t = queuedTime;
    queuedTime = null;
    seekStarted = performance.now();
    video.currentTime = t;
  } else {
    seekBusy = false;
  }
  updateTime();
});

function stepFrame(delta) {
  if (!video.src || !video.duration) return;
  if (!video.paused) video.pause();
  const fps = getFps();
  if (state.frameIdx == null) {
    // Zeitstempel des angezeigten Bildes nur nehmen, wenn er wirklich zur aktuellen Position passt
    const lt = state.lastMediaTime;
    const ct = video.currentTime;
    const base = (lt != null && lt <= ct + 0.001 && ct - lt < 1.5 / fps) ? lt : ct;
    state.frameIdx = Math.floor(base * fps + 0.02);
  }
  const maxIdx = Math.max(0, Math.floor(video.duration * fps) - 1);
  state.frameIdx = Math.min(maxIdx, Math.max(0, state.frameIdx + delta));
  // Mitte des Bildes ansteuern = sicherer Treffer
  seekTo((state.frameIdx + 0.5) / fps);
  updateTime((state.frameIdx + 0.5) / fps);
}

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
holdRepeat($('#prev'), () => stepFrame(-1));
holdRepeat($('#next'), () => stepFrame(1));

seek.addEventListener('input', () => {
  state.scrubbing = true;
  if (!video.paused) video.pause();
  state.frameIdx = null;
  seekTo(parseFloat(seek.value));
  updateTime(parseFloat(seek.value));
});
seek.addEventListener('change', () => { state.scrubbing = false; });

video.addEventListener('timeupdate', () => updateTime());

function fmt(t) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2);
}

function updateTime(t) {
  if (t == null) t = video.currentTime || 0;
  const n = Math.floor(t * getFps() + 0.02) + 1;
  timeEl.textContent = fmt(t) + ' · Bild ' + n;
  if (!state.scrubbing) seek.value = t;
}

/* ---------------- Zeichnen ---------------- */

// Werkzeugknöpfe gibt es zweimal (normale Steuerung + Aufnahme-Leiste) – beide bleiben synchron
document.addEventListener('click', (e) => {
  const b = e.target.closest('.tool');
  if (!b) return;
  state.tool = b.dataset.tool;
  state.color = b.dataset.color;
  document.querySelectorAll('.tool').forEach((x) =>
    x.classList.toggle('on', x.dataset.tool === state.tool && x.dataset.color === state.color));
});

$('#undo').addEventListener('click', () => { state.shapes.pop(); redraw(); });
$('#clear').addEventListener('click', () => { state.shapes = []; redraw(); });

function lineWidth() {
  return Math.max(3, Math.min(state.w, state.h) * 0.011);
}

function drawShape(s) {
  const { w, h } = state;
  const ax = s.a.x * w, ay = s.a.y * h, bx = s.b.x * w, by = s.b.y * h;
  const r = Math.hypot(bx - ax, by - ay);
  const lw = lineWidth();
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

function redraw() {
  ctx.clearRect(0, 0, state.w, state.h);
  for (const s of state.shapes) drawShape(s);
  if (state.current && state.current.moved) drawShape(state.current);
}

function toNorm(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
}

/*
 * Finger-Steuerung auf dem Video:
 *  - 1 Finger, Video läuft  → Video stoppt (Standbild)
 *  - 1 Finger, Standbild    → zeichnen (Linie: ziehen, Kreis: von Mitte aus ziehen,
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

canvas.addEventListener('pointerdown', (e) => {
  if (!body.classList.contains('has-video')) return;
  e.preventDefault();
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (pointers.size === 1) {
    const wasPlaying = !video.paused && !video.ended;
    firstDown = { wasPlaying };
    if (wasPlaying) video.pause();
    const p = toNorm(e);
    state.current = { type: state.tool, color: state.color, a: p, b: p, moved: false, id: e.pointerId,
                      sx: e.clientX, sy: e.clientY, pausedHere: wasPlaying };
  } else if (pointers.size === 2 && !gesture) {
    state.current = null; // zweiter Finger = Geste, keine Zeichnung
    redraw();
    const c = centroid();
    gesture = {
      start: performance.now(), cx: c.x, cy: c.y, moved: false, steps: 0, done: false,
      timer: setTimeout(() => {
        if (gesture && !gesture.moved) {
          gesture.done = true;
          if (state.rec) setRec(false);
        }
      }, 700),
    };
  }
});

canvas.addEventListener('pointermove', (e) => {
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
      stepFrame(steps - gesture.steps);
      gesture.steps = steps;
    }
    return;
  }

  const c = state.current;
  if (c && e.pointerId === c.id) {
    c.b = toNorm(e);
    if (Math.hypot(e.clientX - c.sx, e.clientY - c.sy) > 6) c.moved = true;
    redraw();
  }
});

function endPointer(e) {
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

  const c = state.current;
  if (c && e.pointerId === c.id) {
    state.current = null;
    if (e.type === 'pointerup') {
      if (c.moved) {
        commit(c);
      } else if (c.type === 'cross' && !c.pausedHere) {
        // Kreuz per Tippen: Standardgröße
        const r = Math.min(state.w, state.h) * 0.04;
        c.b = { x: c.a.x + r / state.w, y: c.a.y };
        commit(c);
      }
    }
    redraw();
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

function commit(c) {
  state.shapes.push({ type: c.type, color: c.color, a: c.a, b: c.b });
}

/* ---------------- Aufnahme-Modus ---------------- */

let hintTimer = null;
function showHint(text, ms) {
  const el = $('#hint');
  el.innerHTML = text;
  el.classList.add('show');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => el.classList.remove('show'), ms || 3000);
}

function setRec(on) {
  state.rec = on;
  body.classList.toggle('rec', on);
}
$('#recBtn').addEventListener('click', () => setRec(true));

holdRepeat($('#rprev'), () => stepFrame(-1));
holdRepeat($('#rnext'), () => stepFrame(1));
$('#recbar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  if (act === 'play') togglePlay();
  else if (act === 'undo') { state.shapes.pop(); redraw(); }
  else if (act === 'clear') { state.shapes = []; redraw(); }
  else if (act === 'exit') setRec(false);
});

/* ---------------- iOS: Zoomen der Seite verhindern ---------------- */

['gesturestart', 'gesturechange', 'gestureend'].forEach((ev) =>
  document.addEventListener(ev, (e) => e.preventDefault()));

/* ---------------- Offline-Fähigkeit (PWA) ---------------- */

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// Für Tests im Browser
window.__app = { state, loadVideo, stepFrame, getFps };
