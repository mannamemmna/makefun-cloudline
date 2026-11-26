// plane.js — arcade flight model (fixed 60 Hz steps) + the chase-cam aircraft: stylized jet
// drawn with paths, residual bank, exhaust glow, wingtip contrails and a terrain shadow blob.

import { clamp, wrapPi } from './proj.js';

export class Plane {
  constructor(spawn) {
    this.trail = [];       // {x,y,z,t} world wingtip puffs
    this.prev = { x: spawn.x, y: spawn.y, z: spawn.z };
    this.respawnFn = null; // set by main: (plane) => pose
    this.reset(spawn);
  }
  reset(spawn) {
    this.x = spawn.x; this.y = spawn.y; this.z = spawn.z;
    this.yaw = spawn.yaw || 0; this.pitch = 0.07; this.roll = 0;
    this.throttle = 0.62; this.boost = 1; this.spd = 58; this.vy = 0;
    this.crashT = 0; this.spin = 0; this.bounceT = 0;
    this.trail.length = 0;
  }
  // inp: {pitch, roll, yaw, thr, boost} each -1..1 (thr/boost booleans-as-numbers ok)
  step(inp, dt, terrain, t) {
    this.prev.x = this.x; this.prev.y = this.y; this.prev.z = this.z;
    if (this.crashT > 0) {
      this.crashT -= dt;
      this.spin += dt * 9;
      this.roll = this.spin;
      this.pitch = -0.6;
      this.y -= 55 * dt;
      this.x += Math.sin(this.yaw) * 20 * dt;
      this.z -= Math.cos(this.yaw) * 20 * dt;
      if (this.crashT <= 0 || this.y < terrain.height(this.x, this.z)) {
        const pose = this.respawnFn ? this.respawnFn(this) : { x: this.x, y: this.y + 80, z: this.z, yaw: this.yaw };
        this.reset(pose);
      }
      return;
    }
    if (inp.thr) this.throttle = clamp(this.throttle + inp.thr * 0.7 * dt, 0.25, 1);
    const boosting = inp.boost > 0.5 && this.boost > 0 && this.throttle > 0.45;
    if (boosting) this.boost = Math.max(0, this.boost - dt * 0.09);
    else this.boost = Math.min(1, this.boost + dt * 0.07);
    this.bounceT = Math.max(0, this.bounceT - dt);

    this.pitch = clamp(this.pitch + inp.pitch * 1.15 * dt, -0.85, 0.85);
    this.roll = clamp(this.roll + inp.roll * 2.7 * dt, -1.25, 1.25);
    if (Math.abs(inp.roll) < 0.05) this.roll *= 1 - 2.1 * dt;         // auto-level
    this.yaw += inp.yaw * 0.45 * dt + this.roll * (1.45 + this.bounceT) * dt; // bank-to-turn
    this.pitch *= 1 - 0.5 * dt;                                        // trim back
    this.pitch += clamp(-this.vy * 0.02 * dt, -0.03 * dt * 60, 0.03 * dt * 60); // lift gently follows climb rate (time-based, not per-step)

    const cp = Math.cos(this.pitch);
    const fx = Math.sin(this.yaw) * cp, fy = Math.sin(this.pitch), fz = -Math.cos(this.yaw) * cp;
    const spd = 42 + this.throttle * 58 + (boosting ? 26 : 0);
    this.spd = spd;
    this.boosting = boosting;
    this.x += fx * spd * dt; this.y += fy * spd * dt; this.z += fz * spd * dt;
    this.vy = fy * spd;
    this.yaw = wrapPi(this.yaw);
    this.x = clamp(this.x, 60, 9540); this.z = clamp(this.z, 60, 9540);
    this.y = Math.min(this.y, 950);

    const g = terrain.height(this.x, this.z);
    if (this.y < g + 2.5) {
      this.crashT = 1.4; this.spin = this.roll * 3;
      this.y = g + 2.5;
    }
    // contrail puffs from both wingtips, every other step
    if ((t * 60 | 0) % 2 === 0) {
      const rxw = Math.cos(this.yaw), rzw = Math.sin(this.yaw);
      for (const sgn of [-1, 1]) {
        this.trail.push({ x: this.x + rxw * 6.5 * sgn, y: this.y - 0.5, z: this.z + rzw * 6.5 * sgn, t });
      }
      if (this.trail.length > 64) this.trail.splice(0, this.trail.length - 64);
    }
  }
}

export function drawContrails(ctx, cam, plane, t) {
  const tr = plane.trail;
  for (let i = 1; i < tr.length; i++) {
    const a = tr[i - 1], b = tr[i];
    if (t - b.t > 0.9) continue;
    if (!cam.proj(a.x, a.y, a.z)) continue;
    if (cam._o.sc > 9) continue;               // puffs right at the lens: skip, not slabs
    const ax = cam._o.sx, ay = cam._o.sy, asc = cam._o.sc;
    if (!cam.proj(b.x, b.y, b.z)) continue;
    const age = (t - b.t) / 0.9;
    ctx.strokeStyle = `rgba(240,246,250,${(1 - age) * 0.32})`;
    ctx.lineWidth = Math.min(5, Math.max(1, (1 + age * 2) * asc * 1.6));
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(cam._o.sx, cam._o.sy); ctx.stroke();
  }
}

export function drawShadow(ctx, cam, plane, terrain) {
  const g = terrain.height(plane.x, plane.z);
  const gap = plane.y - g;
  if (gap <= 0 || gap > 420) return;
  if (!cam.proj(plane.x, g + 0.7, plane.z)) return;
  const o = cam._o;
  const a = 0.38 * (1 - gap / 420);
  ctx.fillStyle = `rgba(8,12,18,${a})`;
  ctx.beginPath();
  ctx.ellipse(o.sx, o.sy, 7 * o.sc, 2.6 * o.sc, 0, 0, 7);
  ctx.fill();
}

export function drawPlane(ctx, cam, plane, t, w, h, o = {}) {
  // chase anchor: the jet rides low-centre, nudged opposite the residual bank;
  // title/finish screens may override position (ax, ay) and size (sc)
  const rr = wrapPi(plane.roll - cam.roll);
  const sx = o.ax != null ? o.ax : cam.cx - rr * 26;
  const sy = o.ay != null ? o.ay : cam.cy + h * 0.115 + (plane.pitch - cam.pitch) * cam.f * 0.35;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(o.sc || 1.25, o.sc || 1.25);
  ctx.rotate(rr * 0.85);
  const sunlit = 'rgba(255,214,150,0.9)';

  // wings (swept, seen from behind-above)
  ctx.beginPath();
  ctx.moveTo(-4, -2); ctx.lineTo(-42, 11); ctx.lineTo(-40, 15); ctx.lineTo(-4, 7); ctx.closePath();
  ctx.moveTo(4, -2); ctx.lineTo(42, 11); ctx.lineTo(40, 15); ctx.lineTo(4, 7); ctx.closePath();
  const wg = ctx.createLinearGradient(-42, 0, 42, 0);
  wg.addColorStop(0, '#33475e'); wg.addColorStop(0.5, '#4a6484'); wg.addColorStop(1, '#2c3d52');
  ctx.fillStyle = wg; ctx.fill();
  ctx.strokeStyle = sunlit; ctx.lineWidth = 1; ctx.stroke();

  // tailplane
  ctx.beginPath();
  ctx.moveTo(-3, 10); ctx.lineTo(-16, 15); ctx.lineTo(-15, 17); ctx.lineTo(-3, 13);
  ctx.moveTo(3, 10); ctx.lineTo(16, 15); ctx.lineTo(15, 17); ctx.lineTo(3, 13);
  ctx.closePath(); ctx.fillStyle = '#31445c'; ctx.fill();

  // fuselage, nose away
  ctx.beginPath();
  ctx.moveTo(0, -17); ctx.quadraticCurveTo(4.5, -8, 4.5, 4);
  ctx.quadraticCurveTo(4, 13, 2.5, 15); ctx.lineTo(-2.5, 15);
  ctx.quadraticCurveTo(-4, 13, -4.5, 4); ctx.quadraticCurveTo(-4.5, -8, 0, -17);
  ctx.closePath();
  const fg = ctx.createLinearGradient(-5, 0, 5, 0);
  fg.addColorStop(0, '#22303f'); fg.addColorStop(0.45, '#54718f'); fg.addColorStop(1, '#22303f');
  ctx.fillStyle = fg; ctx.fill();
  ctx.strokeStyle = sunlit; ctx.lineWidth = 0.8; ctx.stroke();

  // canted twin fins
  ctx.strokeStyle = '#263646'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-3.5, 9); ctx.lineTo(-9, 18); ctx.moveTo(3.5, 9); ctx.lineTo(9, 18); ctx.stroke();
  ctx.strokeStyle = sunlit; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(-3.5, 9); ctx.lineTo(-9, 18); ctx.moveTo(3.5, 9); ctx.lineTo(9, 18); ctx.stroke();

  // canopy sheen
  ctx.fillStyle = 'rgba(160,230,255,0.8)';
  ctx.beginPath(); ctx.ellipse(0, -6, 2.2, 4.5, 0, 0, 7); ctx.fill();

  // exhausts + boost flame
  const flame = 7 + (plane.boosting ? 16 : 0) + Math.sin(t * 40) * 1.5;
  for (const ex of [-2.4, 2.4]) {
    ctx.fillStyle = plane.boosting ? '#9fe8ff' : '#ffb36b';
    ctx.beginPath(); ctx.arc(ex, 15, 2.1, 0, 7); ctx.fill();
    const gg = ctx.createRadialGradient(ex, 16, 0.5, ex, 16, flame);
    gg.addColorStop(0, plane.boosting ? 'rgba(140,225,255,0.85)' : 'rgba(255,170,90,0.7)');
    gg.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.ellipse(ex, 15 + flame * 0.45, 2.4, flame * 0.7, 0, 0, 7); ctx.fill();
  }
  // nav lights
  const blink = Math.sin(t * 9) > -0.2;
  if (blink) { ctx.fillStyle = '#ff4d5e'; ctx.beginPath(); ctx.arc(-41, 13, 1.6, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#4dff8a'; ctx.beginPath(); ctx.arc(41, 13, 1.6, 0, 7); ctx.fill();
  ctx.restore();
}
