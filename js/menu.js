/* =====================================================================
   menu.js — main menu, match setup, settings, about, pause and
   match-over screens. Settings apply live and persist locally.
   ===================================================================== */
'use strict';
BV.Menu = (function () {
  const $ = (id) => document.getElementById(id);
  let engine = null, returnTo = 'menu';
  const opts = { team: 'RAVEN', difficulty: 'VERY_EASY', teamSize: 5, roundsToWin: 16 };   // every match: first to 16 of 30   // Very easy selected by default
  // v6.22: the match setup is remembered (it used to reset on every map switch, which reloads the page)
  if (BV.settings && BV.settings.setup) { const S = BV.settings.setup; for (const k of ['team', 'difficulty', 'teamSize', 'character']) if (S[k] !== undefined) opts[k] = S[k]; }
  const saveSetup = () => { BV.settings.setup = { team: opts.team, difficulty: opts.difficulty, teamSize: opts.teamSize, character: opts.character }; BV.saveSettings(); refreshQuick(); };
  /* map facts for the cards and the briefing */
  const MAPINFO = {
    sector17:   { mode: 'Bomb defusal', time: 'Dusk', sites: 'A · B', size: 'Medium', grad: 'linear-gradient(160deg,#c98a45 0%,#6d4a3a 45%,#262a2c 100%)' },
    harbor9:    { mode: 'Bomb defusal', time: 'Night', sites: 'A · B', size: 'Medium', grad: 'linear-gradient(160deg,#2c4a6e 0%,#16263a 50%,#0c1219 100%)' },
    dustline:   { mode: 'Bomb defusal', time: 'Midday', sites: 'A · B', size: 'Medium', grad: 'linear-gradient(160deg,#f1d9a4 0%,#c99a5c 50%,#6e5034 100%)' },
    meridian:   { mode: 'Hostage rescue', time: 'Day', sites: '2 rooms', size: 'Small', grad: 'linear-gradient(160deg,#c9d3dc 0%,#7d8b98 50%,#3a4450 100%)' },
    railyard12: { mode: 'Bomb defusal · 10 v 10', time: 'Night', sites: 'A · B · C', size: 'Large', grad: 'linear-gradient(160deg,#3b4a63 0%,#1d2533 55%,#0b0e14 100%)' }
  };
  const NEWS = [
    ['6.25', 'Bots move like people: legs follow the route, the chest keeps the aim'],
    ['6.24', 'A colour grade of its own for every map'],
    ['6.23', 'HDR lighting: real bloom, explosions that light up, visible tracers, deeper interiors'],
    ['6.22', 'New menu, in English and Spanish'],
    ['6.21', 'Three death animations: thrown by blasts, face down when shot in the back'],
  ];
  const DIFF = { VERY_EASY: 'Very easy', EASY: 'Easy', NORMAL: 'Normal', HARD: 'Hard' };
  const mapName = (id) => { const m = BV.MAPS.find(x => x.id === id); return m ? m.name : id; };
  function refreshQuick() {
    const q = $('quick-sub'); if (!q) return;
    const team = opts.team === 'AUTO' ? 'Auto team' : opts.team.charAt(0) + opts.team.slice(1).toLowerCase();
    q.textContent = mapName(BV.MAP_ID) + ' · ' + team + ' · ' + opts.teamSize + ' v ' + opts.teamSize + ' · ' + (DIFF[opts.difficulty] || opts.difficulty);
  }

  function panel(id) {
    document.querySelectorAll('#menu .panel').forEach(p => p.classList.toggle('hidden', p.id !== id));
    const fr = document.querySelector('#menu .menu-frame'); if (fr) fr.classList.toggle('wide', id === 'p-setup');
    const side = $('menu-side'); if (side) side.classList.toggle('hidden', id !== 'p-main');
    const first = $(id).querySelector('button'); if (first) first.focus({ preventScroll: true });
  }
  function syncSeg(seg, val) { seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === String(val))); }
  function syncSettings() {
    const s = BV.settings;
    document.querySelectorAll('[data-set]').forEach(n => {
      const k = n.dataset.set;
      if (n.classList.contains('seg')) syncSeg(n, k === 'lang' ? (s.lang || BV.LANG) : s[k]);
      else { n.value = s[k]; const lab = $('v-' + k); if (lab) lab.textContent = k === 'fov' ? s[k] + '°' : (k === 'sensitivity' ? (+s[k]).toFixed(2) : Math.round(s[k] * 100) + '%'); }
    });
  }
  function applySetting(k, v) {
    const s = BV.settings;
    if (typeof BV.DEFAULT_SETTINGS[k] === 'boolean') v = (v === true || v === 'true');
    else if (typeof BV.DEFAULT_SETTINGS[k] === 'number') v = parseFloat(v);
    s[k] = v; BV.saveSettings(); syncSettings();
    if (k === 'style' || k === 'lang') { setTimeout(() => location.reload(), 150); return; }
    if (k === 'retroFilter') BV.Textures.refreshFilters();
    if (k === 'master' || k === 'sfx' || k === 'music') BV.Audio.applyVolumes();
    engine.applySettings();
  }

  function init(e) {
    engine = e;
    $('ver').textContent = BV.VERSION;
    // character pick: the chosen team's operators, with a portrait
    function buildCharSeg() {
      const seg = document.getElementById('char-seg'), row = document.getElementById('char-row'), img = document.getElementById('char-thumb'); if (!seg) return;
      const list = BV.CHARACTERS[opts.team]; row.style.display = list ? '' : 'none'; if (!list) return;
      if (!(opts.character < list.length)) opts.character = 0;
      seg.innerHTML = '';
      list.forEach((c, i) => { const b = document.createElement('button'); b.textContent = c.name; b.classList.toggle('on', i === opts.character);
        b.addEventListener('click', () => { opts.character = i; BV.Audio && BV.Audio.ui && BV.Audio.ui('click'); buildCharSeg(); saveSetup(); }); seg.appendChild(b); });
      const th = BV.CHAR_THUMBS && BV.CHAR_THUMBS[opts.team] && BV.CHAR_THUMBS[opts.team][opts.character]; img.src = th || '';
    }
    window.__buildCharSeg = buildCharSeg; buildCharSeg();
    // map selector: the chosen map is built at start-up, so switching saves the choice and reloads
    // subtitle, status line and team roles follow the selected map
    { const M = BV.MAPS.find(m => m.id === BV.MAP_ID) || BV.MAPS[0], hostage = BV.MAP_ID === 'meridian';
      const WX = { sector17: 'dusk, wind 12 km/h NW', harbor9: 'night, light sea breeze', dustline: 'midday, dry and hot', meridian: 'daylight, building locked down', railyard12: 'night, freight trains idling' };
      const sub = document.querySelector('.brand-sub'); if (sub) sub.textContent = 'Vanguard versus Raven · ' + M.name + ' — ' + M.desc.toLowerCase();
      const st = document.getElementById('status-line'); if (st) st.textContent = 'Uplink established · ' + M.name + ' · ' + (WX[M.id] || '');
      document.querySelectorAll('[data-key=team] button').forEach(b => {
        if (b.dataset.v === 'VANGUARD') b.textContent = hostage ? 'Vanguard · rescue' : 'Vanguard · defend';
        if (b.dataset.v === 'RAVEN') b.textContent = hostage ? 'Raven · guard' : 'Raven · attack'; }); }
    const mapSeg = document.getElementById('map-seg');
    if (mapSeg) {
      // v6.22: one card per map in BV.MAPS: colour of its light, name, mode, time of day, size; picking another map saves and reloads
      mapSeg.innerHTML = BV.MAPS.map(m => { const I = MAPINFO[m.id] || {};
        return `<button class="map-card" data-sel="${BV.tr ? BV.tr('SELECTED') : 'SELECTED'}" data-map="${m.id}" style="background:${I.grad || '#333'}"><b>${m.name}</b><span>${m.desc}</span><em>${I.mode || ''}</em><i>${I.time || ''} · ${I.size || ''}</i></button>`; }).join('');
      const pn = $('map-pick-name'); if (pn) pn.textContent = mapName(BV.MAP_ID);
      mapSeg.querySelectorAll('button').forEach(b => {
        b.classList.toggle('on', b.dataset.map === BV.MAP_ID);
        b.addEventListener('click', () => {
          if (b.dataset.map === BV.MAP_ID) return;
          BV.settings.map = b.dataset.map; BV.settings.reopen = 'p-setup'; saveSetup();
          const lt = document.getElementById('load-text'), ld = document.getElementById('loading');
          if (ld) ld.classList.remove('hidden'); if (lt) lt.textContent = 'Loading ' + mapName(b.dataset.map) + '…';
          setTimeout(() => location.reload(), 60);
        });
      });
    }
    // briefing card (current map) and what's new
    { const M = BV.MAPS.find(m => m.id === BV.MAP_ID) || BV.MAPS[0], I = MAPINFO[M.id] || {}, br = $('brief');
      if (br) br.innerHTML = `<div class="card-label">Current operation</div><div class="brief-map" style="background:${I.grad}"><b>${M.name}</b><span>${M.desc}</span></div>`
        + `<div class="chips"><span>${I.mode || ''}</span><span>${I.time || ''}</span><span>Sites ${I.sites || ''}</span><span>${I.size || ''} map</span></div>`
        + `<button class="btn small" data-go="p-setup">Change map</button>`;
      const nl = $('news-list'); if (nl) nl.innerHTML = NEWS.map(([v, t]) => `<li><b>${v}</b>${t}</li>`).join('');
      const nv = $('news-ver'); if (nv) nv.textContent = 'v' + BV.VERSION; }
    refreshQuick();
    if (BV.settings.reopen) {   // back on the setup screen after switching map (the page reloads): once loading is over
      const r = BV.settings.reopen; delete BV.settings.reopen; BV.saveSettings(); let n = 0;
      const tryOpen = () => { const ld = $('loading'); if (engine.state === 'menu' && ld && ld.classList.contains('hidden')) panel(r); else if (n++ < 100) setTimeout(tryOpen, 200); };
      setTimeout(tryOpen, 200);
    }
    // keep the title inside the menu frame at any window size: shrink until no word overflows
    const fitTitle = () => {
      const t = document.querySelector('#menu .brand-title'); if (!t) return;
      t.style.fontSize = '';
      let size = parseFloat(getComputedStyle(t).fontSize);
      while (t.scrollWidth > t.clientWidth + 1 && size > 20) { size -= 2; t.style.fontSize = size + 'px'; }
    };
    fitTitle(); window.addEventListener('resize', fitTitle);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitTitle);
    // 10 v 10 exists only on the big map (RAILYARD-12). The button is always shown: on other maps it is dimmed,
    // and clicking it switches to RAILYARD-12 with 10 v 10 already chosen
    const maxTeam = 10;   // 10 v 10 on every map (since 6.5.0)
    document.querySelectorAll('.big-only').forEach(b => { b.classList.remove('locked'); b.title = ''; });
    if (BV.settings.want10 && maxTeam >= 10) { opts.teamSize = 10; delete BV.settings.want10; BV.saveSettings(); }
    if (opts.teamSize > maxTeam) opts.teamSize = 5;
    const note = document.getElementById('setup-note');
    if (note && BV.Map && BV.Map.siteList) note.textContent = BV.MAP_ID === 'meridian' ? 'Vanguard must rescue the hostages; Raven guards them.'
      : 'Raven attacks and must arm the Vector Charge at site ' + BV.Map.siteList('or') + '. Vanguard defends.' + '';
    document.querySelectorAll('[data-key]').forEach(seg => {
      syncSeg(seg, opts[seg.dataset.key]);
      seg.addEventListener('click', (ev) => {
        const b = ev.target.closest('button'); if (!b) return;
        if (b.classList.contains('locked')) {   // 10 v 10 on a small map: go to RAILYARD-12 with 10 v 10 chosen
          BV.settings.map = 'railyard12'; BV.settings.want10 = true; BV.saveSettings();
          const lt = document.getElementById('load-text'), ld = document.getElementById('loading');
          if (ld) ld.classList.remove('hidden'); if (lt) lt.textContent = 'Loading Railyard-12 for 10 v 10…';
          setTimeout(() => location.reload(), 60); return;
        }
        const k = seg.dataset.key; opts[k] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v; if (k === 'team') { opts.character = 0; buildCharSeg(); } saveSetup();
        syncSeg(seg, opts[k]); BV.Audio.ui('click');
      });
    });
    document.querySelectorAll('[data-set]').forEach(n => {
      if (n.classList.contains('seg')) n.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) { applySetting(n.dataset.set, b.dataset.v); BV.Audio.ui('click'); } });
      else n.addEventListener('input', () => applySetting(n.dataset.set, n.value));
    });
    document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x === t));
      document.querySelectorAll('.tabpane').forEach(p => p.classList.toggle('hidden', p.id !== t.dataset.tab));
      BV.Audio.ui('click');
    }));
    document.body.addEventListener('click', (ev) => {
      const go = ev.target.closest('[data-go]'), act = ev.target.closest('[data-act]');
      BV.Audio.resume();
      if (go) { panel(go.dataset.go); BV.Audio.ui(go.classList.contains('ghost') ? 'back' : 'click'); BV.Audio.startMusic(); }
      if (act) action(act.dataset.act);
    });
    document.body.addEventListener('mouseover', (ev) => { if (ev.target.closest('.btn, .seg button, .buy-item')) BV.Audio.ui('hover'); });
    // first interaction starts audio/music
    const kick = () => { BV.Audio.resume(); if (engine.state === 'menu') BV.Audio.startMusic(); window.removeEventListener('pointerdown', kick); window.removeEventListener('keydown', kick); };
    window.addEventListener('pointerdown', kick); window.addEventListener('keydown', kick);
    syncSettings();
  }

  function action(a) {
    switch (a) {
      case 'start': case 'quick': BV.Audio.ui('click'); engine.startMatch(Object.assign({}, opts)); break;
      case 'training': BV.Audio.ui('click'); engine.startMatch({ training: true, team: 'VANGUARD', difficulty: 'NORMAL' }); break;
      case 'quit': BV.Audio.ui('back'); panel('p-quit'); try { window.close(); } catch (e) { } break;
      case 'resume': engine.resume(); break;
      case 'restart': engine.restart(); break;
      case 'next-map': engine.goNextMap(); break;
      case 'to-menu': engine.toMenu(); break;
      case 'pause-settings': returnTo = 'pause'; $('pause').classList.add('hidden'); showMenu('p-settings'); break;
      case 'settings-back':
        if (returnTo === 'pause') { returnTo = 'menu'; hideMenu(); $('pause').classList.remove('hidden'); }
        else panel('p-main');
        BV.Audio.ui('back'); break;
      case 'close-buy': engine.closeBuy(); break;
    }
  }
  function showMenu(p) { $('menu').classList.remove('hidden'); panel(p || 'p-main'); }
  function hideMenu() { $('menu').classList.add('hidden'); }

  return { init, showMenu, hideMenu, panel, opts };
})();
