// rings.js — the twelve-ring course (seeded climbing spline over the islands), the
// departure runway, torus-style ring painting and plane/ring interaction (pass, rim bounce).

import { mulberry32, EXTENT } from './terrain.js';

export const RING_R = 55;  // metres
export const TUBE = 6;     // metres
const SEG = 28;

export class Course {
  constructor(seed, terrain) {
    const rnd = mulberry32((seed * 6151 + 101) | 0);
    this.runway = { x: 4800, z0: 6740, z1: 7650, wid: 48, y: terrain.height(4800, 7300) + 0.8 };
    this.spawn = { x: 4800, y: this.runway.y + 34, z: 7980 };
    // waypoints: climb north over the archipelago, always clearing terrain
    const wp = [{ x: this.spawn.x, y: 70, z: 7500 }];
    let x = 4800, y = 130, z = 7150;
    for (let i = 0; i < 12; i++) {
      x = Math.max(1400, Math.min(8200, x + (rnd() - 0.5) * 1350));
      z -= 420 + rnd() * 240;
      y += 34 + rnd() * 42;
      const th = terrain.height(x, z);
      y = Math.min(830, Math.max(y, th + 115));
      wp.push({ x, y, z });
    }
    this.rings = [];
    for (let i = 0; i < 12; i++) {
      const p = wp[i + 1], a = wp[i], b = wp[i + 2] || { x: p.x + (p.x - a.x), y: p.y + (p.y - a.y), z: p.z + (p.z - a.z) };
      let tx = b.x - a.x, ty = b.y - a.y, tz = b.z - a.z;
      const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
      // ring plane basis: right = t x up-world(0,1,0) = (tz, 0, -tx); upv = right x t
      let rx = tz, ry = 0, rz = -tx;
      const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
      const ux = ry * tz - rz * ty, uy = rz * tx - rx * tz, uz = rx * ty - ry * tx; // right x t
      const pts = [];
      for (let k = 0; k < SEG; k++) {
        const a2 = (k / SEG) * Math.PI * 2;
        const ca = Math.cos(a2), sa = Math.sin(a2);
        pts.push({
          x: p.x + (rx * ca + ux * sa) * RING_R,
          y: p.y + (ry * ca + uy * sa) * RING_R,
          z: p.z + (rz * ca + uz * sa) * RING_R,
        });
      }
      this.rings.push({
        x: p.x, y: p.y, z: p.z, fx: tx, fy: ty, fz: tz, rx, ry, rz, ux, uy, uz,
        pts, phase: rnd() * 6.28, passed: false, passT: 0, flash: 0,
      });
    }
    this.nextIdx = 0;
    this.passCount = 0;
  }
  reset() {
    for (const r of this.rings) { r.passed = false; r.passT = 0; r.flash = 0; }
    this.nextIdx = 0; this.passCount = 0;
  }
  next() { return this.rings[Math.min(this.nextIdx, 11)]; }
  done() { return this.nextIdx >= 12; }
  respawnPose() {
    if (this.nextIdx === 0) return { x: this.spawn.x, y: this.spawn.y, z: this.spawn.z, yaw: 0 };
    const r = this.rings[this.nextIdx - 1];
    return { x: r.x - r.fx * 240, y: r.y - r.fy * 240 + 12, z: r.z - r.fz * 240, yaw: Math.atan2(r.fx, -r.fz) };
  }
  // planePrev/planeNow: returns 'pass' | 'bounce' | null; mutates plane on bounce.
  check(plane, pp, pn, t) {
    if (this.done()) return null;
    const r = this.rings[this.nextIdx];
    const sp = (pp.x - r.x) * r.fx + (pp.y - r.y) * r.fy + (pp.z - r.z) * r.fz;
    const sn = (pn.x - r.x) * r.fx + (pn.y - r.y) * r.fy + (pn.z - r.z) * r.fz;
    if (!(sp < 0 && sn >= 0)) return null;
    const k = -sp / (sn - sp || 1e-6);
    const ix = pp.x + (pn.x - pp.x) * k, iy = pp.y + (pn.y - pp.y) * k, iz = pp.z + (pn.z - pp.z) * k;
    const dx = ix - r.x, dy = iy - r.y, dz = iz - r.z;
    const cr = dx * r.rx + dy * r.ry + dz * r.rz;   // radial coords in ring plane
    const cu = dx * r.ux + dy * r.uy + dz * r.uz;
    const rad = Math.hypot(cr, cu);
    if (rad < RING_R - TUBE) {
      r.passed = true; r.passT = t; r.flash = 1;
      this.nextIdx++; this.passCount++;
      return 'pass';
    }
    if (rad < RING_R + TUBE) {
      // soft bounce: shove the plane out along the radial direction, damp attitude
      const s = (RING_R + TUBE + 2 - rad) || 1;
      const nx = (cr / (rad || 1)) * r.rx + (cu / (rad || 1)) * r.ux;
      const ny = (cr / (rad || 1)) * r.ry + (cu / (rad || 1)) * r.uy;
      const nz = (cr / (rad || 1)) * r.rz + (cu / (rad || 1)) * r.uz;
      plane.x += nx * s; plane.y += ny * s; plane.z += nz * s;
      plane.pitch *= 0.5; plane.roll *= 0.4; plane.bounceT = 0.5;
      return 'bounce';
    }
    return null;
  }
  drawRunway(ctx, cam) {
    const rw = this.runway, hw = rw.wid / 2;
    // march north (-Z) in short chunks, far first, skipping corners behind the near plane
    const zBack = Math.min(rw.z1, cam.z - 6); // nearest drawable z (behind camera otherwise)
    for (let z = rw.z0; z < zBack; z += 40) {
      const z2 = Math.min(z + 40, zBack);
      const cs = [[rw.x - hw, z2], [rw.x + hw, z2], [rw.x + hw, z], [rw.x - hw, z]];
      const sp = [];
      let ok = true;
      for (const [x, zz] of cs) {
        if (!cam.proj(x, rw.y, zz)) { ok = false; break; }
        sp.push(cam._o.sx, cam._o.sy);
      }
      if (!ok) continue;
      ctx.beginPath();
      ctx.moveTo(sp[0], sp[1]);
      ctx.lineTo(sp[2], sp[3]);
      ctx.lineTo(sp[4], sp[5]);
      ctx.lineTo(sp[6], sp[7]);
      ctx.closePath();
      ctx.fillStyle = '#161b22'; ctx.fill();
      ctx.strokeStyle = 'rgba(210,220,226,0.65)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(sp[0], sp[1]); ctx.lineTo(sp[6], sp[7]);
      ctx.moveTo(sp[2], sp[3]); ctx.lineTo(sp[4], sp[5]); ctx.stroke();
    }
    // piano-bar threshold stripes at the far (north) end
    ctx.fillStyle = 'rgba(240,244,246,0.88)';
    for (let i = 0; i < 8; i++) {
      const lx0 = rw.x - hw + 5 + i * ((rw.wid - 10) / 8);
      const cs = [[lx0, rw.z0 + 22], [lx0 + 3.2, rw.z0 + 22], [lx0 + 3.2, rw.z0], [lx0, rw.z0]];
      const sp = [];
      let ok = true;
      for (const [x, zz] of cs) {
        if (!cam.proj(x, rw.y + 0.1, zz)) { ok = false; break; }
        sp.push(cam._o.sx, cam._o.sy);
      }
      if (!ok) continue;
      ctx.beginPath();
      ctx.moveTo(sp[0], sp[1]); ctx.lineTo(sp[2], sp[3]); ctx.lineTo(sp[4], sp[5]); ctx.lineTo(sp[6], sp[7]);
      ctx.closePath(); ctx.fill();
    }
    // centreline dashes
    ctx.strokeStyle = 'rgba(235,240,242,0.9)';
    for (let z = rw.z1 - 30; z > rw.z0 + 20; z -= 90) {
      if (!cam.proj(rw.x, rw.y + 0.2, z)) continue;
      const a = { sx: cam._o.sx, sy: cam._o.sy, z: cam._o.z };
      if (!cam.proj(rw.x, rw.y + 0.2, z - 40)) continue;
      const b = { sx: cam._o.sx, sy: cam._o.sy };
      ctx.lineWidth = Math.min(9, Math.max(1, 2.4 * cam.f / a.z));
      ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
    }
    // threshold bars + edge lights (radii in world metres × perspective, hard-capped on screen)
    for (let i = 0; i < 6; i++) {
      const lx = rw.x - hw + 4 + i * ((rw.wid - 8) / 5);
      for (const z of [rw.z1 - 6, rw.z0 + 6]) {
        if (!cam.proj(lx, rw.y + 0.3, z)) continue;
        ctx.fillStyle = 'rgba(255,214,120,0.95)';
        ctx.beginPath(); ctx.arc(cam._o.sx, cam._o.sy, Math.min(5, Math.max(0.8, 0.6 * cam._o.sc)), 0, 7); ctx.fill();
      }
    }
    for (let z = rw.z0; z <= rw.z1; z += 60) {
      for (const lx of [rw.x - hw - 2, rw.x + hw + 2]) {
        if (!cam.proj(lx, rw.y + 0.4, z)) continue;
        ctx.fillStyle = 'rgba(255,190,90,0.9)';
        ctx.beginPath(); ctx.arc(cam._o.sx, cam._o.sy, Math.min(4, Math.max(0.7, 0.35 * cam._o.sc)), 0, 7); ctx.fill();
      }
    }
  }
  draw(ctx, cam, t) {
    const vis = [];
    for (let i = 0; i < 12; i++) {
      const r = this.rings[i];
      if (!cam.proj(r.x, r.y, r.z)) continue;
      vis.push({ i, r, z: cam._o.z, sx: cam._o.sx, sy: cam._o.sy });
      if (r.flash > 0) r.flash = Math.max(0, 1 - (t - r.passT) * 1.4); // pass flare, ~0.7 s decay
    }
    vis.sort((a, b) => b.z - a.z);
    for (const v of vis) {
      const { r, i } = v;
      const sp = [];
      let ok = true;
      for (const p of r.pts) {
        if (!cam.proj(p.x, p.y, p.z)) { ok = false; break; }
        sp.push(cam._o.sx, cam._o.sy);
      }
      if (!ok) continue;
      const lw = Math.max(2.2, (TUBE * 2 * cam.f) / v.z);
      const isNext = i === this.nextIdx;
      const pulse = 1 + 0.12 * Math.sin(t * 5 + r.phase);
      const flash = r.flash;
      let col, glow;
      if (flash > 0.02) { col = `rgba(255,${(200 + 55 * flash) | 0},${(255) | 0},${0.6 + 0.4 * flash})`; glow = '#ffffff'; }
      else if (r.passed) { col = 'rgba(255,80,190,0.5)'; glow = 'rgba(255,80,190,0.5)'; }
      else if (i === 11) { col = '#ffd166'; glow = '#ffd166'; }
      else { col = isNext ? '#5df3ff' : '#35d6f0'; glow = 'rgba(60,230,255,0.9)'; }
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(sp[0], sp[1]);
      for (let k = 2; k < SEG * 2; k += 2) ctx.lineTo(sp[k], sp[k + 1]);
      ctx.closePath();
      // faint interior film
      ctx.fillStyle = r.passed ? 'rgba(255,80,190,0.05)' : 'rgba(80,235,255,0.06)';
      ctx.fill();
      // shadowBlur is costly: reserve the real bloom for rings within ~1.6 km
      const near = v.z < 1600;
      if (near) {
        ctx.shadowColor = glow;
        ctx.shadowBlur = Math.min(30, lw * 2.4) * (isNext ? 1.3 : 1);
      }
      ctx.strokeStyle = col;
      ctx.lineWidth = lw * pulse * (1 + flash * 0.8);
      ctx.stroke();
      ctx.shadowBlur = 0;
      if (!near) { // cheap halo for distant rings
        ctx.strokeStyle = r.passed ? 'rgba(255,80,190,0.16)' : 'rgba(60,230,255,0.18)';
        ctx.lineWidth = lw * 2.2;
        ctx.stroke();
        ctx.strokeStyle = col;
        ctx.lineWidth = lw * pulse * (1 + flash * 0.8);
      }
      ctx.strokeStyle = `rgba(240,255,255,${r.passed ? 0.25 : 0.85})`;
      ctx.lineWidth = Math.max(1, lw * 0.35);
      ctx.stroke();
      // hub nodes at 45° offsets — sells the torus
      ctx.fillStyle = col;
      for (let k = 0; k < SEG; k += SEG / 4) {
        ctx.beginPath(); ctx.arc(sp[k * 2], sp[k * 2 + 1], Math.max(1.5, lw * 0.85), 0, 7); ctx.fill();
      }
      ctx.restore();
    }
  }
}
