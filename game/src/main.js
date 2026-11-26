// main.js — Cloudline bootstrap: fixed-60Hz sim, keyboard input, chase camera, world render
// order, TITLE/PLAY/FINISH states, tiny WebAudio engine + ring chime, and the shot hooks.

import { Cam, clamp, wrapPi } from './proj.js';
import { Terrain, Clouds } from './terrain.js';
import { Course } from './rings.js';
import { Plane, drawContrails, drawShadow, drawPlane } from './plane.js';
import { drawHud, drawBezel } from './hud.js';
import { parseShot, autopilotInput, runFrozen, synthSplits } from './shots.js';

const cfg = parseShot();
const DT = 1 / 60;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

const terrain = new Terrain(cfg.seed);
const course = new Course(cfg.seed, terrain);
const clouds = new Clouds(cfg.seed);
const plane = new Plane(course.spawn);
const cam = new Cam();

// ---------- audio (oscillators only, no files, created on first keypress) ----------
const audio = { ac: null, hum: null, gain: null };
function audioEnsure() {
  if (audio.ac) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio.ac = new AC();
    audio.gain = audio.ac.createGain();
    audio.gain.gain.value = 0.0;
    audio.gain.connect(audio.ac.destination);
    const o1 = audio.ac.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 62;
    const o2 = audio.ac.createOscillator(); o2.type = 'triangle'; o2.frequency.value = 124;
    const lp = audio.ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
    o1.connect(lp); o2.connect(lp); lp.connect(audio.gain);
    o1.start(); o2.start();
    audio.hum = { o1, o2, lp };
  } catch { audio.ac = null; }
}
function audioTick() {
  if (!audio.ac || app.state !== 'play') return;
  const v = 0.016 + plane.throttle * 0.03 + (plane.boosting ? 0.03 : 0);
  audio.gain.gain.setTargetAtTime(v, audio.ac.currentTime, 0.1);
  audio.hum.o1.frequency.setTargetAtTime(50 + plane.spd * 0.55, audio.ac.currentTime, 0.15);
  audio.hum.o2.frequency.setTargetAtTime(100 + plane.spd * 1.1, audio.ac.currentTime, 0.15);
}
function audioChime() {
  if (!audio.ac) return;
  const t0 = audio.ac.currentTime;
  for (const [f, d] of [[880, 0], [1320, 0.07]]) {
    const o = audio.ac.createOscillator(), g = audio.ac.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.12, t0 + d);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + d + 0.35);
    o.connect(g); g.connect(audio.ac.destination);
    o.start(t0 + d); o.stop(t0 + d + 0.4);
  }
}

// ---------- input ----------
const keys = {};
function readInput() {
  const inp = { pitch: 0, roll: 0, yaw: 0, thr: 0, boost: 0 };
  if (keys.ArrowUp) inp.pitch -= 1;
  if (keys.ArrowDown) inp.pitch += 1;
  if (keys.ArrowLeft) inp.roll -= 1;
  if (keys.ArrowRight) inp.roll += 1;
  if (keys.a) inp.yaw -= 1;
  if (keys.d) inp.yaw += 1;
  if (keys.w) inp.thr += 1;
  if (keys.s) inp.thr -= 1;
  if (keys.plus) inp.thr += 1;
  if (keys.minus) inp.thr -= 1;
  if (keys.Shift) inp.boost = 1;
  return inp;
}
addEventListener('keydown', (e) => {
  audioEnsure();
  let k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.key === '=' || e.key === '+') k = 'plus';
  if (e.key === '-' || e.key === '_') k = 'minus';
  keys[k] = true;
  if (e.key === 'Enter') {
    if (app.state === 'title') app.startRun();
    else if (app.state === 'finish') app.startRun();
  }
  if ((k === 'r') && app.state === 'play') app.startRun();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
});
addEventListener('keyup', (e) => {
  let k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.key === '=' || e.key === '+') k = 'plus';
  if (e.key === '-' || e.key === '_') k = 'minus';
  keys[k] = false;
});

// ---------- app ----------
const app = {
  seed: cfg.seed,
  state: 'title',
  simT: 0,
  runT: 0,
  best: null,
  frozen: false,
  plane, course, terrain, cam,
  ringTimes: [],
  results: null,
  startRun() {
    plane.reset(course.spawn);
    course.reset();
    this.ringTimes = [];
    this.results = null;
    this.runT = 0;
    this.state = 'play';
    cam.place(plane.x, plane.y, plane.z, plane.yaw, plane.pitch, 0);
    status.textContent = 'Cloudline: race started, 12 rings ahead.';
  },
  buildResults() {
    const rows = [];
    let prev = 0;
    const times = this.ringTimes.length === 12 ? this.ringTimes : synthSplits(app).map(r => r.total);
    for (let i = 0; i < 12; i++) {
      rows.push({ ring: i + 1, split: times[i] - prev, total: times[i], clean: true });
      prev = times[i];
    }
    this.results = { total: times[11], rows };
    if (this.best == null || times[11] < this.best) this.best = times[11];
  },
  stepSim(inp, dt) {
    plane.step(inp, dt, terrain, this.simT);
    const res = course.check(plane, plane.prev, { x: plane.x, y: plane.y, z: plane.z }, this.simT);
    if (res === 'pass') { this.ringTimes.push(this.runT); audioChime(); }
    this.simT += dt;
    if (this.state === 'play') this.runT += dt;
    // chase camera: 34 m behind, 5 m above, smoothed attitude
    const cp = Math.cos(plane.pitch);
    const fx = Math.sin(plane.yaw) * cp, fy = Math.sin(plane.pitch), fz = -Math.cos(plane.yaw) * cp;
    const tx = plane.x - fx * 34, ty = plane.y - fy * 34 + 5, tz = plane.z - fz * 34;
    const lerp = Math.min(1, dt * 5.5);
    cam.x += (tx - cam.x) * lerp; cam.y += (ty - cam.y) * lerp; cam.z += (tz - cam.z) * lerp;
    cam.yaw += wrapPi(plane.yaw - cam.yaw) * lerp;
    cam.pitch += (plane.pitch * 0.85 - cam.pitch) * lerp;
    cam.roll += (plane.roll * 0.55 - cam.roll) * lerp;
    cam.basis();
  },
  hudView() {
    const r = course.next();
    const dist = Math.hypot(r.x - plane.x, r.y - plane.y, r.z - plane.z);
    let ringScreen = null;
    if (cam.proj(r.x, r.y, r.z)) ringScreen = { x: cam._o.sx, y: cam._o.sy };
    return {
      speedKmh: plane.spd * 3.6, altM: plane.y, headDeg: (plane.yaw * 180 / Math.PI + 360) % 360,
      ringIdx: Math.min(course.nextIdx, 11), ringDist: dist, ringScreen,
      t: this.runT, // elapsed for this run
      throttle: plane.throttle, boost: plane.boost, best: this.best,
    };
  },
  renderWorld() {
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    terrain.draw(ctx, cam, this.simT, w, h);
    course.drawRunway(ctx, cam);
    drawShadow(ctx, cam, plane, terrain);
    course.draw(ctx, cam, this.simT);
    clouds.draw(ctx, cam, this.simT);
    drawContrails(ctx, cam, plane, this.simT);
  },
  renderHudLive() {
    const w = canvas.width, h = canvas.height;
    drawPlane(ctx, cam, plane, this.simT, w, h);
    drawBezel(ctx, w, h);
    const v = this.hudView();
    v.t = this.runT;
    drawHud(ctx, v, w, h);
  },
  renderTitle() {
    const w = canvas.width, h = canvas.height;
    // logotype + ring motif
    const rg = ctx.createRadialGradient(w / 2, h * 0.34, 10, w / 2, h * 0.34, 260);
    rg.addColorStop(0, 'rgba(8,14,22,0.55)'); rg.addColorStop(1, 'rgba(8,14,22,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.strokeStyle = 'rgba(93,243,255,0.9)';
    ctx.shadowColor = 'rgba(60,230,255,0.9)'; ctx.shadowBlur = 24;
    for (let i = 0; i < 3; i++) {
      ctx.lineWidth = 5 - i;
      ctx.beginPath();
      ctx.ellipse(w / 2, h * 0.30, 150 - i * 26, (150 - i * 26) * 0.32, 0, 0, 7);
      ctx.stroke();
    }
    ctx.restore();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // scrim so controls + CTA read clean over terrain
    ctx.fillStyle = 'rgba(6,11,18,0.58)';
    ctx.beginPath(); ctx.roundRect(w / 2 - 330, h * 0.49, 660, h * 0.32, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(120,220,255,0.25)'; ctx.lineWidth = 1; ctx.stroke();
    const tg = ctx.createLinearGradient(0, h * 0.22, 0, h * 0.4);
    tg.addColorStop(0, '#eafcff'); tg.addColorStop(0.5, '#7defff'); tg.addColorStop(1, '#3fa8d0');
    ctx.font = '700 92px ui-monospace, Menlo, Consolas, monospace';
    ctx.lineWidth = 12; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(4,9,16,0.9)';   // knockout so the ring bloom never eats the letters
    ctx.strokeText('C L O U D L I N E', w / 2, h * 0.31);
    ctx.fillStyle = tg;
    ctx.fillText('C L O U D L I N E', w / 2, h * 0.31);
    ctx.font = '15px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = 'rgba(255,209,102,0.95)';
    ctx.fillText('RING RACER OVER NUSANTARA', w / 2, h * 0.40);
    ctx.fillStyle = 'rgba(235,246,252,0.98)';
    ctx.font = '15px ui-monospace, Menlo, Consolas, monospace';
    const lines = [
      '↑↓ pitch   ←→ bank & turn   A/D rudder',
      'W/S or +/- throttle   SHIFT boost',
      '12 rings climb over the islands — R restarts',
    ];
    lines.forEach((s, i) => ctx.fillText(s, w / 2, h * 0.56 + i * 26));
    ctx.font = '700 22px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = '#a5f3ff';
    ctx.fillText('PRESS ENTER TO FLY', w / 2, h * 0.72);
    drawBezel(ctx, w, h);
  },
  renderFinish() {
    const w = canvas.width, h = canvas.height;
    ctx.fillStyle = 'rgba(5,9,16,0.5)';
    ctx.fillRect(0, 0, w, h);
    // victory flypast, right of the headline
    plane.roll = 0.35;
    drawPlane(ctx, cam, plane, this.simT, w, h, { ax: w * 0.86, ay: 92, sc: 0.6 });
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 44px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = '#7defff';
    ctx.fillText('COURSE COMPLETE', w / 2, 92);
    const R = app.results;
    ctx.font = '700 26px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = '#ffd166';
    const m = Math.floor(R.total / 60), s = (R.total - m * 60).toFixed(2);
    ctx.fillText(`TOTAL ${String(m).padStart(2, '0')}:${s.padStart(5, '0')}   BEST ${app.best ? app.best.toFixed(2) + 's' : '—'}`, w / 2, 140);
    // splits table
    const x0 = w / 2 - 210, y0 = 178, rh = 27;
    ctx.fillStyle = 'rgba(6,11,18,0.75)';
    ctx.beginPath(); ctx.roundRect(x0 - 18, y0 - 24, 456, 12 * rh + 40, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(120,220,255,0.3)'; ctx.stroke();
    ctx.font = '13px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = 'rgba(150,235,255,0.9)';
    ctx.textAlign = 'left';
    ctx.fillText('RING', x0, y0 - 6); ctx.fillText('SPLIT', x0 + 150, y0 - 6);
    ctx.fillText('TOTAL', x0 + 290, y0 - 6);
    R.rows.forEach((r, i) => {
      const y = y0 + 18 + i * rh;
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0)';
      ctx.fillRect(x0 - 10, y - 11, 440, rh - 3);
      ctx.fillStyle = '#d9fbff';
      ctx.fillText(`${String(r.ring).padStart(2, '0')} ${r.ring === 12 ? '◆ FINISH' : 'R' + r.ring}`, x0, y + 3);
      ctx.fillStyle = r.split > 9.5 ? 'rgba(255,140,120,0.95)' : 'rgba(225,240,248,0.95)';
      ctx.fillText(r.split.toFixed(2) + 's', x0 + 150, y + 3);
      ctx.fillStyle = 'rgba(150,235,255,0.95)';
      ctx.fillText(Math.floor(r.total / 60) + ':' + (r.total % 60).toFixed(2).padStart(5, '0'), x0 + 290, y + 3);
    });
    ctx.textAlign = 'center';
    ctx.font = '700 18px ui-monospace, Menlo, Consolas, monospace';
    ctx.fillStyle = '#7defff';
    ctx.fillText('ENTER — FLY AGAIN', w / 2, h - 34);
    drawBezel(ctx, w, h);
  },
  render() {
    if (this.state === 'title') {
      // scenic vantage above the archipelago at golden hour
      cam.place(4300, 560, 5200, -0.4, -0.16, 0.06);
      this.renderWorld();
      plane.x = 4460; plane.y = 520; plane.z = 5060; plane.yaw = -0.4; plane.roll = 0.42; plane.pitch = -0.08;
      drawPlane(ctx, cam, plane, this.simT, canvas.width, canvas.height, { ax: canvas.width * 0.76, ay: canvas.height * 0.375, sc: 0.85 });
      this.renderTitle();
    } else if (this.state === 'play') {
      this.renderWorld();
      this.renderHudLive();
    } else {
      this.renderWorld();
      this.renderFinish();
    }
  },
};
plane.respawnFn = () => course.respawnPose();

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  cam.resize(canvas.width, canvas.height);
}
addEventListener('resize', () => { if (!app.frozen) { resize(); } });

// ---------- run ----------
resize();
cam.place(plane.x - 34, plane.y + 5, plane.z, 0, 0.05, 0);
if (cfg.shot) {
  runFrozen(app, cfg);
} else {
  let last = performance.now(), acc = 0;
  const times = [];
  app.frameTimes = times;
  function loop(now) {
    const dtReal = Math.min(0.1, (now - last) / 1000);
    last = now;
    times.push(dtReal);
    if (times.length > 240) times.shift();
    if (app.state === 'play') {
      const inp = cfg.auto ? autopilotInput(app) : readInput();
      acc += dtReal;
      let n = 0;
      while (acc >= DT && n++ < 6) { app.stepSim(inp, DT); acc -= DT; }
      audioTick();
      if (course.done() && plane.crashT <= 0) {
        app.state = 'finish';
        app.buildResults();
        status.textContent = `Finished in ${app.results.total.toFixed(2)} seconds.`;
      }
    } else if (app.state === 'title') {
      app.simT += dtReal;
    }
    app.render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
window.__app = app;
window.__auto = autopilotInput; // test hook: lets the harness fly the course without a keyboard
