/* EVOLUTION — rendering, input, UI, game flow */
(() => {
  const $ = (id) => document.getElementById(id);
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const params = new URLSearchParams(location.search);
  let W = 0, H = 0, DPR = 1;

  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
  }
  window.addEventListener('resize', resize);
  resize();

  /* ---------- save data (heritage between runs) ---------- */
  const SAVE_KEY = 'evolution-save-v1';
  let save = { legacy: 0, perks: {}, best: 0, runs: 0 };
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (s && typeof s === 'object') save = Object.assign(save, s);
    save.perks = save.perks || {};
  } catch (e) { /* storage unavailable: run without saving */ }
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* noop */ } }

  /* ---------- state ---------- */
  let world = null;
  let mode = 'menu';            // menu | play
  let paused = false;
  let autopilot = true;         // menu demo (and ?bot=1 testing)
  let awarded = 0;
  let endTimer = 0, endKind = '';
  let hurtFlash = 0;
  let lastWarn = 0;
  const input = { keys: {}, mx: 0, my: 0, mActive: false, dash: false };
  const cam = { x: 0, y: 0, zoom: 1, shake: 0 };
  const fx = { parts: [], texts: [], rings: [], bolts: [] };

  /* ---------- world setup ---------- */
  function newDemo() {
    world = new World({}, { demo: true });
    const p = world.p;
    p.level = 6;
    p.r = radiusFor(6, 0);
    const keys = shuffle(Object.keys(TRAITS)).slice(0, 6);
    keys.forEach((k, i) => (p.traits[k] = i < 2 ? 2 : 1));
    world.food = []; world.npcs = [];
    world.populate();
    snapCamera();
  }

  function startGame() {
    Sound.init();
    Sound.ambient(true);
    world = new World(save.perks);
    mode = 'play';
    paused = false;
    autopilot = params.has('bot');
    awarded = 0; endTimer = 0; endKind = '';
    fx.parts.length = 0; fx.texts.length = 0; fx.rings.length = 0; fx.bolts.length = 0;
    snapCamera();
    $('menu').classList.add('hidden');
    ['over', 'win', 'pauseOv', 'mutate'].forEach((i) => $(i).classList.add('hidden'));
    $('hud').classList.remove('hidden');
    $('finale').classList.add('hidden');
    buildChips();
    world.viewR = 0;
    hintClock = 0;
    $('btnPause').blur();
  }

  function toMenu() {
    mode = 'menu';
    autopilot = true;
    paused = false;
    Sound.ambient(false);
    ['hud', 'over', 'win', 'pauseOv', 'mutate'].forEach((i) => $(i).classList.add('hidden'));
    $('menu').classList.remove('hidden');
    newDemo();
    renderPerks();
  }

  function snapCamera() {
    const p = world.p;
    cam.x = p.x; cam.y = p.y;
    cam.zoom = targetZoom();
  }

  function targetZoom() {
    const base = clamp(Math.min(W, H) * 0.05, 20, 34);
    return base / world.p.r;
  }

  /* ---------- input ---------- */
  const keyDir = { arrowleft: 'l', a: 'l', arrowright: 'r', d: 'r', arrowup: 'u', w: 'u', arrowdown: 'd', s: 'd' };
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k === ' ' || k === 'spacebar') { e.preventDefault(); if (mode === 'play') input.dash = true; return; }
    if (keyDir[k]) { input.keys[keyDir[k]] = true; if (k.startsWith('arrow')) e.preventDefault(); return; }
    if (k === 'p' || k === 'escape') { togglePause(); return; }
    if (k === 'm') { toggleMute(); return; }
    if (mode === 'play' && world.state === 'choose' && /^[1-5]$/.test(k)) {
      const key = world.choices[Number(k) - 1];
      if (key) pickMutation(key);
    }
  });
  window.addEventListener('keyup', (e) => { const d = keyDir[e.key.toLowerCase()]; if (d) input.keys[d] = false; });
  window.addEventListener('blur', () => { input.keys = {}; });

  canvas.addEventListener('pointermove', (e) => { input.mx = e.clientX; input.my = e.clientY; input.mActive = true; });
  canvas.addEventListener('pointerdown', (e) => {
    input.mx = e.clientX; input.my = e.clientY; input.mActive = true;
    if (e.pointerType === 'mouse' && e.button === 0 && mode === 'play') input.dash = true;
  });
  const endPtr = (e) => { if (e.pointerType !== 'mouse') input.mActive = false; };
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', endPtr);
  $('dashBtn').addEventListener('pointerdown', (e) => { e.stopPropagation(); input.dash = true; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play' && world.state === 'play') setPause(true); });

  function playerInput() {
    const p = world.p, k = input.keys;
    let dx = (k.r ? 1 : 0) - (k.l ? 1 : 0), dy = (k.d ? 1 : 0) - (k.u ? 1 : 0);
    const dash = input.dash; input.dash = false;
    if (dx || dy) return { dx, dy, dash };
    if (input.mActive) {
      const sx = (p.x - cam.x) * cam.zoom + W / 2, sy = (p.y - cam.y) * cam.zoom + H / 2;
      const vx = input.mx - sx, vy = input.my - sy, m = Math.hypot(vx, vy);
      const dead = Math.min(W, H) * 0.025, full = Math.min(W, H) * 0.16;
      const mag = clamp((m - dead) / (full - dead), 0, 1);
      if (m > 0.001 && mag > 0) return { dx: (vx / m) * mag, dy: (vy / m) * mag, dash };
    }
    return { dx: 0, dy: 0, dash };
  }

  /* ---------- pause / mute ---------- */
  function setPause(v) {
    if (mode !== 'play' || world.state !== 'play') return;
    paused = v;
    $('pauseOv').classList.toggle('hidden', !v);
  }
  function togglePause() { if (mode === 'play') setPause(!paused); }
  function toggleMute() {
    Sound.setMuted(!Sound.muted);
    $('btnMute').textContent = Sound.muted ? '🔇' : '🔊';
  }
  $('btnPause').addEventListener('click', () => { Sound.click(); togglePause(); });
  $('btnMute').addEventListener('click', toggleMute);
  $('btnResume').addEventListener('click', () => { Sound.click(); setPause(false); });
  $('btnQuit').addEventListener('click', () => { Sound.click(); finishRun(false); toMenu(); });
  $('btnPlay').addEventListener('click', () => { Sound.init(); Sound.click(); startGame(); });

  /* ---------- heritage perks ---------- */
  function renderPerks() {
    $('legacy').textContent = save.legacy;
    $('best').textContent = save.best.toLocaleString('en-US');
    $('perks').innerHTML = Object.keys(PERKS).map((k) => {
      const pk = PERKS[k], lvl = save.perks[k] || 0, maxed = lvl >= pk.max;
      const cost = maxed ? 0 : pk.cost(lvl);
      return `<button class="perk" data-k="${k}" ${maxed || save.legacy < cost ? 'disabled' : ''}>
        <b>${pk.icon} ${pk.name} <small>${'●'.repeat(lvl)}${'○'.repeat(pk.max - lvl)}</small></b>
        <small>${pk.desc}</small>
        <span class="cost">${maxed ? 'MAXED' : cost + ' legacy'}</span></button>`;
    }).join('');
    document.querySelectorAll('.perk').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.k, lvl = save.perks[k] || 0, cost = PERKS[k].cost(lvl);
      if (lvl >= PERKS[k].max || save.legacy < cost) return;
      save.legacy -= cost; save.perks[k] = lvl + 1; persist(); Sound.init(); Sound.mutate(); renderPerks();
    }));
  }

  /* ---------- HUD ---------- */
  const cache = {};
  function setText(id, v) { if (cache[id] !== v) { cache[id] = v; $(id).textContent = v; } }
  function setW(id, pct) { const v = Math.round(clamp(pct, 0, 100) * 10) / 10; if (cache[id] !== v) { cache[id] = v; $(id).style.width = v + '%'; } }

  function updateHUD() {
    const p = world.p, need = needFor(p.level);
    setText('lvl', 'Lv ' + p.level);
    setText('stageName', STAGES[stageIndex(p.level)].name);
    if (p.level >= FINALE_LEVEL && !world.endless) {
      setW('dnaFill', 100);
      setText('dnaTxt', world.finale ? 'FULLY EVOLVED' : 'MAX FORM');
    } else {
      setW('dnaFill', (p.dna / need) * 100);
      setText('dnaTxt', 'DNA ' + Math.floor(p.dna) + ' / ' + need);
    }
    setW('hpFill', (p.hp / p.hpMax) * 100);
    setText('hpTxt', Math.ceil(p.hp) + ' / ' + p.hpMax);
    setW('enFill', p.energy);
    const c = $('combo');
    if (p.combo >= 2) { setText('combo', '×' + p.combo + ' FRENZY +' + Math.min(5, p.combo - 1) * 10 + '%'); c.classList.add('on'); }
    else c.classList.remove('on');
    const f = $('finale');
    if (world.finale) {
      f.classList.remove('hidden');
      f.innerHTML = '☄️ EXTINCTION EVENT<b>' + Math.max(0, Math.ceil(world.finale.t)) + 's</b>';
    } else f.classList.add('hidden');
  }

  function buildChips() {
    const T = world.p.traits;
    $('muts').innerHTML = Object.keys(T).map((k) => `<div class="mchip" title="${TRAITS[k].name}">${TRAITS[k].icon}<small>${T[k]}</small></div>`).join('');
  }

  let hintClock = 0;
  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  function updateHint(dt) {
    if (mode !== 'play' || world.p.level > 1) { $('hint').classList.remove('on'); return; }
    hintClock += dt;
    const h = $('hint');
    let msg = '';
    if (hintClock < 5) msg = coarse ? 'Drag to swim 👆' : 'Move your mouse to swim (or use WASD) 🖱️';
    else if (hintClock < 11) msg = 'Eat the glowing food. Swallow smaller creatures with a <span style="color:#8dffb0">green outline</span>.';
    else if (hintClock < 18) msg = 'Run from <span style="color:#ff6b7a">red outlines</span>. ' + (coarse ? 'Tap DASH to escape.' : 'Press SPACE to dash.');
    if (msg) { h.innerHTML = msg; h.classList.add('on'); } else h.classList.remove('on');
  }

  /* ---------- banners ---------- */
  let bannerTimer = 0;
  function banner(small, big, red) {
    const b = $('banner');
    b.innerHTML = `<small>${small}</small><b>${big}</b>`;
    b.classList.toggle('red', !!red);
    b.classList.add('on');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => b.classList.remove('on'), 2600);
  }

  /* ---------- mutation picker ---------- */
  function showMutate() {
    const p = world.p;
    $('mutTitle').textContent = 'Level ' + p.level + ': choose a mutation';
    $('mutCards').innerHTML = world.choices.map((k, i) => {
      const t = TRAITS[k], cur = p.traits[k] || 0;
      return `<button class="mcard" data-k="${k}" style="animation-delay:${i * 60}ms">
        <span class="k">${i + 1}</span><div class="ic">${t.icon}</div><b>${t.name}</b>
        <div class="pips">${'●'.repeat(cur + 1)}${'○'.repeat(t.max - cur - 1)}</div><p>${t.desc}</p></button>`;
    }).join('');
    document.querySelectorAll('.mcard').forEach((b) => b.addEventListener('click', () => pickMutation(b.dataset.k)));
    $('mutate').classList.remove('hidden');
  }

  function pickMutation(k) {
    if (world.state !== 'choose') return;
    world.choose(k);
    $('mutate').classList.add('hidden');
    buildChips();
  }

  /* ---------- end of run ---------- */
  function finishRun(won) {
    if (mode !== 'play') return null;
    const p = world.p;
    const calc = Math.round(world.stats.dna / 4 + p.level * 5 + (world.finaleDone ? 40 : 0));
    const gain = Math.max(0, calc - awarded);
    awarded += gain;
    save.legacy += gain;
    const score = world.score();
    const newBest = score > save.best;
    if (newBest) save.best = score;
    save.runs++;
    persist();
    return { gain, score, newBest, won };
  }

  function fmtTime(s) { s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

  function endCard(res, won) {
    const p = world.p;
    const build = Object.keys(p.traits).map((k) => TRAITS[k].icon + (p.traits[k] > 1 ? '×' + p.traits[k] : '')).join(' ') || '—';
    const stats = `<div class="stats">
      <div><small>Score</small><b>${res.score.toLocaleString('en-US')}</b></div>
      <div><small>Time</small><b>${fmtTime(world.time)}</b></div>
      <div><small>Form</small><b>${STAGES[stageIndex(p.level)].name}</b></div>
      <div><small>Creatures eaten</small><b>${world.stats.eaten}</b></div></div>
      <div class="build">${build}</div>
      <div class="gain">${res.newBest ? '🏆 New best score! ' : ''}+${res.gain} legacy earned</div>`;
    if (won) {
      return `<div class="end-emoji">🌍</div><h2>Your lineage survives</h2>
        <p class="sub">The sky burned and the oceans boiled, but your descendants swam on.</p>${stats}
        <div class="btns"><button class="primary" id="btnKeep">Keep evolving</button><button class="ghost" id="btnAgain">Evolve again</button></div>`;
    }
    return `<div class="end-emoji">🦴</div><h2>Extinct</h2>
      <p class="sub">Killed by ${world.cause || 'the deep'} as a ${STAGES[stageIndex(p.level)].name.toLowerCase()}.</p>${stats}
      <div class="btns"><button class="primary" id="btnAgain">Evolve again</button><button class="ghost" id="btnMenu">Heritage</button></div>`;
  }

  function showEnd(won) {
    const res = finishRun(won);
    const id = won ? 'win' : 'over';
    $(won ? 'winCard' : 'overCard').innerHTML = endCard(res, won);
    $(id).classList.remove('hidden');
    const again = $('btnAgain'); if (again) again.addEventListener('click', () => { Sound.click(); startGame(); });
    const menu = $('btnMenu'); if (menu) menu.addEventListener('click', () => { Sound.click(); toMenu(); });
    const keep = $('btnKeep');
    if (keep) keep.addEventListener('click', () => { Sound.click(); $('win').classList.add('hidden'); world.continueEndless(); });
  }

  /* ---------- particles & fx ---------- */
  function burst(x, y, n, hue, speed, size, life, add = true) {
    for (let i = 0; i < n && fx.parts.length < 700; i++) {
      const a = rnd(0, TAU), s = speed * rnd(0.3, 1);
      fx.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: life * rnd(0.6, 1), max: life, size: size * rnd(0.5, 1.2), hue, add });
    }
  }
  function floatText(x, y, text, color, size) { fx.texts.push({ x, y, text, color, size, life: 1, vy: 40 }); }

  function handleEvents() {
    const p = world.p;
    for (const ev of world.events) {
      switch (ev.t) {
        case 'eat':
          if (ev.kind === 'food') { burst(ev.x, ev.y, 4, 110, p.r * 2, p.r * 0.07, 0.4); Sound.eat(ev.combo); }
          else floatText(ev.x, ev.y, '+' + Math.round(ev.v), '#b8ff6a', 20);
          break;
        case 'eatnpc':
          burst(ev.x, ev.y, 16, ev.hue, p.r * 4, p.r * 0.16, 0.7);
          Sound.eatBig(); cam.shake += 3;
          break;
        case 'npcdie': burst(ev.x, ev.y, 10, ev.hue, p.r * 3, p.r * 0.2, 0.7); break;
        case 'bite':
          hurtFlash = 1; cam.shake += 12;
          burst(ev.x, ev.y, 14, 350, p.r * 4.5, p.r * 0.15, 0.55);
          Sound.bite();
          if (ev.spiked) floatText(p.x, p.y - p.r * 1.5, 'SPIKED!', '#ff9fb0', 18);
          break;
        case 'dash': Sound.dash(); break;
        case 'zap': {
          fx.rings.push({ x: ev.x, y: ev.y, r: 0, max: ev.r, t: 0, dur: 0.45, color: '120,230,255', w: 3 });
          for (let i = 0; i < 9; i++) {
            const a = rnd(0, TAU), pts = [];
            for (let k = 0; k <= 8; k++) {
              const d = (k / 8) * ev.r * rnd(0.8, 1.05), j = rnd(-1, 1) * ev.r * 0.07 * (k ? 1 : 0);
              pts.push([ev.x + Math.cos(a) * d - Math.sin(a) * j, ev.y + Math.sin(a) * d + Math.cos(a) * j]);
            }
            fx.bolts.push({ pts, life: 0.3 });
          }
          Sound.zap();
          break;
        }
        case 'levelup': Sound.level(); burst(p.x, p.y, 26, 55, p.r * 5, p.r * 0.16, 0.9); showMutate(); break;
        case 'stage':
          banner('YOU HAVE EVOLVED', STAGES[ev.stage].name.toUpperCase());
          fx.rings.push({ x: p.x, y: p.y, r: 0, max: p.r * 14, t: 0, dur: 1.1, color: '184,255,106', w: 6 });
          Sound.stage();
          break;
        case 'mutate': Sound.mutate(); burst(p.x, p.y, 20, 170, p.r * 4, p.r * 0.14, 0.8); break;
        case 'finale':
          banner('☄️ THE EXTINCTION EVENT', 'SURVIVE', true);
          Sound.finale();
          break;
        case 'tele': if (performance.now() - lastWarn > 220) { lastWarn = performance.now(); Sound.warn(); } break;
        case 'impact': {
          const d = Math.hypot(ev.x - p.x, ev.y - p.y);
          cam.shake += clamp(18 - (d / p.r) * 0.8, 3, 18);
          fx.rings.push({ x: ev.x, y: ev.y, r: 0, max: ev.r * 1.25, t: 0, dur: 0.6, color: '255,150,70', w: 5 });
          burst(ev.x, ev.y, 28, 25, ev.r * 1.5, ev.r * 0.07, 0.9);
          Sound.boom();
          break;
        }
        case 'death':
          burst(p.x, p.y, 40, 350, p.r * 6, p.r * 0.2, 1.2);
          Sound.lose(); Sound.ambient(false);
          endTimer = 1.4; endKind = 'over';
          $('mutate').classList.add('hidden');
          break;
        case 'win':
          burst(p.x, p.y, 50, 55, p.r * 7, p.r * 0.2, 1.4);
          Sound.win();
          endTimer = 1.3; endKind = 'win';
          break;
      }
    }
    world.events.length = 0;
  }

  function updateFx(dt) {
    for (let i = fx.parts.length - 1; i >= 0; i--) {
      const q = fx.parts[i];
      q.life -= dt;
      if (q.life <= 0) { fx.parts.splice(i, 1); continue; }
      const dr = Math.exp(-3 * dt);
      q.vx *= dr; q.vy *= dr;
      q.x += q.vx * dt; q.y += q.vy * dt;
    }
    for (let i = fx.texts.length - 1; i >= 0; i--) {
      const q = fx.texts[i];
      q.life -= dt * 1.2; q.y -= (q.vy / cam.zoom) * dt;
      if (q.life <= 0) fx.texts.splice(i, 1);
    }
    for (let i = fx.rings.length - 1; i >= 0; i--) {
      const q = fx.rings[i];
      q.t += dt; q.r = q.max * Math.min(1, q.t / q.dur);
      if (q.t >= q.dur) fx.rings.splice(i, 1);
    }
    for (let i = fx.bolts.length - 1; i >= 0; i--) { fx.bolts[i].life -= dt; if (fx.bolts[i].life <= 0) fx.bolts.splice(i, 1); }
    cam.shake *= Math.exp(-5 * dt);
    hurtFlash = Math.max(0, hurtFlash - dt * 2.2);
  }

  /* ---------- rendering ---------- */
  function depthOf() { const p = world.p; return clamp((p.level + p.dna / needFor(p.level)) / 12, 0, 1); }

  function drawBackground(T) {
    const d = depthOf();
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `hsl(${200 - 30 * d},72%,${27 - 17 * d}%)`);
    g.addColorStop(1, `hsl(${218 - 20 * d},78%,${13 - 8 * d}%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    /* drifting light shafts */
    const a = 0.07 * (1 - d * 0.85);
    if (a > 0.005) {
      ctx.fillStyle = `rgba(160,235,255,${a})`;
      for (let k = 0; k < 5; k++) {
        const x = (((k * 0.27 + T * 0.012 * (1 + (k % 3) * 0.5)) % 1.4) - 0.2) * W;
        const w = W * (0.05 + 0.03 * (k % 3));
        ctx.beginPath();
        ctx.moveTo(x, 0); ctx.lineTo(x + w, 0); ctx.lineTo(x - H * 0.3 + w, H); ctx.lineTo(x - H * 0.3, H);
        ctx.closePath(); ctx.fill();
      }
    }
  }

  function drawBackdrop(T) {
    const CS = 520, z = cam.zoom;
    const hw = W / 2 / z + 260, hh = H / 2 / z + 260;
    const x0 = Math.floor((cam.x - hw) / CS), x1 = Math.floor((cam.x + hw) / CS);
    const y0 = Math.floor((cam.y - hh) / CS), y1 = Math.floor((cam.y + hh) / CS);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iy = y0; iy <= y1; iy++) {
        if (h2(ix, iy, 1) < 0.55) {
          const cx = (ix + h2(ix, iy, 2)) * CS, cy = (iy + h2(ix, iy, 3)) * CS, r = 60 + h2(ix, iy, 4) * 120;
          ctx.fillStyle = 'rgba(0,10,25,0.28)';
          for (let k = 0; k < 4; k++) {
            ctx.beginPath();
            ctx.arc(cx + (h2(ix, iy, 10 + k) - 0.5) * r, cy + (h2(ix, iy, 20 + k) - 0.5) * r, r * (0.5 + 0.4 * h2(ix, iy, 30 + k)), 0, TAU);
            ctx.fill();
          }
        }
        ctx.fillStyle = 'rgba(200,240,255,0.16)';
        for (let k = 0; k < 9; k++) {
          const px = (ix + h2(ix, iy, 40 + k)) * CS + Math.sin(T * 0.4 + k) * 10;
          const py = (iy + h2(ix, iy, 60 + k)) * CS + Math.cos(T * 0.3 + k * 1.7) * 10;
          ctx.beginPath(); ctx.arc(px, py, 2 + h2(ix, iy, 80 + k) * 4, 0, TAU); ctx.fill();
        }
      }
    }
  }

  function drawHazards(T) {
    for (const h of world.hazards) {
      ctx.save();
      const g = ctx.createRadialGradient(h.x, h.y, h.r * 0.1, h.x, h.y, h.r);
      g.addColorStop(0, 'rgba(150,255,90,0.30)');
      g.addColorStop(0.7, 'rgba(120,70,200,0.28)');
      g.addColorStop(1, 'rgba(120,70,200,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(190,255,120,0.35)';
      ctx.lineWidth = 2 / cam.zoom;
      ctx.setLineDash([h.r * 0.12, h.r * 0.1]);
      ctx.lineDashOffset = T * h.r * 0.2;
      ctx.beginPath(); ctx.arc(h.x, h.y, h.r * 0.85, 0, TAU); ctx.stroke();
      ctx.restore();
    }
  }

  function drawFood(T) {
    const z = cam.zoom, hw = W / 2 / z + 40, hh = H / 2 / z + 40;
    ctx.save();
    for (const f of world.food) {
      if (Math.abs(f.x - cam.x) > hw || Math.abs(f.y - cam.y) > hh) continue;
      const pulse = 1 + 0.18 * Math.sin(f.ph * 3);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `hsla(${f.hue},95%,60%,0.2)`;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 2.6 * pulse, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = `hsl(${f.hue},90%,68%)`;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * pulse, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function drawMeteors(T) {
    for (const m of world.meteors) {
      const k = 1 - m.t / m.tele;
      ctx.save();
      const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r);
      g.addColorStop(0, `rgba(255,70,40,${0.1 + 0.3 * k})`);
      g.addColorStop(1, `rgba(255,70,40,${0.04 + 0.1 * k})`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(255,120,80,${0.5 + 0.4 * Math.sin(T * 14)})`;
      ctx.lineWidth = 3 / cam.zoom;
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(255,160,90,0.35)';
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r * k, 0, TAU); ctx.fill();
      /* the falling rock */
      const f = m.t / m.tele, rr = world.p.r * 1.1;
      const rx = m.x - m.r * 0.7 * f * 2.2, ry = m.y - m.r * 2.4 * f;
      ctx.globalCompositeOperation = 'lighter';
      const rg = ctx.createRadialGradient(rx, ry, 0, rx, ry, rr * 3);
      rg.addColorStop(0, 'rgba(255,220,150,0.9)'); rg.addColorStop(1, 'rgba(255,90,30,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(rx, ry, rr * 3, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }

  function drawFx(T) {
    ctx.save();
    for (const q of fx.parts) {
      const a = q.life / q.max;
      ctx.globalCompositeOperation = q.add ? 'lighter' : 'source-over';
      ctx.fillStyle = `hsla(${q.hue},95%,62%,${a * 0.9})`;
      ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(0.01, q.size * (0.4 + 0.6 * a)), 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const q of fx.rings) {
      const a = 1 - q.t / q.dur;
      ctx.strokeStyle = `rgba(${q.color},${a * 0.8})`;
      ctx.lineWidth = (q.w * a + 1) / cam.zoom;
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, TAU); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(160,240,255,0.9)';
    ctx.lineWidth = 2.5 / cam.zoom;
    for (const b of fx.bolts) {
      ctx.globalAlpha = b.life / 0.3;
      ctx.beginPath();
      b.pts.forEach((pt, i) => (i ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1])));
      ctx.stroke();
    }
    ctx.restore();
  }

  function worldToScreen(x, y) { return [(x - cam.x) * cam.zoom + W / 2, (y - cam.y) * cam.zoom + H / 2]; }

  function drawScreenFx(T) {
    const p = world.p, d = depthOf(), tr = p.traits;
    /* darkness of the deep, pushed back by eyes & bioluminescence */
    const [px, py] = worldToScreen(p.x, p.y);
    const light = Math.min(W, H) * (0.5 + 0.11 * (tr.eyes || 0) + 0.1 * (tr.glow || 0));
    const dark = clamp(0.1 + 0.5 * d, 0, 0.6);
    const g = ctx.createRadialGradient(px, py, light * 0.35, px, py, light * 2.2);
    g.addColorStop(0, 'rgba(0,4,14,0)');
    g.addColorStop(1, `rgba(0,4,14,${dark})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    if (world.finale) {
      ctx.fillStyle = `rgba(255,50,20,${0.05 + 0.04 * Math.sin(T * 5)})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (hurtFlash > 0) {
      const hg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
      hg.addColorStop(0, 'rgba(255,0,40,0)');
      hg.addColorStop(1, `rgba(255,0,40,${0.5 * hurtFlash})`);
      ctx.fillStyle = hg; ctx.fillRect(0, 0, W, H);
    }
    if (p.hp / p.hpMax < 0.3 && world.state === 'play') {
      const a = 0.25 * (0.5 + 0.5 * Math.sin(T * 6));
      const lg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.4, W / 2, H / 2, Math.max(W, H) * 0.8);
      lg.addColorStop(0, 'rgba(255,0,40,0)'); lg.addColorStop(1, `rgba(255,0,40,${a})`);
      ctx.fillStyle = lg; ctx.fillRect(0, 0, W, H);
    }

    /* radar arrows for distant predators (needs eyes) */
    if (tr.eyes && world.state === 'play') {
      const range = p.r * (15 + 6 * tr.eyes);
      ctx.fillStyle = 'rgba(255,77,94,0.85)';
      for (const n of world.npcs) {
        if (world.roleOf(n) !== 'threat' || dist(n, p) > range) continue;
        const [sx, sy] = worldToScreen(n.x, n.y);
        if (sx > -10 && sx < W + 10 && sy > -10 && sy < H + 10) continue;
        const a = Math.atan2(n.y - p.y, n.x - p.x);
        const ex = clamp(W / 2 + Math.cos(a) * W, 26, W - 26), ey = clamp(H / 2 + Math.sin(a) * H, 26, H - 26);
        ctx.save(); ctx.translate(ex, ey); ctx.rotate(a);
        ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, 9); ctx.lineTo(-8, -9); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }

    /* floating texts */
    ctx.textAlign = 'center';
    for (const q of fx.texts) {
      const [sx, sy] = worldToScreen(q.x, q.y);
      ctx.globalAlpha = clamp(q.life, 0, 1);
      ctx.font = `900 ${q.size}px ui-rounded, system-ui, sans-serif`;
      ctx.fillStyle = '#000a'; ctx.fillText(q.text, sx + 1.5, sy + 1.5);
      ctx.fillStyle = q.color; ctx.fillText(q.text, sx, sy);
    }
    ctx.globalAlpha = 1;
  }

  function render(T) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawBackground(T);
    const z = cam.zoom;
    const sh = cam.shake;
    ctx.save();
    ctx.translate(W / 2 + rnd(-sh, sh), H / 2 + rnd(-sh, sh));
    ctx.scale(z, z);
    ctx.translate(-cam.x, -cam.y);

    drawBackdrop(T);
    drawHazards(T);
    drawFood(T);
    drawMeteors(T);

    const hw = W / 2 / z, hh = H / 2 / z;
    for (const n of world.npcs) {
      if (Math.abs(n.x - cam.x) > hw + n.r * 12 || Math.abs(n.y - cam.y) > hh + n.r * 12) continue;
      drawCreature(ctx, n, world.roleOf(n), T, z);
    }
    if (world.state !== 'dead') drawCreature(ctx, world.p, 'player', T, z);
    drawFx(T);
    ctx.restore();
    drawScreenFx(T);
  }

  /* ---------- main loop ---------- */
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const T = now / 1000;

    if (!paused) {
      let inp;
      if (autopilot) {
        if (world.state === 'choose') {
          if (mode === 'menu') world.choose(botChoose(world));
          else if (!world.choiceDelay || (world.choiceDelay -= dt) <= 0) { pickMutation(botChoose(world)); world.choiceDelay = 0.4; }
        }
        inp = botInput(world);
        input.dash = false;
      } else inp = playerInput();
      if (world.state !== 'play') input.dash = false;
      world.viewR = 0.5 * Math.hypot(W, H) / cam.zoom;
      world.update(dt, inp);
      handleEvents();
      if (mode === 'play') updateHint(dt);
      if (mode === 'menu' && world.p.level >= 11) newDemo();

      const p = world.p;
      if (p.dashT > 0) {
        const tl = p.pts[p.segs - 1];
        burst(tl.x, tl.y, 2, 185, p.r * 1.2, p.r * 0.2, 0.35);
      }
    } else { input.dash = false; }

    /* camera */
    const p = world.p;
    cam.zoom += (targetZoom() - cam.zoom) * (1 - Math.exp(-3 * dt));
    const kx = 1 - Math.exp(-6 * dt);
    cam.x += (p.x + p.vx * 0.25 - cam.x) * kx;
    cam.y += (p.y + p.vy * 0.25 - cam.y) * kx;
    if (!paused) updateFx(dt);

    if (endTimer > 0) {
      endTimer -= dt;
      if (endTimer <= 0) { showEnd(endKind === 'win'); }
    }

    render(T);
    if (mode === 'play') updateHUD();
    requestAnimationFrame(frame);
  }

  /* ---------- boot ---------- */
  newDemo();
  renderPerks();
  function fastForward(secs) {
    /* testing hook: fast-forward the autopilot without rendering */
    for (let i = 0; i < secs * 30; i++) {
      if (world.state === 'choose') { world.choose(botChoose(world)); continue; }
      if (world.state !== 'play') break;
      world.viewR = 0.5 * Math.hypot(W, H) / cam.zoom;
      world.update(1 / 30, botInput(world));
      cam.zoom = targetZoom();
      world.events.length = 0;
    }
    if (world.state === 'choose') showMutate();
    snapCamera();
    if (mode === 'play') buildChips();
  }
  if (params.has('sim')) {
    if (params.has('play')) startGame();
    fastForward(Number(params.get('sim')) || 0);
  } else if (params.has('play')) startGame();
  window.__evo = { get world() { return world; }, startGame, fastForward, showEnd };
  requestAnimationFrame(frame);
})();
