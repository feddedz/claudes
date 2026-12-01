/* EVOLUTION — autopilot. Drives the title-screen demo and the balance tests. */

function botInput(w) {
  const inp = { dx: 0, dy: 0, dash: false };
  if (w.state !== 'play') return inp;
  const p = w.p;
  const ratio = w.eatRatio();
  let fx = 0, fy = 0, danger = 0, nearest = 1e9;

  for (const n of w.npcs) {
    if (n.r < p.r * 1.15) continue;
    const dx = p.x - n.x, dy = p.y - n.y, d = Math.hypot(dx, dy) || 0.001;
    const range = p.r * 9 * (n.r / p.r > 2.5 ? 1.2 : 1);
    if (d < range) {
      const wgt = Math.pow(1 - d / range, 1.4) * Math.min(2, n.r / p.r);
      fx += (dx / d) * wgt; fy += (dy / d) * wgt;
      danger += wgt;
      nearest = Math.min(nearest, d - n.r);
    }
  }
  if (w.finale) {
    for (const m of w.meteors) {
      const dx = p.x - m.x, dy = p.y - m.y, d = Math.hypot(dx, dy) || 0.001;
      const safe = m.r * 1.4 + p.r;
      if (d < safe) {
        const wgt = 3 * (1 - d / safe) + 1;
        fx += (dx / d) * wgt; fy += (dy / d) * wgt;
        danger += wgt;
        if (m.t < 0.6 && d < m.r + p.r) nearest = 0;
      }
    }
  }
  for (const h of w.hazards) {
    const dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy) || 0.001;
    const safe = h.r * 1.25;
    if (d < safe) { const wgt = 1.5 * (1 - d / safe); fx += (dx / d) * wgt; fy += (dy / d) * wgt; danger += wgt; }
  }

  /* pick a snack */
  let best = null, bs = 0;
  for (const f of w.food) {
    const d = Math.hypot(f.x - p.x, f.y - p.y);
    const s = 1 / (d + p.r * 1.5);
    if (s > bs) { bs = s; best = f; }
  }
  for (const n of w.npcs) {
    if (p.r < n.r * ratio) continue;
    const d = Math.hypot(n.x - p.x, n.y - p.y);
    const v = Math.max(1, Math.round(4 * (n.r / p.r) ** 2));
    const s = (v * 0.7) / (d + p.r * 1.5);
    if (s > bs) { bs = s; best = n; }
  }
  let tx = 0, ty = 0;
  if (best) {
    const dx = best.x - p.x, dy = best.y - p.y, d = Math.hypot(dx, dy) || 0.001;
    tx = dx / d; ty = dy / d;
  }
  let dx = tx, dy = ty;
  if (danger > 0.15) {
    const m = Math.hypot(fx, fy) || 1;
    dx = tx * 0.4 + (fx / m) * 2.2;
    dy = ty * 0.4 + (fy / m) * 2.2;
  }
  const m = Math.hypot(dx, dy) || 1;
  inp.dx = dx / m; inp.dy = dy / m;
  if (danger > 0.3 && nearest < p.r * 2.6 && p.energy >= w.dashCost() + 4) inp.dash = true;
  return inp;
}

function botChoose(w) {
  const prefer = ['regen', 'flagella', 'shell', 'jet', 'digest', 'maw', 'glow', 'spikes', 'camo', 'eyes', 'electric'];
  for (const k of prefer) if (w.choices.includes(k)) return k;
  return w.choices[0];
}
