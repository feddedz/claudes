/* EVOLUTION — tiny procedural sound engine (WebAudio, no files) */
const Sound = (() => {
  let ac = null, master = null, muted = false, amb = null;

  function init() {
    if (ac) return;
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain();
      master.gain.value = muted ? 0 : 0.8;
      master.connect(ac.destination);
    } catch (e) { ac = null; }
  }

  function tone(freq, dur, type = 'sine', vol = 0.08, delay = 0, slide = 0) {
    if (!ac) return;
    const t = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function noise(dur, vol = 0.1, freq = 800, delay = 0) {
    if (!ac) return;
    const t = ac.currentTime + delay;
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = ac.createBufferSource(); s.buffer = buf;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = ac.createGain(); g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t);
  }

  return {
    init,
    get muted() { return muted; },
    setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.8; },
    eat(combo) { tone(380 + Math.min(combo, 12) * 45, 0.09, 'sine', 0.06, 0, 160); },
    eatBig() { tone(220, 0.18, 'triangle', 0.1, 0, 300); tone(440, 0.14, 'sine', 0.06, 0.05); },
    dash() { noise(0.28, 0.12, 1400); tone(200, 0.2, 'sawtooth', 0.03, 0, 300); },
    bite() { tone(130, 0.22, 'sawtooth', 0.12, 0, -80); noise(0.12, 0.1, 500); },
    zap() { tone(900, 0.25, 'square', 0.04, 0, -700); noise(0.2, 0.06, 4000); },
    level() { [392, 494, 587, 784].forEach((f, i) => tone(f, 0.22, 'triangle', 0.08, i * 0.07)); },
    mutate() { tone(300, 0.25, 'sine', 0.09, 0, 500); tone(600, 0.3, 'triangle', 0.06, 0.08); },
    stage() { [262, 330, 392, 523, 659, 784].forEach((f, i) => tone(f, 0.45, 'triangle', 0.07, i * 0.1)); },
    warn() { tone(520, 0.1, 'square', 0.025); },
    boom() { noise(0.7, 0.35, 380); tone(70, 0.6, 'sine', 0.25, 0, -40); },
    finale() { [110, 104, 98].forEach((f, i) => tone(f, 1.4, 'sawtooth', 0.07, i * 0.6)); },
    win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.5, 'triangle', 0.08, i * 0.14)); },
    lose() { [330, 262, 196, 130].forEach((f, i) => tone(f, 0.5, 'sawtooth', 0.06, i * 0.18, -20)); },
    click() { tone(520, 0.05, 'triangle', 0.04); },
    ambient(on) {
      if (!ac) return;
      if (on && !amb) {
        const g = ac.createGain(); g.gain.value = 0.0001; g.gain.exponentialRampToValueAtTime(0.05, ac.currentTime + 3);
        const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
        const o1 = ac.createOscillator(), o2 = ac.createOscillator(), lfo = ac.createOscillator(), lg = ac.createGain();
        o1.type = 'sine'; o1.frequency.value = 55;
        o2.type = 'sine'; o2.frequency.value = 82.6;
        lfo.frequency.value = 0.12; lg.gain.value = 120;
        lfo.connect(lg); lg.connect(f.frequency);
        o1.connect(f); o2.connect(f); f.connect(g); g.connect(master);
        o1.start(); o2.start(); lfo.start();
        amb = { g, nodes: [o1, o2, lfo] };
      } else if (!on && amb) {
        amb.g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.6);
        const n = amb.nodes; amb = null;
        setTimeout(() => n.forEach((o) => { try { o.stop(); } catch (e) { /* noop */ } }), 700);
      }
    },
  };
})();
