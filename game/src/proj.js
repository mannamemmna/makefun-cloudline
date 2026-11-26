// proj.js — camera basis + perspective projection shared by every Cloudline renderer.
// World axes: +X east, +Y up, -Z north. Yaw is compass-style: clockwise from north, so
// forward(yaw=0) = (0,0,-1) and heading degrees = yaw*180/PI mod 360.

export const NEAR = 4; // metres; camera-space points closer than this are skipped

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function wrapPi(a) { a %= Math.PI * 2; if (a > Math.PI) a -= Math.PI * 2; if (a < -Math.PI) a += Math.PI * 2; return a; }

export class Cam {
  constructor() {
    this.x = 0; this.y = 60; this.z = 0;
    this.yaw = 0; this.pitch = 0; this.roll = 0;
    this.f = 560; this.cx = 640; this.cy = 368;
    // camera-space basis vectors (forward / right / up), refreshed by basis()
    this.fx = 0; this.fy = 0; this.fz = -1;
    this.rx = 1; this.ry = 0; this.rz = 0;
    this.ux = 0; this.uy = 1; this.uz = 0;
    this._o = { x: 0, y: 0, z: 0, sx: 0, sy: 0, sc: 0 };
  }
  place(x, y, z, yaw, pitch, roll) {
    this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.pitch = pitch; this.roll = roll;
    this.basis();
  }
  resize(w, h) { this.cx = w / 2; this.cy = h * 0.46; this.f = h * 0.7; }
  basis() {
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    this.fx = sy * cp; this.fy = sp; this.fz = -cy * cp;
    const r0x = cy, r0y = 0, r0z = sy;                    // right before roll
    const u0x = -sy * sp, u0y = cp, u0z = cy * sp;        // up = r0 x f (unit)
    const cr = Math.cos(this.roll), sr = Math.sin(this.roll);
    this.rx = r0x * cr + u0x * sr; this.ry = u0y * sr; this.rz = r0z * cr + u0z * sr;
    this.ux = u0x * cr - r0x * sr; this.uy = u0y * cr; this.uz = u0z * cr - r0z * sr;
  }
  // Project a world point into the _o scratch object; false when behind the near plane.
  proj(wx, wy, wz) {
    const o = this._o;
    const dx = wx - this.x, dy = wy - this.y, dz = wz - this.z;
    o.z = dx * this.fx + dy * this.fy + dz * this.fz;
    if (o.z < NEAR) return false;
    o.x = dx * this.rx + dy * this.ry + dz * this.rz;
    o.y = dx * this.ux + dy * this.uy + dz * this.uz;
    o.sc = this.f / o.z;
    o.sx = this.cx + o.x * o.sc;
    o.sy = this.cy - o.y * o.sc;
    return true;
  }
  // Same math for a direction only (no translation) — used for the sun / horizon.
  projDir(dx, dy, dz) {
    const o = this._o;
    o.z = dx * this.fx + dy * this.fy + dz * this.fz;
    if (o.z < 0.05) return false; // guard against blow-up right at the beam edge
    o.x = dx * this.rx + dy * this.ry + dz * this.rz;
    o.y = dx * this.ux + dy * this.uy + dz * this.uz;
    o.sc = this.f;
    o.sx = this.cx + o.x / o.z * this.f;
    o.sy = this.cy - o.y / o.z * this.f;
    return true;
  }
}
