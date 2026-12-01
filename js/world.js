/* EVOLUTION — simulation (no DOM in here, so it can be tested headless) */

class World {
  constructor(perks, opts = {}) {
    this.perks = perks || {};
    this.demo = !!opts.demo;
    this.viewR = 0;
    this.reset();
  }

  get vr() { return this.viewR > 0 ? this.viewR : this.p.r * 18; }

  emit(t, data) { this.events.push(Object.assign({ t }, data)); }

  reset() {
    const pk = this.perks;
    this.time = 0;
    this.state = 'play';       // play | choose | dead | won
    this.endless = this.demo;
    this.events = [];
    this.food = [];
    this.npcs = [];
    this.hazards = [];
    this.meteors = [];
    this.finale = null;
    this.finaleDone = false;
    this.choices = [];
    this.cause = '';
    this.zaps = [];
    this.stats = { eaten: 0, dna: 0, bites: 0 };

    const p = new Creature(0, 0, 12, 1);
    p.hue = 168;
    p.level = 0;
    p.dna = 8 * (pk.head || 0);
    p.hpMax = 100 + 20 * (pk.hardy || 0);
    p.hp = p.hpMax;
    p.energy = 100;
    p.dashT = 0;
    p.combo = 0;
    p.comboT = 0;
    p.hurtT = 99;
    p.zapT = 6;
    p.invincible = this.demo;
    p.isPlayer = true;
    this.p = p;
    this.populate();
  }

  populate() {
    const p = this.p, vr = this.vr;
    for (let i = 0; i < 80; i++) this.spawnFood(true);
    for (let i = 0; i < 20; i++) this.spawnNPC(true);
    void p; void vr;
  }

  /* ---------- spawning ---------- */
  ringPos(inner, outer) {
    const p = this.p, a = rnd(0, TAU), d = this.vr * rnd(inner, outer);
    return { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
  }

  spawnFood(initial) {
    const p = this.p;
    const pos = initial ? this.ringPos(0.15, 1.35) : this.ringPos(1.02, 1.4);
    const cluster = !initial && Math.random() < 0.1;
    const count = cluster ? Math.floor(rnd(8, 14)) : 1;
    const hue = rnd(70, 150);
    for (let i = 0; i < count; i++) {
      const off = cluster ? p.r * 3 : 0;
      this.food.push({
        x: pos.x + rnd(-off, off), y: pos.y + rnd(-off, off),
        r: p.r * rnd(0.1, 0.17), vx: rnd(-1, 1) * p.r * 0.3, vy: rnd(-1, 1) * p.r * 0.3,
        hue: hue + rnd(-15, 15), ph: rnd(0, TAU), value: 1,
      });
    }
  }

  spawnNPC(initial) {
    const p = this.p, lvl = p.level;
    const warm = clamp(this.time / 25, 0.15, 1);
    const predW = clamp(0.27 + 0.014 * lvl, 0, 0.42) * (initial ? 0.35 : warm);
    const roll = Math.random();
    let role, r;
    if (roll < predW) {
      role = 'pred';
      r = p.r * rnd(1.25, 2.5);
      if (lvl >= 5 && Math.random() < 0.1) r = p.r * rnd(3, 4.5);
    } else if (roll < predW + 0.2) {
      role = 'peer';
      r = p.r * rnd(0.88, 1.12);
    } else {
      role = 'prey';
      r = p.r * rnd(0.3, 0.8);
    }
    const pos = initial ? this.ringPos(role === 'pred' ? 0.8 : 0.3, 1.3) : this.ringPos(1.05, 1.35);
    const segs = clamp(Math.round(1 + (r / p.r) * 2.2 + rnd(-0.6, 1.6)), 1, 8);
    const n = new Creature(pos.x, pos.y, r, segs);
    n.role0 = role;
    n.hue = Math.random() < 0.5 ? rnd(15, 140) : rnd(225, 335);
    n.name = pick(NPC_NAMES);
    n.spd = role === 'pred' ? rnd(0.9, 1.05) : rnd(0.8, 1.0);
    n.aggro = rnd(0.8, 1.2);
    n.tAng = n.ang;
    n.wanderT = rnd(0.5, 3);
    n.stunT = 0; n.paraT = 0; n.biteCd = 0; n.recoilT = 0; n.lungeT = 0; n.lungeCd = rnd(1, 3);
    const big = r / p.r;
    n.traits = {
      spikes: role === 'pred' && Math.random() < 0.35 ? 1 : 0,
      shell: Math.random() < 0.2 ? 1 : 0,
      glow: Math.random() < 0.25 ? 1 : 0,
      eyes: Math.floor(rnd(0, big > 1.5 ? 3.4 : 2)),
      maw: role === 'pred' && Math.random() < 0.4 ? 1 : 0,
      flagella: Math.random() < 0.5 ? 1 : 0,
      digest: Math.random() < 0.15 ? 1 : 0,
    };
    for (const k in n.traits) if (!n.traits[k]) delete n.traits[k];
    this.npcs.push(n);
  }

  spawnHazard(initial) {
    const p = this.p;
    const pos = initial ? this.ringPos(0.5, 1.3) : this.ringPos(1.2, 1.5);
    this.hazards.push({
      x: pos.x, y: pos.y, r: p.r * rnd(3, 5.5),
      vx: rnd(-1, 1) * p.r * 0.4, vy: rnd(-1, 1) * p.r * 0.4, ph: rnd(0, TAU),
    });
  }

  /* ---------- helpers ---------- */
  eatRatio() { return 1.15 - 0.1 * (this.p.traits.maw || 0); }
  dashCost() { return Math.max(14, 34 - 5 * (this.p.traits.jet || 0)); }

  roleOf(n) {
    const p = this.p;
    if (n.r >= p.r * 1.15) return 'threat';
    if (p.r >= n.r * this.eatRatio()) return 'prey';
    return 'peer';
  }

  hurt(dmg, cause) {
    const p = this.p;
    if (p.invincible) return;
    dmg *= Math.max(0.35, 1 - 0.2 * (p.traits.shell || 0));
    p.hp -= dmg;
    p.hurtT = 0;
    p.flash = 1;
    this.cause = cause;
  }

  gain(v, x, y, kind) {
    const p = this.p, T = p.traits, pk = this.perks;
    if (p.comboT > 0) p.combo++; else p.combo = 1;
    p.comboT = 2.2;
    let amt = v * (1 + 0.12 * (T.digest || 0)) * (1 + 0.08 * (pk.scholar || 0)) * (1 + 0.1 * Math.min(p.combo - 1, 5));
    p.dna += amt;
    this.stats.dna += amt;
    this.emit('eat', { x, y, v: amt, kind, combo: p.combo });
  }

  /* ---------- main update ---------- */
  update(dt, inp) {
    if (this.state !== 'play') return;
    const p = this.p;
    this.time += dt;
    this.updatePlayer(dt, inp);
    this.updateFood(dt);
    this.updateNPCs(dt);
    this.updateHazards(dt);
    if (this.finale) this.updateFinale(dt);
    this.spawnTick();
    this.levelCheck();
    if (p.hp <= 0 && !p.invincible) {
      p.hp = 0;
      this.state = 'dead';
      this.emit('death', { cause: this.cause || 'the deep' });
    }
  }

  updatePlayer(dt, inp) {
    const p = this.p, T = p.traits, tv = (k) => T[k] || 0;
    p.r = radiusFor(p.level, clamp(p.dna / needFor(p.level), 0, 1));
    p.setSegs(STAGES[stageIndex(p.level)].segs);

    let spd = p.r * 6.2 * (1 + 0.13 * tv('flagella')) * (1 - 0.04 * tv('shell'));
    if (inp.dash && p.dashT <= 0 && p.energy >= this.dashCost()) {
      p.energy -= this.dashCost();
      p.dashT = 0.35;
      this.emit('dash', { x: p.x, y: p.y });
    }
    if (p.dashT > 0) { p.dashT -= dt; spd *= 2.3 + 0.25 * tv('jet'); }

    const mag = Math.hypot(inp.dx, inp.dy);
    let tx = 0, ty = 0;
    if (mag > 0.05) {
      const m = Math.min(1, mag);
      tx = (inp.dx / mag) * m * spd;
      ty = (inp.dy / mag) * m * spd;
    } else if (p.dashT > 0) {
      tx = Math.cos(p.ang) * spd;
      ty = Math.sin(p.ang) * spd;
    }
    const k = 1 - Math.exp(-(p.dashT > 0 ? 10 : 4.5) * dt);
    p.vx += (tx - p.vx) * k;
    p.vy += (ty - p.vy) * k;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > p.r * 0.6) {
      const ta = Math.atan2(p.vy, p.vx);
      p.ang += clamp(angDiff(p.ang, ta), -9 * dt, 9 * dt);
    }
    p.updateBody(dt, sp);

    if (p.dashT <= 0) p.energy = Math.min(100, p.energy + 15 * dt);
    p.hurtT += dt;
    if (p.hp < p.hpMax) {
      let reg = 1.5 * tv('regen');
      if (p.hurtT > 4) reg += 0.7;
      p.hp = Math.min(p.hpMax, p.hp + reg * dt);
    }
    if (p.comboT > 0) { p.comboT -= dt; if (p.comboT <= 0) p.combo = 0; }

    /* electric pulse */
    if (tv('electric')) {
      p.zapT -= dt;
      if (p.zapT <= 0) {
        p.zapT = 7.5 - 1.5 * tv('electric');
        const R = p.r * (4 + tv('electric'));
        for (const n of this.npcs) {
          if (dist(n, p) < R + n.r) n.paraT = 1.4 + 0.4 * tv('electric');
        }
        this.emit('zap', { x: p.x, y: p.y, r: R });
      }
    }
  }

  updateFood(dt) {
    const p = this.p, glow = p.traits.glow || 0, vr = this.vr;
    const magR = glow ? p.r * (2.6 + 1.6 * glow) : 0;
    for (let i = this.food.length - 1; i >= 0; i--) {
      const f = this.food[i];
      f.ph += dt;
      const dx = p.x - f.x, dy = p.y - f.y;
      const d = Math.hypot(dx, dy);
      if (magR && d < magR) {
        const pull = p.r * 3.2 * (1 - d / magR + 0.2);
        f.x += (dx / d) * pull * dt;
        f.y += (dy / d) * pull * dt;
      } else {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
      }
      if (d < p.r + f.r * 0.3) {
        this.gain(f.value, f.x, f.y, 'food');
        this.food.splice(i, 1);
      } else if (d > vr * 1.9) {
        this.food.splice(i, 1);
      }
    }
  }

  updateNPCs(dt) {
    const p = this.p, vr = this.vr;
    const ref = p.r * 6.0;
    const camo = p.traits.camo || 0;
    const ratio = this.eatRatio();
    const cf = 0.95 + 0.008 * p.level;

    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const n = this.npcs[i];
      const dx = p.x - n.x, dy = p.y - n.y;
      const d = Math.hypot(dx, dy) || 0.001;
      const role = this.roleOf(n);
      n.stunT = Math.max(0, n.stunT - dt);
      n.paraT = Math.max(0, n.paraT - dt);
      n.biteCd = Math.max(0, n.biteCd - dt);
      n.recoilT = Math.max(0, n.recoilT - dt);
      n.lungeT = Math.max(0, n.lungeT - dt);
      n.lungeCd = Math.max(0, n.lungeCd - dt);

      let speed = ref * n.spd * 0.4;
      let turn = 3.5;
      n.wanderT -= dt;

      const aggroR = p.r * 11 * (1 - 0.22 * camo) * n.aggro;
      if (n.stunT > 0 || n.recoilT > 0) {
        n.tAng = Math.atan2(-dy, -dx);
        speed = ref * n.spd * 0.95;
      } else if (role === 'threat' && d < aggroR) {
        n.tAng = Math.atan2(dy, dx);
        if (n.lungeCd <= 0 && d < p.r * 4.5 && n.paraT <= 0) { n.lungeT = 0.5; n.lungeCd = rnd(3, 5); n.glint = 1; }
        speed = ref * n.spd * cf * (n.lungeT > 0 ? 1.75 : 1);
        turn = 4.2;
      } else if (role === 'prey' && d < p.r * 7) {
        n.tAng = Math.atan2(-dy, -dx) + Math.sin(this.time * 3 + n.phase) * 0.5;
        speed = ref * n.spd * 0.9;
        turn = 5;
      } else if (n.wanderT <= 0) {
        n.tAng = n.ang + rnd(-1.3, 1.3);
        n.wanderT = rnd(1, 3);
      }
      if (n.paraT > 0) speed *= 0.12;

      n.ang += clamp(angDiff(n.ang, n.tAng), -turn * dt, turn * dt);
      const tvx = Math.cos(n.ang) * speed, tvy = Math.sin(n.ang) * speed;
      const k = 1 - Math.exp(-4 * dt);
      n.vx += (tvx - n.vx) * k;
      n.vy += (tvy - n.vy) * k;
      n.x += n.vx * dt;
      n.y += n.vy * dt;
      n.updateBody(dt, Math.hypot(n.vx, n.vy));

      /* player interaction */
      if (role === 'prey' && d < p.r * 0.9 + n.r * 0.15) {
        const ρ = n.r / p.r;
        this.gain(Math.max(1, Math.round(4 * ρ * ρ)), n.x, n.y, 'npc');
        this.stats.eaten++;
        this.emit('eatnpc', { x: n.x, y: n.y, r: n.r, hue: n.hue });
        this.npcs.splice(i, 1);
        continue;
      }
      if (role === 'threat' && n.biteCd <= 0 && d < n.r * 0.8 + p.r * 0.5) {
        const over = n.r / p.r - 1.15;
        this.hurt(24 + clamp(over, 0, 3) * 8, 'a ' + n.name);
        this.stats.bites++;
        n.biteCd = 1.0;
        n.recoilT = 0.9;
        const spk = p.traits.spikes || 0;
        if (spk) n.stunT = 1.4 + 0.5 * spk;
        p.vx += (dx / d) * p.r * -4; // shove player away from the attacker
        p.vy += (dy / d) * p.r * -4;
        this.emit('bite', { x: (n.x + p.x) / 2, y: (n.y + p.y) / 2, spiked: spk > 0 });
      }

      /* bigger NPCs eat much smaller ones */
      for (let j = this.npcs.length - 1; j >= 0; j--) {
        const m = this.npcs[j];
        if (m === n || n.paraT > 0) continue;
        if (n.r >= m.r * 1.35 && Math.hypot(n.x - m.x, n.y - m.y) < n.r * 0.7) {
          this.emit('npcdie', { x: m.x, y: m.y, r: m.r, hue: m.hue });
          this.npcs.splice(j, 1);
          if (j < i) i--;
        }
      }
      if (i >= this.npcs.length || this.npcs[i] !== n) continue;

      if (d > vr * 1.9) this.npcs.splice(i, 1);
    }
  }

  updateHazards(dt) {
    const p = this.p, vr = this.vr;
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.x += h.vx * dt; h.y += h.vy * dt; h.ph += dt;
      const d = Math.hypot(h.x - p.x, h.y - p.y);
      if (d < h.r + p.r * 0.3) {
        this.hurt(7 * dt, 'a toxic bloom');
        p.hurtT = Math.min(p.hurtT, 0.5);
      }
      if (d > vr * 2) this.hazards.splice(i, 1);
    }
  }

  spawnTick() {
    const p = this.p;
    let guard = 0;
    while (this.food.length < 80 && guard++ < 4) this.spawnFood(false);
    guard = 0;
    const npcTarget = this.finale ? 12 : 23;
    while (this.npcs.length < npcTarget && guard++ < 2) this.spawnNPC(false);
    const hz = p.level >= 2 && !this.finale ? Math.min(4, 1 + Math.floor(p.level / 3)) : 0;
    if (this.hazards.length < hz && Math.random() < 0.05) this.spawnHazard(false);
  }

  /* ---------- progression ---------- */
  levelCheck() {
    const p = this.p;
    if (this.state !== 'play') return;
    /* levels pause at the finale threshold until the player chooses to keep evolving */
    if (p.level >= FINALE_LEVEL && !this.endless) return;
    const need = needFor(p.level);
    if (p.dna >= need) {
      p.dna -= need;
      const oldStage = stageIndex(p.level);
      p.level++;
      p.hpMax += 4;
      p.hp = Math.min(p.hpMax, p.hp + 30);
      this.rollChoices();
      this.state = 'choose';
      this.emit('levelup', { level: p.level });
      if (stageIndex(p.level) !== oldStage) this.emit('stage', { stage: stageIndex(p.level) });
    }
  }

  rollChoices() {
    const p = this.p;
    const avail = Object.keys(TRAITS).filter((k) => (p.traits[k] || 0) < TRAITS[k].max);
    const n = 3 + (this.perks.lucky || 0);
    this.choices = shuffle(avail).slice(0, n);
  }

  choose(key) {
    if (this.state !== 'choose' || !this.choices.includes(key)) return;
    const p = this.p;
    p.traits[key] = (p.traits[key] || 0) + 1;
    this.choices = [];
    this.state = 'play';
    this.emit('mutate', { key });
    if (p.level >= FINALE_LEVEL && !this.endless && !this.finale && !this.finaleDone) this.startFinale();
  }

  /* ---------- the extinction event ---------- */
  startFinale() {
    this.finale = { t: FINALE_TIME, total: FINALE_TIME, spawnT: 2 };
    this.hazards.length = 0;
    this.emit('finale', {});
  }

  updateFinale(dt) {
    const f = this.finale, p = this.p;
    f.t -= dt;
    f.spawnT -= dt;
    const prog = 1 - f.t / f.total;
    if (f.spawnT <= 0 && f.t > 2.5) {
      f.spawnT = lerp(0.8, 0.24, prog);
      const tele = lerp(1.3, 0.85, prog);
      let x, y;
      if (Math.random() < 0.4) {
        x = p.x + p.vx * tele * 0.7 + rnd(-1, 1) * p.r;
        y = p.y + p.vy * tele * 0.7 + rnd(-1, 1) * p.r;
      } else {
        const a = rnd(0, TAU), d = this.vr * 0.9 * Math.sqrt(Math.random());
        x = p.x + Math.cos(a) * d; y = p.y + Math.sin(a) * d;
      }
      this.meteors.push({ x, y, t: tele, tele, r: p.r * rnd(3.6, 5.6) });
      if (prog > 0.35 && Math.random() < 0.35) {
        const a2 = rnd(0, TAU), d2 = p.r * rnd(3, 9);
        this.meteors.push({ x: p.x + Math.cos(a2) * d2, y: p.y + Math.sin(a2) * d2, t: tele + 0.15, tele: tele + 0.15, r: p.r * rnd(3.4, 5) });
      }
      this.emit('tele', {});
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.t -= dt;
      if (m.t <= 0) {
        if (Math.hypot(p.x - m.x, p.y - m.y) < m.r + p.r * 0.3) this.hurt(45, 'the meteor storm');
        for (let j = this.npcs.length - 1; j >= 0; j--) {
          const n = this.npcs[j];
          if (Math.hypot(n.x - m.x, n.y - m.y) < m.r) {
            this.emit('npcdie', { x: n.x, y: n.y, r: n.r, hue: n.hue });
            this.npcs.splice(j, 1);
          }
        }
        this.emit('impact', { x: m.x, y: m.y, r: m.r });
        this.meteors.splice(i, 1);
      }
    }
    if (f.t <= 0) {
      this.finale = null;
      this.finaleDone = true;
      this.meteors.length = 0;
      this.state = 'won';
      this.emit('win', {});
    }
  }

  continueEndless() {
    this.endless = true;
    this.state = 'play';
  }

  score() {
    const p = this.p;
    return Math.round(this.stats.dna * 10 + p.level * 150 + (this.finaleDone ? 3000 : 0) + Math.min(this.time, 900) * 2);
  }
}
