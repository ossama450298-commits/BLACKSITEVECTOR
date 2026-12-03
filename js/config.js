/* =====================================================================
   BLACKSITE: VECTOR — config.js
   Static game data: teams, arsenal, difficulty profiles, economy and
   persistent user settings. Everything here is original data.
   ===================================================================== */
'use strict';
window.BV = window.BV || {};

BV.VERSION = '6.22.1';

/* Colour management: Three.js r128 treats hex colours as linear. The game is
   authored in sRGB and renders with sRGB output + ACES tone mapping, so every
   hex colour is converted to linear once, at creation. */
(function () {
  const setHex = THREE.Color.prototype.setHex;
  THREE.Color.prototype.setHex = function (h) { setHex.call(this, h); return this.convertSRGBToLinear(); };
})();

/* ---------- Teams -------------------------------------------------- */
BV.TEAMS = {
  VANGUARD: {
    id: 'VANGUARD', name: 'VANGUARD', css: '#78acd4', color: 0x78acd4,
    motto: 'Hold the line',
    uniform: 0x2e4677, uniformDark: 0x1f3157, vest: 0x26324a,          // police blue
    accent: 0xe0b43c, skin: 0xc79d7d, helmet: 0x3e4b52
  },
  RAVEN: {
    id: 'RAVEN', name: 'RAVEN', css: '#dd5a3f', color: 0xdd5a3f,
    motto: 'No flag, no trace',
    uniform: 0x37332e, uniformDark: 0x24221f, vest: 0x2c2d2b,
    accent: 0x7e2f22, skin: 0x9d7b60, helmet: 0x1e1e1e
  }
};
BV.otherTeam = (t) => (t === 'VANGUARD' ? 'RAVEN' : 'VANGUARD');

/* ---------- Arsenal ----------------------------------------------------
   damage: per bullet; head: headshot multiplier; armorPen: share of the
   damage that goes through armour; rate: seconds between shots;
   spread values are cone radii in radians; kick: vertical recoil per shot;
   drop: damage multiplier per 10 m; snd: procedural sound recipe.     */
BV.WEAPONS = {
  bladex:   { id: 'bladex', name: 'Blade-X', slot: 3, cls: 'melee', damage: 50, rate: 0.5, range: 2.1,
              price: 0, speed: 1.08, model: 'knife', reward: 1500 },
  // v6.10: tactical tanto — hits harder and reaches further than the Blade-X, but swings slower
  corvid:   { id: 'corvid', name: 'Corvid-T', slot: 3, cls: 'melee', damage: 65, rate: 0.62, range: 2.3,
              price: 400, speed: 1.1, model: 'tanto', reward: 1500 },
  // kukri machete (Delta81, CC BY): heavy chopper — the hardest hit and the longest reach, the slowest swing
  kukri:    { id: 'kukri', name: 'Kukri', slot: 3, cls: 'melee', damage: 80, rate: 0.85, range: 2.5,
              price: 600, speed: 1.0, model: 'kukri', reward: 1500 },

  viper9:   { id: 'viper9', name: 'Viper-9', slot: 2, cls: 'pistol', auto: false, damage: 26, head: 3.8, armorPen: 0.55,
              rate: 0.15, mag: 15, reserve: 60, reload: 2.1, spread: 0.006, moveSpread: 0.028, airSpread: 0.12,
              shotSpread: 0.012, kick: 0.010, drop: 0.93, price: 200, speed: 1.0, model: 'pistol',
              snd: { f: 2400, l: 0.16, t: 150, v: 0.8 }, reward: 300 },
  talon44:  { id: 'talon44', name: 'Talon .44', slot: 2, cls: 'pistol', auto: false, damage: 78, head: 3.2, armorPen: 0.85,
              rate: 0.42, mag: 6, reserve: 24, reload: 3.4, spread: 0.006, moveSpread: 0.05, airSpread: 0.15,
              shotSpread: 0.045, kick: 0.055, drop: 0.95, price: 850, speed: 0.97, model: 'revolver',
              snd: { f: 880, l: 0.45, t: 82, v: 1.6 }, reward: 300 },   // .44 Magnum revolver (DJMaesen)
  warden45: { id: 'warden45', name: 'Warden .45 SD', slot: 2, cls: 'pistol', auto: false, damage: 40, head: 3.2, armorPen: 0.65,
              rate: 0.28, mag: 7, reserve: 28, reload: 2.2, spread: 0.008, moveSpread: 0.04, airSpread: 0.15,
              shotSpread: 0.028, kick: 0.026, drop: 0.9, price: 700, speed: 0.98, model: 'colt', silencer: true,
              snd: { f: 1400, l: 0.22, t: 105, v: 1.0 }, reward: 300 },
  falcon45: { id: 'falcon45', name: 'Falcon .45', slot: 2, cls: 'pistol', auto: false, damage: 44, head: 3.2, armorPen: 0.7,
              rate: 0.30, mag: 8, reserve: 32, reload: 2.3, spread: 0.009, moveSpread: 0.04, airSpread: 0.15,
              shotSpread: 0.03, kick: 0.028, drop: 0.9, price: 650, speed: 0.98, model: 'pistolHeavy',
              snd: { f: 1500, l: 0.24, t: 110, v: 1.0 }, reward: 300 },

  mp5:      { id: 'mp5', name: 'Twin MAC-10', slot: 1, cls: 'smg', auto: true, damage: 21, head: 3.5, armorPen: 0.55,
              rate: 0.05, mag: 60, reserve: 120, reload: 3.0, spread: 0.0035, moveSpread: 0.03, airSpread: 0.16,
              shotSpread: 0.0035, kick: 0.006, drop: 0.95, price: 1600, speed: 0.96, model: 'mac10',
              snd: { f: 1250, l: 0.16, t: 120, v: 0.95 }, reward: 600 },
  specter9: { id: 'specter9', name: 'Specter-9', slot: 1, cls: 'smg', auto: true, damage: 23, head: 3.5, armorPen: 0.6,
              rate: 0.078, mag: 32, reserve: 128, reload: 2.4, spread: 0.012, moveSpread: 0.02, airSpread: 0.12,
              shotSpread: 0.0045, kick: 0.0065, drop: 0.9, price: 1300, speed: 0.98, model: 'smg',
              snd: { f: 2800, l: 0.12, t: 170, v: 0.7 }, reward: 600 },
  vectormp: { id: 'vectormp', name: 'Vector-MP', slot: 1, cls: 'smg', auto: true, damage: 20, head: 3.5, armorPen: 0.6,
              rate: 0.062, mag: 30, reserve: 120, reload: 2.2, spread: 0.014, moveSpread: 0.018, airSpread: 0.12,
              shotSpread: 0.005, kick: 0.0055, drop: 0.88, price: 1550, speed: 1.0, model: 'smgCompact',
              snd: { f: 3200, l: 0.10, t: 190, v: 0.65 }, reward: 600 },

  breaker8: { id: 'breaker8', name: 'R870', slot: 1, cls: 'shotgun', auto: false, damage: 17, pellets: 9, head: 2.0,
              armorPen: 0.55, rate: 1.05, mag: 6, reserve: 24, reload: 3.4, spread: 0.04, moveSpread: 0.02, airSpread: 0.08,
              shotSpread: 0, kick: 0.06, drop: 0.7, price: 2400, speed: 0.9, model: 'r870',
              snd: { f: 760, l: 0.4, t: 70, v: 1.3 }, reward: 900 },   // heavier pump shotgun: tighter pattern, longer reach
  hammer12: { id: 'hammer12', name: 'Hammer-12', slot: 1, cls: 'shotgun', auto: false, damage: 15, pellets: 9, head: 2.0,
              armorPen: 0.5, rate: 0.9, mag: 7, reserve: 28, reload: 3.2, spread: 0.055, moveSpread: 0.02, airSpread: 0.08,
              shotSpread: 0, kick: 0.05, drop: 0.6, price: 1900, speed: 0.92, model: 'shotgun',
              snd: { f: 900, l: 0.35, t: 80, v: 1.2 }, reward: 900 },

  arx17:    { id: 'arx17', name: 'ARX-17', team: 'RAVEN', slot: 1, cls: 'rifle', auto: true, damage: 35, head: 4.0, armorPen: 0.78,
              rate: 0.10, mag: 30, reserve: 90, reload: 2.5, spread: 0.0035, moveSpread: 0.05, airSpread: 0.2,
              shotSpread: 0.0065, kick: 0.0115, drop: 0.97, price: 2700, speed: 0.9, model: 'rifle',
              snd: { f: 1700, l: 0.22, t: 120, v: 1.0 }, reward: 300 },
  bastion60: { id: 'bastion60', name: 'Bastion-60', slot: 1, cls: 'rifle', lmg: true, auto: true, damage: 32, head: 3.6, armorPen: 0.8,
              rate: 0.075, mag: 100, reserve: 200, reload: 4.6, spread: 0.0055, moveSpread: 0.07, airSpread: 0.25,
              shotSpread: 0.0075, kick: 0.0125, drop: 0.97, price: 5200, speed: 0.8, model: 'lmg',
              snd: { f: 1450, l: 0.25, t: 110, v: 1.05 }, reward: 300 },
  charge:    { id: 'charge', name: 'Demo Charge', slot: 5, cls: 'charge', auto: false, damage: 0, head: 0, armorPen: 0,
              rate: 1, mag: 1, reserve: 0, reload: 1, spread: 0, moveSpread: 0, airSpread: 0, shotSpread: 0, kick: 0, drop: 1,
              price: 0, speed: 1, model: 'charge', snd: { f: 800, l: 0.05, t: 40, v: 0.2 }, reward: 0 },
  shade4:   { id: 'shade4', name: 'M16A2 SD', team: 'VANGUARD', slot: 1, cls: 'rifle', auto: true, damage: 30, head: 4.0, armorPen: 0.7,
              rate: 0.095, mag: 25, reserve: 75, reload: 2.4, spread: 0.0026, moveSpread: 0.04, airSpread: 0.18,
              shotSpread: 0.0048, kick: 0.0088, drop: 0.97, price: 3100, speed: 0.92, model: 'm16sd', silencer: true,
              snd: { f: 1900, l: 0.18, t: 120, v: 0.9 }, reward: 300 },
  halberd4: { id: 'halberd4', name: 'Halberd-4', slot: 1, cls: 'rifle', auto: true, damage: 31, head: 4.0, armorPen: 0.72,
              rate: 0.09, mag: 30, reserve: 90, reload: 2.3, spread: 0.0028, moveSpread: 0.042, airSpread: 0.18,
              shotSpread: 0.005, kick: 0.0095, drop: 0.97, price: 3000, speed: 0.92, model: 'rifleCarbine',
              snd: { f: 2000, l: 0.20, t: 130, v: 0.95 }, reward: 300 },
  kestrel5: { id: 'kestrel5', name: 'Kestrel-5', slot: 1, cls: 'dmr', auto: false, damage: 52, head: 3.6, armorPen: 0.82,
              rate: 0.22, mag: 20, reserve: 60, reload: 2.8, spread: 0.0018, scopedSpread: 0.0009, moveSpread: 0.06,
              airSpread: 0.2, shotSpread: 0.012, kick: 0.02, drop: 0.985, price: 3400, speed: 0.88, model: 'dmr', zoom: 2,
              snd: { f: 1400, l: 0.30, t: 100, v: 1.1 }, reward: 300 },

  ak484:    { id: 'ak484', name: 'AKM', team: 'RAVEN', slot: 1, cls: 'rifle', auto: true, damage: 38, head: 4.0, armorPen: 0.82,
              rate: 0.09, mag: 30, reserve: 90, reload: 2.5, spread: 0.0022, moveSpread: 0.045, airSpread: 0.2,
              shotSpread: 0.005, kick: 0.0085, drop: 0.97, price: 4500, speed: 0.9, model: 'akm',
              snd: { f: 1500, l: 0.2, t: 110, v: 1.1 }, reward: 300 },   // special, Raven only: orange energy tracers
  gauss:    { id: 'gauss', name: 'Gauss M13', slot: 1, cls: 'rifle', auto: false, damage: 140, head: 3, armorPen: 1.0,
              rate: 1.1, mag: 5, reserve: 15, reload: 3.2, spread: 0.004, moveSpread: 0.06, airSpread: 0.2,
              shotSpread: 0.02, kick: 0.07, drop: 1.0, price: 7000, speed: 0.85, model: 'gauss',
              pierce: 3, beam: 0x55c8ff, snd: { f: 300, l: 0.6, t: 60, v: 1.5 }, reward: 100 },   // special: charged beam, pierces
  titan50:  { id: 'titan50', name: 'L96A1', slot: 1, cls: 'sniper', auto: false, damage: 300, head: 1.0, armorPen: 1.0,
              rate: 2.0, mag: 5, reserve: 15, reload: 4.0, spread: 0.003, scopedSpread: 0.0004, moveSpread: 0.03, keepScope: true,
              airSpread: 0.12, shotSpread: 0, kick: 0.09, drop: 1.0, price: 6500, speed: 0.72, model: 'l96', zoom: 6,
              snd: { f: 640, l: 0.75, t: 50, v: 1.9 }, reward: 100 },   // .50 cal: one shot kills at any range, anywhere
  lynx7:    { id: 'lynx7', name: 'Lynx-7', slot: 1, cls: 'sniper', auto: false, damage: 118, head: 2.5, armorPen: 0.97,
              rate: 1.45, mag: 5, reserve: 20, reload: 3.6, spread: 0.07, scopedSpread: 0.0008, moveSpread: 0.12,
              airSpread: 0.3, shotSpread: 0, kick: 0.06, drop: 0.99, price: 4750, speed: 0.8, model: 'sniper', zoom: 4,
              snd: { f: 1100, l: 0.50, t: 70, v: 1.4 }, reward: 150 },

  shard:    { id: 'shard', name: 'Shard-G', slot: 4, cls: 'grenade', damage: 98, radius: 6.5, rate: 1.0, max: 1,
              price: 300, speed: 1.0, model: 'grenade', reward: 300 },
  flash:    { id: 'flash', name: 'Glare-F', slot: 4, cls: 'grenade', kind: 'flash', damage: 0, radius: 24, rate: 1.0, max: 2, fuse: 1.45,
              price: 200, speed: 1.0, model: 'flashbang', reward: 0 },
  smoke:    { id: 'smoke', name: 'Veil-S', slot: 4, cls: 'grenade', kind: 'smoke', damage: 0, radius: 4.3, rate: 1.0, max: 1, fuse: 1.8,
              price: 300, speed: 1.0, model: 'smokegren', reward: 0 }
};

/* Buy menu layout (category -> items). 'armor' is special. */
BV.SHOP = [
  { name: 'Pistols',   items: ['viper9', 'falcon45', 'warden45', 'talon44'] },
  { name: 'SMGs',      items: ['specter9', 'mp5'] },
  { name: 'Shotgun',   items: ['hammer12', 'breaker8'] },
  { name: 'Rifles',    items: ['arx17', 'ak484', 'halberd4', 'shade4', 'kestrel5', 'bastion60'] },
  { name: 'Precision', items: ['lynx7', 'titan50'] },
  { name: 'Gear',      items: ['armor', 'helmet', 'kit', 'shield', 'shard', 'flash', 'smoke'] },
  { name: 'Melee',     items: ['corvid', 'kukri'] }
];
BV.ARMOR_PRICE = 650;

/* ---------- Bot difficulty profiles -------------------------------- */
BV.DIFFICULTY = {
  // VERY_EASY: slow to react, wild aim, never aims for the head, barely moves and hits softer
  VERY_EASY: { reaction: 1.6, aimError: 0.17, turn: 1.6, head: 0.0, view: 30, fov: 1.2, burst: [1, 2], strafe: 0.05, hearing: 0.3, dmg: 0.6 },
  EASY:   { reaction: 0.80, aimError: 0.075, turn: 3.2, head: 0.08, view: 42, fov: 1.6, burst: [2, 4], strafe: 0.3,  hearing: 0.6 },
  NORMAL: { reaction: 0.45, aimError: 0.040, turn: 6.0, head: 0.22, view: 60, fov: 2.0, burst: [3, 6], strafe: 0.6,  hearing: 1.0 },
  HARD:   { reaction: 0.24, aimError: 0.018, turn: 11,  head: 0.42, view: 85, fov: 2.3, burst: [4, 9], strafe: 0.85, hearing: 1.3 }
};

/* ---------- Rules & economy ---------------------------------------- */
BV.RULES = {
  winRounds: 16, maxRounds: 30,   // a match: first to 16, 30 rounds at most (15-15 is a draw); no side switch
  freezeTime: 5, roundTime: 115, buyTime: 20, chargeTime: 40, plantTime: 3.2, defuseTime: 6.5,
  endTime: 5.5, startMoney: 800, maxMoney: 16000, winReward: 3250, lossBase: 1400, lossStep: 500,
  plantBonus: 800
};

/* ---------- Settings (persisted) ----------------------------------- */
BV.DEFAULT_SETTINGS = {
  lang: '',   // '' = from the browser (i18n.js), 'en' or 'es'
  style: 'modern',        // modern (PBR, default since v3.0) | classic (GoldSrc-era)
  quality: 'medium',      // low | medium | high | ultra
  fov: 74,
  retroFilter: false,     // nearest-neighbour texture sampling
  showFps: false,
  effects: true,
  ssao: true,             // v7: screen-space ambient occlusion (High / Ultra)
  sunShafts: true,        // v7: volumetric sun shafts and glare
  viewBob: true,
  master: 0, sfx: 0, music: 0,   // v6.22.1: muted by default (raise them in Settings > Audio)
  sensitivity: 1.0,
  invertY: false
};
BV.settings = (function () {
  const s = Object.assign({}, BV.DEFAULT_SETTINGS);
  try {
    const raw = window.localStorage && localStorage.getItem('blacksite-vector-settings');
    if (raw) Object.assign(s, JSON.parse(raw));
  } catch (e) { /* storage unavailable (file:// in some browsers) */ }
  // v2.1: default field of view is now 74° vertical (= 90° horizontal at 4:3, the period standard)
  if (!s.fovV21) { if (s.fov === 85) s.fov = 74; s.fovV21 = true; }
  // v3.0: realistic assets -> Modern renderer by default (Classic stays available in Settings)
  if (!s.v30) { s.style = 'modern'; s.v30 = true; }
  // v3.4: lighter defaults (realistic assets are heavy on integrated GPUs); adaptive quality on
  // v6.22.1: sound off by default; once, for everyone who already had volumes saved
  if (!s.v6221mute) { s.master = 0; s.sfx = 0; s.music = 0; s.v6221mute = true; try { localStorage.setItem('blacksite-vector-settings', JSON.stringify(s)); } catch (e) { } }
  if (!s.v34) { if (s.quality === 'high' || s.quality === 'ultra') s.quality = 'medium'; s.autoQuality = true; s.v34 = true; }
  return s;
})();
/* ---------- visual style ----------
   'classic' (default): GoldSrc-era look — baked vertex lightmaps with sun
   shadows, Lambert/Gouraud shading, small painted textures, low-poly models,
   no post-processing. 'modern': the v1.3 PBR pipeline. Changing the style
   reloads the page because materials are created at load time. */
BV.classic = BV.settings.style !== 'modern';
const LAMBERT_KEYS = ['color', 'map', 'emissive', 'emissiveMap', 'emissiveIntensity', 'transparent', 'opacity', 'side', 'alphaTest', 'depthWrite', 'depthTest',
  'blending', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'vertexColors', 'fog', 'toneMapped', 'alphaMap', 'aoMap', 'lightMap'];
BV.mat = function (o) {
  o = o || {};
  if (!BV.classic) return new THREE.MeshStandardMaterial(o);
  const q = {}; for (const k of LAMBERT_KEYS) if (o[k] !== undefined) q[k] = o[k];
  return new THREE.MeshLambertMaterial(q);
};
/* maps: the chosen one is built at start-up (switching reloads the page so only one map is ever in memory) */
BV.MAPS = [{ id: 'sector17', name: 'SECTOR-17', desc: 'Freight compound at dusk' }, { id: 'harbor9', name: 'HARBOR-9', desc: 'Container port at night' }, { id: 'dustline', name: 'DUSTLINE', desc: 'Desert town at midday' }, { id: 'meridian', name: 'MERIDIAN', desc: 'Office floor · hostage rescue' }, { id: 'railyard12', name: 'RAILYARD-12', desc: 'Freight rail yard at night · 3 sites' }];
BV.MAP_ID = (BV.settings && BV.MAPS.some(m => m.id === BV.settings.map)) ? BV.settings.map : 'sector17';
/* playable characters per team (same order as BV.Real.characters) */
BV.CHARACTERS = { VANGUARD: [{ id: 'operator', name: 'Operator' }, { id: 'char_swat', name: 'SWAT' }, { id: 'char_swat2', name: 'Night Ops' }],
                  RAVEN:    [{ id: 'operator', name: 'Operator' }, { id: 'char_merc', name: 'Mercenary' }] };
/* non-weapon gear sold in the buy menu */
BV.GEAR = {
  armor:  { name: 'Plate armour', price: 650, desc: 'Absorbs a share of damage to head and body' },
  helmet: { name: 'Helmet', price: 350, desc: 'Stops one bullet to the head (not sniper rounds)' },
  kit:    { name: 'Defuse kit', price: 400, desc: 'Defuse in 3.5 s instead of 6.5 s · Vanguard' },
  shield: { name: 'Ballistic shield', price: 1100, desc: 'Stops bullets from the front · pistol only · Vanguard' }
};
BV.DEATH_FALL_BACK = true;   // the death clip falls backwards (game.js kill(): the body is turned to fall along the shot)
BV.NADE_RELEASE = 0.34;   // seconds from the click to the grenade leaving your hand (pin, wind-up, release)
BV.SIL_TIME = 1.9;   // seconds to screw the suppressor on or off
BV.saveSettings = function () {
  try { localStorage.setItem('blacksite-vector-settings', JSON.stringify(BV.settings)); } catch (e) { /* ignore */ }
};

/* Bot call-signs (original) */
BV.BOT_NAMES = {
  VANGUARD: ['Harlow', 'Brennan', 'Okafor', 'Lindqvist', 'Marek', 'Sato', 'Delacroix', 'Ferreira', 'Novak', 'Quinn'],
  RAVEN:    ['Kite', 'Ash', 'Moth', 'Grit', 'Wick', 'Sable', 'Rook', 'Flint', 'Crow', 'Vex']
};
