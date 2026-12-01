/* EVOLUTION — creature body (segmented rope) + procedural drawing */

class Creature {
  constructor(x, y, r, segs) {
    this.x = x; this.y = y; this.r = r; this.segs = segs;
    this.ang = rnd(0, TAU);
    this.vx = 0; this.vy = 0;
    this.hue = 170;
    this.traits = {};
    this.phase = rnd(0, TAU);
    this.flash = 0;
    this.alpha = 1;
    this.pts = [];
    for (let i = 0; i < segs; i++) {
      this.pts.push({ x: x - Math.cos(this.ang) * i * r * 0.8, y: y - Math.sin(this.ang) * i * r * 0.8 });
    }
  }

  setSegs(n) {
    if (n === this.segs) return;
    while (this.pts.length < n) {
      const l = this.pts[this.pts.length - 1];
      this.pts.push({ x: l.x, y: l.y });
    }
    this.pts.length = n;
    this.segs = n;
  }

  updateBody(dt, speed) {
    const sp = this.r * 0.8;
    const h = this.pts[0];
    h.x = this.x; h.y = this.y;
    for (let i = 1; i < this.segs; i++) {
      const a = this.pts[i - 1], b = this.pts[i];
      let dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.0001;
      b.x = a.x + (dx / d) * sp;
      b.y = a.y + (dy / d) * sp;
    }
    this.phase += dt * (3 + (speed / this.r) * 0.7);
    this.flash = Math.max(0, this.flash - dt * 3);
  }
}

/* ---------- drawing ---------- */

function segRad(c, i) {
  return c.r * (c.segs <= 1 ? 1 : 1 - 0.5 * (i / (c.segs - 1)));
}

function segAng(c, i) {
  if (i === 0) return c.ang;
  const a = c.pts[i - 1], b = c.pts[i];
  return Math.atan2(a.y - b.y, a.x - b.x);
}

function bodyPass(ctx, c, scale, color, extra, ox, oy) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  for (let i = c.segs - 1; i >= 0; i--) {
    const a = c.pts[i];
    const rr = segRad(c, i) * scale + extra;
    ctx.beginPath();
    ctx.arc(a.x + ox, a.y + oy, Math.max(0.01, rr), 0, TAU);
    ctx.fill();
    if (i < c.segs - 1) {
      const b = c.pts[i + 1];
      ctx.lineWidth = 2 * Math.max(0.01, Math.min(rr, segRad(c, i + 1) * scale + extra));
      ctx.beginPath();
      ctx.moveTo(a.x + ox, a.y + oy);
      ctx.lineTo(b.x + ox, b.y + oy);
      ctx.stroke();
    }
  }
}

/* role: 'player' | 'threat' | 'prey' | 'peer' */
function drawCreature(ctx, c, role, t, zoom) {
  const n = c.segs, r = c.r, T = c.traits, pts = c.pts, hue = c.hue;
  const px = 1 / zoom;
  const head = pts[0];
  const tail = pts[n - 1];
  ctx.save();
  ctx.globalAlpha = c.alpha * (T.camo ? 0.5 + 0.12 * Math.sin(t * 2 + c.phase) : 1);

  /* bioluminescent halo */
  if (T.glow) {
    ctx.globalCompositeOperation = 'lighter';
    const gr = r * (2.3 + 0.9 * T.glow);
    const g = ctx.createRadialGradient(head.x, head.y, r * 0.2, head.x, head.y, gr);
    g.addColorStop(0, `hsla(${hue + 20},95%,60%,0.32)`);
    g.addColorStop(1, `hsla(${hue + 20},95%,60%,0)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(head.x, head.y, gr, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  /* flagellum tail */
  {
    const ta = n > 1 ? Math.atan2(tail.y - pts[n - 2].y, tail.x - pts[n - 2].x) : c.ang + Math.PI;
    const len = r * (1.5 + 0.55 * (T.flagella || 0));
    const dx = Math.cos(ta), dy = Math.sin(ta), nx = -dy, ny = dx;
    ctx.strokeStyle = `hsl(${hue},75%,66%)`;
    ctx.lineWidth = Math.max(r * 0.15, px * 1.2);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let k = 0; k <= 10; k++) {
      const f = k / 10;
      const w = Math.sin(c.phase * 1.6 - k * 0.65) * r * 0.32 * f;
      const x = tail.x + dx * f * len + nx * w;
      const y = tail.y + dy * f * len + ny * w;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  /* fins */
  if (n >= 3) {
    const i = Math.min(n - 1, 1 + Math.floor(n / 3));
    const p = pts[i], a = segAng(c, i), rr = segRad(c, i);
    const flap = Math.sin(c.phase * 1.3) * 0.35;
    ctx.fillStyle = `hsla(${hue + 25},70%,58%,0.75)`;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(p.x + Math.cos(a + s * Math.PI / 2) * rr * 1.0, p.y + Math.sin(a + s * Math.PI / 2) * rr * 1.0,
        r * 0.62, r * 0.2, a + s * (0.9 + flap), 0, TAU);
      ctx.fill();
    }
  }

  /* spikes */
  if (T.spikes) {
    ctx.fillStyle = `hsl(${hue},40%,82%)`;
    const step = n <= 2 ? 1 : 2;
    for (let i = 0; i < n; i += step) {
      const p = pts[i], a = segAng(c, i), rr = segRad(c, i);
      const len = rr * (0.35 + 0.16 * T.spikes);
      const count = n === 1 ? 8 : 2;
      for (let k = 0; k < count; k++) {
        const ang = n === 1 ? (k / count) * TAU + c.phase * 0.1 : a + (k === 0 ? 1 : -1) * Math.PI / 2;
        const bx = p.x + Math.cos(ang) * rr, by = p.y + Math.sin(ang) * rr;
        const w = rr * 0.2;
        ctx.beginPath();
        ctx.moveTo(bx + Math.cos(ang + Math.PI / 2) * w, by + Math.sin(ang + Math.PI / 2) * w);
        ctx.lineTo(bx + Math.cos(ang) * len, by + Math.sin(ang) * len);
        ctx.lineTo(bx - Math.cos(ang + Math.PI / 2) * w, by - Math.sin(ang + Math.PI / 2) * w);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  /* body: outline, base, highlight */
  const outline = role === 'threat' ? '#ff4d5e' : role === 'prey' ? '#8dffb0' : role === 'player' ? '#9ffcf0' : 'rgba(210,225,255,0.55)';
  bodyPass(ctx, c, 1, outline, Math.max(2.2 * px, r * 0.06), 0, 0);
  const base = c.flash > 0 ? `hsl(${Math.round(8)},85%,${55 + 25 * c.flash}%)` : `hsl(${hue},62%,40%)`;
  bodyPass(ctx, c, 1, base, 0, 0, 0);
  bodyPass(ctx, c, 0.62, c.flash > 0 ? '#ffd2c8' : `hsl(${hue},78%,58%)`, 0, -r * 0.1, -r * 0.1);

  /* armor plates */
  if (T.shell) {
    ctx.strokeStyle = `hsla(${hue},35%,85%,0.55)`;
    ctx.lineWidth = Math.max(r * 0.07, px);
    for (let i = 0; i < n; i++) {
      const p = pts[i], rr = segRad(c, i);
      for (let k = 1; k <= T.shell; k++) {
        ctx.beginPath(); ctx.arc(p.x, p.y, rr * (1 - 0.2 * k), 0, TAU); ctx.stroke();
      }
    }
  }

  /* glowing spots */
  if (T.glow) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `hsla(${hue + 30},100%,75%,0.9)`;
    for (let i = 0; i < n; i++) {
      const p = pts[i], a = segAng(c, i), rr = segRad(c, i);
      const pulse = 0.6 + 0.4 * Math.sin(t * 3 + i);
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(p.x + Math.cos(a + s * 1.2) * rr * 0.55, p.y + Math.sin(a + s * 1.2) * rr * 0.55, rr * 0.13 * pulse, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /* gut (digest) */
  if (T.digest && n >= 2) {
    const p = pts[Math.min(n - 1, 1)];
    ctx.fillStyle = 'rgba(255,214,102,0.5)';
    ctx.beginPath(); ctx.arc(p.x, p.y, segRad(c, 1) * (0.25 + 0.1 * T.digest), 0, TAU); ctx.fill();
  }

  /* mandibles (maw) */
  if (T.maw) {
    const fx = Math.cos(c.ang), fy = Math.sin(c.ang), sx = -fy, sy = fx;
    ctx.strokeStyle = `hsl(${hue},30%,88%)`;
    ctx.lineWidth = Math.max(r * 0.13, px * 1.5);
    ctx.lineCap = 'round';
    const open = 0.08 + 0.05 * Math.sin(c.phase * 2);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(head.x + fx * r * 0.75 + sx * s * r * 0.3, head.y + fy * r * 0.75 + sy * s * r * 0.3);
      ctx.quadraticCurveTo(
        head.x + fx * r * (1.35 + 0.1 * T.maw) + sx * s * r * (0.55 + open * 4),
        head.y + fy * r * (1.35 + 0.1 * T.maw) + sy * s * r * (0.55 + open * 4),
        head.x + fx * r * (1.55 + 0.1 * T.maw) + sx * s * r * 0.12,
        head.y + fy * r * (1.55 + 0.1 * T.maw) + sy * s * r * 0.12);
      ctx.stroke();
    }
  }

  /* eyes */
  {
    const fx = Math.cos(c.ang), fy = Math.sin(c.ang), sx = -fy, sy = fx;
    const er = r * 0.25;
    const pupil = role === 'threat' ? '#e00018' : '#07101c';
    for (const s of [-1, 1]) {
      const ex = head.x + fx * r * 0.34 + sx * s * r * 0.42;
      const ey = head.y + fy * r * 0.34 + sy * s * r * 0.42;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(ex, ey, er, 0, TAU); ctx.fill();
      ctx.fillStyle = pupil;
      ctx.beginPath(); ctx.arc(ex + fx * er * 0.35, ey + fy * er * 0.35, er * 0.55, 0, TAU); ctx.fill();
    }
    if ((T.eyes || 0) >= 2) {
      for (const s of [-1, 1]) {
        const ex = head.x - fx * r * 0.05 + sx * s * r * 0.72;
        const ey = head.y - fy * r * 0.05 + sy * s * r * 0.72;
        ctx.fillStyle = '#ffe9a8';
        ctx.beginPath(); ctx.arc(ex, ey, r * 0.12, 0, TAU); ctx.fill();
      }
    }
    if ((T.eyes || 0) >= 3) {
      ctx.fillStyle = '#ffd24a';
      ctx.beginPath(); ctx.arc(head.x + fx * r * 0.55, head.y + fy * r * 0.55, r * 0.16, 0, TAU); ctx.fill();
      ctx.fillStyle = '#07101c';
      ctx.beginPath(); ctx.arc(head.x + fx * r * 0.6, head.y + fy * r * 0.6, r * 0.07, 0, TAU); ctx.fill();
    }
  }

  ctx.restore();
}
