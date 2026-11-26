// hud.js — lit instrument panels: speed tape (left), altitude tape (right), heading compass
// (top), crosshair + next-ring marker, ring counter/timer (bottom-left), throttle/boost (bottom-right).

const MONO = 'ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", monospace';
function panel(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = 'rgba(6,11,18,0.58)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,220,255,0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();
}
function fmtTime(t) {
  if (t == null) return '--:--.-';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function tape(ctx, x, y, w, h, value, opts) {
  panel(ctx, x, y, w, h, 7);
  const { step, minor, label, unit, redFrom } = opts;
  const half = h / 2 - 26;                       // usable tape half-height, px
  const pxPerUnit = half / (step * opts.pxPer);  // px per 1 unit of value
  ctx.save();
  ctx.beginPath(); ctx.rect(x + 2, y + 26, w - 4, h - 52); ctx.clip();
  const span = half / pxPerUnit;
  const lo = value - span, hi = value + span;
  ctx.font = `10px ${MONO}`;
  ctx.textAlign = opts.right ? 'left' : 'right';
  const cx = x + w / 2;
  for (let v = Math.floor(lo / minor) * minor; v <= hi + minor; v += minor) {
    if (v < 0) continue;
    const yy = y + h / 2 + (value - v) * pxPerUnit;
    const isMajor = Math.abs(v / step - Math.round(v / step)) < 1e-6;
    const tw = isMajor ? 13 : 7;
    ctx.strokeStyle = redFrom != null && v >= redFrom ? 'rgba(255,90,90,0.95)' : 'rgba(215,232,242,0.95)';
    ctx.lineWidth = isMajor ? 1.4 : 1;
    if (opts.right) { ctx.beginPath(); ctx.moveTo(x + 4, yy); ctx.lineTo(x + 4 + tw, yy); ctx.stroke(); }
    else { ctx.beginPath(); ctx.moveTo(x + w - 4, yy); ctx.lineTo(x + w - 4 - tw, yy); ctx.stroke(); }
    if (isMajor && v % (step * 2) === 0) {
      ctx.fillStyle = redFrom != null && v >= redFrom ? '#ff6b6b' : 'rgba(235,246,252,1)';
      const tx = opts.right ? x + 8 + tw : x + w - 8 - tw;
      ctx.fillText(String(Math.round(v)), tx, yy + 3);
    }
  }
  ctx.restore();
  // current value capsule
  const cy = y + h / 2;
  ctx.fillStyle = 'rgba(10,30,40,0.92)';
  ctx.beginPath(); ctx.roundRect(x - 12, cy - 13, w + 24, 26, 5); ctx.fill();
  ctx.strokeStyle = 'rgba(120,235,255,0.85)'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = '#d9fbff';
  ctx.font = `700 15px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(value)), cx, cy + 5);
  ctx.font = `9px ${MONO}`;
  ctx.fillStyle = 'rgba(150,235,255,0.9)';
  ctx.fillText(label, cx, y + 15);
  ctx.fillText(unit, cx, y + h - 7);
  if (redFrom != null) {
    ctx.fillStyle = 'rgba(255,70,70,0.16)';
    const ry = y + h / 2 - (redFrom - value) * pxPerUnit;
    ctx.fillRect(x + 3, y + 27, w - 6, Math.max(0, Math.min(h - 54, ry - (y + 27))));
  }
}

export function drawHud(ctx, v, w, h) {
  ctx.save();
  ctx.textBaseline = 'middle';
  // LEFT speed tape
  tape(ctx, 16, h / 2 - 150, 58, 300, v.speedKmh, { step: 20, minor: 10, pxPer: 4.2, label: 'KM/H', unit: 'SPD', redFrom: 430, right: true });
  // RIGHT altitude tape
  tape(ctx, w - 74, h / 2 - 150, 58, 300, v.altM, { step: 50, minor: 25, pxPer: 1.6, label: 'METRES', unit: 'ALT', redFrom: null, right: false });
  // TOP heading compass
  const cw = 340, cx0 = w / 2 - cw / 2, cy0 = 14, chh = 30;
  panel(ctx, cx0, cy0, cw, chh, 6);
  ctx.save();
  ctx.beginPath(); ctx.rect(cx0 + 2, cy0 + 2, cw - 4, chh - 4); ctx.clip();
  const pxPerDeg = 2.4;
  ctx.font = `10px ${MONO}`;
  for (let d = Math.floor(v.headDeg - cw / 2 / pxPerDeg / 10) * 10; d <= v.headDeg + cw / 2 / pxPerDeg; d += 10) {
    const x = w / 2 + (d - v.headDeg) * pxPerDeg;
    if (x < cx0 || x > cx0 + cw) continue;
    const card = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[((d % 360) + 360) % 360];
    const major = ((d % 30) + 360) % 360 === 0;
    ctx.strokeStyle = 'rgba(205,225,235,0.7)';
    ctx.beginPath(); ctx.moveTo(x, cy0 + chh - 6); ctx.lineTo(x, cy0 + chh - (major ? 14 : 10)); ctx.stroke();
    if (major) {
      ctx.fillStyle = card ? '#7defff' : 'rgba(225,240,248,0.9)';
      ctx.font = card ? `700 11px ${MONO}` : `10px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(card || String(((d % 360) + 360) % 360).padStart(3, '0'), x, cy0 + 11);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.moveTo(w / 2, cy0 + chh - 2); ctx.lineTo(w / 2 - 4, cy0 + chh + 4); ctx.lineTo(w / 2 + 4, cy0 + chh + 4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d9fbff'; ctx.font = `700 13px ${MONO}`; ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(((v.headDeg % 360) + 360) % 360)).padStart(3, '0') + '°', w / 2, cy0 + chh + 16);
  // CENTER crosshair
  ctx.strokeStyle = 'rgba(190,240,255,0.85)'; ctx.lineWidth = 1.2;
  const mx = w / 2, my = h * 0.46;
  ctx.beginPath();
  ctx.arc(mx, my, 9, 0, 7);
  ctx.moveTo(mx - 16, my); ctx.lineTo(mx - 11, my); ctx.moveTo(mx + 11, my); ctx.lineTo(mx + 16, my);
  ctx.moveTo(mx, my - 16); ctx.lineTo(mx, my - 11);
  ctx.stroke();
  // next-ring marker
  if (v.ringScreen) {
    const rs = v.ringScreen;
    const off = rs.x < 40 || rs.x > w - 40 || rs.y < 60 || rs.y > h - 60;
    const ang = Math.atan2(rs.y - my, rs.x - mx);
    const ex = off ? mx + Math.cos(ang) * 84 : rs.x, ey = off ? my + Math.sin(ang) * 84 : rs.y;
    ctx.save();
    ctx.translate(ex, ey); ctx.rotate(ang);
    ctx.fillStyle = off ? 'rgba(255,209,102,0.95)' : 'rgba(93,243,255,0.95)';
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-4, -6); ctx.lineTo(-4, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.font = `700 13px ${MONO}`; ctx.textAlign = 'left';
    const txt = `R${v.ringIdx + 1} ${Math.round(v.ringDist)}m`;
    const lw2 = ctx.measureText(txt).width;
    ctx.fillStyle = 'rgba(6,11,18,0.72)';
    ctx.beginPath(); ctx.roundRect(ex + 10, ey - 10, lw2 + 12, 20, 5); ctx.fill();
    ctx.fillStyle = '#d9fbff';
    ctx.fillText(txt, ex + 16, ey);
  }
  // BOTTOM-LEFT ring counter / timers
  panel(ctx, 16, h - 74, 232, 58, 7);
  ctx.textAlign = 'left';
  ctx.font = `700 17px ${MONO}`;
  ctx.fillStyle = '#7defff';
  ctx.fillText(`RING ${Math.min(v.ringIdx + 1, 12)}/12`, 28, h - 55);
  ctx.font = `12px ${MONO}`;
  ctx.fillStyle = 'rgba(225,240,248,0.95)';
  ctx.fillText(`T ${fmtTime(v.t)}`, 28, h - 33);
  ctx.fillStyle = 'rgba(150,235,255,0.8)';
  ctx.fillText(`BEST ${fmtTime(v.best)}`, 128, h - 33);
  // BOTTOM-RIGHT throttle / boost
  panel(ctx, w - 196, h - 74, 180, 58, 7);
  ctx.font = `10px ${MONO}`;
  ctx.fillStyle = 'rgba(205,225,235,0.9)';
  ctx.fillText('THR', w - 186, h - 57);
  ctx.fillText('BST', w - 186, h - 33);
  for (const [yy, val, col] of [[h - 62, v.throttle, '#7defff'], [h - 38, v.boost, '#ff6bd6']]) {
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fillRect(w - 152, yy, 128, 9);
    ctx.fillStyle = col;
    const segs = Math.round(val * 16);
    for (let i = 0; i < segs; i++) ctx.fillRect(w - 152 + i * 8, yy, 6.5, 9);
  }
  ctx.restore();
}

export function drawBezel(ctx, w, h) {
  ctx.save();
  // canopy ribs: a shallow arc across the top — the cockpit frame
  ctx.strokeStyle = 'rgba(9,14,22,0.65)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(-10, h * 0.16);
  ctx.quadraticCurveTo(w / 2, -h * 0.06, w + 10, h * 0.16);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(125,239,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // corner brackets
  ctx.strokeStyle = 'rgba(10,16,24,0.95)';
  ctx.lineWidth = 13;
  const L = 84;
  ctx.beginPath();
  for (const [x, y, dx, dy] of [[0, 0, 1, 1], [w, 0, -1, 1], [0, h, 1, -1], [w, h, -1, -1]]) {
    ctx.moveTo(x + dx * 6, y + dy * (6 + L));
    ctx.lineTo(x + dx * 6, y + dy * 6);
    ctx.lineTo(x + dx * (6 + L), y + dy * 6);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(125,239,255,0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}
