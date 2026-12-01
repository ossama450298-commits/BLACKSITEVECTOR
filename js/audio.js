/* =====================================================================
   audio.js — 100% procedural sound (Web Audio API). No sample files.
   Gunshots, reloads, steps, impacts, explosions, UI, ambience and a
   small sequenced menu theme are synthesised at runtime.
   v6.14: a real acoustic space — per-map convolution reverb (generated
   impulse responses: outdoor slap-back off the buildings, tight indoor
   rooms), occlusion through walls, speed-of-sound delay, layered gunshots
   with saturation and mechanical action, surface-aware footsteps,
   material impacts with ricochets, bullet whizz / crack on near misses,
   per-map ambience beds with distant one-shot events, and positional
   loops (generators).
   ===================================================================== */
'use strict';
BV.Audio = (function () {
  let ctx = null, master, sfxBus, musicBus, ambBus, noiseBuf = null, revOut = null, revIn = null, satCurve = null;
  const listener = { x: 0, y: 0, z: 0, yaw: 0, indoor: false };
  let musicTimer = null, ambNodes = null, ambTimer = null, loops = [];
  let env = null;   // acoustic routing of the sound being built: { wet, room, occ } (set by spatial(), cleared per call)
  const R = Math.random, MID = () => BV.MAP_ID || 'sector17';

  /* ---------- acoustic presets per map ---------- */
  const SPACE = {
    sector17:   { out: { len: 2.0, decay: 2.6, slaps: [0.09, 0.16, 0.27, 0.41], damp: 0.55 }, wetOut: 0.26, wetIn: 0.42 },
    harbor9:    { out: { len: 2.6, decay: 2.2, slaps: [0.12, 0.34, 0.58], damp: 0.5 },          wetOut: 0.3,  wetIn: 0.45 },
    railyard12: { out: { len: 2.8, decay: 2.1, slaps: [0.18, 0.42, 0.71], damp: 0.45 },         wetOut: 0.3,  wetIn: 0.45 },
    dustline:   { out: { len: 1.3, decay: 3.6, slaps: [0.06, 0.11, 0.19], damp: 0.65 },         wetOut: 0.2,  wetIn: 0.38 },
    meridian:   { out: { len: 1.4, decay: 3.2, slaps: [0.05, 0.1, 0.17], damp: 0.6 },           wetOut: 0.2,  wetIn: 0.34 }
  };
  const space = () => SPACE[MID()] || SPACE.sector17;

  function makeIR(len, decay, slaps, damp, dense) {
    const sr = ctx.sampleRate, n = Math.floor(sr * len), b = ctx.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, env = Math.exp(-t * decay * (dense ? 1.6 : 1));
        const k = Math.min(0.95, damp + t * 0.35);           // highs die faster than lows
        lp = lp * k + (R() * 2 - 1) * (1 - k);
        d[i] = (dense ? (R() * 2 - 1) * 0.35 + lp * 0.9 : lp * 1.4) * env * (t < 0.008 ? t / 0.008 : 1);
      }
      for (const s of slaps) {                               // discrete reflections off facades / walls
        const at = Math.floor((s + (ch ? 0.007 : 0) + R() * 0.004) * sr), a = 0.55 * Math.exp(-s * 1.8);
        for (let j = 0; j < sr * 0.03 && at + j < n; j++) d[at + j] += (R() * 2 - 1) * a * Math.exp(-j / (sr * 0.006));
      }
    }
    return b;
  }

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    setup(new AC());
  }
  function setup(c) {
    ctx = c;
    master = ctx.createGain(); master.connect(ctx.destination);
    // gentle limiter so many simultaneous shots don't clip
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
    // final soft clipper: transparent below 0.8, rounds off anything above (big blasts + reverb never clip)
    const lim = ctx.createWaveShaper(), lc = new Float32Array(2048);
    for (let i = 0; i < 2048; i++) { const x = (i / 1023.5 - 1) * 2, ax = Math.abs(x); lc[i] = Math.sign(x) * (ax < 0.8 ? ax : 0.8 + 0.2 * Math.tanh((ax - 0.8) / 0.2)) / 2; }
    lim.curve = lc;
    const pre = ctx.createGain(); pre.gain.value = 0.5; const post = ctx.createGain(); post.gain.value = 2;   // curve spans ±2
    sfxBus = ctx.createGain(); sfxBus.connect(comp); comp.connect(pre); pre.connect(lim); lim.connect(post); post.connect(master);
    musicBus = ctx.createGain(); musicBus.connect(master);
    ambBus = ctx.createGain(); ambBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
    satCurve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; satCurve[i] = Math.tanh(x * 2.6) / Math.tanh(2.6); }
    try {
      const S = space();
      revOut = ctx.createConvolver(); revOut.buffer = makeIR(S.out.len, S.out.decay, S.out.slaps, S.out.damp, false);
      revIn = ctx.createConvolver(); revIn.buffer = makeIR(0.95, 4.2, [0.011, 0.023, 0.037], 0.4, true);
      const ro = ctx.createGain(); ro.gain.value = 0.55; revOut.connect(ro); ro.connect(sfxBus);
      const ri = ctx.createGain(); ri.gain.value = 0.5; revIn.connect(ri); ri.connect(sfxBus);
    } catch (e) { revOut = revIn = null; }
    applyVolumes();
  }
  function resume() { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); }
  function applyVolumes() {
    if (!ctx) return;
    const s = BV.settings;
    master.gain.value = s.master;
    sfxBus.gain.value = s.sfx;
    musicBus.gain.value = s.music * 0.55;
    ambBus.gain.value = s.sfx * 0.5;
  }
  const indoorAt = (x, y, z) => { try { return !!(BV.Map && BV.Map.isIndoor && BV.Map.isIndoor(x, y, z)); } catch (e) { return false; } };
  function setListener(x, y, z, yaw) {
    listener.x = x; listener.y = y; listener.z = z; listener.yaw = yaw;
    listener.indoor = indoorAt(x, y - 0.6, z);
    if (ctx && loops.length) for (const L of loops) {   // positional loops follow the listener
      const sp = spatialRaw(L.pos, L.range, true), tg = L.vol * sp.g * (sp.occ ? 0.45 : 1);
      L.g.gain.setTargetAtTime(tg, ctx.currentTime, 0.15); if (L.p) L.p.pan.setTargetAtTime(sp.pan, ctx.currentTime, 0.15);
    }
  }

  /* distance attenuation, stereo pan, head shadow, occlusion and room of a source relative to the listener */
  function spatialRaw(pos, range, noOcc) {
    if (!pos) return { g: 1, pan: 0, far: 0, back: 0, occ: false, d: 0 };
    const dx = pos.x - listener.x, dz = pos.z - listener.z, dy = (pos.y || 0) - listener.y;
    const d = Math.sqrt(dx * dx + dz * dz + dy * dy);
    const g = Math.max(0, 1 - d / range); // linear falloff
    // right vector of listener = (cos yaw, 0, -sin yaw)
    const rx = Math.cos(listener.yaw), rz = -Math.sin(listener.yaw);
    const pan = d > 0.5 ? BV.U.clamp((dx * rx + dz * rz) / d, -1, 1) * 0.85 : 0;
    // front / back: sounds behind the listener lose their highs (head shadow), so steps tell you where they come from
    const fx = -Math.sin(listener.yaw), fz = -Math.cos(listener.yaw), back = d > 0.5 ? BV.U.clamp(-(dx * fx + dz * fz) / d, 0, 1) : 0;
    let occ = false;
    if (!noOcc && d > 2 && g > 0 && BV.Physics && BV.Physics.los) {
      try { occ = !BV.Physics.los({ x: listener.x, y: listener.y, z: listener.z }, { x: pos.x, y: (pos.y || 0) + 1.3, z: pos.z }); } catch (e) { occ = false; }
    }
    return { g: g * g, pan, far: BV.U.clamp(d / range, 0, 1), back, occ, d };
  }
  function spatial(pos, range) {
    const sp = spatialRaw(pos, range);
    const S = space(), srcIn = pos ? indoorAt(pos.x, (pos.y || 0) + 0.5, pos.z) : listener.indoor, inRoom = srcIn || listener.indoor;
    env = { wet: Math.min(0.9, (inRoom ? S.wetIn : S.wetOut) + sp.far * 0.45 + (sp.occ ? 0.2 : 0)), room: inRoom ? 'in' : 'out', occ: sp.occ, back: sp.back };
    if (sp.occ) sp.g *= 0.6;
    return sp;
  }
  const dry = () => { env = null; };
  function out(gainNode, pan) {
    let node = gainNode;
    if (env && (env.occ || env.back > 0.5)) {   // through a wall: muffled; behind: slightly duller
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = env.occ ? 650 : 5200; f.Q.value = 0.5; node.connect(f); node = f;
    }
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.value = pan; node.connect(p); p.connect(sfxBus);
    } else node.connect(sfxBus);
    if (env && env.wet > 0.01 && revOut) { const s = ctx.createGain(); s.gain.value = env.wet; node.connect(s); s.connect(env.room === 'in' ? revIn : revOut); }
  }
  /* filtered noise burst */
  function noise(t, dur, type, f0, f1, q, vol, pan, attack, sat) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    src.playbackRate.value = 0.8 + R() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + (attack || 0.002));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    if (sat) { const w = ctx.createWaveShaper(); w.curve = satCurve; const pre = ctx.createGain(); pre.gain.value = sat; f.connect(pre); pre.connect(w); w.connect(g); }
    else f.connect(g);
    out(g, pan);
    src.start(t, R() * 1.5); src.stop(t + dur + 0.05);
  }
  /* oscillator sweep */
  function tone(t, type, f0, f1, dur, vol, pan, dest, sweep) {
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + (sweep || dur));
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    if (dest) g.connect(dest); else out(g, pan);
    o.start(t); o.stop(t + dur + 0.05);
  }
  /* short metallic resonance (a few inharmonic partials) — clanks, rings, pings */
  function metal(t, f, dur, vol, pan) {
    [[1, 1], [2.76, 0.5], [5.4, 0.25], [8.93, 0.12]].forEach(([k, a]) => tone(t, 'sine', f * k, f * k * 0.995, dur / Math.sqrt(k), vol * a, pan));
  }
  /* granular crunch: many tiny noise grains (gravel, debris, sand) */
  function grains(t, n, spread, f, vol, pan) { for (let i = 0; i < n; i++) noise(t + R() * spread, 0.012 + R() * 0.02, 'bandpass', f * (0.6 + R() * 0.9), f, 2.5, vol * (0.4 + R() * 0.6), pan); }
  const ok = () => ctx && ctx.state !== 'closed';
  const delayOf = (sp) => Math.min(0.5, (sp.d || 0) / 343);   // speed of sound

  /* ---------- weapons ---------- */
  // flashbang bang + ear ringing, smoke hiss, helmet ping
  function flashbang(pos) { if (!ok()) return; const sp = spatial(pos, 90); if (sp.g <= 0.001) return; const t = ctx.currentTime + delayOf(sp);
    noise(t, 0.12, 'highpass', 2600, 2600, 0.7, 1.2 * sp.g, sp.pan, 0.001, 3); noise(t, 0.45, 'bandpass', 900, 300, 0.8, 0.9 * sp.g, sp.pan); tone(t, 'sine', 70, 30, 0.3, 0.8 * sp.g, sp.pan);
    grains(t + 0.05, 10, 0.5, 3500, 0.06 * sp.g, sp.pan); }
  function ringing(dur, amt) { if (!ok()) return; const t = ctx.currentTime, g = ctx.createGain(), o = ctx.createOscillator(), o2 = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(3150, t); o2.type = 'sine'; o2.frequency.setValueAtTime(3162, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.13 * amt + 0.02, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.5, dur));
    o.connect(g); o2.connect(g); g.connect(sfxBus || master); o.start(t); o.stop(t + Math.max(0.5, dur) + 0.1); o2.start(t); o2.stop(t + Math.max(0.5, dur) + 0.1);
    // the rest of the world goes dull for a moment
    if (sfxBus) { const k = 0.25 + 0.6 * (1 - amt); sfxBus.gain.cancelScheduledValues(t); sfxBus.gain.setValueAtTime(BV.settings.sfx * k, t); sfxBus.gain.linearRampToValueAtTime(BV.settings.sfx, t + Math.max(0.6, dur)); } }
  function smoke(pos) { if (!ok()) return; const sp = spatial(pos, 40); if (sp.g <= 0.001) return; const t = ctx.currentTime;
    noise(t, 0.08, 'bandpass', 1200, 1200, 1, 0.3 * sp.g, sp.pan); noise(t + 0.05, 2.6, 'bandpass', 2600, 900, 0.6, 0.35 * sp.g, sp.pan, 0.25); noise(t + 0.05, 2.2, 'lowpass', 500, 200, 0.6, 0.18 * sp.g, sp.pan, 0.3); }
  function helmet(pos) { if (!ok()) return; const sp = spatial(pos, 60); if (sp.g <= 0.001) return; const t = ctx.currentTime;
    metal(t, 1750, 0.35, 0.3 * sp.g, sp.pan); noise(t, 0.04, 'highpass', 4000, 4000, 1, 0.5 * sp.g, sp.pan); }
  // gauss: rising whine while charging, then an electric crack with a deep thump
  function gaussCharge(dur) { if (!ok()) return; dry(); const t = ctx.currentTime, g = ctx.createGain(), o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(1400, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + dur * 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600; o.connect(f); f.connect(g); g.connect(sfxBus || master); o.start(t); o.stop(t + dur + 0.1); }
  function gaussShot(pos) { const sp = spatial(pos, 140); if (sp.g <= 0.001) return; const t = ctx.currentTime + delayOf(sp);
    tone(t, 'sawtooth', 2200, 220, 0.28, 0.5 * sp.g, sp.pan); noise(t, 0.18, 'bandpass', 5200, 1200, 1.2, 0.8 * sp.g, sp.pan, 0.002, 2); tone(t, 'sine', 90, 35, 0.4, 1.0 * sp.g, sp.pan);
    tone(t + 0.02, 'sine', 6200, 3100, 0.5, 0.05 * sp.g, sp.pan); }
  /* gunshot, built from layers: transient crack, saturated muzzle blast, pitched low punch, sub,
     mechanical action (own gun) and, far away, a dull thud plus the map's slap-back echo via the reverb */
  function shot(def, pos, sil) {
    if (ok() && def.id === 'gauss') { gaussShot(pos); return; }
    if (!ok() || !def.snd) return;
    const s = def.snd, mine = !pos, pv = 0.94 + R() * 0.12;   // small per-shot pitch / level variation
    if (sil) {   // suppressed: a dull, short 'thup' with a little mechanical clack, heard only nearby
      const sp = spatial(pos, 35); if (sp.g <= 0.001) return; const t = ctx.currentTime, v = s.v * sp.g;
      if (env) env.wet *= 0.5;
      noise(t, 0.09, 'lowpass', 1400 * pv, 380, 0.8, v * 0.42, sp.pan);
      noise(t, 0.02, 'bandpass', 2600, 2600, 2.5, v * 0.16, sp.pan);
      tone(t, 'sine', 90, 40, 0.08, v * 0.25, sp.pan);
      noise(t + 0.045, 0.025, 'bandpass', 3800, 3800, 4, v * 0.12, sp.pan);   // slide clack
      if (mine) metal(t + 0.05, 2400, 0.05, 0.04, 0);
      return;
    }
    const sp = spatial(pos, 120); if (sp.g <= 0.001) return;
    const t = ctx.currentTime + delayOf(sp), v = s.v * sp.g * (0.74 + R() * 0.12) * (mine ? 1.1 : 0.72);   // your own gun is the loudest thing you hear
    const lp = 1 - sp.far * 0.8; // distant shots lose high end
    const heavy = s.t < 90;
    // 1. transient: a very short, bright crack (the 'snap' of the muzzle)
    noise(t, 0.012, 'highpass', 2500 * lp + 600, 2500 * lp + 600, 0.6, v * 1.1, sp.pan, 0.0008);
    noise(t, 0.04, 'highpass', 3500 * lp + 500, 3000 * lp + 400, 0.7, v * 0.7, sp.pan);
    // 2. muzzle blast body: band-limited noise pushed into saturation (grit)
    noise(t, s.l * (mine ? 1 : 0.9), 'bandpass', s.f * lp * pv, s.f * 0.3 * lp, 0.8, v * 0.75, sp.pan, 0.001, heavy ? 3.2 : 2.4);
    noise(t + 0.004, s.l * 0.6, 'lowpass', 1600 * lp, 300, 0.7, v * 0.4, sp.pan);
    // 3. punch: fast pitch drop + sub tail
    tone(t, 'sine', s.t * 2.2 * pv, s.t * 0.55, 0.14 + s.l * 0.25, v * 0.8, sp.pan, null, 0.05);
    tone(t, 'triangle', s.t * pv, 36, 0.22 + s.l * 0.35, v * 0.45, sp.pan);
    // 4. own weapon: action / bolt carrier, brass ping is in shell()
    if (mine) {
      const cls = def.cls;
      if (cls === 'pistol') { noise(t + 0.03, 0.02, 'bandpass', 3600, 3600, 4, 0.12, 0); metal(t + 0.03, 2900, 0.06, 0.03, 0); }
      else if (cls === 'rifle' || cls === 'smg' || cls === 'lmg') { noise(t + 0.025, 0.03, 'bandpass', 2400, 1800, 3, 0.1, 0); metal(t + 0.028, 1900 + R() * 200, 0.07, 0.03, 0); }
      noise(t, 0.09, 'lowpass', 220, 60, 0.8, v * 0.25, 0);   // chest thump
    }
    // 5. distance: a dull rolling thud for far shots; supersonic crack arriving first for snipers
    if (sp.far > 0.3) noise(t + 0.03, s.l * 2.4, 'lowpass', 600, 120, 0.5, v * 0.45 * sp.far, sp.pan, 0.02);
    if (!mine && def.cls === 'sniper' && sp.d > 25) noise(t - Math.min(0.15, sp.d / 900), 0.015, 'highpass', 3000, 3000, 0.8, 0.35 * Math.max(0.3, sp.g), sp.pan);
  }
  function knife(pos) {
    if (!ok()) return; const sp = spatial(pos, 20); if (sp.g <= 0) return; const t = ctx.currentTime;
    noise(t, 0.2, 'bandpass', 700, 4800, 2.2, 0.32 * sp.g, sp.pan, 0.06);   // swish
    noise(t + 0.03, 0.12, 'highpass', 5000, 7000, 1, 0.06 * sp.g, sp.pan, 0.04);
  }
  function click(t, f, v, pan) { noise(t, 0.03, 'bandpass', f, f, 3, v, pan); tone(t, 'square', f * 0.25, f * 0.2, 0.025, v * 0.15, pan); }
  function clank(t, f, v, pan) { click(t, f, v, pan); metal(t, f * 0.55, 0.09, v * 0.12, pan); }
  function slide(t, dur, f, v, pan) { noise(t, dur, 'bandpass', f, f * 1.5, 2, v, pan, dur * 0.4); }
  function reload(def, pos) {
    if (!ok()) return; const sp = spatial(pos, 25); if (sp.g <= 0) return;
    const t = ctx.currentTime, r = def.reload || 2, v = 0.45 * sp.g;
    if (env) env.wet *= 0.5;
    if (def.cls === 'shotgun') {
      for (let i = 0; i < 4; i++) { const ti = t + 0.35 + i * (r - 0.8) / 4; slide(ti - 0.06, 0.07, 1800, v * 0.25, sp.pan); clank(ti, 1500, v, sp.pan); }
      slide(t + r - 0.32, 0.08, 1200, v * 0.4, sp.pan); clank(t + r - 0.25, 900, v * 1.2, sp.pan); slide(t + r - 0.2, 0.07, 1500, v * 0.35, sp.pan); clank(t + r - 0.12, 1300, v * 1.2, sp.pan);
      return;
    }
    clank(t + r * 0.18, 1800, v, sp.pan);                         // mag release
    slide(t + r * 0.2, 0.12, 900, v * 0.45, sp.pan);              // mag out
    noise(t + r * 0.26, 0.08, 'lowpass', 700, 200, 1, v * 0.25, sp.pan);
    slide(t + r * 0.55, 0.08, 1300, v * 0.35, sp.pan);            // new mag in
    clank(t + r * 0.62, 1200, v * 1.2, sp.pan);                   // mag seat
    click(t + r * 0.68, 2200, v * 0.6, sp.pan);
    slide(t + r * 0.8, 0.09, 1600, v * 0.4, sp.pan);              // charging handle back
    clank(t + r * 0.86, 1000, v * 1.1, sp.pan);                   // bolt home
    click(t + r * 0.9, 2600, v * 0.8, sp.pan);
  }
  function dryFire() { if (!ok()) return; dry(); const t = ctx.currentTime; click(t, 2600, 0.3, 0); metal(t, 3100, 0.04, 0.04, 0); }
  function draw() { if (!ok()) return; dry(); const t = ctx.currentTime; slide(t, 0.1, 2200, 0.08, 0); click(t + 0.05, 1400, 0.22, 0); clank(t + 0.15, 2400, 0.18, 0); }
  function zoom() { if (!ok()) return; dry(); click(ctx.currentTime, 3000, 0.15, 0); }

  /* ---------- movement & impacts ---------- */
  let stepSide = 1;
  function step(pos, loud) {
    if (!ok()) return; const sp = spatial(pos, 28); if (sp.g <= 0.002) return;
    const t = ctx.currentTime, v = (loud ? 0.32 : 0.2) * sp.g, muf = 1 - 0.55 * (sp.back || 0);   // behind: duller
    if (env) env.wet *= 0.6;
    const p = pos || listener, surf = (BV.Map && BV.Map.surfaceAt) ? BV.Map.surfaceAt(p.x, p.z, pos ? (pos.y || 0) : listener.y - 1.6) : 'hard';
    const pan = pos ? sp.pan : (stepSide = -stepSide) * 0.12, hv = 0.85 + R() * 0.3;
    noise(t, 0.07, 'lowpass', (480 + R() * 200) * muf, 160, 1.2, v * (surf === 'soft' ? 1.1 : 1), pan);        // heel thud
    if (surf === 'metal') {
      noise(t + 0.008, 0.03, 'bandpass', 2400 * muf, 2400, 1, v * 0.4, pan);
      metal(t + 0.005, (520 + R() * 160) * hv, 0.22, v * 0.22 * muf, pan);                                   // deck plate ring
    } else if (surf === 'gravel') {
      grains(t + 0.005, loud ? 9 : 6, 0.07, 3600 * muf, v * 0.28, pan);                                    // crunch
      noise(t + 0.02, 0.06, 'bandpass', 1500 * muf, 900, 1, v * 0.25, pan);
    } else if (surf === 'soft') {
      noise(t + 0.02, 0.05, 'bandpass', 900 * muf, 600, 1, v * 0.12, pan);                                  // carpet: no click
    } else if (surf === 'wood') {
      tone(t, 'sine', 210 * hv, 150, 0.09, v * 0.35, pan); noise(t + 0.006, 0.03, 'bandpass', 1400 * muf, 1100, 3, v * 0.3, pan);
    } else {
      noise(t + 0.01, 0.025, 'bandpass', (2600 + R() * 1500) * muf, 2600 * muf, 1, v * 0.35 * (1 - 0.75 * (sp.back || 0)), pan);   // heel click
      noise(t + 0.045, 0.05, 'highpass', 3000 * muf, 2000, 0.7, v * 0.08, pan);                              // sole scuff
    }
    if (loud && R() < 0.6) metal(t + 0.03 + R() * 0.03, 2600 + R() * 1400, 0.05, v * 0.03, pan);           // kit rattle while running
  }
  function land(pos) { if (!ok()) return; const sp = spatial(pos, 25); const t = ctx.currentTime; noise(t, 0.14, 'lowpass', 300, 80, 1, 0.45 * sp.g, sp.pan); tone(t, 'sine', 90, 45, 0.12, 0.2 * sp.g, sp.pan);
    const surf = (BV.Map && BV.Map.surfaceAt) ? BV.Map.surfaceAt((pos || listener).x, (pos || listener).z, pos ? (pos.y || 0) : listener.y - 1.6) : 'hard';
    if (surf === 'metal') metal(t, 380, 0.4, 0.12 * sp.g, sp.pan); else if (surf === 'gravel') grains(t, 12, 0.1, 3200, 0.1 * sp.g, sp.pan); }
  function jump(pos) { if (!ok()) return; const sp = spatial(pos, 20); noise(ctx.currentTime, 0.05, 'lowpass', 600, 200, 1, 0.12 * sp.g, sp.pan); noise(ctx.currentTime, 0.06, 'bandpass', 1800, 1200, 1, 0.05 * sp.g, sp.pan); }
  function impact(pos, kind) {
    if (!ok()) return; const sp = spatial(pos, 40); if (sp.g <= 0.002) return;
    const t = ctx.currentTime, g = sp.g;
    if (kind === 'flesh') { if (env) env.wet *= 0.4; noise(t, 0.09, 'lowpass', 500, 140, 2, 0.4 * g, sp.pan); noise(t, 0.05, 'bandpass', 1100, 700, 1.5, 0.06 * g, sp.pan); tone(t, 'sine', 120, 60, 0.07, 0.06 * g, sp.pan); }
    else if (kind === 'metal') {
      const f = 1500 + R() * 1400; metal(t, f, 0.22, 0.09 * g, sp.pan); noise(t, 0.04, 'highpass', 4000, 4000, 1, 0.16 * g, sp.pan);
      if (R() < 0.22) tone(t + 0.01, 'sine', 3600 + R() * 1400, 1100 + R() * 400, 0.32, 0.05 * g, sp.pan);   // ricochet whine
    } else if (kind === 'wood') { tone(t, 'sine', 260 + R() * 80, 140, 0.1, 0.2 * g, sp.pan); noise(t, 0.05, 'bandpass', 1300, 800, 2, 0.22 * g, sp.pan); grains(t + 0.01, 3, 0.05, 2600, 0.05 * g, sp.pan); }
    else if (kind === 'dirt') { noise(t, 0.08, 'lowpass', 900, 200, 1, 0.24 * g, sp.pan); grains(t + 0.01, 6, 0.12, 3000, 0.06 * g, sp.pan); }
    else if (kind === 'glass') { for (let i = 0; i < 5; i++) tone(t + R() * 0.08, 'sine', 3500 + R() * 4000, 3000, 0.12, 0.04 * g, sp.pan); noise(t, 0.06, 'highpass', 5000, 5000, 1, 0.2 * g, sp.pan); }
    else {   // concrete / brick / plaster: sharp crack and chips falling
      noise(t, 0.05, 'bandpass', 1800 + R() * 1500, 900, 1.5, 0.24 * g, sp.pan); noise(t, 0.015, 'highpass', 4500, 4500, 0.8, 0.12 * g, sp.pan);
      grains(t + 0.02, 4, 0.15, 4200, 0.045 * g, sp.pan);
      if (R() < 0.12) tone(t + 0.01, 'sine', 3000 + R() * 1500, 900, 0.28, 0.04 * g, sp.pan);
    }
  }
  /* a bullet passing close to the listener: supersonic snap + whizz sweeping past (side from the shot line) */
  function whizz(pos, dist) {
    if (!ok()) return; dry(); const sp = spatialRaw(pos, 30, true), t = ctx.currentTime, k = BV.U.clamp(1 - dist / 2.6, 0.15, 1);
    noise(t, 0.01, 'highpass', 3200, 3200, 0.7, 0.28 * k, sp.pan, 0.0006);
    noise(t, 0.16, 'bandpass', 4200 + R() * 1500, 900, 3, 0.2 * k, sp.pan, 0.03);
    tone(t, 'sine', 1700 + R() * 500, 600, 0.14, 0.035 * k, sp.pan);
  }
  // headshot kill: a sharp metallic 'tink' over a low thump
  function headshot() {
    if (!ctx) return; dry(); const t = ctx.currentTime, g = ctx.createGain(); g.connect(sfxBus || master || ctx.destination);
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(2400, t); o.frequency.exponentialRampToValueAtTime(1500, t + 0.12);
    const g1 = ctx.createGain(); g1.gain.setValueAtTime(0.0001, t); g1.gain.exponentialRampToValueAtTime(0.35, t + 0.005); g1.gain.exponentialRampToValueAtTime(0.0001, t + 0.28); o.connect(g1); g1.connect(g); o.start(t); o.stop(t + 0.3);
    const b = ctx.createOscillator(); b.type = 'sine'; b.frequency.setValueAtTime(140, t); b.frequency.exponentialRampToValueAtTime(60, t + 0.15);
    const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.4, t); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.18); b.connect(g2); g2.connect(g); b.start(t); b.stop(t + 0.2);
  }
  function hitmarker(head) {
    if (!ok()) return; dry(); const t = ctx.currentTime;
    tone(t, 'square', head ? 1900 : 1300, head ? 1700 : 1150, 0.05, 0.08, 0);
    if (head) tone(t + 0.045, 'square', 2500, 2300, 0.06, 0.07, 0);
  }
  function hurt() { if (!ok()) return; dry(); const t = ctx.currentTime; noise(t, 0.16, 'lowpass', 400, 90, 1.5, 0.5, 0); tone(t, 'sine', 160, 70, 0.18, 0.3, 0); noise(t + 0.02, 0.18, 'bandpass', 700, 400, 2, 0.08, 0, 0.03); }
  function death(pos) { if (!ok()) return; const sp = spatial(pos, 30); const t = ctx.currentTime; noise(t, 0.3, 'lowpass', 350, 60, 1, 0.45 * sp.g, sp.pan); tone(t, 'sine', 110, 45, 0.35, 0.3 * sp.g, sp.pan);
    noise(t + 0.35 + R() * 0.15, 0.12, 'lowpass', 500, 120, 1, 0.3 * sp.g, sp.pan); metal(t + 0.4 + R() * 0.2, 900 + R() * 400, 0.25, 0.05 * sp.g, sp.pan); }   // body and gun hit the floor
  function shell(pos, heavy) {
    if (!ok()) return; const sp = spatial(pos, 14); if (sp.g <= 0.01) return; const t = ctx.currentTime + R() * 0.02;
    if (env) env.wet *= 0.5;
    if (heavy) { noise(t, 0.05, 'bandpass', 900, 600, 2, 0.12 * sp.g, sp.pan); tone(t, 'sine', 420 + R() * 80, 380, 0.06, 0.04 * sp.g, sp.pan); return; }
    const f = 5200 + R() * 2600;
    tone(t, 'triangle', f, f * 0.96, 0.09, 0.05 * sp.g, sp.pan); tone(t + 0.004, 'sine', f * 1.51, f * 1.5, 0.06, 0.025 * sp.g, sp.pan);
  }
  function bounce(pos) { if (!ok()) return; const sp = spatial(pos, 25); const t = ctx.currentTime; metal(t, 700 + R() * 300, 0.12, 0.08 * sp.g, sp.pan); noise(t, 0.03, 'bandpass', 1500, 1200, 2, 0.08 * sp.g, sp.pan); }
  function explosion(pos) {
    if (!ok()) return; const sp = spatial(pos, 160); const t = ctx.currentTime + delayOf(sp), g = Math.max(0.12, sp.g) * 0.75;
    if (env) env.wet = Math.min(1, env.wet + 0.25);
    noise(t, 0.02, 'highpass', 1500, 1500, 0.6, 1.0 * g, sp.pan, 0.0008);                     // shock front
    noise(t, 1.9, 'lowpass', 2600, 60, 0.7, 1.3 * g, sp.pan, 0.005, 3);                        // blast, saturated
    noise(t, 0.25, 'highpass', 2000, 800, 0.6, 0.7 * g, sp.pan);
    tone(t, 'sine', 90, 24, 1.3, 1.1 * g, sp.pan); tone(t, 'sine', 48, 22, 2.0, 0.6 * g, sp.pan);
    noise(t + 0.35, 2.8, 'lowpass', 500, 50, 0.6, 0.5 * g, sp.pan, 0.2);                      // rumble
    grains(t + 0.4, 22, 1.6, 2600, 0.05 * g, sp.pan);                                          // debris raining down
  }

  /* ---------- objective & UI ---------- */
  function beep(pos, hi) { if (!ok()) return; const sp = spatial(pos, 60); if (env) env.wet *= 0.5; tone(ctx.currentTime, 'square', hi ? 2100 : 1650, hi ? 2100 : 1650, 0.08, 0.16 * Math.max(0.25, sp.g), sp.pan); }
  function keypad() { if (!ok()) return; dry(); tone(ctx.currentTime, 'square', 1200 + R() * 900, 1200, 0.06, 0.08, 0); click(ctx.currentTime, 3000, 0.05, 0); }
  function chargeArmed() { if (!ok()) return; dry(); const t = ctx.currentTime; [0, 0.12, 0.24].forEach((d, i) => tone(t + d, 'square', 1500 + i * 300, 1500 + i * 300, 0.09, 0.14, 0)); }
  function defused() { if (!ok()) return; dry(); const t = ctx.currentTime; tone(t, 'square', 1800, 900, 0.4, 0.15, 0); click(t + 0.05, 1500, 0.3, 0); }
  function ui(kind) {
    if (!ok()) return; dry(); const t = ctx.currentTime;
    if (kind === 'hover') tone(t, 'square', 880, 880, 0.03, 0.035, 0);
    else if (kind === 'back') tone(t, 'square', 520, 330, 0.08, 0.06, 0);
    else if (kind === 'buy') { tone(t, 'square', 700, 700, 0.05, 0.06, 0); tone(t + 0.06, 'square', 1050, 1050, 0.07, 0.06, 0); }
    else if (kind === 'deny') tone(t, 'sawtooth', 180, 140, 0.18, 0.08, 0);
    else { tone(t, 'square', 660, 990, 0.06, 0.06, 0); }
  }
  function roundStinger(win) {
    if (!ok()) return; dry(); const t = ctx.currentTime;
    const notes = win ? [220, 277, 330, 440] : [220, 208, 175, 147];
    notes.forEach((f, i) => { tone(t + i * 0.16, 'sawtooth', f, f, 0.5, 0.07, 0, musicBus); tone(t + i * 0.16, 'square', f / 2, f / 2, 0.5, 0.05, 0, musicBus); });
  }

  /* ---------- ambience: a bed per map + distant one-shot events + positional loops ---------- */
  function bed(type, f, q, vol, lfoF, lfoAmt, gainLfo) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true; src.playbackRate.value = 0.7 + R() * 0.3;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ctx.createGain(); g.gain.value = vol; src.connect(fl); fl.connect(g); g.connect(ambBus);
    const nodes = [src];
    if (lfoF) { const l = ctx.createOscillator(); l.frequency.value = lfoF; const lg = ctx.createGain(); lg.gain.value = lfoAmt; l.connect(lg); lg.connect(gainLfo ? g.gain : fl.frequency); l.start(); nodes.push(l); }
    src.start(); return nodes;
  }
  function hum(f, vol, lp, type) {
    const o = ctx.createOscillator(); o.type = type || 'sawtooth'; o.frequency.value = f;
    const hf = ctx.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = lp;
    const hg = ctx.createGain(); hg.gain.value = vol; o.connect(hf); hf.connect(hg); hg.connect(ambBus); o.start(); return [o];
  }
  // distant events, scheduled at random intervals; they go through the reverb so they sound far away
  function distant(kind) {
    if (!ok() || !ambNodes) return; const t = ctx.currentTime, pan = R() * 1.6 - 0.8;
    env = { wet: 0.85, room: 'out', occ: false, back: 0 };
    const A = (fn) => { const keep = sfxBus; sfxBus = ambBus; try { fn(); } finally { sfxBus = keep; } };   // route into the ambience level
    A(() => {
      if (kind === 'foghorn') { tone(t, 'sawtooth', 92, 90, 3.2, 0.05, pan); tone(t, 'sawtooth', 138, 136, 3.2, 0.025, pan); }
      else if (kind === 'horn') { tone(t, 'sawtooth', 311, 305, 1.4, 0.022, pan); tone(t, 'sawtooth', 370, 362, 1.4, 0.018, pan); tone(t + 1.7, 'sawtooth', 311, 300, 0.7, 0.02, pan); }
      else if (kind === 'clank') { metal(t, 180 + R() * 120, 1.2, 0.05, pan); metal(t + 0.3 + R() * 0.3, 240 + R() * 100, 0.9, 0.03, pan); }
      else if (kind === 'siren') { const o = ctx.createOscillator(); o.type = 'triangle'; const g = ctx.createGain(); o.frequency.setValueAtTime(700, t);
        for (let i = 0; i < 6; i++) { o.frequency.linearRampToValueAtTime(1150, t + i * 1.1 + 0.55); o.frequency.linearRampToValueAtTime(700, t + i * 1.1 + 1.1); }
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.012, t + 1.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 6.6);
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400; o.connect(f); f.connect(g); out(g, pan); o.start(t); o.stop(t + 6.8); }
      else if (kind === 'dog') { for (let i = 0; i < 2 + (R() * 3 | 0); i++) { const ti = t + i * (0.35 + R() * 0.2); tone(ti, 'sawtooth', 520, 330, 0.13, 0.02, pan); noise(ti, 0.1, 'bandpass', 900, 600, 2, 0.02, pan); } }
      else if (kind === 'bell') { metal(t, 620, 2.4, 0.03, pan); }
      else if (kind === 'bird') { for (let i = 0; i < 3; i++) tone(t + i * 0.14, 'sine', 2800 + R() * 900, 2100, 0.1, 0.012, pan); }
      else if (kind === 'phone') { for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) { const ti = t + i * 2.4 + k * 0.45; tone(ti, 'square', 860, 860, 0.38, 0.006, pan); tone(ti, 'square', 1020, 1020, 0.38, 0.005, pan); } }
      else if (kind === 'gust') { noise(t, 3.5, 'bandpass', 600, 1400, 0.8, 0.12, pan, 1.4); }
    });
    env = null;
  }
  const AMB = {
    sector17:   { wind: [380, 0.1], hum: [50, 0.018], extra: () => bed('lowpass', 140, 0.7, 0.05, 0.03, 0.02, true), events: ['siren', 'dog', 'clank', 'horn'], every: [22, 50] },
    harbor9:    { wind: [320, 0.08], hum: [50, 0.01], extra: () => [...bed('lowpass', 420, 0.6, 0.06, 0.23, 0.04, true), ...bed('bandpass', 900, 0.5, 0.02, 0.11, 0.015, true)], events: ['foghorn', 'bell', 'clank', 'foghorn'], every: [18, 40] },
    railyard12: { wind: [360, 0.1], hum: [60, 0.012], extra: () => bed('lowpass', 110, 0.7, 0.05), events: ['horn', 'clank', 'clank', 'dog'], every: [15, 35] },
    dustline:   { wind: [520, 0.13], hum: null, extra: () => [...bed('bandpass', 5200, 6, 0.012, 9, 0.008, true), ...bed('bandpass', 1100, 0.4, 0.03, 0.05, 300)], events: ['gust', 'bird', 'dog', 'gust'], every: [10, 26] },
    meridian:   { wind: [300, 0.05], hum: [60, 0.03], extra: () => [...hum(120, 0.006, 900, 'square'), ...bed('lowpass', 260, 0.5, 0.07)], events: ['phone', 'siren', 'phone'], every: [20, 45] }
  };
  function startAmbience() {
    if (!ok() || ambNodes) return;
    const A = AMB[MID()] || AMB.sector17;
    ambNodes = [...bed('lowpass', A.wind[0], 0.8, A.wind[1], 0.07, 160)];
    if (A.hum) ambNodes.push(...hum(A.hum[0], A.hum[1], 120));
    try { ambNodes.push(...A.extra()); } catch (e) { }
    const sched = () => { ambTimer = setTimeout(() => { if (!ambNodes) return; distant(A.events[R() * A.events.length | 0]); sched(); }, (A.every[0] + R() * (A.every[1] - A.every[0])) * 1000); };
    sched();
    // positional loops: diesel generators
    const em = (BV.Map && BV.Map.data && BV.Map.data.emitters) || [];
    for (const e of em) {
      if (e.kind !== 'generator') continue;
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 29 + R() * 3;
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 58.5 + R() * 2;
      const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
      const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1300; nf.Q.value = 1.2; const ng = ctx.createGain(); ng.gain.value = 0.25;
      const g = ctx.createGain(); g.gain.value = 0;
      const m = ctx.createGain(); m.gain.value = 0.5; const l = ctx.createOscillator(); l.frequency.value = 7.5; const lg = ctx.createGain(); lg.gain.value = 0.18; l.connect(lg); lg.connect(m.gain);   // engine chug
      o.connect(f); o2.connect(f); n.connect(nf); nf.connect(ng); ng.connect(f); f.connect(m); m.connect(g);
      let p = null; if (ctx.createStereoPanner) { p = ctx.createStereoPanner(); g.connect(p); p.connect(ambBus); } else g.connect(ambBus);
      o.start(); o2.start(); n.start(); l.start();
      ambNodes.push(o, o2, n, l); loops.push({ pos: { x: e.x, y: 0.8, z: e.z }, range: 20, vol: 0.045, g, p });
    }
  }
  function stopAmbience() {
    if (ambTimer) { clearTimeout(ambTimer); ambTimer = null; }
    if (ambNodes) { ambNodes.forEach(n => { try { n.stop(); } catch (e) { } }); ambNodes = null; }
    loops = [];
  }

  /* ---------- menu theme: a slow industrial loop ----------
     A minor-key bass ostinato, filtered pad and ticking hats,
     scheduled with a look-ahead timer. */
  function startMusic() {
    if (!ok() || musicTimer) return;
    dry();
    const bpm = 88, step16 = 60 / bpm / 4;
    const bass = [45, 0, 45, 0, 48, 0, 45, 0, 43, 0, 43, 0, 40, 0, 43, 0]; // MIDI notes, 0 = rest
    const chords = [[57, 60, 64], [55, 59, 62], [53, 57, 60], [52, 55, 59]];
    let stepN = 0, next = ctx.currentTime + 0.1;
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    musicTimer = setInterval(() => {
      if (!ok()) return;
      while (next < ctx.currentTime + 0.25) {
        const i = stepN % 16, bar = Math.floor(stepN / 16) % 4;
        const n = bass[i];
        if (n) {
          const f = mtof(n - 12);
          tone(next, 'sawtooth', f, f, step16 * 1.8, 0.11, 0, musicBus);
          tone(next, 'square', f / 2, f / 2, step16 * 1.8, 0.06, 0, musicBus);
        }
        if (i === 0) chords[bar].forEach(m => { const f = mtof(m); tone(next, 'triangle', f, f, step16 * 15, 0.028, 0, musicBus); });
        if (i % 2 === 1) { // hats
          const s = ctx.createBufferSource(); s.buffer = noiseBuf;
          const hf = ctx.createBiquadFilter(); hf.type = 'highpass'; hf.frequency.value = 7000;
          const hg = ctx.createGain(); hg.gain.setValueAtTime(i % 4 === 3 ? 0.05 : 0.025, next); hg.gain.exponentialRampToValueAtTime(0.0001, next + 0.05);
          s.connect(hf); hf.connect(hg); hg.connect(musicBus); s.start(next, R()); s.stop(next + 0.06);
        }
        if (i === 0 || i === 10) tone(next, 'sine', 70, 35, 0.25, 0.18, 0, musicBus); // kick
        if (i === 4 || i === 12) { // metallic snare
          const s = ctx.createBufferSource(); s.buffer = noiseBuf;
          const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 1800; bf.Q.value = 0.8;
          const sg = ctx.createGain(); sg.gain.setValueAtTime(0.07, next); sg.gain.exponentialRampToValueAtTime(0.0001, next + 0.18);
          s.connect(bf); bf.connect(sg); sg.connect(musicBus); s.start(next, R()); s.stop(next + 0.2);
        }
        next += step16; stepN++;
      }
    }, 40);
  }
  function stopMusic() { if (musicTimer) { clearInterval(musicTimer); musicTimer = null; } }

  // every public call starts dry; positional ones set their own room via spatial()
  const api = { gaussCharge, flashbang, ringing, smoke, helmet, headshot, whizz,
    shot, knife, reload, dryFire, draw, zoom, step, land, jump,
    impact, hitmarker, hurt, death, bounce, shell, explosion, beep, keypad, chargeArmed, defused, ui, roundStinger };
  for (const k in api) { const f = api[k]; api[k] = function () { env = null; try { return f.apply(null, arguments); } finally { env = null; } }; }
  Object.assign(api, { init, resume, applyVolumes, setListener, startAmbience, stopAmbience, startMusic, stopMusic, _setup: setup });   // _setup: tests (OfflineAudioContext)
  Object.defineProperty(api, 'ready', { get: () => !!ctx });
  return api;
})();
