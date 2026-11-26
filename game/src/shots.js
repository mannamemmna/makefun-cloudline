// shots.js — deterministic screenshot hooks (?shot=start|play|end&seed=N), the frozen-state
// runner used by main.js, and the autopilot that flies the course without a keyboard.

import { mulberry32 } from './terrain.js';
import { wrapPi } from './proj.js';

export function parseShot() {
  const q = new URLSearchParams(location.search);
  const auto = q.get('auto') === '1';
  return { shot: q.get('shot') || '', seed: Math.max(1, Number(q.get('seed')) || 1), auto };
}

// Steering computer: feeds the same input struct the keyboard builds.
export function autopilotInput(app) {
  const p = app.plane, r = app.course.next();
  const inp = { pitch: 0, roll: 0, yaw: 0, thr: 0, boost: 0 };
  const dx = r.x - p.x, dy = r.y - p.y, dz = r.z - p.z;
  const hd = Math.hypot(dx, dz);
  const desYaw = Math.atan2(dx, -dz);
  const dyaw = wrapPi(desYaw - p.yaw);
  const desRoll = Math.max(-0.9, Math.min(0.9, dyaw * 2.1));
  const rollErr = desRoll - p.roll;
  inp.roll = Math.abs(rollErr) < 0.04 ? 0 : Math.max(-1, Math.min(1, rollErr * 2.4)); // deadband: no wing buzz
  const desPitch = Math.max(-0.3, Math.min(0.35, Math.atan2(dy, hd) * 1.1));
  const pitErr = desPitch - p.pitch;
  inp.pitch = Math.abs(pitErr) < 0.02 ? 0 : Math.max(-1, Math.min(1, pitErr * 2.6));
  inp.thr = (0.62 - p.throttle) * 1.6;
  inp.boost = Math.abs(dyaw) < 0.25 && hd > 240 ? 1 : 0;
  return inp;
}

// Deterministic frozen states. Every animation phase derives from simT, so two loads of the
// same seed render pixel-identical frames.
export function runFrozen(app, cfg) {
  const DT = 1 / 60;
  if (cfg.shot === 'start') {
    app.state = 'title';
    app.simT = 6;
    app.render();
  } else if (cfg.shot === 'play') {
    app.state = 'play';
    for (let k = 0; k < 480; k++) app.stepSim(autopilotInput(app), DT); // t = 8.0 s
    app.render();
  } else if (cfg.shot === 'end') {
    app.state = 'play';
    let guard = 0;
    while (!app.course.done() && guard++ < 9000) app.stepSim(autopilotInput(app), DT);
    app.state = 'finish';
    app.buildResults();
    app.render();
  }
  app.frozen = true;
  window.__shotDone = true;
}

// Split table for the finish screen, from real pass timestamps when flown, else a seeded
// synthetic run (title/end shots never depend on wall-clock).
export function synthSplits(app) {
  const rows = [];
  const rnd = mulberry32(app.seed * 31337 + 7);
  let t = 0;
  for (let i = 0; i < 12; i++) {
    const leg = 6.8 + rnd() * 3.4 + (app.course.rings[i].y - (i ? app.course.rings[i - 1].y : 40)) / 90;
    t += leg;
    rows.push({ ring: i + 1, split: leg, total: t, clean: rnd() > 0.2 });
  }
  return rows;
}
