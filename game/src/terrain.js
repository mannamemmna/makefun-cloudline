// terrain.js — seeded value-noise Nusantara: archipelago heightmap, sky, sun, clouds,
// horizon silhouette and the projected back-to-front quad painter. No libraries, no data.

export const EXTENT = 9600;   // metres of square map
import { NEAR } from './proj.js';
export const N = 96;          // grid cells per side
export const CELL = EXTENT / N; // 100 m
export const SEA = 0;

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(ix, iz, seed) {
  let h = (ix * 374761393 + iz * 668265263 + seed * 1440662683) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z, seed) {
  let s = 0, amp = 1, fq = 1, tot = 0;
  for (let o = 0; o < 4; o++) { s += vnoise(x * fq, z * fq, seed + o * 101) * amp; tot += amp; amp *= 0.5; fq *= 2.1; }
  return s / tot; // 0..1
}

// Sun direction (unit): low, ahead-right of the north-bound course — golden-hour backlight.
const SUN = (() => { const v = [0.42, 0.27, -0.87]; const l = Math.hypot(...v); return v.map(c => c / l); })();

export class Terrain {
  constructor(seed) {
    const rnd = mulberry32((seed * 7919 + 17) | 0);
    this.seed = seed | 0;
    this.lobes = [];
    for (let i = 0; i < 6; i++) {
      this.lobes.push({
        x: 1200 + rnd() * 7200, z: 900 + rnd() * 5100, // kept north of the runway apron
        r: 850 + rnd() * 1350, a: 0.5 + rnd() * 0.5,
      });
    }
    this.cones = [];
    for (let i = 0; i < 3; i++) {
      const l = this.lobes[(rnd() * this.lobes.length) | 0];
      this.cones.push({
        x: l.x + (rnd() - 0.5) * 600, z: l.z + (rnd() - 0.5) * 600,
        r: 380 + rnd() * 300, h: 430 + rnd() * 380,
      });
    }
    this.h = new Float32Array((N + 1) * (N + 1));
    for (let iz = 0; iz <= N; iz++)
      for (let ix = 0; ix <= N; ix++)
        this.h[iz * (N + 1) + ix] = this.raw(ix * CELL, iz * CELL);
    // 3x3-blurred copy for water tinting only: kills cell-band checkerboard on calm sea
    const W = N + 1;
    this.hw = new Float32Array(W * W);
    for (let iz = 0; iz < W; iz++)
      for (let ix = 0; ix < W; ix++) {
        let s = 0, c = 0;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          const jx = ix + dx, jz = iz + dz;
          if (jx < 0 || jz < 0 || jx >= W || jz >= W) continue;
          s += this.h[jz * W + jx]; c++;
        }
        this.hw[iz * W + ix] = s / c;
      }
  }
  raw(x, z) {
    const base = (fbm(x * 0.0016, z * 0.0016, this.seed) - 0.5) * 110 - 18;
    let land = 0;
    for (const l of this.lobes) {
      const d2 = ((x - l.x) ** 2 + (z - l.z) ** 2) / (l.r * l.r);
      land += l.a * Math.exp(-d2 * 1.5);
    }
    land = Math.min(1.35, land);
    // fade islands out before the southern apron so the runway sits on flat coast
    const apron = z > 6100 ? Math.max(0, 1 - (z - 6100) / 600) : 1;
    let y = base + land * 640 * apron - 95;
    for (const c of this.cones) {
      const d = Math.hypot(x - c.x, z - c.z);
      if (d < c.r * 1.7) {
        const k = Math.max(0, 1 - d / c.r);
        const s = k * k * (3 - 2 * k);           // smooth volcanic shoulder
        y += c.h * s * apron - 55 * Math.max(0, 1 - Math.abs(d - c.r * 0.16) / (c.r * 0.14)) * apron; // crater dip
      }
    }
    if (z > 6700) {
      // coastal apron: forced-flat lowland under the runway, surf line to the far south
      const t = fbm(x * 0.01, z * 0.01, this.seed + 7);
      y = z > 8450 ? Math.min(y, -30 - (z - 8450) * 0.06) : 10 + t * 8;
    }
    return Math.max(-280, Math.min(980, y));
  }
  height(x, z) {
    if (x < 0 || z < 0 || x >= EXTENT || z >= EXTENT) return -60;
    const gx = x / CELL, gz = z / CELL;
    const ix = Math.min(N - 1, gx | 0), iz = Math.min(N - 1, gz | 0);
    const fx = gx - ix, fz = gz - iz, W = N + 1;
    const a = this.h[iz * W + ix], b = this.h[iz * W + ix + 1];
    const c = this.h[(iz + 1) * W + ix], d = this.h[(iz + 1) * W + ix + 1];
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  }
  normal(x, z, out) {
    const s = 22;
    const hl = this.height(x - s, z), hr = this.height(x + s, z);
    const hd = this.height(x, z - s), hu = this.height(x, z + s);
    out.x = hl - hr; out.y = 2 * s; out.z = hd - hu;
    const l = Math.hypot(out.x, out.y, out.z) || 1;
    out.x /= l; out.y /= l; out.z /= l;
    return out;
  }
  colorAt(h, slope) {
    let r, g, b;
    if (h <= SEA) {
      const dep = Math.min(1, -h / 300);
      r = 58 - 42 * dep; g = 142 - 96 * dep; b = 182 - 104 * dep;
      if (h > -3) { r = 140; g = 206; b = 214; }                 // thin surf line at the coast
    } else if (h < 12) { r = 216; g = 196; b = 143; }            // sand coast
    else if (h < 250) {
      if (slope > 0.55) { r = 106; g = 110; b = 92; }            // exposed cut
      else if (((h / 13) | 0) & 1) { r = 71; g = 132; b = 60; }  // rice terraces, striped
      else { r = 90; g = 163; b = 74; }
    } else if (h < 540) { r = 47 - slope * 10; g = 93 - slope * 20; b = 51; } // montane jungle
    else if (h < 770) { const t = (h - 540) / 230; r = 92 + t * 24; g = 86 + t * 20; b = 80 + t * 18; } // volcanic rock
    else if (h < 860) { r = 138; g = 133; b = 126; }
    else { r = 226; g = 234; b = 242; }                          // summit snow
    return [r, g, b];
  }
  shadeAt(n) {
    const dot = n.x * SUN[0] + n.y * SUN[1] + n.z * SUN[2];
    return Math.max(0.32, Math.min(1.25, 0.55 + 0.72 * Math.max(0, dot)));
  }

  draw(ctx, cam, t, w, h) {
    this.drawSky(ctx, cam, w, h);
    this.drawSilhouette(ctx, cam, w, h);
    this.drawQuads(ctx, cam, w, h);
  }
  drawSky(ctx, cam, w, h) {
    const yh = cam.cy + cam.f * Math.tan(cam.pitch); // screen y of the horizon line
    const top = Math.max(-h, yh - h * 1.4), bot = Math.min(h * 2, yh + h * 0.25);
    const g = ctx.createLinearGradient(0, top, 0, bot);
    g.addColorStop(0, '#0c2143');
    g.addColorStop(0.55, '#2b5d8c');
    g.addColorStop(0.85, '#c98a52');
    g.addColorStop(1, '#ffcf8a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    if (cam.projDir(SUN[0], SUN[1], SUN[2])) {
      const o = cam._o;
      const gl = ctx.createRadialGradient(o.sx, o.sy, 4, o.sx, o.sy, 190);
      gl.addColorStop(0, 'rgba(255,246,216,0.95)');
      gl.addColorStop(0.12, 'rgba(255,214,140,0.55)');
      gl.addColorStop(1, 'rgba(255,180,110,0)');
      ctx.fillStyle = gl;
      ctx.fillRect(o.sx - 200, o.sy - 200, 400, 400);
      ctx.fillStyle = '#fff7dd';
      ctx.beginPath(); ctx.arc(o.sx, o.sy, 17, 0, 7); ctx.fill();
    }
    // warm haze band hugging the horizon
    const hz = ctx.createLinearGradient(0, yh - 90, 0, yh + 40);
    hz.addColorStop(0, 'rgba(255,196,130,0)');
    hz.addColorStop(0.7, 'rgba(255,196,130,0.28)');
    hz.addColorStop(1, 'rgba(255,196,130,0)');
    ctx.fillStyle = hz;
    ctx.fillRect(0, yh - 90, w, 130);
  }
  drawSilhouette(ctx, cam, w, h) {
    // ray-cast the far islands once per frame: 96 rays, coarse march, projected ridge band
    const rays = 96, step = 420, maxD = 9200;
    ctx.beginPath();
    let started = false;
    const pts = [];
    for (let i = 0; i <= rays; i++) {
      const az = cam.yaw - 1.35 + (2.7 * i) / rays;
      const sx = Math.sin(az), sz = -Math.cos(az);
      let best = null;
      for (let d = 500; d < maxD; d += step) {
        const px = cam.x + sx * d, pz = cam.z + sz * d;
        if (px < 0 || pz < 0 || px > EXTENT || pz > EXTENT) break;
        const hy = this.height(px, pz);
        if (hy > 2) {
          const ang = (hy - cam.y) / d;
          if (!best || ang > best.a) best = { a: ang, d, y: hy, x: px, z: pz };
        }
      }
      if (best && best.a > 0) {
        const k = best.d + 400;
        const wx = cam.x + sx * k, wz = cam.z + sz * k;
        if (cam.proj(wx, best.y, wz)) { pts.push([cam._o.sx, cam._o.sy]); started = true; }
      } else if (started) pts.push(null);
    }
    ctx.fillStyle = 'rgba(40,58,84,0.72)'; // hazed far-island band, not a black void
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        ctx.beginPath();
        ctx.moveTo(run[0][0], h);
        for (const p of run) ctx.lineTo(p[0], p[1]);
        ctx.lineTo(run[run.length - 1][0], h);
        ctx.closePath(); ctx.fill();
      }
      run = [];
    };
    for (const p of pts) { if (p) run.push(p); else flush(); }
    flush();
  }
  drawQuads(ctx, cam, w, h) {
    const R = 17; // half-window in cells (~1.7 km view radius)
    const pgx = Math.floor(cam.x / CELL), pgz = Math.floor(cam.z / CELL);
    const x0 = Math.max(0, pgx - R), x1 = Math.min(N - 1, pgx + R);
    const z0 = Math.max(0, pgz - R), z1 = Math.min(N - 1, pgz + R);
    const W = N + 1, hs = this.h, nrm = { x: 0, y: 1, z: 0 };
    const quads = [];
    for (let iz = z0; iz <= z1; iz++) {
      for (let ix = x0; ix <= x1; ix++) {
        const bx = ix * CELL, bz = iz * CELL;
        const ha = hs[iz * W + ix], hb = hs[iz * W + ix + 1];
        const hc = hs[(iz + 1) * W + ix], hd = hs[(iz + 1) * W + ix + 1];
        const mx = bx + CELL / 2, mz = bz + CELL / 2;
        this.normal(mx, mz, nrm);
        const slope = 1 - nrm.y;
        const avg = (ha + hb + hc + hd) / 4;
        // water stays flat and calm — tint from the blurred field, no seabed sparkle
        const wavg = avg <= SEA ? (this.hw[iz * W + ix] + this.hw[iz * W + ix + 1] + this.hw[(iz + 1) * W + ix] + this.hw[(iz + 1) * W + ix + 1]) / 4 : avg;
        const shade = avg <= SEA ? 0.94
          : this.shadeAt(nrm) * (0.96 + 0.08 * hash2(ix, iz, this.seed + 3));
        const [br, bg, bb] = this.colorAt(avg <= SEA ? wavg : avg, slope);
        // project four corners straight into a flat array — no per-corner allocations
        const o = cam._o, sp = new Array(8);
        let ok = true, depth = 0, sx = 0, sy = 0;
        const xs = [bx, bx + CELL, bx + CELL, bx], zs = [bz, bz, bz + CELL, bz + CELL];
        const ys = [ha, hb, hd, hc];
        for (let c = 0; c < 4; c++) {
          const dx = xs[c] - cam.x, dy = ys[c] - cam.y, dz = zs[c] - cam.z;
          o.z = dx * cam.fx + dy * cam.fy + dz * cam.fz;
          if (o.z < NEAR) { ok = false; break; }
          o.x = dx * cam.rx + dy * cam.ry + dz * cam.rz;
          o.y = dx * cam.ux + dy * cam.uy + dz * cam.uz;
          const sc = cam.f / o.z;
          sp[c * 2] = cam.cx + o.x * sc; sp[c * 2 + 1] = cam.cy - o.y * sc;
          depth += o.z; sx += sp[c * 2]; sy += sp[c * 2 + 1];
        }
        if (!ok) continue;
        if (sx / 4 < -w || sx / 4 > w * 2 || sy / 4 < -h || sy / 4 > h * 2) continue; // rough cull
        // golden-hour aerial perspective: wash distant ground toward the horizon haze
        const cz = depth / 4;
        const fog = Math.min(0.62, Math.max(0, (cz - 600) / 3300));
        const r = br * shade, g = bg * shade, b = bb * shade;
        const col = `rgb(${(r + (255 - r) * fog) | 0},${(g + (203 - g) * fog) | 0},${(b + (148 - b) * fog) | 0})`;
        quads.push({ d: cz, sp, col, seam: fog < 0.28 && avg > SEA });
      }
    }
    quads.sort((a, b) => b.d - a.d);
    for (const q of quads) {
      const p = q.sp;
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(p[2], p[3]);
      ctx.lineTo(p[4], p[5]);
      ctx.lineTo(p[6], p[7]);
      ctx.closePath();
      ctx.fillStyle = q.col;
      if (q.seam) { ctx.fill(); ctx.strokeStyle = q.col; ctx.lineWidth = 1; ctx.stroke(); }
      else ctx.fill();
    }
  }
}

export class Clouds {
  constructor(seed) {
    const rnd = mulberry32((seed * 104729 + 3) | 0);
    this.list = [];
    for (let i = 0; i < 26; i++) {
      this.list.push({
        x: rnd() * EXTENT, z: rnd() * EXTENT, y: 250 + rnd() * 300,
        r: 130 + rnd() * 200, a: 0.5 + rnd() * 0.4,
      });
    }
    const s = 128, cv = document.createElement('canvas');
    cv.width = s; cv.height = s;
    const c = cv.getContext('2d');
    const g = c.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.55, 'rgba(250,244,238,0.55)');
    g.addColorStop(1, 'rgba(245,238,235,0)');
    c.fillStyle = g; c.fillRect(0, 0, s, s);
    this.sprite = cv;
  }
  draw(ctx, cam, t) {
    const vis = [];
    for (const c of this.list) {
      const wx = ((c.x + t * 7) % EXTENT + EXTENT) % EXTENT;
      if (!cam.proj(wx, c.y, c.z)) continue;
      const o = cam._o;
      vis.push({ z: o.z, sx: o.sx, sy: o.sy, sc: o.sc, c });
    }
    vis.sort((a, b) => b.z - a.z);
    for (const v of vis) {
      if (v.z < 90) continue; // inside/below the puff: skip rather than wash the screen
      const r = v.c.r * v.sc;
      if (r < 2 || r > 430 || v.sx < -r || v.sx > innerWidth + r) continue; // no screen-filling balloons
      ctx.globalAlpha = Math.min(0.9, v.c.a);
      ctx.drawImage(this.sprite, v.sx - r, v.sy - r * 0.62, r * 2, r * 1.24);
      ctx.drawImage(this.sprite, v.sx - r * 0.55, v.sy - r * 0.85, r * 1.25, r * 0.9);
    }
    ctx.globalAlpha = 1;
  }
}
