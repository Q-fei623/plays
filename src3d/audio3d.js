(function () {
  const VG3 = (window.VG3 = window.VG3 || {});
  let ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
  let muted = false;
  const M = { mood: 'off', timer: null, step: 0, nextT: 0, stepDur: 60 / 104 / 4 };
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const A = (VG3.Audio = {});

  function osc(type, freq, t, dur, dest, vol, opts = {}) {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (opts.slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(1, opts.slideTo), t + dur);
    if (opts.detune) o.detune.value = opts.detune;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, vol), t + (opts.a ?? 0.006));
    if (opts.hold) g.gain.setValueAtTime(Math.max(0.0002, vol), t + Math.max(opts.a ?? 0.006, dur * opts.hold));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, (opts.a ?? 0.006) + 0.03));
    g.connect(dest); o.connect(g); o.start(t); o.stop(t + dur + 0.08);
    return o;
  }
  function noise(t, dur, vol, type, freq, q, dest, slideTo) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t);
    if (slideTo) f.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    f.Q.value = q || 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, vol), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest); src.start(t); src.stop(t + dur + 0.05);
  }
  function cymbal(t, vol, bright, dest) {
    dest = dest || sfxBus;
    noise(t, 0.5 * bright, vol, 'highpass', 4200, 0.6, dest, 1800);
    noise(t, 0.28, vol * 0.7, 'bandpass', 7200, 1.1, dest);
    [6200, 8300, 10400].forEach((f, i) => osc('sine', f, t, 0.16 - i * 0.03, dest, vol * 0.05, { a: 0.001 }));
  }
  function organ(midi, t, dur, vol, bright, dest, hold) {
    dest = dest || musicBus;
    const freq = mtof(midi);
    const bars = [[1, 1], [2, 0.72], [3, 0.3 + 0.35 * (bright ?? 0.5)], [4, 0.16 + 0.34 * (bright ?? 0.5)], [6, 0.2 * (bright ?? 0.5)], [8, 0.13 * (bright ?? 0.5)]];
    for (const [h, w] of bars) { if (w <= 0.01) continue; osc('sine', freq * h, t, dur, dest, vol * w, { a: 0.014, hold: hold ?? 0.72 }); }
    noise(t, 0.02, vol * 0.3, 'bandpass', 1100, 0.8, dest);
  }

  A.init = function () {
    if (ctx) { A.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.85;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18; comp.knee.value = 18; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.18;
      master.connect(comp); comp.connect(ctx.destination);
      sfxBus = ctx.createGain(); sfxBus.gain.value = 1.0; sfxBus.connect(master);
      musicBus = ctx.createGain(); musicBus.gain.value = 0.6; musicBus.connect(master);
      const len = ctx.sampleRate;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      A.resume();
    } catch (e) { ctx = null; }
  };
  A.resume = function () { if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); };
  A.setMuted = (m) => { muted = !!m; if (master) master.gain.setTargetAtTime(muted ? 0 : 0.85, ctx.currentTime, 0.02); };
  A.isMuted = () => muted;
  A.duck = (on) => { if (musicBus) musicBus.gain.setTargetAtTime(on ? 0.08 : 0.6, ctx.currentTime, 0.08); };

  // music
  const BASS = [[38,45,50,45,38,45,53,50],[34,41,46,41,34,41,50,46],[43,38,43,46,43,38,46,50],[45,40,45,49,45,40,49,52]];
  const ARP = [[62,69,74,77,74,69,74,81],[70,65,62,65,70,74,77,74],[67,70,74,79,74,70,67,62],[69,64,61,64,69,73,76,73]];
  const CHORDS = [[62,65,69],[62,65,70],[62,67,70],[61,64,69]];
  function stepMusic(step, t, mood) {
    if (mood === 'off') return;
    const bar = (step >> 4) & 3, s = step & 15;
    const lvl = { calm: 1, boss1: 2, boss2: 3, boss3: 4, encore: 1 }[mood] || 1;
    if (s % 2 === 0) {
      const n = BASS[bar][s >> 1];
      organ(n, t, 0.42, lvl >= 3 ? 0.088 : 0.07, lvl >= 3 ? 0.8 : 0.5);
      if (lvl >= 3 && s % 4 === 0) organ(n + 12, t, 0.2, 0.036, 0.6);
    }
    if ((mood === 'boss1' && s === 12) || ((mood === 'boss2' || mood === 'boss3') && (s === 4 || s === 12)))
      for (const n of CHORDS[bar]) organ(n, t, 0.16, 0.034, 0.9);
    if (s % 2 === 0) {
      const n = ARP[bar][s >> 1];
      if (mood === 'encore') { osc('triangle', mtof(n), t, 0.22, musicBus, 0.09, { a: 0.003 }); osc('sine', mtof(n) * 2.01, t, 0.09, musicBus, 0.035, { a: 0.002 }); }
      else osc('sawtooth', mtof(n), t, 0.24, musicBus, mood === 'calm' ? 0.045 : (mood === 'boss3' ? 0.07 : 0.058), { a: 0.03 });
    }
    if (mood === 'boss3' && s % 4 === 0) organ([86,81,77,81][bar][ (s>>2)&3 ] || 81, t, 0.5, 0.05, 0.7);
  }
  function tick() {
    if (!ctx) return;
    if (M.nextT < ctx.currentTime - 0.4) M.nextT = ctx.currentTime + 0.05;
    while (M.nextT < ctx.currentTime + 0.14) { stepMusic(M.step, M.nextT, M.mood); M.step = (M.step + 1) % 64; M.nextT += M.stepDur; }
  }
  A.setMood = function (m) { M.mood = m; if (!ctx) return; if (!M.timer) { M.nextT = ctx.currentTime + 0.12; M.timer = setInterval(tick, 30); } };

  // SFX
  const T = () => ctx.currentTime;
  A.ui = () => { if (!ctx) return; const t = T(); osc('sine', 880, t, 0.07, sfxBus, 0.07, { a: 0.004 }); };
  A.gong = () => { if (!ctx) return; const t = T(); for (const [f, v] of [[110,0.24],[163,0.12],[221,0.08],[331,0.05]]) osc('sine', f, t, 1.6, sfxBus, v, { a: 0.01, hold: 0.2 }); noise(t, 0.5, 0.1, 'bandpass', 900, 0.6, sfxBus, 200); };
  A.card = () => { if (!ctx) return; const t = T(); osc('sine', 98, t, 0.9, sfxBus, 0.22, { a: 0.01 }); osc('sine', 147, t, 0.7, sfxBus, 0.1, { a: 0.01 }); noise(t, 0.5, 0.08, 'bandpass', 700, 0.8, sfxBus, 240); };
  A.clash = (n) => { if (!ctx) return; const t = T(); cymbal(t, 0.2, 1 + (n || 0) * 0.12); osc('sine', 190 - (n||0)*8, t, 0.06, sfxBus, 0.12, { a: 0.002, slideTo: 120 }); };
  A.charge = () => { if (!ctx) return; const t = T(); osc('sine', 240, t, 0.5, sfxBus, 0.06, { a: 0.05, slideTo: 760, hold: 0.7 }); noise(t, 0.5, 0.035, 'bandpass', 900, 2, sfxBus, 2600); };
  A.wave = () => { if (!ctx) return; const t = T(); cymbal(t, 0.3, 1.4); osc('sine', 150, t, 0.5, sfxBus, 0.3, { a: 0.004, slideTo: 44 }); noise(t, 0.4, 0.22, 'lowpass', 600, 0.8, sfxBus, 120); };
  A.throw = () => { if (!ctx) return; const t = T(); noise(t, 0.18, 0.14, 'bandpass', 2400, 1.2, sfxBus, 900); cymbal(t + 0.02, 0.1, 1.6); };
  A.dodge = () => { if (!ctx) return; const t = T(); noise(t, 0.16, 0.12, 'bandpass', 1400, 1, sfxBus, 3200); };
  A.clamp = () => { if (!ctx) return; const t = T(); cymbal(t, 0.24, 1.2); osc('sine', 1200, t, 0.1, sfxBus, 0.1, { a: 0.002, slideTo: 1800 }); };
  function bowed(freq, t, dur, vol, opts = {}) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = opts.cut || 2400; f.Q.value = 1.1;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + (opts.a ?? 0.02));
    g.gain.setValueAtTime(vol * 0.8, t + dur * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g); g.connect(sfxBus);
    for (const dt of [-6, 5]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = dt; o.connect(f); o.start(t); o.stop(t + dur + 0.05);
      if (opts.vib) { const lfo = ctx.createOscillator(); lfo.frequency.value = 5.8; const lg = ctx.createGain(); lg.gain.setValueAtTime(3, t); lg.gain.linearRampToValueAtTime(opts.vib, t + dur * 0.7); lfo.connect(lg); lg.connect(o.detune); lfo.start(t); lfo.stop(t + dur + 0.05); } }
    noise(t, Math.min(0.1, dur), vol * 0.4, 'bandpass', 1500, 1.3, sfxBus);
  }
  A.bow = (n) => { if (!ctx) return; const t = T(); const sc = [220, 294, 330, 392]; bowed(sc[(n || 1) % 4], t, 0.18, 0.16, { cut: 2600, a: 0.008 }); };
  A.openString = () => { if (!ctx) return; const t = T(); [196, 294, 440].forEach((f, i) => bowed(f, t + i * 0.02, 0.5, 0.13, { cut: 2200, a: 0.012 })); osc('sine', 98, t, 0.5, sfxBus, 0.2, { a: 0.01, slideTo: 60 }); noise(t, 0.4, 0.16, 'lowpass', 500, 0.8, sfxBus, 120); };
  A.pluck = () => { if (!ctx) return; const t = T(); const f = [440, 587, 659, 880][Math.floor(Math.random() * 4)]; osc('triangle', f, t, 0.24, sfxBus, 0.2, { a: 0.003 }); osc('sine', f * 2.01, t, 0.1, sfxBus, 0.08, { a: 0.002 }); noise(t, 0.02, 0.1, 'highpass', 2600, 0.7, sfxBus); };
  A.vibrato = () => { if (!ctx) return; const t = T(); bowed(440, t, 0.6, 0.16, { cut: 2800, a: 0.02, vib: 40 }); bowed(659, t + 0.04, 0.5, 0.07, { cut: 3200, a: 0.03, vib: 30 }); noise(t, 0.35, 0.1, 'bandpass', 700, 0.7, sfxBus, 2000); };
  A.block = () => { if (!ctx) return; const t = T(); osc('triangle', 200, t, 0.09, sfxBus, 0.16, { a: 0.003, slideTo: 140 }); noise(t, 0.05, 0.09, 'lowpass', 900, 1, sfxBus); osc('sine', 900, t, 0.06, sfxBus, 0.06, { a: 0.002 }); };
  A.parry = () => { if (!ctx) return; const t = T(); for (const [f, v, d] of [[1760,0.2,0.34],[2637,0.15,0.26],[3520,0.08,0.18]]) osc('sine', f, t, d, sfxBus, v, { a: 0.002 }); osc('sine', 150, t, 0.14, sfxBus, 0.2, { a: 0.002, slideTo: 70 }); cymbal(t, 0.16, 1.5); };
  A.reflect = () => { if (!ctx) return; const t = T(); osc('sine', 660, t, 0.14, sfxBus, 0.16, { a: 0.004, slideTo: 1320 }); cymbal(t, 0.12, 1.6); };
  A.hit = () => { if (!ctx) return; const t = T(); noise(t, 0.05, 0.11, 'bandpass', 1700, 1.4, sfxBus); osc('sine', 300, t, 0.05, sfxBus, 0.09, { a: 0.002, slideTo: 190 }); };
  A.hurt = () => { if (!ctx) return; const t = T(); osc('sawtooth', 190, t, 0.28, sfxBus, 0.2, { a: 0.004, slideTo: 105 }); noise(t, 0.14, 0.2, 'lowpass', 700, 0.8, sfxBus); };
  A.down = () => { if (!ctx) return; const t = T(); osc('triangle', mtof(81), t, 0.2, sfxBus, 0.12, { a: 0.003 }); osc('sine', 1320, t + 0.03, 0.14, sfxBus, 0.06, { a: 0.004 }); };
  A.multi = (n) => { if (!ctx) return; const t = T(); const base = 69 + Math.min(12, (n || 2) * 2); [0,4,7,12].forEach((iv, i) => osc('triangle', mtof(base + iv), t + i * 0.05, 0.16, sfxBus, 0.1, { a: 0.003 })); };
  A.playerDie = () => { if (!ctx) return; const t = T(); for (const [n, d] of [[69,0.3],[65,0.3],[62,0.35],[57,0.9]]) osc('sawtooth', mtof(n-12), t + (0.9-d), d, sfxBus, 0.12, { a: 0.02 }); osc('sine', 80, t + 0.5, 0.9, sfxBus, 0.26, { a: 0.01, slideTo: 40 }); };
  A.batonCharge = () => { if (!ctx) return; const t = T(); osc('sine', 300, t, 0.5, sfxBus, 0.07, { a: 0.05, slideTo: 900, hold: 0.7 }); };
  A.batonFire = () => { if (!ctx) return; const t = T(); osc('sine', 1200, t, 0.16, sfxBus, 0.11, { a: 0.003, slideTo: 500 }); noise(t, 0.07, 0.1, 'highpass', 2000, 0.8, sfxBus); };
  A.conductorFlee = () => { if (!ctx) return; const t = T(); for (let i = 0; i < 4; i++) noise(t + i * 0.07, 0.06, 0.09, 'bandpass', 1800 - i * 250, 1.2, sfxBus); };
  A.bossIntro = () => { if (!ctx) return; const t = T(); organ(26, t, 1.8, 0.26, 0.9, sfxBus, 0.7); organ(38, t, 1.8, 0.18, 0.8, sfxBus, 0.7); organ(50, t, 1.8, 0.12, 0.7, sfxBus, 0.7); noise(t, 1.4, 0.16, 'lowpass', 160, 0.8, sfxBus, 60); osc('sine', 55, t, 1.8, sfxBus, 0.22, { a: 0.2, hold: 0.6 }); };
  A.bossHit = () => { if (!ctx) return; const t = T(); cymbal(t, 0.16, 1.3); osc('sine', 220, t, 0.08, sfxBus, 0.1, { a: 0.002, slideTo: 120 }); };
  A.crystal = () => { if (!ctx) return; const t = T(); [74,78,81,86,90].forEach((n, i) => organ(n, t + i * 0.05, 0.4, 0.1, 1, sfxBus, 0.5)); osc('sine', 1400, t, 0.3, sfxBus, 0.12, { a: 0.003, slideTo: 2200 }); };
  A.bossPounce = () => { if (!ctx) return; const t = T(); osc('sine', 130, t, 0.55, sfxBus, 0.4, { a: 0.004, slideTo: 34 }); noise(t, 0.4, 0.3, 'lowpass', 500, 0.8, sfxBus, 120); };
  A.bossShock = () => { if (!ctx) return; const t = T(); osc('sine', 60, t, 0.8, sfxBus, 0.3, { a: 0.01, slideTo: 30 }); noise(t, 0.7, 0.2, 'lowpass', 300, 0.8, sfxBus, 90); };
  A.bossWave = () => { if (!ctx) return; const t = T(); osc('sine', 90, t, 0.6, sfxBus, 0.2, { a: 0.02, slideTo: 200 }); noise(t, 0.5, 0.14, 'bandpass', 700, 0.8, sfxBus, 1600); };
  A.bossVolley = () => { if (!ctx) return; const t = T(); [62,65,69,74].forEach((n, i) => organ(n, t + i * 0.055, 0.16, 0.13, 1, sfxBus, 0.4)); };
  A.bossPhase = () => { if (!ctx) return; const t = T(); [38,50,57,62,65,69,74].forEach((n, i) => organ(n, t + i * 0.028, 1.5, 0.12, 1, sfxBus, 0.6)); osc('sine', 100, t, 1.2, sfxBus, 0.3, { a: 0.006, slideTo: 40 }); };
  A.bossDie = () => { if (!ctx) return; const t = T(); for (let i = 0; i < 6; i++) { const tt = t + i * 0.22; osc('sine', 140 - i * 12, tt, 0.5, sfxBus, 0.3, { a: 0.004, slideTo: 36 }); noise(tt, 0.35, 0.24, 'lowpass', 600 - i * 60, 0.8, sfxBus, 100); } [38,50,57,62,65,69,74,81].forEach((n, i) => organ(n, t + 1.3 + i * 0.05, 1.8, 0.11, 1, sfxBus, 0.6)); };
  A.victory = () => { if (!ctx) return; const t = T(); [62,66,69,74,78,81].forEach((n, i) => organ(n, t + i * 0.09, 1.6, 0.13, 1, sfxBus, 0.6)); };
  A.encorePop = () => { if (!ctx) return; const t = T(); osc('sine', 500 + Math.random() * 300, t, 0.06, sfxBus, 0.05, { a: 0.003, slideTo: 900 }); };
  A.encoreBig = () => { if (!ctx) return; const t = T(); osc('sine', 160, t, 0.3, sfxBus, 0.28, { a: 0.004, slideTo: 50 }); [74,78,81].forEach((n, i) => osc('triangle', mtof(n), t + i * 0.03, 0.16, sfxBus, 0.1, { a: 0.003 })); };
})();
