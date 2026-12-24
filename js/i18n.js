/* =====================================================================
   i18n.js — Spanish / English. The interface is written in English;
   with Spanish selected, every text that appears on screen (menus, HUD,
   notices, buy menu, scoreboard, round results) is translated as it is
   shown: exact phrases from a dictionary, plus templates with values.
   A MutationObserver catches texts that the game writes at run time.
   ===================================================================== */
'use strict';
BV.LANG = (BV.settings && (BV.settings.lang === 'es' || BV.settings.lang === 'en')) ? BV.settings.lang
  : (((navigator.language || '') + '').toLowerCase().indexOf('es') === 0 ? 'es' : 'en');
(function () {
  const ES = {
    // ---- main menu ----
    'Play': 'Jugar', 'Quick Play': 'Partida rápida', 'Last setup': 'Última configuración', 'New Operation': 'Nueva operación', 'New operation': 'Nueva operación',
    'Team, operator, map, difficulty': 'Equipo, operador, mapa, dificultad', 'Training': 'Entrenamiento', 'Shooting range, unlimited ammo': 'Campo de tiro, munición ilimitada',
    'Options': 'Opciones', 'Settings': 'Ajustes', 'Graphics, audio, controls': 'Gráficos, sonido, controles', 'About': 'Acerca de', 'Credits and version': 'Créditos y versión',
    'Quit': 'Salir', "What's new": 'Novedades', 'Current operation': 'Operación actual', 'Change map': 'Cambiar mapa',
    'Click Deploy to lock the mouse · Esc pauses · An original game, not affiliated with any other franchise': 'Pulsa Desplegar para capturar el ratón · Esc pausa · Un juego original, sin relación con ninguna otra franquicia',
    // ---- setup ----
    'Your team': 'Tu equipo', 'Vanguard · defend': 'Vanguard · defiende', 'Raven · attack': 'Raven · ataca', 'Vanguard · rescue': 'Vanguard · rescata', 'Raven · guard': 'Raven · custodia',
    'Auto': 'Automático', 'Auto team': 'Equipo automático', 'Operator': 'Operador', 'Mercenary': 'Mercenario', 'Night Ops': 'Operaciones nocturnas', 'Bot difficulty': 'Dificultad de los bots',
    'Very easy': 'Muy fácil', 'Easy': 'Fácil', 'Normal': 'Normal', 'Hard': 'Difícil', 'Team size': 'Tamaño de los equipos', 'Match': 'Partida',
    '30 rounds · first to 16 wins': '30 rondas · gana el primero en llegar a 16', 'Map': 'Mapa', 'Back': 'Volver', 'Deploy': 'Desplegar',
    'Vanguard must rescue the hostages; Raven guards them.': 'Vanguard debe rescatar a los rehenes; Raven los custodia.',
    'Bomb defusal': 'Desactivación de bomba', 'Bomb defusal · 10 v 10': 'Desactivación de bomba · 10 v 10', 'Hostage rescue': 'Rescate de rehenes',
    'Dusk': 'Atardecer', 'Night': 'Noche', 'Midday': 'Mediodía', 'Day': 'Día', 'Small': 'Pequeño', 'Medium': 'Media', 'Large': 'Grande', 'Language · Idioma': 'Idioma · Language', '2 rooms': '2 salas',
    'Freight compound at dusk': 'Recinto de mercancías al atardecer', 'Container port at night': 'Puerto de contenedores de noche', 'Desert town at midday': 'Pueblo del desierto a mediodía',
    'Office floor · hostage rescue': 'Planta de oficinas · rescate de rehenes', 'Freight rail yard at night · 3 sites': 'Playa de vías de mercancías de noche · 3 zonas',
    // ---- settings ----
    'Graphics': 'Gráficos', 'Audio': 'Sonido', 'Controls': 'Controles', 'Visual style': 'Estilo visual', 'Classic (2000s)': 'Clásico (años 2000)', 'Modern': 'Moderno',
    'Changing the style reloads the game': 'Cambiar el estilo recarga el juego', 'Render quality': 'Calidad gráfica', 'Low': 'Baja', 'High': 'Alta', 'Ultra': 'Ultra',
    'Texture resolution changes after reloading the page': 'La resolución de las texturas cambia al recargar la página', 'Field of view': 'Campo de visión',
    'Retro pixel filtering': 'Filtrado de píxeles retro', 'Off': 'No', 'On': 'Sí', 'Ambient occlusion': 'Oclusión ambiental',
    'Contact shadows in corners and under objects (High / Ultra)': 'Sombras de contacto en rincones y bajo los objetos (Alta / Ultra)', 'Sun shafts': 'Rayos de sol',
    'Particle effects': 'Efectos de partículas', 'Full': 'Completos', 'Reduced': 'Reducidos', 'Weapon bob': 'Balanceo del arma', 'FPS counter': 'Contador de FPS', 'Hidden': 'Oculto', 'Shown': 'Visible',
    'Master volume': 'Volumen general', 'Effects volume': 'Volumen de efectos', 'Music volume': 'Volumen de la música', 'Mouse sensitivity': 'Sensibilidad del ratón', 'Invert mouse Y': 'Invertir eje Y del ratón',
    'Language': 'Idioma',
    'Move': 'Moverse', 'Sprint': 'Correr', 'Crouch': 'Agacharse', 'Space': 'Espacio', 'Jump': 'Saltar', 'Left click': 'Clic izquierdo', 'Fire': 'Disparar', 'Right click': 'Clic derecho',
    'Scope (Kestrel-5, Lynx-7)': 'Mira telescópica (Kestrel-5, Lynx-7)', 'Reload': 'Recargar', '1 2 3 4 / wheel / Q': '1 2 3 4 / rueda / Q', 'Weapons / last weapon': 'Armas / arma anterior',
    'Drop weapon': 'Soltar arma', 'E (tap)': 'E (pulsar)', 'Swap with weapon on the floor': 'Cambiar por el arma del suelo', 'Charge in hand': 'Carga en la mano',
    'Hold fire / E': 'Mantener disparo / E', 'Arm the charge inside a site': 'Armar la carga dentro de una zona', 'First / third person': 'Primera / tercera persona',
    'E (hostage)': 'E (rehén)', 'Follow me / wait here (MERIDIAN)': 'Sígueme / espera aquí (MERIDIAN)', 'Suppressor on / off (Warden .45 SD, Shade-4 SD)': 'Silenciador sí / no (Warden .45 SD, Shade-4 SD)',
    '4 again': '4 otra vez', 'Next grenade type': 'Siguiente tipo de granada', 'E (hold)': 'E (mantener)', 'Arm / disarm charge': 'Armar / desactivar la carga', 'Buy menu': 'Menú de compra',
    'Scoreboard': 'Marcador', 'Pause menu': 'Menú de pausa', 'Inspect weapon': 'Inspeccionar arma', 'Switch shoulder (third person)': 'Cambiar de hombro (tercera persona)',
    // ---- about / quit / pause / match over ----
    'BLACKSITE: VECTOR is an original round-based tactical shooter in the spirit of turn-of-the-millennium PC shooters: low-poly models, baked lighting, hitscan weapons with real recoil, an economy and one life per round.':
      'BLACKSITE: VECTOR es un shooter táctico por rondas original, al estilo de los shooters de PC del cambio de milenio: modelos sencillos, iluminación precalculada, armas de impacto instantáneo con retroceso real, economía y una vida por ronda.',
    'Two fictional private forces fight over a decommissioned freight compound. Raven carries the Vector Charge; Vanguard holds the line. Every model, texture, sound and line of music is generated by code at runtime.':
      'Dos fuerzas privadas ficticias luchan por un recinto de mercancías abandonado. Raven lleva la carga Vector; Vanguard defiende. Los sonidos y la música se generan por código mientras juegas.',
    'Built with HTML5, CSS3, JavaScript and Three.js r128 (MIT). Version': 'Hecho con HTML5, CSS3, JavaScript y Three.js r128 (MIT). Versión',
    'Session closed': 'Sesión cerrada', 'You can close this tab now. Thanks for playing BLACKSITE: VECTOR.': 'Ya puedes cerrar esta pestaña. Gracias por jugar a BLACKSITE: VECTOR.',
    'Return to menu': 'Volver al menú', 'Paused': 'En pausa', 'Resume': 'Continuar', 'Restart match': 'Reiniciar partida', 'Quit to menu': 'Salir al menú',
    'VICTORY': 'VICTORIA', 'DEFEAT': 'DERROTA', 'DRAW': 'EMPATE', 'Keep playing?': '¿Seguir jugando?', 'Yes — next map': 'Sí — siguiente mapa', 'No — main menu': 'No — menú principal', 'Keep playing': 'Seguir jugando',
    'Deploying operators…': 'Desplegando operadores…', 'WebGL is not available in this browser. Enable hardware acceleration and reload.': 'WebGL no está disponible en este navegador. Activa la aceleración por hardware y recarga.',
    // ---- in game ----
    'Go! Go! Go!': '¡Vamos, vamos, vamos!', 'Helmet!': '¡Casco!', 'Hostage is following you — bring them to the street': 'El rehén te sigue — llévalo a la calle',
    'Hostage: waiting here': 'Rehén: esperando aquí', 'The charge has been dropped': 'La carga ha caído al suelo', 'You killed a hostage — $1000 penalty': 'Has matado a un rehén — multa de $1000',
    'You killed a teammate': 'Has matado a un compañero', 'You picked up the charge': 'Has cogido la carga', 'Your helmet stopped a headshot': 'Tu casco ha parado un tiro a la cabeza',
    'Right shoulder (X)': 'Hombro derecho (X)', 'Left shoulder (X)': 'Hombro izquierdo (X)', 'Third-person view (V) · X: switch shoulder': 'Tercera persona (V) · X: cambiar de hombro', 'First-person view (V)': 'Primera persona (V)',
    'You carry the charge this round': 'Llevas la carga esta ronda', 'Buying is only possible in your spawn zone': 'Solo puedes comprar en tu zona de inicio', 'Buy time is over': 'Se acabó el tiempo de compra',
    'Suppressor on': 'Silenciador puesto', 'Suppressor off': 'Silenciador quitado', 'TIEBREAKER — 15-15: the next round decides the match': 'DESEMPATE — 15-15: la próxima ronda decide la partida',
    'Recording 5 s… keep the buy menu open': 'Grabando 5 s… mantén abierto el menú de compra',
    'All defenders down — plant the charge before time runs out': 'Defensores eliminados — planta la carga antes de que acabe el tiempo', 'All defenders down — the enemy must still plant': 'Defensores eliminados — el enemigo aún tiene que plantar',
    'All the hostages were rescued': 'Todos los rehenes han sido rescatados', 'Already equipped — ammo refilled': 'Ya la llevas — munición repuesta', 'Attackers eliminated': 'Atacantes eliminados', 'Defenders eliminated': 'Defensores eliminados',
    'Find the hostages (A: conference, B: executive suite) and press E': 'Encuentra a los rehenes (A: sala de reuniones, B: despacho de dirección) y pulsa E',
    'Get inside site A or B to arm the charge': 'Entra en la zona A o B para armar la carga', 'Guard the hostages': 'Custodia a los rehenes', 'Hold E to arm the charge': 'Mantén E para armar la carga', 'Hold E to disarm': 'Mantén E para desactivar',
    'Hostage rescued': 'Rehén rescatado', 'Hostage': 'Rehén', 'Keep the hostages — stop Vanguard reaching them': 'Retén a los rehenes — que Vanguard no llegue a ellos',
    'Not available for your team': 'No disponible para tu equipo', 'Not enough cash': 'No tienes suficiente dinero', 'Police special · you can buy it on either team': 'Especial de policía · se puede comprar en ambos equipos',
    'Press B to buy': 'Pulsa B para comprar', 'Press E — the hostage follows you': 'Pulsa E — el rehén te sigue', 'Press E — the hostage waits here': 'Pulsa E — el rehén espera aquí', 'Purchased': 'Comprado',
    'Rescue the hostages — bring them to the street': 'Rescata a los rehenes — llévalos a la calle', 'Return to your spawn zone to buy': 'Vuelve a tu zona de inicio para comprar',
    'Shoot the targets · buy anything with B · Esc for menu': 'Dispara a las dianas · compra lo que quieras con B · Esc para el menú', 'Stand still while arming the charge': 'Quédate quieto mientras armas la carga',
    'The Vector Charge detonated': 'La carga Vector ha explotado', 'The Vector Charge was disarmed': 'La carga Vector ha sido desactivada', 'The charge is on the ground — pick it up': 'La carga está en el suelo — cógela',
    'The charge is on the ground — recover it': 'La carga está en el suelo — recupérala', 'Time expired — the hostages stay': 'Se acabó el tiempo — los rehenes se quedan', 'Time expired — the sites held': 'Se acabó el tiempo — las zonas resistieron',
    'Training range — targets respawn, ammo is unlimited': 'Campo de entrenamiento — las dianas reaparecen, munición ilimitada', 'Wait for the round to start to arm the charge': 'Espera a que empiece la ronda para armar la carga',
    'You are dead': 'Estás muerto', 'Vector Charge': 'Carga Vector', 'Training ': 'Entrenamiento ', 'Click to switch the spectated player': 'Haz clic para cambiar de jugador observado', 'You died': 'Has muerto',
    'Raven win the round': 'Raven gana la ronda', 'Vanguard win the round': 'Vanguard gana la ronda', 'Round draw': 'Ronda empatada', 'Buy': 'Comprar', 'Gear': 'Equipo', 'Grenades': 'Granadas', 'Pistols': 'Pistolas',
    'Rifles': 'Rifles', 'SMGs': 'Subfusiles', 'Heavy': 'Pesadas', 'Snipers': 'Francotiradores', 'Melee': 'Cuerpo a cuerpo', 'Shotguns': 'Escopetas', 'Equipment': 'Equipo',
    'Plate armour': 'Chaleco antibalas', 'Helmet': 'Casco', 'Defuse kit': 'Kit de desactivación', 'Ballistic shield': 'Escudo balístico',
    'Absorbs a share of damage to head and body': 'Absorbe parte del daño en la cabeza y el cuerpo', 'Stops one bullet to the head (not sniper rounds)': 'Para una bala a la cabeza (no las de francotirador)',
    'Defuse in 3.5 s instead of 6.5 s · Vanguard': 'Desactiva en 3,5 s en lugar de 6,5 s · Vanguard', 'Stops bullets from the front · pistol only · Vanguard': 'Para las balas de frente · solo con pistola · Vanguard',
    'Kills': 'Bajas', 'Deaths': 'Muertes', 'Score': 'Puntos', 'Ping': 'Ping', 'Name': 'Nombre', 'Money': 'Dinero', 'Player': 'Jugador', 'Alive': 'Vivo', 'Dead': 'Muerto', 'Bot': 'Bot', 'You': 'Tú',
    'IN SITE A': 'EN ZONA A', 'IN SITE B': 'EN ZONA B', 'IN SITE C': 'EN ZONA C', 'ARMING CHARGE': 'ARMANDO CARGA', 'DISARMING CHARGE': 'DESACTIVANDO CARGA', 'Arming charge': 'Armando carga', 'Disarming charge': 'Desactivando carga',
    'Next': 'Siguiente', 'next': 'siguiente', 'Shots': 'Disparos', 'Hits': 'Impactos', 'Headshots': 'Tiros a la cabeza', 'Accuracy': 'Precisión', 'SELECTED': 'ELEGIDO'
  };
  // templates (values kept): [regex, replacement]
  const RX = [
    [/^Halftime — sides switched\. You are now attacking$/, 'Descanso — cambio de lado. Ahora atacas'], [/^Halftime — sides switched\. You are now defending$/, 'Descanso — cambio de lado. Ahora defiendes'],
    [/^Hostage rescued · \+\$1000$/, 'Rehén rescatado · +$1000'], [/^Picked up (.+)$/, 'Has cogido: $1'], [/^Press E to swap for (.+)$/, 'Pulsa E para cambiarla por: $1'],
    [/^Vector Charge armed at Site (.+)$/, 'Carga Vector armada en la zona $1'], [/^(.+) carries the charge this round$/, '$1 lleva la carga esta ronda'],
    [/^Calidad automática: (.*)$/, 'Calidad automática: $1'], [/^Defend sites (.+)$/, 'Defiende las zonas $1'], [/^Hold sites (.+)$/, 'Defiende las zonas $1'],
    [/^Escort the charge carrier to site (.+)$/, 'Escolta al portador de la carga hasta la zona $1'], [/^You carry the charge — reach site (.+) and hold E$/, 'Llevas la carga — llega a la zona $1 y mantén E'],
    [/^You carry the charge — reach site (.+)$/, 'Llevas la carga — llega a la zona $1'], [/^(.+) carries the charge — escort them to site (.+)$/, '$1 lleva la carga — escóltalo hasta la zona $2'],
    [/^Raven attacks and must arm the Vector Charge at site (.+)\. Vanguard defends\.$/, 'Raven ataca y debe armar la carga Vector en la zona $1. Vanguard defiende.'],
    [/^Loading Railyard-12 for 10 v 10…$/, 'Cargando Railyard-12 para 10 v 10…'], [/^Loading (.+)…$/, 'Cargando $1…'], [/^Next map: (.+) — (.+)$/, (m, a, b) => 'Siguiente mapa: ' + a + ' — ' + tr(b)],
    [/^Spectating (.+)$/, 'Observando a $1'], [/^Round (\d+) · (.+) bots · first to (\d+)$/, (m, r, d, n) => 'Ronda ' + r + ' · bots ' + (tr(d.charAt(0).toUpperCase() + d.slice(1)) || d).toLowerCase() + ' · gana quien llegue a ' + n],
    [/^Round (\d+)$/, 'Ronda $1'], [/^Charge armed at site (.+) — disarm it \(hold E\)$/, 'Carga armada en la zona $1 — desactívala (mantén E)'], [/^Charge armed at site (.+) — protect it$/, 'Carga armada en la zona $1 — protégela'],
    [/^Blinds whoever looks at it · max (\d+)$/, 'Ciega a quien la mira · máx. $1'], [/^Fragmentation · (.+) m radius$/, 'Fragmentación · radio de $1 m'], [/^Smoke screen · 15 s · blocks sight$/, 'Cortina de humo · 15 s · tapa la vista'],
    [/^Knife · (.+) dmg · (.+) m reach · (.+) s per swing$/, 'Cuchillo · $1 de daño · $2 m de alcance · $3 s por golpe'],
    [/^HOSTAGES · (\d+) held · (\d+) following · (\d+) rescued$/, 'REHENES · $1 retenidos · $2 siguiéndote · $3 rescatados'],
    [/^Your record: (\d+) kills · (\d+) deaths · (\d+) headshot hits · (\d+)% accuracy$/, 'Tu balance: $1 bajas · $2 muertes · $3 tiros a la cabeza · $4 % de precisión'],
    [/^Uplink established · (.+) · (.+)$/, (m, a, b) => 'Enlace establecido · ' + a + ' · ' + (WX[b] || b)], [/^Vanguard versus Raven · (.+) — (.+)$/, (m, a, b) => 'Vanguard contra Raven · ' + a + ' — ' + (tr(b.charAt(0).toUpperCase() + b.slice(1)) || b).toLowerCase()],
    [/^(Raven|Vanguard) wins?( the round)?$/, '$1 gana la ronda'], [/^(Raven|Vanguard) wins? the match$/, '$1 gana la partida'], [/^(\d+) v (\d+)$/, '$1 v $2'], [/^Sites (.+)$/, 'Zonas $1'], [/^(Small|Medium|Large) map$/, (m, x) => 'Mapa ' + SZ[x]], [/^(Dusk|Night|Midday|Day) · (Small|Medium|Large)$/, (m, a, b) => ES[a] + ' · ' + SZ[b]]
  ];
  const SZ = { Small: 'pequeño', Medium: 'mediano', Large: 'grande' };
  const WX = { 'dusk, wind 12 km/h NW': 'atardecer, viento de 12 km/h del NO', 'night, light sea breeze': 'noche, ligera brisa marina', 'midday, dry and hot': 'mediodía, seco y caluroso',
    'daylight, building locked down': 'de día, edificio bloqueado', 'night, freight trains idling': 'noche, trenes de mercancías al ralentí' };
  Object.assign(ES, { 'Requisition': 'Compras', 'Close [B]': 'Cerrar [B]', 'Shotgun': 'Escopetas', 'Precision': 'Precisión', 'scope': 'mira', 'suppressor (right click)': 'silenciador (clic derecho)',
    'Raven only': 'Solo Raven', 'Vanguard only': 'Solo Vanguard', 'Police special': 'Especial de policía', 'you can buy it on either team': 'se puede comprar en ambos equipos', 'suppressor': 'silenciador', 'Equipped': 'Equipada', 'Owned': 'En posesión' });
  RX.push([/^(\d+(?:×\d+)?) dmg$/, '$1 de daño'], [/^Arm the Vector Charge at site (.+)$/, 'Arma la carga Vector en la zona $1'], [/^Rescue the hostages at site (.+)$/, 'Rescata a los rehenes en la zona $1']);
  Object.assign(ES, { 'TRAINING': 'ENTRENAMIENTO', 'BUY PHASE': 'FASE DE COMPRA', 'CHARGE': 'CARGA', 'CHARGING': 'CARGANDO', 'TIEBREAKER': 'DESEMPATE',
    'Halftime: sides switch next round': 'Descanso: cambio de lado en la próxima ronda' });
  RX.push([/^ROUND (\d+)\/(\d+)$/, 'RONDA $1/$2'], [/^FIRST TO (\d+)$/, 'GANA QUIEN LLEGUE A $1'], [/^ROUND (\d+) DECIDES$/, 'LA RONDA $1 DECIDE'],
    [/^Hold sites (.+) until the timer runs out$/, 'Defiende las zonas $1 hasta que acabe el tiempo']);
  // the news lines of the main menu
  Object.assign(ES, {
    'Three death animations: thrown by blasts, face down when shot in the back': 'Tres animaciones de muerte: despedidos por explosiones, boca abajo si les disparan por la espalda',
    'Bodies fall along the shot; guns drop from the hands': 'Los cuerpos caen en la dirección del disparo; las armas se caen de las manos',
    'Bots reload for real and drop their pistols': 'Los bots recargan de verdad y sueltan sus pistolas', 'Empty magazines fall to the floor': 'Los cargadores vacíos caen al suelo',
    'New grenade throw with the realistic arms': 'Nuevo lanzamiento de granadas con los brazos realistas', 'New menu, in English and Spanish': 'Menú nuevo, en inglés y en español', 'A colour grade of its own for every map': 'Cada mapa con su propia gradación de color', 'Bots move like people: legs follow the route, the chest keeps the aim': 'Los bots se mueven como personas: las piernas siguen la ruta y el torso apunta', 'HDR lighting: real bloom, explosions that light up, visible tracers, deeper interiors': 'Iluminación HDR: bloom real, explosiones que iluminan, trazadoras visibles e interiores con más profundidad'
  });
  function tr(s) {
    if (BV.LANG !== 'es' || !s) return s;
    const o = tr0(s); return o !== s ? o.replace(/ or (?=[A-C]\b)/g, ' o ').replace(/ and (?=[A-C]\b)/g, ' y ') : s;
  }
  function tr0(s) {
    if (ES[s] !== undefined) return ES[s];
    for (const [re, rep] of RX) if (re.test(s)) return s.replace(re, rep);
    if (s.indexOf(' · ') > 0) {   // "Dusk · Medium", "SECTOR-17 · Raven · 5 v 5 · Very easy": part by part
      const parts = s.split(' · '), out = parts.map(x => tr0(x)); if (out.some((x, i) => x !== parts[i])) return out.join(' · ');
    }
    return s;
  }
  BV.tr = tr;
  // translate a text node keeping its surrounding whitespace
  const skip = (el) => el && el.closest && el.closest('script, style, #hud-fps, .no-tr');
  function trNode(n) {
    const v = n.nodeValue; if (!v || !/[A-Za-z]{2}/.test(v)) return;
    const t = v.trim(), o = tr(t); if (o !== t) n.nodeValue = v.replace(t, o);
  }
  function trTree(root) {
    if (BV.LANG !== 'es' || !root) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => skip(n.parentElement) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const list = []; while (w.nextNode()) list.push(w.currentNode); list.forEach(trNode);
    if (root.querySelectorAll) root.querySelectorAll('[title]').forEach(e => { const t = e.getAttribute('title'), o = tr(t); if (o !== t) e.setAttribute('title', o); });
  }
  BV.i18nTree = trTree;
  if (BV.LANG === 'es') {
    document.documentElement.lang = 'es';
    trTree(document.body);
    // texts the game writes while running (HUD, notices, buy menu, scoreboard, results)
    const mo = new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === 'characterData') { if (!skip(m.target.parentElement)) trNode(m.target); }
        else m.addedNodes.forEach(n => { if (n.nodeType === 3) { if (!skip(n.parentElement)) trNode(n); } else if (n.nodeType === 1) trTree(n); });
      }
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
})();
