/* =====================================================================
   map.js — SECTOR-17, an original tactical map.
   A decommissioned rail-freight compound on the edge of a port city.

   Layout (top view, north = -Z):
        x=-62                                  x=22              x=62
   z=-44 ┌──────────┬───────── NORTH STREET ────┬──── A YARD ───────┐
         │          │  N1  ║alley║   N2         │   (site A, deck)  │
   z=-10 │ RAVEN    ├────────────────────────── ┴─ A short ─────────┤
         │  PLAZA   │          MID ─────────►   MID-EAST   │ VANG. │
   z=+10 │ (attack  ├──────────║alley║──────── ┬─ connector ─┤ spawn │
         │  spawn)  │  S1          S2          │   B HALL (site B)  │
   z=+30 │          ├══════ SOUTH TUNNEL ══════╧═►                  │
   z=+44 └──────────┴──────────────────────────────────────────────┘
   Static geometry is merged per material and lit with baked vertex
   colours (sun, ambient occlusion, sodium lamps) — like an old lightmap.
   ===================================================================== */
'use strict';
BV.Map = (function () {
  const boxes = [];      // {min:[x,y,z], max:[x,y,z], mat, solid, faces, fit}
  const cyls = [];       // decorative/solid cylinders (barrels, pipes)
  const lamps = [];      // {x,y,z,r,i,c:[r,g,b]}
  const decals = [];     // painted signs {tex, pos, normal, size}
  const indoor = [];     // regions with a roof: [x0,z0,x1,z1,yRoof]
  const props = [];      // detailed visual models (cars, sandbags, puddles, lamp posts)
  const skylights = [];
  const beacons = [];    // blinking red lights [x,y,z]
  function sandbags(x0, z0, x1, z1, h) { B(x0, z0, x1, z1, 0, h, 'sandbag', { faces: [] }); props.push({ type: 'sandbags', x0, z0, x1, z1, h }); }

  function B(x0, z0, x1, z1, y0, y1, mat, o) {
    o = o || {};
    boxes.push({
      min: [Math.min(x0, x1), y0, Math.min(z0, z1)], max: [Math.max(x0, x1), y1, Math.max(z0, z1)],
      mat, solid: o.solid !== false, faces: o.faces || null, fit: !!o.fit, noBake: !!o.noBake
    });
  }
  function floor(x0, z0, x1, z1, mat) { B(x0, z0, x1, z1, -0.2, 0, mat, { solid: false, faces: ['py'] }); }
  function crate(x, z, s, h, mat, y) { B(x - s / 2, z - s / 2, x + s / 2, z + s / 2, y || 0, (y || 0) + (h || s), mat || 'crate'); }
  function barrel(x, z) { cyls.push({ x, z, r: 0.42, h: 1.15, mat: 'barrel' }); B(x - 0.42, z - 0.42, x + 0.42, z + 0.42, 0, 1.15, 'barrel', { solid: true, faces: [] }); }
  function lamp(x, y, z, r, i, warm) { lamps.push({ x, y, z, r, i, c: warm === 'white' ? [1.0, 0.96, 0.9] : warm === false ? [0.55, 0.75, 1.0] : [1.0, 0.72, 0.38] }); }
  /* v6.13 shared set dressing: collision box (rotated by quarter turns) + a model drawn by DRESS */
  const lastLamp = (o) => Object.assign(lamps[lamps.length - 1], o);
  const solidAt = (x, z, ry, hx, hz, h) => { const sw = Math.abs(Math.sin(ry || 0)) > 0.5, ax = sw ? hz : hx, az = sw ? hx : hz; B(x - ax, z - az, x + ax, z + az, 0, h, 'metal', { faces: [] }); };
  const X = {
    post(x, z, hx, hz, y, r, i) { B(x - 0.12, z - 0.12, x + 0.12, z + 0.12, 0, y + 0.3, 'trim', { faces: [] }); props.push({ type: 'lamppost', x, z, hx, hz, h: y + 0.3 }); lamp(hx, y, hz, r || 13, i || 0.72); },
    mast(x, z, dx, dz, i) { B(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0, 9.4, 'trim', { faces: [] }); props.push({ type: 'mast', x, z, dx, dz, h: 9.4 }); lamp(x + dx * 1.4, 8.6, z + dz * 1.4, 17, i || 0.8, 'white'); lastLamp({ noFix: true }); beacons.push([x, 9.75, z]); },
    wall(x, y, z, r, i) { lamp(x, y, z, r || 5.5, i || 0.55); lastLamp({ wall: true }); },
    exit(x, y, z, ax) { lamp(x, y, z, 4, 0.3, false); lastLamp({ exit: true, ax: ax || 'z' }); },
    festoon(a, b, sag) { props.push({ type: 'festoon', a, b, sag }); for (const t of [0.25, 0.5, 0.75]) { lamp(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * Math.sin(t * Math.PI) - 0.2, a[2] + (b[2] - a[2]) * t, 6, 0.28); lastLamp({ noFix: true, fest: true }); } },
    dumpster(x, z, ry) { solidAt(x, z, ry, 1.05, 0.68, 1.32); props.push({ type: 'dumpster', x, z, ry: ry || 0 }); },
    forklift(x, z, ry) { solidAt(x, z, ry, 0.65, 1.65, 2.2); props.push({ type: 'forklift', x, z: z, ry: ry || 0 }); },
    generator(x, z, ry) { solidAt(x, z, ry, 1.5, 0.88, 1.75); props.push({ type: 'generator', x, z, ry: ry || 0 }); },
    drum(x, z) { B(x - 0.7, z - 0.82, x + 0.7, z + 0.82, 0, 1.5, 'crate', { faces: [] }); props.push({ type: 'drum', x, z }); },
    pipes(x0, x1, z) { B(x0 - 0.2, z - 0.88, x1 + 0.2, z + 0.88, 0, 0.95, 'metal', { faces: [] }); props.push({ type: 'pipes', x0, x1, z }); },
    rack(x0, x1, z0, z1) { B(x0, z0, x1, z1, 0, 2.8, 'metal', { faces: [] }); props.push({ type: 'rack', x0, x1, z0, z1 }); },
    bench(x0, x1, z0, z1, side) { B(x0, z0, x1, z1, 0, 0.95, 'metal', { faces: [] }); props.push({ type: 'bench', x0, x1, z0, z1, side: side || 1 }); },
    signal(x, z, ry) { B(x - 0.15, z - 0.15, x + 0.15, z + 0.15, 0, 4.6, 'trim', { faces: [] }); props.push({ type: 'signal', x, z, ry: ry || 0 }); },
    laundry(a, b) { props.push({ type: 'laundry', a, b }); },
    plant(x, z) { B(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 0, 1.2, 'crate', { faces: [] }); props.push({ type: 'plant', x, z }); },
    vending(x, z, ry) { solidAt(x, z, ry, 0.55, 0.42, 1.9); props.push({ type: 'vending', x, z, ry: ry || 0 }); },
    cooler(x, z) { B(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0, 1.4, 'crate', { faces: [] }); props.push({ type: 'cooler', x, z }); },
    printer(x, z, ry) { solidAt(x, z, ry, 0.4, 0.35, 1.05); props.push({ type: 'printer', x, z, ry: ry || 0 }); },
    board(x, z, ry, w) { props.push({ type: 'board', x, z, ry: ry || 0, w: w || 2.4 }); },
    roofTank(x, y, z) { cyls.push({ x, z, r: 0.75, h: 1.3, y, mat: 'tank' }); }
  };

  /* ---------------- geometry definition ---------------- */
  function defineSector17() {
    // floors
    floor(-62, -44, -40, 44, 'dirt');
    floor(-40, -44, 22, -28, 'asphalt');
    floor(-40, -10, 18, 10, 'concrete');
    floor(-15, -28, -11, -10, 'concreteDark');
    floor(-5, 10, -1, 30, 'concreteDark');
    floor(-40, 30, 22, 40, 'concreteDark');
    floor(22, -44, 62, -14, 'concrete');
    floor(18, -14, 62, 14, 'asphaltCracked');
    floor(22, 14, 62, 44, 'tile');

    // outer walls
    B(-64, -46, 64, -44, 0, 10, 'concrete');
    B(-64, 44, 64, 46, 0, 10, 'concrete');
    B(-64, -46, -62, 46, 0, 10, 'concrete');
    B(62, -46, 64, 46, 0, 10, 'concrete');

    // building blocks
    B(-40, -28, -15, -10, 0, 8, 'brick');       // N1 warehouse
    B(-11, -28, 18, -10, 0, 7, 'concrete');     // N2 depot
    B(18, -28, 22, -14, 0, 7, 'concrete');      // NE block
    B(-40, 10, -5, 30, 0, 8, 'plaster');        // S1 offices
    B(-1, 10, 18, 30, 0, 7, 'brick2');          // S2 workshop (factory brick)
    B(18, 14, 22, 30, 0, 7, 'brick');           // SE block
    B(-40, 40, 22, 44, 0, 10, 'concrete');      // tunnel back block
    B(-40, 30, 22, 40, 4.2, 5.0, 'roof', { faces: ['ny', 'py'] }); // tunnel roof
    indoor.push([-40, 30, 22, 40, 4.2]);
    // roof parapets (silhouette detail)
    B(-40, -28.4, -15, -28, 8, 8.6, 'trim', { solid: false }); B(-40, -10, -15, -9.6, 8, 8.6, 'trim', { solid: false });
    B(-40, 9.6, -5, 10, 8, 8.6, 'trim', { solid: false });

    // long doors to A yard
    B(21, -44, 23, -40, 0, 6, 'metal'); B(21, -32, 23, -28, 0, 6, 'metal');
    B(21, -40, 23, -32, 4.4, 6, 'metal');

    // tunnel portal into B hall
    B(21, 30, 23, 32, 0, 6, 'concrete'); B(21, 38, 23, 40, 0, 6, 'concrete'); B(21, 32, 23, 38, 3.4, 6, 'concrete');
    // tunnel west portal frame
    B(-41, 30, -40, 31, 0, 5, 'trim'); B(-41, 39, -40, 40, 0, 5, 'trim'); B(-41, 31, -40, 39, 4.2, 5, 'hazard', { solid: false });

    // A yard / mid-east wall with A short and spawn gap
    B(22, -15, 28, -14, 0, 5, 'concrete'); B(32, -15, 52, -14, 0, 5, 'concrete'); B(56, -15, 62, -14, 0, 5, 'concrete');

    // B hall north wall with connector + spawn doors, and roof
    B(22, 14, 27, 15, 0, 6, 'metal'); B(31, 14, 52, 15, 0, 6, 'metal'); B(56, 14, 62, 15, 0, 6, 'metal');
    B(27, 14, 31, 15, 3.4, 6, 'metal'); B(52, 14, 56, 15, 3.4, 6, 'metal');
    B(22, 14, 62, 44, 6, 6.6, 'roof', { faces: ['ny', 'py'] });
    indoor.push([22, 15, 62, 44, 6]);

    /* ---- A site ---- */
    B(40, -34, 48, -26, 0, 1.2, 'metal');                        // deck
    B(40, -34, 48, -33.8, 0, 1.2, 'hazard', { solid: false });
    B(40, -26.2, 48, -26, 0, 1.2, 'hazard', { solid: false });
    [0.3, 0.6, 0.9].forEach((h, i) => B(37.75 + i * 0.75, -32, 38.5 + i * 0.75, -28, 0, h, 'concrete'));
    B(37, -32, 37.75, -28, 0, 0.15, 'concrete', { solid: false });
    crate(46.7, -33.3, 1.4, 1.2, 'crate', 1.2);
    crate(30.75, -39.25, 1.5, 1.5); crate(30.75, -39.25, 1.1, 1.1, 'crate', 1.5);
    crate(35, -23, 2, 1.4);
    crate(53, -37, 2, 1.6, 'crateMil'); crate(52.9, -35.3, 1.4, 1.1);
    B(26, -26, 32, -23.6, 0, 2.6, 'container');
    crate(57, -27, 2, 1.3);
    barrel(48.9, -42); barrel(50, -42.3); barrel(58.8, -18.5);
    crate(40.5, -19, 1.6, 1.2, 'crateMil');

    /* ---- north street ---- */
    B(-28, -41, -24, -39, 0, 1.25, 'car', { faces: [] }); B(-27.3, -40.8, -25, -39.2, 1.25, 1.75, 'car', { faces: [] });
    B(2, -33, 6, -31, 0, 1.25, 'car2', { faces: [] }); B(2.8, -32.8, 5, -31.2, 1.25, 1.75, 'car2', { faces: [] });
    props.push({ type: 'car', x: -26, z: -40, rot: 0, color: 0x6e2a22, model: 'car_audi', len: 4.4 }, { type: 'car', x: 4, z: -32, rot: Math.PI, color: 0x3f5566, model: 'car_vaz', len: 4.16 });
    B(-18, -37, -14, -36.4, 0, 1.1, 'concrete');
    B(10, -42, 10.6, -38, 0, 1.1, 'concrete');
    B(-36, -30, -33.5, -28.5, 0, 1.5, 'container');
    crate(-14.2, -19.4, 1.2, 1.2);           // alley N clutter
    barrel(16.8, -42.6);

    /* ---- mid ---- */
    crate(-29, -2, 2, 1.4); crate(-29.4, -0.4, 1.2, 1.0);
    B(-10, -1.5, -6, 1.5, 0, 1.6, 'concrete');
    crate(3, 5, 2, 1.5, 'crateMil'); crate(4.6, 4.8, 1.2, 1.0);
    crate(9, -7, 2, 1.4);
    crate(-21, 7, 2, 1.4);
    B(13, -3, 14, 3, 0, 1.8, 'concrete');
    barrel(-38.8, 8.6); barrel(16.8, 8.7);

    /* ---- mid-east ---- */
    B(30, -4, 36, -1.6, 0, 2.6, 'container');
    crate(24.75, 4.75, 1.5, 1.3);
    crate(41, 7, 2, 1.5, 'crateMil');
    crate(41, -10, 2, 1.3);

    /* ---- Vanguard spawn ---- */
    crate(59, -11, 2, 1.5, 'crateMil'); crate(59, 11, 2, 1.5, 'crateMil');
    B(60.5, -3, 62, 3, 0, 2.2, 'metal');

    /* ---- B hall ---- */
    [31, 41, 51].forEach(x => { B(x - 0.6, 21.4, x + 0.6, 22.6, 0, 6, 'concrete'); B(x - 0.6, 33.4, x + 0.6, 34.6, 0, 6, 'concrete'); });
    crate(39, 37, 2, 1.4); crate(45, 28, 2, 1.3, 'crateMil'); crate(48.7, 30.7, 1.4, 1.0);
    B(42, 40, 45, 42.5, 0, 1.6, 'container');
    B(56, 36, 60, 42, 0, 2.2, 'metal');
    B(23.5, 24, 24.5, 29, 0, 2.4, 'metal');
    barrel(26.5, 42.6); barrel(60.8, 17.2);

    /* ---- Raven plaza ---- */
    B(-50, -22, -44, -19.6, 0, 2.6, 'container');
    B(-49, 20, -43, 22.4, 0, 2.6, 'container'); B(-48.6, 20.2, -43.4, 22.2, 2.6, 5.2, 'container');
    crate(-44, -34, 2, 1.5); crate(-44, 36, 2, 1.5, 'crateMil');
    barrel(-60.8, -8); barrel(-60.8, 8); barrel(-55, 42.5);

    /* ---- decorative windows / doors on facades ---- */
    function windows(x0, x1, z, face, rows, step) {
      for (let x = x0 + 2; x <= x1 - 3; x += step) rows.forEach(y => {
        const o = face > 0 ? 1 : -1, zw = face > 0 ? z : z - 0.02;
        B(x, zw, x + 1.8, zw + 0.02, y, y + 1.3, 'window', { solid: false, fit: true });
        const zf0 = face > 0 ? z : z - 0.11, zf1 = face > 0 ? z + 0.11 : z;
        B(x - 0.1, zf0, x + 1.9, zf1, y + 1.3, y + 1.44, 'trim', { solid: false });                 // lintel
        B(x - 0.08, zf0, x + 0.02, zf1, y, y + 1.3, 'trim', { solid: false });                      // jambs
        B(x + 1.78, zf0, x + 1.88, zf1, y, y + 1.3, 'trim', { solid: false });
        B(x + 0.86, zw, x + 0.94, zw + (face > 0 ? 0.05 : -0.03) * 1 + (face > 0 ? 0 : 0.05), y, y + 1.3, 'trim', { solid: false }); // mullion
        const zs0 = face > 0 ? z : z - 0.18, zs1 = face > 0 ? z + 0.18 : z;
        B(x - 0.14, zs0, x + 1.94, zs1, y - 0.12, y, 'concrete', { solid: false });               // sill
      });
    }
    windows(-40, -15, -28, -1, [2.4, 5.2], 4);
    windows(-11, 18, -28, -1, [2.4], 5);
    windows(-40, -15, -10, 1, [2.4, 5.2], 4);
    windows(-11, 18, -10, 1, [2.6], 5);
    windows(-40, -5, 10, -1, [2.4, 5.2], 4);
    windows(-1, 18, 10, -1, [2.6], 5);
    // doors
    B(-30, -10, -28.6, -9.94, 0, 2.3, 'door', { solid: false, fit: true });
    B(5, -10, 6.4, -9.94, 0, 2.3, 'door', { solid: false, fit: true });
    B(-20, 9.94, -18.6, 10, 0, 2.3, 'door', { solid: false, fit: true });
    B(-35, -28.06, -33.6, -28, 0, 2.3, 'door', { solid: false, fit: true });
    // pipes along tunnel wall
    cyls.push({ x: -40, z: 39.6, r: 0.18, h: 62, axis: 'x', y: 3.4, mat: 'pipe' });
    cyls.push({ x: -40, z: 39.1, r: 0.12, h: 62, axis: 'x', y: 3.0, mat: 'pipe' });

    /* ---- lamps (baked lighting + glow sprites) ---- */
    for (let x = -34; x <= 18; x += 8) lamp(x, 4.0, 35, 7, 0.6);
    for (let x = 28; x <= 58; x += 10) { lamp(x, 5.8, 20, 9, 0.45); lamp(x, 5.8, 32, 9, 0.45); lamp(x, 5.8, 41, 8, 0.4); }
    lamp(-27, 4.5, -28.2, 9, 0.5); lamp(6, 4.5, -28.2, 9, 0.5);
    lamp(-20, 4.5, -9.8, 9, 0.5); lamp(8, 4.5, -9.8, 9, 0.45); lamp(-25, 4.5, 9.8, 9, 0.45);
    lamp(44, 4.2, -14.8, 9, 0.5); lamp(30, 4.2, -14.2, 7, 0.45); lamp(55, 4.2, 13.8, 8, 0.45);
    lamp(-61.8, 4.5, 0, 12, 0.5); lamp(61.8, 4.5, 0, 12, 0.5, false);
    lamp(-3, 4.5, 29.8, 6, 0.4); lamp(-13, 4.5, -27.8, 6, 0.4);

    /* ---- architectural detail: plinths, string courses, cornices ---- */
    const blds = [[-40, -28, -15, -10, 8], [-11, -28, 18, -10, 7], [-40, 10, -5, 30, 8], [-1, 10, 18, 30, 7], [18, -28, 22, -14, 7], [18, 14, 22, 30, 7]];
    for (const [x0, z0, x1, z1, h] of blds) {
      B(x0 - 0.07, z0 - 0.07, x1 + 0.07, z1 + 0.07, 0, 0.55, 'concreteDark', { solid: false });
      B(x0 - 0.1, z0 - 0.1, x1 + 0.1, z1 + 0.1, 4.25, 4.45, 'concreteDark', { solid: false, faces: ['px', 'nx', 'pz', 'nz', 'py', 'ny'] });
      B(x0 - 0.28, z0 - 0.28, x1 + 0.28, z1 + 0.28, h - 0.35, h, 'trim', { solid: false, faces: ['px', 'nx', 'pz', 'nz', 'py', 'ny'] });
      // downpipes at the corners
      [[x0 - 0.12, z0 - 0.12], [x1 + 0.12, z0 - 0.12], [x0 - 0.12, z1 + 0.12], [x1 + 0.12, z1 + 0.12]].forEach(c => cyls.push({ x: c[0], z: c[1], r: 0.07, h: h - 0.3, y: 0, mat: 'vpipe' }));
      // rooftop clutter (skyline silhouettes)
      const rx = (a) => x0 + (x1 - x0) * a, rz = (a) => z0 + (z1 - z0) * a;
      if (x1 - x0 > 6) {
        B(rx(0.25) - 0.9, rz(0.4) - 0.6, rx(0.25) + 0.9, rz(0.4) + 0.6, h, h + 1.1, 'metal', { solid: false });   // AC unit
        B(rx(0.6) - 0.7, rz(0.6) - 0.7, rx(0.6) + 0.7, rz(0.6) + 0.7, h, h + 1.4, 'roof', { solid: false });      // stair hut
        cyls.push({ x: rx(0.8), z: rz(0.3), r: 0.22, h: 1.6, y: h, mat: 'vpipe' });                            // vent stack
        cyls.push({ x: rx(0.42), z: rz(0.75), r: 1.1, h: 1.7, y: h + 1.1, mat: 'tank' });                      // water tank
        [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]].forEach(l => B(rx(0.42) + l[0] - 0.06, rz(0.75) + l[1] - 0.06, rx(0.42) + l[0] + 0.06, rz(0.75) + l[1] + 0.06, h, h + 1.1, 'trim', { solid: false }));
        cyls.push({ x: rx(0.1), z: rz(0.15), r: 0.04, h: 4, y: h, mat: 'vpipe' });                             // antenna mast
      }
    }
    // A-deck railings
    for (let x = 40.1; x <= 48; x += 1.3) { B(x, -34, x + 0.06, -33.94, 1.2, 2.2, 'trim', { solid: false }); B(x, -26.06, x + 0.06, -26, 1.2, 2.2, 'trim', { solid: false }); }
    B(40, -34, 48, -33.94, 2.12, 2.2, 'hazard', { solid: false }); B(40, -26.06, 48, -26, 2.12, 2.2, 'hazard', { solid: false });
    // skylights in the B hall roof (bright panels + cool light below)
    skylights.push([34, 27], [46, 27], [34, 38], [46, 38]);
    for (const [x, z] of skylights) { lamp(x, 5.8, z, 8, 0.55, false); lamps[lamps.length - 1].sky = true; }
    /* ---- classic level dressing ---- */
    const band = (x0, z0, x1, z1) => B(x0, z0, x1, z1, 0.55, 1.4, 'paintLow', { solid: false, faces: ['px', 'nx', 'pz', 'nz', 'py'] });
    band(-40.06, 9.94, -20.1, 10); band(-18.5, 9.94, -5, 10); band(-40.06, 30, -5, 30.06); band(-11, -10, 4.9, -9.94); band(6.5, -10, 18, -9.94); band(-11, -28.06, 18, -28);   // S1 / N2
    // B hall interior wainscot (split at the doors)
    band(22, 15, 27, 15.06); band(31, 15, 52, 15.06); band(56, 15, 61.94, 15.06); band(61.94, 15, 62, 44); band(22, 43.94, 62, 44); band(22, 15, 22.06, 30); band(22, 40, 22.06, 44);
    // tread plate on the A deck top and machinery
    B(40, -34, 48, -26, 1.2, 1.205, 'plate', { solid: false, faces: ['py'] });
    B(56, 36, 60, 42, 2.2, 2.205, 'plate', { solid: false, faces: ['py'] });
    B(60.5, -3, 62, 3, 2.2, 2.205, 'plate', { solid: false, faces: ['py'] });
    // road markings along North Street and stop line at the long doors
    for (let x = -38; x < 16; x += 4) B(x, -36.08, x + 2, -35.92, 0, 0.006, 'roadLine', { solid: false, faces: ['py'], fit: true });
    B(17.6, -43.8, 17.9, -28.2, 0, 0.006, 'roadLine', { solid: false, faces: ['py'], fit: true });
    for (let z = -12; z <= 12; z += 3) B(48, z - 0.06, 51, z + 0.06, 0, 0.006, 'roadLine', { solid: false, faces: ['py'], fit: true }); // spawn bays
    // painted site boundaries
    for (const st of [[36, -40, 50, -22], [34, 24, 52, 42]]) {
      const [x0, z0, x1, z1] = st, w = 0.14;
      B(x0, z0, x1, z0 + w, 0, 0.007, 'siteLine', { solid: false, faces: ['py'], fit: true }); B(x0, z1 - w, x1, z1, 0, 0.007, 'siteLine', { solid: false, faces: ['py'], fit: true });
      B(x0, z0, x0 + w, z1, 0, 0.007, 'siteLine', { solid: false, faces: ['py'], fit: true }); B(x1 - w, z0, x1, z1, 0, 0.007, 'siteLine', { solid: false, faces: ['py'], fit: true });
    }
    // steel door frames around every opening (jambs + header)
    const frameX = (x0, x1, z0, z1, h) => { B(x0 - 0.2, z0 - 0.08, x0 + 0.02, z1 + 0.08, 0, h + 0.15, 'trim', { solid: false }); B(x1 - 0.02, z0 - 0.08, x1 + 0.2, z1 + 0.08, 0, h + 0.15, 'trim', { solid: false }); B(x0 - 0.2, z0 - 0.08, x1 + 0.2, z1 + 0.08, h, h + 0.18, 'trim', { solid: false }); };
    const frameZ = (z0, z1, x0, x1, h) => { B(x0 - 0.08, z0 - 0.2, x1 + 0.08, z0 + 0.02, 0, h + 0.15, 'trim', { solid: false }); B(x0 - 0.08, z1 - 0.02, x1 + 0.08, z1 + 0.2, 0, h + 0.15, 'trim', { solid: false }); B(x0 - 0.08, z0 - 0.2, x1 + 0.08, z1 + 0.2, h, h + 0.18, 'trim', { solid: false }); };
    frameX(27, 31, 14, 15, 3.4); frameX(52, 56, 14, 15, 3.4);
    frameZ(32, 38, 21, 23, 3.4); frameZ(-40, -32, 21, 23, 4.4);
    B(27.8, -15.1, 28.05, -13.9, 0, 5.1, 'hazard', { solid: false }); B(31.95, -15.1, 32.2, -13.9, 0, 5.1, 'hazard', { solid: false }); // A short posts
    B(51.8, -15.1, 52.05, -13.9, 0, 5.1, 'hazard', { solid: false }); B(55.95, -15.1, 56.2, -13.9, 0, 5.1, 'hazard', { solid: false });
    // manholes and drains
    [[-30, -33], [6, -38], [28, 2], [-20, 4], [40, -34.5]].forEach(([x, z]) => B(x - 0.5, z - 0.5, x + 0.5, z + 0.5, 0, 0.006, 'manhole', { solid: false, faces: ['py'], fit: true }));
    [[-12.4, -27.6], [-2.5, 29.5], [24, -13.5], [55, 13.5], [-39.5, 30.6]].forEach(([x, z]) => B(x - 0.45, z - 0.2, x + 0.45, z + 0.2, 0, 0.006, 'drain', { solid: false, faces: ['py'], fit: true }));
    /* ---- sandbag positions & puddles ---- */
    sandbags(33.2, -29.5, 34.2, -26.5, 1.05);
    sandbags(46, 4.2, 49, 5.2, 1.05);
    sandbags(-46.5, -6, -45.5, -2.5, 1.05);
    sandbags(27, 31, 28, 34, 1.05);
    [[-20, -33, 2.4, 1.5], [12, -40, 3, 1.8], [30, 9, 2.2, 1.6], [-30, 4, 2, 1.3], [52, -30, 2.6, 1.6], [-52, 14, 3, 2]].forEach(p => props.push({ type: 'puddle', x: p[0], z: p[1], w: p[2], d: p[3] }));
    /* ---- painted decals ---- */
    decals.push({ tex: () => BV.Textures.stencil('A', 'rgba(232,190,60,0.9)'), pos: [44, 0.02, -38], n: [0, 1, 0], size: 4 });
    decals.push({ tex: () => BV.Textures.stencil('A', 'rgba(232,190,60,0.9)'), pos: [35, 2.6, -13.94], n: [0, 0, 1], size: 2.4 });
    decals.push({ tex: () => BV.Textures.stencil('A', 'rgba(232,190,60,0.9)'), pos: [20.94, 2.6, -42], n: [-1, 0, 0], size: 2.2 });
    decals.push({ tex: () => BV.Textures.stencil('B', 'rgba(232,190,60,0.9)'), pos: [43, 0.02, 33], n: [0, 1, 0], size: 4 });
    decals.push({ tex: () => BV.Textures.stencil('B', 'rgba(232,190,60,0.9)'), pos: [29, 4.6, 13.94], n: [0, 0, -1], size: 2.2 });
    decals.push({ tex: () => BV.Textures.stencil('B', 'rgba(232,190,60,0.9)'), pos: [20.94, 2.2, 31], n: [-1, 0, 0], size: 1.6 });
    decals.push({ tex: () => BV.Textures.emblem('RAVEN'), pos: [-61.94, 3, -14], n: [1, 0, 0], size: 4 });
    decals.push({ tex: () => BV.Textures.emblem('VANGUARD'), pos: [61.94, 3.2, 8], n: [-1, 0, 0], size: 3.6 });
    decals.push({ tex: () => BV.Textures.sign(['SECTOR-17', 'FREIGHT YARD 4'], '#2a2f2a', '#d8cfa8'), pos: [-39.94, 4.6, 0], n: [-1, 0, 0], size: 5, h: 1.25 });
    decals.push({ tex: () => BV.Textures.sign(['NO ENTRY', 'AUTHORISED STAFF'], '#8a2b1f', '#eadfc0'), pos: [61.94, 3.4, -8], n: [-1, 0, 0], size: 3.6, h: 0.9 });
    decals.push({ tex: () => BV.Textures.sign(['TUNNEL 2', 'HEADROOM 4.2 M'], '#c99a22', '#1b1b18'), pos: [-39.0, 4.6, 35], n: [-1, 0, 0], size: 4, h: 0.6 });

    /* ---- v6.12: more lights and set dressing ---- */
    const post = (x, z, hx, hz, y) => {   // street lamp: pole at (x,z), head overhanging at (hx,hz)
      B(x - 0.12, z - 0.12, x + 0.12, z + 0.12, 0, y + 0.3, 'trim', { faces: [] });
      props.push({ type: 'lamppost', x, z, hx, hz, h: y + 0.3 }); lamp(hx, y, hz, 13, 0.72);
    };
    post(-31, -28.85, -31, -30.4, 6.0); post(9, -28.85, 9, -30.4, 6.0);
    post(-12, -43.35, -12, -41.8, 6.0); post(4, -43.35, 4, -41.8, 6.0);
    post(-39.6, -9.6, -38.5, -8.7, 5.6); post(17.6, -9.6, 16.5, -8.7, 5.2);
    // floodlight masts (white): Raven docks and the A yard
    const mast = (x, z, dx, dz) => {
      B(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0, 9.4, 'trim', { faces: [] });
      props.push({ type: 'mast', x, z, dx, dz, h: 9.4 });
      lamp(x + dx * 1.4, 8.6, z + dz * 1.4, 17, 0.8, 'white'); lamps[lamps.length - 1].noFix = true;
      beacons.push([x, 9.75, z]);
    };
    mast(-60.6, -26, 1, 0); mast(-60.6, 26, 1, 0); mast(60.9, -42.9, -0.7, 0.7);
    // caged bulkhead lights over the doors
    for (const [x, z] of [[-29.3, -9.8], [5.7, -9.8], [-19.3, 9.8], [-34.3, -28.2]]) { lamp(x, 2.85, z, 5.5, 0.55); lamps[lamps.length - 1].wall = true; }
    // festoon lights strung across mid
    for (const [x, za, zb, y] of [[-34, -9.8, 9.8, 5.4], [-24.5, -9.8, 9.8, 5.6], [-2, -9.8, 9.8, 5.2], [10.5, -9.8, 9.8, 5.0]]) {
      props.push({ type: 'festoon', a: [x, y, za], b: [x + 1.5, y, zb], sag: 1.0 });
      for (const t of [0.25, 0.5, 0.75]) { lamp(x + 1.5 * t, y - 1.0 * Math.sin(t * Math.PI) - 0.2, za + (zb - za) * t, 6, 0.28); Object.assign(lamps[lamps.length - 1], { noFix: true, fest: true }); }
    }
    // red obstruction beacons on the rooftop antennas
    for (const [x0, z0, x1, z1, h] of blds) if (x1 - x0 > 6) beacons.push([x0 + (x1 - x0) * 0.1, h + 4.05, z0 + (z1 - z0) * 0.15]);
    // tunnel: green emergency exit lights at both portals
    lamp(-39.2, 3.6, 31.0, 4, 0.3, false); lamps[lamps.length - 1].exit = true;
    lamp(20.8, 3.6, 31.0, 4, 0.3, false); lamps[lamps.length - 1].exit = true;
    // dumpsters against the north-street facades and in mid
    const dumpster = (x, z, ry) => { const along = Math.abs(Math.sin(ry)) < 0.5, hx = along ? 1.05 : 0.68, hz = along ? 0.68 : 1.05; B(x - hx, z - hz, x + hx, z + hz, 0, 1.32, 'metal', { faces: [] }); props.push({ type: 'dumpster', x, z, ry }); };
    dumpster(-9, -28.75, 0); dumpster(14.5, -28.75, 0); dumpster(-30, 9.25, Math.PI);
    // forklift parked in the A yard corner
    B(57.95, -42.4, 59.25, -39.1, 0, 2.2, 'metal', { faces: [] }); props.push({ type: 'forklift', x: 58.6, z: -40.7, ry: 0 });
    // diesel generator and cable drum on the Raven docks, pipe stack by the south wall
    B(-59.5, -43.95, -56.5, -42.2, 0, 1.75, 'metal', { faces: [] }); props.push({ type: 'generator', x: -58, z: -43.05 });
    B(-38.3, -43.95, -36.9, -42.3, 0, 1.5, 'crate', { faces: [] }); props.push({ type: 'drum', x: -37.6, z: -43.1 });
    B(-53.2, 42.2, -46.8, 43.95, 0, 0.95, 'metal', { faces: [] }); props.push({ type: 'pipes', x0: -53, x1: -47, z: 43.05 });
    // scaffolding on the N1 warehouse front (poles solid, planks walk-under)
    for (const x of [-24, -20, -16]) for (const z of [-29.25, -28.15]) B(x - 0.05, z - 0.05, x + 0.05, z + 0.05, 0, 7.4, 'trim', { faces: [] });
    props.push({ type: 'scaffold', x0: -24, x1: -16, z0: -29.25, z1: -28.15, levels: [2.3, 4.6, 6.9] });
    // B hall: storage rack on the south wall, workbench on the east wall
    B(31, 42.7, 37, 43.95, 0, 2.8, 'metal', { faces: [] }); props.push({ type: 'rack', x0: 31, x1: 37, z0: 42.7, z1: 43.95 });
    B(61.0, 21.5, 61.95, 25, 0, 0.95, 'metal', { faces: [] }); props.push({ type: 'bench', x0: 61.0, x1: 61.95, z0: 21.5, z1: 25 });
  }

  /* ---------------- gameplay data ---------------- */
  /* ================= HARBOR-9: night container port ================= */
  function defineHarbor() {
    const cont = (x, z, alongZ, lvl, y0) => { const y = (y0 || 0) + (lvl || 0) * 2.6, hx = alongZ ? 1.22 : 3.05, hz = alongZ ? 3.05 : 1.22; B(x - hx, z - hz, x + hx, z + hz, y, y + 2.6, 'container'); };
    const post = (x, z, warm) => { B(x - 0.13, z - 0.13, x + 0.13, z + 0.13, 0, 8, 'metal', { solid: true }); B(x - 0.5, z - 0.25, x + 0.5, z + 0.25, 7.8, 8.05, 'trim', { solid: false }); lamp(x, 7.6, z, 17, 1.5, warm !== false); };
    const crane = (cx) => {   // gantry crane straddling the quay: four legs (solid cover), beams overhead
      for (const lx of [cx - 5, cx + 5]) for (const lz of [-42, -32]) B(lx - 0.6, lz - 0.6, lx + 0.6, lz + 0.6, 0, 16, 'hazard');
      B(cx - 5.6, -42.6, cx + 5.6, -31.4, 15.2, 16.6, 'metal', { solid: false });
      B(cx - 1.5, -60, cx + 1.5, -24, 16.6, 18.2, 'metal', { solid: false });   // boom out over the water
      B(cx - 2.4, -38, cx + 2.4, -34, 12.6, 15.2, 'container', { solid: false }); // operator cab
    };
    // floors
    floor(-62, -44, 62, -26, 'concrete');
    floor(-62, -26, 62, 20, 'asphalt');
    floor(-62, 20, 30, 44, 'asphaltCracked');
    floor(30, 22, 54, 44, 'concrete');
    floor(54, 20, 62, 44, 'asphaltCracked'); floor(30, 20, 54, 22, 'asphaltCracked');
    // perimeter: quay edge railing over the water (north), port fence walls elsewhere
    B(-64, -44.6, 64, -44, 0, 1.05, 'trim');
    B(-64, -45.4, 64, -44.6, -1.8, 0, 'concrete', { solid: false });
    B(-64, 44, 64, 46, 0, 8, 'concreteDark');
    B(-64, -46, -62, 46, 0, 8, 'concreteDark');
    B(62, -46, 64, 46, 0, 8, 'concreteDark');
    for (let x = -58; x <= 58; x += 8) B(x - 0.22, -43.6, x + 0.22, -43.15, 0, 0.6, 'metal', { solid: false });   // bollards
    // quay: two gantry cranes (the east one stands over site A)
    crane(-12); crane(44);
    // quay cover
    cont(-34, -37, false); cont(-34, -37, false, 1); crate(-26, -32, 1.4, 1.4); crate(-24.6, -32, 1.4, 1.4); crate(-25.3, -32, 1.3, 1.3, 'crate', 1.4);
    cont(8, -39, false); cont(14, -32, true); crate(22, -38, 1.5, 1.5, 'crateMil');
    // site A (north-east quay)
    cont(41, -29, false); crate(48, -37, 1.6, 1.6, 'crateMil'); crate(48, -35.4, 1.6, 1.6, 'crateMil'); cont(36, -38, true);
    // container yard: three rows with gaps for the lanes, single and double stacks
    for (const [x, two] of [[-31, 0], [-21, 0], [-11, 1], [3, 0], [13, 1], [23, 0]]) { cont(x, -19.5, false); if (two) cont(x, -19.5, false, 1); }
    for (const [x, two] of [[-27, 1], [-13, 0], [-1, 1], [11, 0], [24, 1]]) { cont(x, -5.5, false); if (two) cont(x, -5.5, false, 1); }
    for (const [x, two] of [[-31, 0], [-19, 1], [-5, 0], [7, 1], [19, 0]]) { cont(x, 9.5, false); if (two) cont(x, 9.5, false, 1); }
    cont(-6, 1.8, true); cont(16, 2.2, true); crate(30, -6, 1.6, 1.6); crate(31.6, -6, 1.6, 1.6); crate(30.8, -6, 1.4, 1.4, 'crate', 1.6);
    // south: road to the warehouse, offices and a guard booth
    B(-20, 28, -6, 40, 0, 6, 'plaster'); B(-20, 27.6, -6, 28, 5.6, 6.4, 'trim', { solid: false });
    B(-44, -14, -40, -10, 0, 3, 'metal'); B(-44.3, -14.3, -39.7, -9.7, 3, 3.3, 'roof', { solid: false });
    cont(-36, 26, false); cont(4, 34, true); crate(12, 26, 1.5, 1.5); crate(13.5, 26, 1.5, 1.5);
    // warehouse = site B: walls with three doors, roof, racks and crates inside
    B(30, 22, 38, 22.5, 0, 7, 'brick2'); B(44, 22, 54, 22.5, 0, 7, 'brick2'); B(38, 22, 44, 22.5, 4.2, 7, 'brick2');
    B(30, 22, 30.5, 27, 0, 7, 'brick2'); B(30, 32, 30.5, 44, 0, 7, 'brick2'); B(30, 27, 30.5, 32, 4.2, 7, 'brick2');
    B(53.5, 22, 54, 33, 0, 7, 'brick2'); B(53.5, 37, 54, 44, 0, 7, 'brick2'); B(53.5, 33, 54, 37, 4.2, 7, 'brick2');
    B(30, 22, 54, 44, 7, 7.4, 'roof', { faces: ['ny', 'py'] }); indoor.push([30, 22, 54, 44, 7]);
    B(39, 31.5, 47, 32.5, 0, 2.6, 'metal'); B(39, 37.5, 47, 38.5, 0, 2.6, 'metal');
    crate(35, 26, 1.6, 1.6, 'crateMil'); crate(35, 27.6, 1.6, 1.6, 'crateMil'); crate(35, 26.8, 1.5, 1.5, 'crateMil', 1.6);
    cont(48, 41, false); crate(50, 27, 1.6, 1.6); crate(38, 41.5, 1.5, 1.5);
    // Vanguard pier and Raven docks cover
    crate(52, -14, 1.6, 1.6, 'crateMil'); cont(58, 14, true); crate(-50, 12, 1.6, 1.6); cont(-52, -24, false);
    // sodium street lamps (and a few cold floodlights on the cranes)
    for (const [x, z] of [[-48, -30], [-24, -28], [0, -28], [24, -28], [-40, 0], [-18, -12], [6, -12], [30, 0], [-30, 18], [-4, 18], [22, 18], [-50, 34], [14, 38], [58, 0], [58, 28]]) post(x, z);
    lamp(-12, 14, -37, 22, 1.2, 'white'); lamp(44, 14, -37, 22, 1.2, 'white');   // white crane floodlights (blue ones read as Vanguard)
    lamp(36, 6.5, 28, 12, 1.0); lamp(48, 6.5, 28, 12, 1.0); lamp(36, 6.5, 38, 12, 1.0); lamp(48, 6.5, 38, 12, 1.0);
    /* ---- v6.13: more lights and set dressing ---- */
    for (const cx of [-12, 44]) { beacons.push([cx, 18.45, -24.2], [cx, 18.45, -59.8]); for (const lx of [cx - 5, cx + 5]) beacons.push([lx, 16.85, -42], [lx, 16.85, -32]); }
    X.mast(-61, -30, 0.8, 0.6); X.mast(-61, 34, 0.8, -0.6); X.mast(61, 41, -0.8, -0.6);
    X.wall(41, 4.7, 21.75, 7, 0.6); X.wall(29.75, 4.7, 29.5, 7, 0.6); X.wall(54.25, 4.7, 35, 7, 0.6);          // warehouse doors
    X.wall(-13, 3.0, 27.75, 6, 0.55); X.wall(-5.75, 3.0, 34, 6, 0.55); X.wall(-39.75, 2.6, -12, 5, 0.5);        // offices, guard booth
    X.exit(30.6, 3.5, 29.5, 'z'); X.exit(53.4, 3.5, 35, 'z');
    X.rack(31, 37, 42.7, 43.95); X.rack(39.5, 43.5, 42.7, 43.95); X.bench(52.5, 53.45, 23.2, 26.4, 1);           // warehouse inside
    X.forklift(59.5, 39.8, 0); X.forklift(36, 21, Math.PI / 2);
    X.dumpster(-20.72, 33, Math.PI / 2); X.dumpster(-23, 39.3, 0);
    X.generator(34, -43.05, 0); X.drum(-30, -42.8); X.pipes(-46, -40, 43.05); X.drum(-37, 43.1);
    // navigation grid: points every 3 m clear of solid boxes, plus the doors
    const free = (x, z) => !boxes.some(b => b.solid && x > b.min[0] - 0.7 && x < b.max[0] + 0.7 && z > b.min[2] - 0.7 && z < b.max[2] + 0.7 && b.min[1] < 1.8 && b.max[1] > 0.2);
    const wp = [];
    for (let x = -60; x <= 60; x += 3) for (let z = -42; z <= 42; z += 3) if (free(x, z)) wp.push([x, z]);
    for (const p of [[41, 22.2], [41, 20.5], [41, 24], [30.2, 29.5], [28.5, 29.5], [32, 29.5], [53.8, 35], [55.5, 35], [52, 35]]) wp.push(p);
    Object.assign(data, HARBOR);
    data.waypoints = wp;
  }
  /* ================= RAILYARD-12: freight rail yard at night (v6, three sites) =================
     224 x 156 m. Five tracks run west-east through the middle with parked wagons (corridors, with gaps to cross);
     a footbridge 6 m up crosses every track. Raven start in the west yard, Vanguard in the east depot.
     A = freight shed (north-east), B = station platforms (south-east), C = tank train and fuel depot (centre-east). */
  function defineRailyard() {
    // freight vehicles (real models from the railroad pack once loaded): invisible collision with each vehicle's real size
    const KIND = { tank: [9.6, 4.5], gondola: [9.4, 2.6], flat: [9.4, 1.5], diesel: [20.4, 4.7] };   // diesel = EMD SD40 (Heataker), real length   // tank car, open gondola, low-sided wagon, green two-section diesel (one section)
    const wagon = (x, z, kind) => {
      const [len, h] = KIND[kind];
      B(x - len / 2, z - 1.6, x + len / 2, z + 1.6, 0, h, 'car', { faces: [] });   // 'car': invisible, and no wall dressing along it
      props.push({ type: 'wagon', x, z, kind, len, h });
    };
    const post = (x, z, warm) => { B(x - 0.13, z - 0.13, x + 0.13, z + 0.13, 0, 8, 'metal', { solid: true }); B(x - 0.5, z - 0.25, x + 0.5, z + 0.25, 7.8, 8.05, 'trim', { solid: false }); lamp(x, 7.6, z, 18, 1.5, warm !== false); };
    const mast = (x, z) => { B(x - 0.35, z - 0.35, x + 0.35, z + 0.35, 0, 16, 'metal'); B(x - 1.6, z - 0.4, x + 1.6, z + 0.4, 15.6, 16.4, 'trim', { solid: false }); lamp(x, 15.4, z, 30, 1.3, 'white'); };
    const hut = (x0, z0, x1, z1, h, mat, door) => {   // small building with one door gap (door: 'n'|'s'|'e'|'w')
      const t = 0.4, dw = 2.2, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const wall = (a0, b0, a1, b1, gapAlongX, mid) => {
        if (mid === null) { B(a0, b0, a1, b1, 0, h, mat); return; }
        if (gapAlongX) { B(a0, b0, mid - dw / 2, b1, 0, h, mat); B(mid + dw / 2, b0, a1, b1, 0, h, mat); B(mid - dw / 2, b0, mid + dw / 2, b1, 2.6, h, mat); }
        else { B(a0, b0, a1, mid - dw / 2, 0, h, mat); B(a0, mid + dw / 2, a1, b1, 0, h, mat); B(a0, mid - dw / 2, a1, mid + dw / 2, 2.6, h, mat); }
      };
      wall(x0, z0, x1, z0 + t, true, door === 'n' ? cx : null); wall(x0, z1 - t, x1, z1, true, door === 's' ? cx : null);
      wall(x0, z0, x0 + t, z1, false, door === 'w' ? cz : null); wall(x1 - t, z0, x1, z1, false, door === 'e' ? cz : null);
      B(x0 - 0.3, z0 - 0.3, x1 + 0.3, z1 + 0.3, h, h + 0.35, 'roof', { faces: ['ny', 'py'] }); indoor.push([x0, z0, x1, z1, h]);
    };
    // ---- ground: road (north), ballast yard (tracks), station concrete (south)
    floor(-112, -78, 112, -32, 'asphalt');
    floor(-112, -32, 112, 32, 'dirt');
    floor(-112, 32, 112, 78, 'concrete');
    // ---- perimeter walls
    B(-114, -80, 114, -78, 0, 7, 'concreteDark'); B(-114, 78, 114, 80, 0, 7, 'concreteDark');
    B(-114, -80, -112, 80, 0, 7, 'concreteDark'); B(112, -80, 114, 80, 0, 7, 'concreteDark');
    // ---- five tracks: rails (decoration) and parked wagons with gaps to cross north-south
    const TR = [-24, -12, 0, 12, 24];
    for (const z of TR) { B(-112, z - 0.8, 112, z - 0.66, 0, 0.16, 'metal', { solid: false }); B(-112, z + 0.66, 112, z + 0.8, 0, 0.16, 'metal', { solid: false }); }
    const W = {   // [x, kind] per track: locomotives at the head of some trains, wagon types mixed for cover of different heights
      '-24': [[-92, 'diesel'], [-77, 'tank'], [-40, 'gondola'], [-26, 'tank'], [6, 'flat'], [36, 'tank'], [70, 'tank']],
      '-12': [[-84, 'tank'], [-55, 'gondola'], [-4, 'tank'], [22, 'flat'], [58, 'tank'], [86, 'diesel']],
      '0':   [[-96, 'tank'], [-66, 'gondola'], [-30, 'tank'], [36, 'tank'], [50, 'tank'], [80, 'diesel']],
      '12':  [[-88, 'flat'], [-52, 'tank'], [-18, 'tank'], [16, 'gondola'], [64, 'tank']],
      '24':  [[-94, 'diesel'], [-70, 'tank'], [-38, 'gondola'], [-4, 'tank'], [28, 'tank'], [74, 'flat'], [88, 'tank']]
    };
    for (const z of TR) for (const [x, kind] of W[String(z)]) wagon(x, z, kind);
    // ---- footbridge over the tracks (x = -10): deck 6 m up, stairs at both ends (players only)
    const BX = -10, deck = 6;
    B(BX - 1.6, -32, BX + 1.6, 32, deck - 0.4, deck, 'metal');
    B(BX - 1.7, -32, BX - 1.6, 32, deck, deck + 1.1, 'trim', { solid: false }); B(BX + 1.6, -32, BX + 1.7, 32, deck, deck + 1.1, 'trim', { solid: false });
    for (const z of [-28, -6, 6, 28]) B(BX - 1.5, z - 0.4, BX + 1.5, z + 0.4, 0, deck - 0.4, 'metal');   // pillars
    for (let i = 0; i < 15; i++) {   // stairs: 0.4 m per step
      const h = (i + 1) * 0.4, d = 0.55;
      B(BX - 1.4, -32 - (15 - i) * d, BX + 1.4, -32 - (14 - i) * d, 0, h, 'concrete');
      B(BX - 1.4, 32 + (14 - i) * d, BX + 1.4, 32 + (15 - i) * d, 0, h, 'concrete');
    }
    // ---- site A: freight shed (north-east), doors west and south, racks and crates inside
    const Ax0 = 54, Az0 = -72, Ax1 = 92, Az1 = -40, Ah = 8;
    B(Ax0, Az0, Ax1, Az0 + 0.5, 0, Ah, 'brick2'); B(Ax1 - 0.5, Az0, Ax1, Az1, 0, Ah, 'brick2');
    B(Ax0, Az0, Ax0 + 0.5, -60, 0, Ah, 'brick2'); B(Ax0, -54, Ax0 + 0.5, Az1, 0, Ah, 'brick2'); B(Ax0, -60, Ax0 + 0.5, -54, 4.4, Ah, 'brick2');
    B(Ax0, Az1 - 0.5, 68, Az1, 0, Ah, 'brick2'); B(76, Az1 - 0.5, Ax1, Az1, 0, Ah, 'brick2'); B(68, Az1 - 0.5, 76, Az1, 4.4, Ah, 'brick2');
    B(Ax0, Az0, Ax1, Az1, Ah, Ah + 0.4, 'roof', { faces: ['ny', 'py'] }); indoor.push([Ax0, Az0, Ax1, Az1, Ah]);
    for (const x of [62, 82]) B(x - 0.5, -66, x + 0.5, -50, 0, 2.8, 'metal');   // racks
    crate(72, -62, 1.6, 1.6, 'crateMil'); crate(73.6, -62, 1.6, 1.6, 'crateMil'); crate(72.8, -62, 1.5, 1.5, 'crateMil', 1.6);
    crate(60, -46, 1.6, 1.6); crate(86, -46, 1.6, 1.6); crate(86, -68, 1.6, 1.6, 'crate'); crate(72, -48, 1.4, 1.4);
    // loading dock and lorries' cover outside A
    crate(46, -50, 1.6, 1.6); crate(46, -48.4, 1.6, 1.6); B(36, -60, 48, -57, 0, 3.2, 'container');
    // ---- site B: station platforms (south-east) under a canopy, ticket hall behind
    B(48, 36, 96, 37, 0, 0.9, 'concrete');                                  // platform edge wall (cover towards the tracks)
    for (const x of [52, 62, 72, 82, 92]) B(x - 0.25, 44 - 0.25, x + 0.25, 44 + 0.25, 0, 5, 'metal');   // canopy pillars
    B(48, 38, 96, 50, 5, 5.3, 'roof', { solid: false });
    for (const [x, z] of [[57, 41], [67, 46], [77, 41], [87, 46]]) B(x - 1.4, z - 0.35, x + 1.4, z + 0.35, 0, 0.8, 'crate');   // benches
    crate(60, 48, 1.6, 1.6, 'crateMil'); crate(84, 40, 1.6, 1.6); crate(84, 41.6, 1.6, 1.6);
    hut(60, 56, 90, 72, 6, 'plaster', 'n');                                 // ticket hall (door towards the platforms)
    crate(70, 64, 1.6, 1.6); crate(80, 62, 1.6, 1.6, 'crateMil');
    // ---- site C: tank train (on track 0) and fuel depot tanks (centre-east)
    for (const [x, z] of [[40, -6.5], [46, 6.5]]) B(x - 2.2, z - 2.2, x + 2.2, z + 2.2, 0, 4.5, 'metal');   // fuel tanks
    crate(30, -5, 1.6, 1.6, 'crateMil'); crate(56, 5, 1.6, 1.6); B(52, -7, 54, -5, 0, 1.2, 'concrete');
    // ---- Raven west yard: sheds, crates and a container stack
    hut(-104, -60, -84, -44, 5, 'brick2', 'e'); hut(-104, 44, -86, 60, 5, 'plaster', 'e');
    crate(-80, -36, 1.6, 1.6); crate(-80, -34.4, 1.6, 1.6); B(-96, 34, -90, 40, 0, 2.6, 'container');
    crate(-70, 40, 1.6, 1.6, 'crateMil'); crate(-62, -40, 1.6, 1.6);
    // ---- middle north road and south yard cover
    hut(-56, -70, -36, -54, 5, 'brick2', 's');                             // maintenance shed
    hut(-30, 50, -10, 66, 5, 'plaster', 'n');                              // workers' hut
    B(-4, -60, 8, -57, 0, 2.6, 'container'); B(14, -52, 17, -40, 0, 2.6, 'container'); B(-26, -46, -14, -43, 0, 2.6, 'container');
    B(0, 42, 12, 45, 0, 2.6, 'container'); B(20, 56, 23, 68, 0, 2.6, 'container'); crate(30, 40, 1.6, 1.6); crate(-40, 40, 1.6, 1.6);
    // ---- Vanguard east depot
    crate(100, -20, 1.6, 1.6, 'crateMil'); crate(100, 20, 1.6, 1.6, 'crateMil'); B(98, -4, 104, -1, 0, 2.6, 'container');
    // ---- lights: sodium posts on the road and platforms, white floodlight masts over the yard
    for (const x of [-96, -72, -48, -24, 0, 24, 48, 100]) post(x, -34);
    for (const x of [-96, -72, -48, -24, 0, 24, 100]) post(x, 34);
    for (const x of [-80, -40, 0, 40, 80]) post(x, -74), post(x, 74);
    for (const [x, z] of [[-60, -18], [-20, 18], [20, -18], [60, 18], [90, -6]]) mast(x, z);
    lamp(64, 6.5, -64, 14, 1.0); lamp(82, 6.5, -64, 14, 1.0); lamp(64, 6.5, -48, 14, 1.0); lamp(82, 6.5, -48, 14, 1.0);   // inside A
    lamp(60, 4.6, 43, 12, 1.0); lamp(76, 4.6, 43, 12, 1.0); lamp(92, 4.6, 43, 12, 1.0);                                // canopy B
    /* ---- v6.13: more lights and set dressing ---- */
    for (const [x, z] of [[-60, -18], [-20, 18], [20, -18], [60, 18], [90, -6]]) beacons.push([x, 16.6, z]);
    for (const [x, z, ry] of [[-62, -21.7, 0], [-62, 2.3, 0], [62, 21.7, Math.PI], [62, -2.3, Math.PI], [40, 14.3, Math.PI], [-36, -9.7, 0]]) X.signal(x, z, ry);
    X.wall(53.7, 5.0, -57, 7, 0.6); X.wall(72, 5.0, -39.7, 7, 0.6); X.wall(75, 3.3, 55.7, 6, 0.55);
    X.wall(-46, 3.3, -53.7, 6, 0.55); X.wall(-20, 3.3, 49.7, 6, 0.55); X.wall(-83.7, 3.3, -52, 6, 0.55); X.wall(-85.7, 3.3, 52, 6, 0.55);
    X.exit(54.6, 3.8, -57, 'z'); X.exit(72, 3.8, -40.6, 'x');
    X.forklift(64, -44.6, Math.PI / 2); X.rack(56, 61, -71.45, -70.2); X.bench(91.0, 91.45, -70, -66, 1);       // shed A
    X.bench(-55.55, -54.6, -66.5, -62.5, -1); X.rack(-50, -44, -69.6, -68.35); X.generator(-38.5, -68.5, 0);  // maintenance shed
    X.generator(-110.2, -40, Math.PI / 2); X.pipes(-30, -24, -76.9); X.drum(-20, -77.0); X.drum(-18.4, -77.0);
    X.dumpster(91.45, 64, Math.PI / 2); X.dumpster(-8.6, 58, Math.PI / 2);
    for (const x of [57, 67, 77, 87]) X.festoon([x, 4.8, 38.2], [x + 10, 4.8, 38.2], 0.6);
    // ---- navigation grid: every 3 m clear of solid boxes, plus the doors
    const free = (x, z) => !boxes.some(b => b.solid && x > b.min[0] - 0.7 && x < b.max[0] + 0.7 && z > b.min[2] - 0.7 && z < b.max[2] + 0.7 && b.min[1] < 1.8 && b.max[1] > 0.2);
    const wp = [];
    for (let x = -109; x <= 109; x += 3) for (let z = -75; z <= 75; z += 3) if (free(x, z)) wp.push([x, z]);
    for (const p of [[54.2, -57], [52.5, -57], [56, -57], [72, -40.2], [72, -38.5], [72, -42],      // shed doors
                     [75, 56.2], [75, 54.5], [75, 58], [-84.2, -52], [-82.5, -52], [-86, -52], [-86.2, 52], [-84.5, 52], [-88, 52],
                     [-46, -54.2], [-46, -52.5], [-46, -56], [-20, 50.2], [-20, 48.5], [-20, 52]]) wp.push(p);
    Object.assign(data, RAILYARD);
    data.waypoints = wp;
  }
  /* ================= DUSTLINE: desert town at midday ================= */
  /* ---------------- MERIDIAN: office tower floor (hostage rescue) ----------------
     Building x -36..24, z -22..22, ceiling at 3.6 m. Vanguard arrive from the east street (rescue zone);
     Raven hold the hostages in the conference room (A, north-west) and the executive suite (B, south-west). */
  function defineMeridian() {
    const H = 3.6, T = 0.15, office = [], doors = [];   // doors: navigation points through every opening
    // axis-aligned wall with door gaps ([from, to] along its length); lintel above each door
    const wallX = (x, z0, z1, gaps, mat) => { (gaps || []).forEach(([g0, g1]) => doors.push([x, (g0 + g1) / 2, 1, 0])); let a = z0; for (const [g0, g1] of (gaps || []).concat([[z1, z1]])) {
        if (g0 > a) B(x - T, a, x + T, g0, 0, H, mat || 'officewall'); if (g1 > g0) B(x - T, g0, x + T, g1, 2.4, H, mat || 'officewall', { solid: false }); a = g1; } };
    const wallZ = (z, x0, x1, gaps, mat) => { (gaps || []).forEach(([g0, g1]) => doors.push([(g0 + g1) / 2, z, 0, 1])); let a = x0; for (const [g0, g1] of (gaps || []).concat([[x1, x1]])) {
        if (g0 > a) B(a, z - T, g0, z + T, 0, H, mat || 'officewall'); if (g1 > g0) B(g0, z - T, g1, z + T, 2.4, H, mat || 'officewall', { solid: false }); a = g1; } };
    const room = (x0, z0, x1, z1, mat) => mat === 'officetile' ? floor(x0, z0, x1, z1, mat) : B(x0, z0, x1, z1, -0.19, 0.012, mat, { solid: false, faces: ['py'] });   // carpets sit 1 cm above the tiles (no z-fighting)
    const furn = (k, x, z, r, w, d, h) => { office.push({ k, x, z, r: r || 0 }); if (w) { const c = Math.abs(Math.cos(r || 0)) > 0.5, hw = (c ? w : d) / 2, hd = (c ? d : w) / 2; B(x - hw, z - hd, x + hw, z + hd, 0, h, 'crate', { solid: true, faces: [] }); } };
    const light = (x, z, i) => { lamp(x, 3.5, z, 9, i || 1.0, 'white'); lamps[lamps.length - 1].panel = true; };   // v6.23: recessed LED panels (were industrial bell lamps)
    // ground: street / parking / alley asphalt, back yard concrete
    // ground in strips around the building (no surface under the office floor: they sat at the same height and z-fought)
    floor(-50, -36, -36.3, 34, 'concrete');            // back yard
    floor(-36.3, -36, 48, -22.3, 'asphalt');           // parking (north)
    floor(-36.3, 22.3, 48, 34, 'asphalt');             // alley (south)
    floor(24.3, -22.3, 48, 22.3, 'asphalt');           // street (east)
    // perimeter (neighbouring buildings / fences)
    B(-52, -38, 50, -36, 0, 7, 'brick'); B(-52, 34, 50, 36, 0, 7, 'brick'); B(-52, -38, -50, 36, 0, 7, 'concreteDark'); B(48, -38, 50, 36, 0, 7, 'brick2');
    // building shell: concrete facade, plaster lining inside, ceiling and roof
    const shellX = (x, gaps) => { wallX(x, -22, 22, gaps, 'concrete'); };
    const shellZ = (z, gaps) => { wallZ(z, -36, 24, gaps, 'concrete'); };
    shellZ(-22, [[2, 4.5]]); shellZ(22, [[-6, -2.5]]); shellX(-36, [[-1.5, 1.5]]); shellX(24, [[-3, 3]]);
    B(-36.3, -22.3, 24.3, 22.3, H, H + 0.25, 'ceiling', { solid: true, faces: ['ny'] }); indoor.push([-36, -22, 24, 22, H]);   // v6.23: the office was never registered as indoors (no real lamp lights, weapon lit as outdoors)
    B(-36.3, -22.3, 24.3, 22.3, H + 0.25, H + 0.6, 'roof', { solid: true, faces: ['py', 'px', 'nx', 'pz', 'nz'] });
    B(-36.5, -22.5, 24.5, 22.5, H + 0.6, H + 1.1, 'concrete', { solid: false, faces: ['px', 'nx', 'pz', 'nz'] });   // parapet
    // floors
    room(-36, -22, 24, 22, 'officetile');             // corridors, lobby, service areas
    room(-12, -22, 12, -2, 'carpet');                 // open-plan office
    room(-28, -22, -12, -9, 'carpet');                // A: conference room
    room(-28, 8, -10, 22, 'carpet');                  // B: executive suite
    room(-10, 2, 12, 12, 'carpet');                   // break room
    room(0, 12, 24, 22, 'carpet'); room(12, 9, 24, 12, 'carpet');   // south cubicles
    // main corridor (z -2..2) walls with doors
    wallZ(-2, -28, 12, [[-24, -22], [-6, -4], [6, 8]]);
    wallZ(2, -28, 12, [[-20, -18], [-3, -1], [7, 9]]);
    // lobby (x 12..24, z -9..9): reception
    wallX(12, -9, -2); wallX(12, 2, 9);
    wallZ(-9, 12, 24, [[17, 19]]); wallZ(9, 12, 24, [[17, 19]]);
    B(18.5, -6, 21.5, -4.6, 0, 1.1, 'crate'); B(18.5, -6, 19.1, -2.5, 0, 1.1, 'crate');   // reception counter
    // north wing: kitchen | open office | storage + conference (A)
    wallX(12, -22, -9, [[-14, -12]]);                 // kitchen / open office
    wallX(-12, -22, -2, [[-16, -13]]);                // open office / conference
    wallZ(-9, -28, -12, [[-16, -14]]);                // conference / storage
    // west hall (x -36..-28): Raven side
    wallX(-28, -22, 22, [[-18, -16], [-6, -4], [-2, 2], [12, 14]]);
    // south wing: server room | executive suite (B) | service | break room | cubicles
    wallZ(8, -28, -10, [[-14, -12]]);                 // server room / suite
    wallX(-10, 8, 22, [[16, 18]]);                    // suite / service
    wallX(-10, 2, 8);                                 // server room / break room
    wallZ(12, -10, 0, [[-6, -4]]);                    // break room / service
    wallZ(12, 0, 12, [[5, 7]]);                       // break room / cubicles
    wallX(0, 12, 22, [[15, 17]]);                     // service / cubicles
    // furniture (visual models placed by BV.Real.placeOffice; invisible solid boxes here)
    for (const x of [-8, -3, 2, 7]) for (const z of [-18.5, -13, -7.5]) { if (x === 2 && z === -18.5) continue; furn('desk', x, z, 0, 1.45, 0.9, 0.85); furn('chair', x, z + 0.9, Math.PI); }
    furn('bookcase', -2, -21.4, 0, 2.4, 0.45, 1.6); furn('bookcase', 8, -21.4, 0, 2.4, 0.45, 1.6);
    // A: conference table (three desks in a row) with chairs, cabinets
    for (const x of [-23.4, -20, -16.6]) { furn('desk', x, -15.5, 0, 1.45, 0.9, 0.85); furn('chair', x, -14.4, Math.PI); furn('chair', x, -16.6, 0); }
    furn('cabinet', -26.8, -11.5, Math.PI / 2, 2.2, 0.55, 1.6); furn('bookcase', -14, -21.4, 0, 2.4, 0.45, 1.6);
    // storage: cabinets and boxes
    furn('cabinet', -20, -8.5, Math.PI, 2.2, 0.55, 1.6); crate(-14.5, -5, 1.2, 1.2); crate(-14.5, -6.2, 1.0, 1.0, 'crate', 1.2); crate(-26, -4, 1.2, 1.2);
    // B: executive suite: big desk, bookcases, cabinet, sofa-like crates
    furn('desk', -19, 19.5, Math.PI, 1.45, 0.9, 0.85); furn('desk', -17.5, 19.5, Math.PI, 1.45, 0.9, 0.85); furn('chair', -18.3, 20.6, 0);
    furn('bookcase', -24, 21.4, Math.PI, 2.4, 0.45, 1.6); furn('bookcase', -13, 21.4, Math.PI, 2.4, 0.45, 1.6); furn('cabinet', -27.4, 14, -Math.PI / 2, 2.2, 0.55, 1.6);
    furn('chair', -22, 11, 0.4); furn('chair', -15, 11.5, -0.5);
    // server room: racks (metal boxes)
    for (const x of [-26, -23, -16, -13]) B(x - 0.5, 4.2, x + 0.5, 5.4, 0, 2.2, 'metal');
    // break room: tables, cabinets
    furn('desk', -6, 7, 0, 1.45, 0.9, 0.85); furn('desk', 4, 7, Math.PI / 2, 1.45, 0.9, 0.85); furn('chair', -6, 8, Math.PI); furn('chair', 3, 7, Math.PI / 2);
    furn('cabinet', 10.8, 6, -Math.PI / 2, 2.2, 0.55, 1.6);
    // south cubicles
    for (const x of [4, 9, 15, 20]) for (const z of [15, 19.5]) { furn('desk', x, z, Math.PI, 1.45, 0.9, 0.85); furn('chair', x, z - 0.9, 0); }
    // kitchen: counters
    B(13, -21.6, 23.6, -20.9, 0, 0.95, 'tile'); B(22.9, -20.9, 23.6, -14, 0, 0.95, 'tile'); crate(17, -15, 1.4, 0.9, 'crate');
    // service area: lockers
    for (const z of [13.2, 14.6]) B(-9.6, z - 0.6, -8.9, z + 0.6, 0, 2.0, 'metal');
    // ceiling lights
    for (const x of [-8, -2, 4, 10]) for (const z of [-18, -11, -5]) light(x, z, 0.95);
    for (const x of [-24, -16]) { light(x, -18); light(x, -12.5); light(x, 12); light(x, 18.5); light(x, 5); light(x, -5.5); }
    for (const x of [-32]) for (const z of [-16, -6, 4, 14]) light(x, z, 0.9);
    for (const x of [-20, -8, 4]) light(x, 0, 0.85);
    for (const [x, z] of [[18, -4], [18, 4], [18, -16], [18, 16], [6, 16], [-4, 7], [5, 7], [-5, 17], [12, 18.5]]) light(x, z);
    // outside: parked cars (crates as cover), barriers, bins
    // parked cars in the car park (old rusty cars; collision like the street cars of SECTOR-17)
    for (const [x, z, rot, model] of [[10, -30, 0.08, 'car_rusty1'], [-6, -30, Math.PI - 0.12, 'car_rusty2']]) {
      B(x - 2, z - 1, x + 2, z + 1, 0, 1.1, 'car', { faces: [] });
      props.push({ type: 'car', x, z, rot, color: 0x5a4632, model, len: 4.1 });
    } crate(-22, -30, 1.6, 1.6); barrel(-14, -26); barrel(-13.2, -26.6);
    B(30, -16, 31.2, -9, 0, 1.0, 'concreteDark'); B(30, 9, 31.2, 16, 0, 1.0, 'concreteDark');   // street barriers
    crate(38, -24, 1.6, 1.6); crate(39.6, -24, 1.6, 1.6); crate(38.8, -24, 1.5, 1.5, 'crate', 1.6); crate(40, 25, 4.2, 1.5, 'container');
    crate(-4, 28, 1.6, 1.6); barrel(2, 26); barrel(2.8, 26.8); crate(-20, 29, 4.2, 1.5, 'container');
    crate(-44, -12, 1.6, 1.6); crate(-44, 10, 1.6, 1.6, 'crateMil'); barrel(-41, -20); barrel(-41, 20);
    /* ---- v6.13: office details, exit signs, outside lights and clutter ---- */
    X.plant(23.3, -7.6); X.plant(23.3, 7.6); X.plant(12.7, 7.6); X.plant(-35.4, -21.4); X.plant(-35.4, 21.4); X.plant(-11.4, -2.7); X.plant(11.3, -21.3);
    X.vending(0.5, 2.6, 0); X.cooler(-9.6, 2.6); X.cooler(13.4, -9.6); X.printer(10.9, -4.2, -Math.PI / 2); X.printer(-28.6, 2.7, -Math.PI / 2);
    X.board(-27.83, -18.5, Math.PI / 2, 2.6); X.board(-10.17, 12.5, -Math.PI / 2, 2.0); X.board(-6, -21.83, 0, 2.4);
    X.exit(23.75, 2.75, 0, 'z'); X.exit(-35.75, 2.75, 0, 'z'); X.exit(3.25, 2.75, -21.75, 'x'); X.exit(-4.25, 2.75, 21.75, 'x');
    X.post(47.6, -18, 46.4, -18, 5.6); X.post(47.6, 18, 46.4, 18, 5.6); X.post(-30, -35.6, -30, -34.4, 5.6); X.post(14, 33.6, 14, 32.4, 5.6);
    X.wall(24.3, 2.9, 4.2, 6, 0.6); X.wall(24.3, 2.9, -4.2, 6, 0.6); X.wall(-36.3, 2.9, 2.6, 6, 0.6); X.wall(3.25, 2.9, -22.3, 6, 0.55); X.wall(-4.25, 2.9, 22.3, 6, 0.55);
    X.dumpster(-12, 33.25, Math.PI); X.dumpster(26, 33.25, Math.PI); X.generator(-49.1, 25.5, Math.PI / 2); X.drum(-48.5, -30);
    for (const [x, z] of [[-26, -14], [-6, -12], [10, 14], [-20, 4]]) props.push({ type: 'roofbox', x, z, y: H + 0.6 });
    cyls.push({ x: 18, z: -18, r: 0.05, h: 5, y: H + 0.6, mat: 'vpipe' }); beacons.push([18, H + 5.65, -18]);
    // navigation grid (2 m) over every free cell
    const free = (x, z) => !boxes.some(b => b.solid && x > b.min[0] - 0.45 && x < b.max[0] + 0.45 && z > b.min[2] - 0.45 && z < b.max[2] + 0.45 && b.min[1] < 1.8 && b.max[1] > 0.2);
    const wp = []; for (let x = -48; x <= 46; x += 2) for (let z = -34; z <= 32; z += 2) if (free(x, z)) wp.push([x, z]);
    // a node in each doorway plus one on either side, so the 2 m grid always connects through the openings
    for (const [x, z, nx, nz] of doors) for (const k of [0, -1.3, 1.3]) { const px = x + nx * k, pz = z + nz * k; if (free(px, pz) || k === 0) wp.push([px, pz]); }
    Object.assign(data, MERIDIAN); data.waypoints = wp; data.office = office;
  }
  const MERIDIAN = {
    name: 'MERIDIAN', mode: 'hostage', linkDist: 2.95, noCity: true, noWarehouse: true, noIndustrial: true,
    env: { sky: null, fog: 0xb9c2cc, hemiSky: 0xdce6f0, hemiGround: 0x8a8578, hemi: 0.95, sun: 0xfff1de, sunI: 2.4, exposure: 1.1 },
    spawns: {   // attack = the rescuers (Vanguard, east street), defend = the captors (Raven, west hall / yard)
      attack: [[38, -3], [38, 3], [41, 0], [35, 0], [41, -5], [41, 5], [35, -5]],
      defend: [[-32, -8], [-32, 8], [-32, 0], [-43, -4], [-43, 4], [-32, -14], [-32, 16]]
    },
    spawnCenter: { attack: [38, 0], defend: [-34, 0] },
    sites: [
      { name: 'A', min: [-28, -22], max: [-12, -9], center: [-20, -15.5], plant: [[-20, -12, 0]],
        defend: [[-13.5, -10.5, 0, -Math.PI * 0.75], [-26.5, -20.5, 0, Math.PI * 0.25], [-26.5, -10.5, 0, -Math.PI * 0.4], [-13.5, -20.5, 0, Math.PI * 0.6]] },
      { name: 'B', min: [-28, 8], max: [-10, 22], center: [-19, 15], plant: [[-19, 14, 0]],
        defend: [[-11.5, 9.5, 0, -Math.PI * 0.6], [-26.5, 20.5, 0, Math.PI * 0.75], [-26.5, 9.5, 0, -Math.PI * 0.3], [-11.5, 20.5, 0, Math.PI * 0.8]] }
    ],
    hostages: [[-23.5, -19.5, Math.PI * 0.85], [-16.5, -12, 0.15], [-22.5, 16.5, 0.3], [-14.5, 13.5, Math.PI * 0.9]],   // facing into their rooms
    rescue: { min: [28, -12], max: [47, 12] },
    routes: {
      A: [{ name: 'north', stage: [3, -27] }, { name: 'main', stage: [8, 0] }],
      B: [{ name: 'south', stage: [-4, 27] }, { name: 'main', stage: [8, 0] }]
    },
    midPatrol: [[0, 0], [-8, -12], [6, 16], [-24, 0], [16, 0]],
    links: [],
    zoneFn: (x, z) => {
      if (x > 24) return 'Street';
      if (x < -36) return 'Back Yard';
      if (z < -22) return 'Parking';
      if (z > 22) return 'Alley';
      const s = siteAt(x, z); if (s) return s.name === 'A' ? 'Conference (A)' : 'Executive Suite (B)';
      if (x < -28) return 'West Hall';
      if (Math.abs(z) < 2) return 'Main Corridor';
      if (x > 12 && Math.abs(z) < 9) return 'Lobby';
      if (z < -9 && x > 12) return 'Kitchen';
      if (z < -2 && x > -12) return 'Open Office';
      if (z < -2) return 'Storage';
      if (z < 8 && x < -10) return 'Server Room';
      if (z < 12 && x < 12) return 'Break Room';
      if (x < 0) return 'Service';
      return 'Cubicles';
    }
  };
  function defineDustline() {
    const house = (x0, z0, x1, z1, h) => { B(x0, z0, x1, z1, 0, h, 'adobe'); B(x0 - 0.15, z0 - 0.15, x1 + 0.15, z1 + 0.15, h, h + 0.35, 'adobe', { solid: false }); };   // flat roof with parapet lip
    const arch = (x, z0, z1) => { B(x - 0.6, z0, x + 0.6, z0 + 1.2, 0, 4.4, 'adobe'); B(x - 0.6, z1 - 1.2, x + 0.6, z1, 0, 4.4, 'adobe'); B(x - 0.6, z0, x + 0.6, z1, 3.5, 4.4, 'adobe', { solid: false }); };
    const stall = (x, z) => { for (const [dx, dz] of [[-1.4, -0.9], [1.4, -0.9], [-1.4, 0.9], [1.4, 0.9]]) B(x + dx - 0.07, z + dz - 0.07, x + dx + 0.07, z + dz + 0.07, 0, 2.5, 'crate', { solid: false });
      B(x - 1.7, z - 1.2, x + 1.7, z + 1.2, 2.5, 2.6, 'roof', { solid: false }); B(x - 1.3, z - 0.5, x + 1.3, z + 0.5, 0, 1.0, 'crate'); };
    const sandbags = (x0, z0, x1, z1) => B(x0, z0, x1, z1, 0, 1.25, 'dirt');
    // ground: sand everywhere, compacted streets
    floor(-62, -44, 62, 44, 'sand');
    // town wall
    B(-64, -46, 64, -44, 0, 7, 'adobe'); B(-64, 44, 64, 46, 0, 7, 'adobe'); B(-64, -46, -62, 46, 0, 7, 'adobe'); B(62, -46, 64, 46, 0, 7, 'adobe');
    // north row
    house(-44, -40, -32, -27, 5); house(-28, -43, -18, -30, 4.5); house(-12, -41, 0, -28, 6); house(6, -43, 18, -30, 5); house(20, -44, 28, -36, 4);
    // middle-north row (north alley between this row and the north one)
    house(-40, -22, -30, -9, 4); house(-24, -24, -13, -9, 5.5); house(-7, -22, 7, -9, 4.5); house(13, -24, 24, -8, 5);
    // middle-south row
    house(-40, 9, -28, 20, 5); house(-22, 8, -10, 22, 4); house(-4, 10, 10, 22, 6); house(16, 8, 26, 20, 4.5);
    // south row
    house(-44, 30, -30, 44, 5); house(-24, 28, -10, 40, 4.5); house(-4, 30, 12, 44, 5); house(18, 34, 28, 44, 4);
    // main street: arches, a well, carts and cover
    arch(-19, -9, 8); arch(10, -9, 8);
    B(-2.2, -2.2, 2.2, 2.2, 0, 0.9, 'adobe'); B(-1.6, -1.6, 1.6, 1.6, 0.9, 1.0, 'dirt', { solid: false });   // well
    crate(-32, 2, 1.5, 1.5); crate(-30.4, 2, 1.5, 1.5); crate(-31.2, 2, 1.4, 1.4, 'crate', 1.5);
    crate(18, -3, 1.5, 1.5, 'crateMil'); crate(24, 4, 1.6, 1.6); barrel(-10, -5); barrel(-9, -6); barrel(4, 6);
    sandbags(-46, -6, -44.5, 4);
    // site A: market square (north-east)
    stall(36, -36); stall(42, -30); stall(48, -38); crate(45, -25.5, 1.6, 1.6); barrel(38, -27); barrel(39, -26.4); crate(51, -30, 1.5, 1.5);
    house(30, -44, 36, -40, 4); house(54, -44, 62, -36, 5);
    // site B: military outpost (south-east): sandbag ring with gaps, concrete T-walls, a guard tower
    sandbags(31, 23, 40, 24.3); sandbags(45, 23, 53, 24.3); sandbags(31, 23, 32.3, 30); sandbags(31, 35, 32.3, 43);
    B(52.6, 26, 53.2, 31, 0, 3, 'concreteDark'); B(52.6, 34, 53.2, 40, 0, 3, 'concreteDark');
    B(38, 32, 41, 33.2, 0, 3, 'concreteDark'); crate(46, 36, 1.6, 1.6, 'crateMil'); crate(46, 37.6, 1.6, 1.6, 'crateMil'); crate(46, 36.8, 1.5, 1.5, 'crateMil', 1.6);
    for (const [tx, tz] of [[48, 28], [51, 28], [48, 31], [51, 31]]) B(tx - 0.15, tz - 0.15, tx + 0.15, tz + 0.15, 0, 5, 'metal');
    B(47.5, 27.5, 51.5, 31.5, 4.8, 5.1, 'crate', { solid: false }); B(47.5, 27.5, 51.5, 27.7, 5.1, 6.0, 'crate', { solid: false });
    B(36.9, 40.9, 37.1, 41.1, 0, 11, 'metal', { solid: false });   // radio mast
    // Raven dunes (west) and Vanguard camp (east) cover
    sandbags(-52, -18, -48, -16.7); crate(-50, 16, 1.6, 1.6); sandbags(52, -16, 56, -14.7); crate(57, 14, 1.6, 1.6, 'crateMil');
    /* ---- v6.13: rooftop water tanks, washing lines, market lanterns, outpost generator and mast ---- */
    for (const [x0, z0, x1, z1, h] of [[-44, -40, -32, -27, 5], [-12, -41, 0, -28, 6], [6, -43, 18, -30, 5], [-24, -24, -13, -9, 5.5], [13, -24, 24, -8, 5], [-40, 9, -28, 20, 5], [-4, 10, 10, 22, 6], [-44, 30, -30, 44, 5], [-4, 30, 12, 44, 5]])
      X.roofTank(x0 + (x1 - x0) * 0.7, h + 0.35, z0 + (z1 - z0) * 0.3);
    X.laundry([-4, 3.9, -28.05], [-3, 3.9, -21.95]); X.laundry([15, 3.7, -29.95], [16, 3.7, -24.05]); X.laundry([-15, 3.6, 22.05], [-14, 3.6, 27.95]); X.laundry([4, 4.1, 22.05], [5, 4.1, 29.95]);
    X.laundry([-34, 3.6, -26.95], [-33, 3.6, -22.05]); X.laundry([20, 3.6, 20.05], [21, 3.6, 33.95]);
    for (const [x, z] of [[36, -36], [42, -30], [48, -38]]) { lamp(x, 2.3, z, 6, 0.55); }
    X.festoon([-16, 4.0, -8.95], [-15, 3.8, 7.95], 0.8); X.festoon([3, 3.9, -8.95], [4, 4.2, 9.95], 0.8);
    X.generator(35, 43.05, 0); X.mast(52.6, 43.4, -0.7, -0.7, 0.5); beacons.push([37, 11.15, 41]);
    X.drum(59, -20); barrel(-60.8, -20); barrel(-60.8, -18.9); barrel(60.8, 21); barrel(23, -6.5);
    // navigation grid
    const free = (x, z) => !boxes.some(b => b.solid && x > b.min[0] - 0.7 && x < b.max[0] + 0.7 && z > b.min[2] - 0.7 && z < b.max[2] + 0.7 && b.min[1] < 1.8 && b.max[1] > 0.2);
    const wp = []; for (let x = -60; x <= 60; x += 3) for (let z = -42; z <= 42; z += 3) if (free(x, z)) wp.push([x, z]);
    Object.assign(data, DUSTLINE); data.waypoints = wp;
  }
  const DUSTLINE = {
    name: 'DUSTLINE', linkDist: 7.5, noCity: true, noWarehouse: true,
    env: { sky: 'sky_desert', fog: 0xd9c8a2, hemiSky: 0xc8dcf0, hemiGround: 0xb08c5c, hemi: 1.0, sun: 0xfff0d4, sunI: 3.1, exposure: 1.02 },
    spawns: {
      attack: [[-56, -3], [-56, 3], [-53, 0], [-58, 0], [-53, -5], [-53, 5], [-58, -6]],
      defend: [[56, -3], [56, 3], [59, 0], [53, 0], [59, -6], [59, 6], [53, 6]]
    },
    spawnCenter: { attack: [-55, 0], defend: [56, 0] },
    sites: [
      { name: 'A', min: [32, -42], max: [54, -24], center: [43, -33], plant: [[43, -33, 0], [39, -38, 0], [47, -27, 0]],
        defend: [[51, -26, 0, Math.PI / 2], [50, -41, 0, Math.PI * 0.6], [44, -25, 0, Math.PI * 0.4], [34, -41, 0, Math.PI * 0.55], [52, -33, 0, Math.PI / 2]] },
      { name: 'B', min: [32, 24], max: [53, 43], center: [43, 33], plant: [[43, 34, 0], [36, 38, 0], [49, 26, 0]],
        defend: [[50, 25, 0, Math.PI * 0.75], [44, 41, 0, Math.PI * 0.6], [51, 38, 0, Math.PI * 0.5], [35, 26, 0, Math.PI * 0.85], [49, 33, 0, Math.PI * 0.7]] }
    ],
    routes: {
      A: [{ name: 'north', stage: [22, -26] }, { name: 'main', stage: [28, -6] }],
      B: [{ name: 'south', stage: [22, 25] }, { name: 'main', stage: [28, 6] }]
    },
    midPatrol: [[0, -5], [14, 0], [-14, 4], [3, -25], [4, 25]],
    links: [],
    zoneFn: (x, z) => {
      if (x < -44) return 'Raven Dunes';
      const s = siteAt(x, z); if (s) return s.name === 'A' ? 'Market (A)' : 'Outpost (B)';
      if (x > 54) return 'Vanguard Camp';
      if (Math.abs(z) < 8.5) return 'Main Street';
      if (z < -26) return 'North Quarter';
      if (z > 22) return 'South Quarter';
      return z < 0 ? 'North Alley' : 'South Alley';
    }
  };
  const RAILYARD = {
    name: 'RAILYARD-12',
    maxTeam: 10,   // the only map with 10 v 10
    bounds: { minX: -112, maxX: 112, minZ: -78, maxZ: 78 },
    linkDist: 7.5,
    roundTime: 150,   // bigger map: 2:30 rounds
    noWarehouse: true,
    noWallDress: true,   // the automatic wall-foot props would land on the tracks (bridge pillars, light masts)
    env: { sky: 'sky_harbor', fog: 0x1a2232, hemiSky: 0x9aaccc, hemiGround: 0x3a3c44, hemi: 1.25, sun: 0xc4d0f2, sunI: 1.3, exposure: 1.42 },
    spawns: {
      attack: [[-104, -6], [-104, 6], [-104, 1.5], [-107, -2], [-100, -10], [-100, 10], [-107, -12], [-107, 12], [-103, -16], [-103, 16]],
      defend: [[104, -10], [104, 10], [107, 0], [101, 0], [107, -14], [107, 14], [101, -16], [101, 16], [106.5, -7.5], [104, 4]]
    },
    spawnCenter: { attack: [-104, 0], defend: [104, 0] },
    sites: [
      { name: 'A', min: [55, -71], max: [91, -41], center: [73, -56], plant: [[72, -56, 0], [66, -48, 0], [80, -66, 0]],
        threatsDef: [[54, -57], [72, -40], [40, -50]], threatsAtk: [[92, -30], [72, -30], [100, -20]],
        defend: [[88, -44, 0, Math.PI * 0.6], [86, -70, 0, Math.PI * 0.45], [70, -43, 0, Math.PI * 0.75], [59, -68, 0, Math.PI * 0.4], [78, -52, 0, Math.PI / 2]] },
      { name: 'B', min: [48, 37], max: [96, 54], center: [72, 45], plant: [[72, 45, 0], [58, 42, 0], [88, 48, 0]],
        threatsDef: [[48, 42], [30, 50], [56, 34]], threatsAtk: [[100, 30], [96, 40], [80, 30]],
        defend: [[94, 40, 0, Math.PI * 0.6], [90, 52, 0, Math.PI * 0.55], [66, 52, 0, Math.PI * 0.65], [80, 39, 0, Math.PI * 0.4], [56, 50, 0, Math.PI * 0.7]] },
      { name: 'C', min: [28, -9], max: [58, 9], center: [43, 0], plant: [[43, 3, 0], [32, -3, 0], [56, -3, 0]],
        threatsDef: [[28, -4], [20, 6], [30, 10]], threatsAtk: [[96, 0], [60, -14], [60, 14]],
        defend: [[58, 8, 0, Math.PI / 2], [57, -9, 0, Math.PI / 2], [44, -9, 0, Math.PI * 0.4], [44, 9, 0, Math.PI * 0.6], [52, 0, 0, Math.PI / 2]] }
    ],
    routes: {
      A: [{ name: 'road', stage: [30, -50] }, { name: 'yard', stage: [20, -30] }],
      B: [{ name: 'station', stage: [30, 50] }, { name: 'yard', stage: [20, 30] }],
      C: [{ name: 'tracks', stage: [14, -6] }, { name: 'bridge', stage: [0, 6] }]
    },
    midPatrol: [[-10, -40], [-10, 40], [20, 0], [0, -30], [0, 30], [40, -30], [40, 30]],
    links: [],
    zoneFn: (x, z) => {
      if (x < -82) return 'Raven Yard';
      if (x > 96) return 'Vanguard Depot';
      const s = siteAt(x, z); if (s) return s.name === 'A' ? 'Freight Shed (A)' : s.name === 'B' ? 'Platforms (B)' : 'Tank Train (C)';
      if (z < -32) return 'North Road';
      if (z > 32) return 'Station Yard';
      if (Math.abs(x + 10) < 3) return 'Footbridge';
      return 'Tracks';
    }
  };
  const HARBOR = {
    name: 'HARBOR-9',
    linkDist: 7.5,
    water: true,
    env: { sky: 'sky_harbor', fog: 0x1b2638, hemiSky: 0x9aaccc, hemiGround: 0x3a3c44, hemi: 1.25, sun: 0xc4d0f2, sunI: 1.35, exposure: 1.42 },   // brighter night (v4.7)
    spawns: {
      attack: [[-56, -3], [-56, 3], [-53, 0], [-58, 0], [-53, -5], [-53, 5], [-58, -6]],
      defend: [[56, -3], [56, 3], [59, 0], [53, 0], [59, -6], [59, 6], [53, 6]]
    },
    spawnCenter: { attack: [-55, 0], defend: [56, 0] },
    sites: [
      { name: 'A', min: [34, -42], max: [54, -26], center: [44, -34], plant: [[44, -35, 0], [40, -33, 0], [47, -40, 0]],
        defend: [[51, -28, 0, Math.PI / 2], [52, -40, 0, Math.PI * 0.6], [45, -27, 0, Math.PI * 0.4], [38, -41, 0, Math.PI * 0.55], [50, -33, 0, Math.PI / 2]] },
      { name: 'B', min: [31, 23], max: [53, 43], center: [42, 35], plant: [[42, 35, 0], [36, 40, 0], [49, 30, 0]],
        defend: [[50, 25, 0, Math.PI * 0.75], [45, 41, 0, Math.PI * 0.6], [51, 39, 0, Math.PI * 0.5], [37, 24, 0, Math.PI * 0.85], [48, 34, 0, Math.PI * 0.7]] }
    ],
    routes: {
      A: [{ name: 'quay', stage: [16, -36] }, { name: 'yard', stage: [28, -13] }],
      B: [{ name: 'road', stage: [18, 30] }, { name: 'yard', stage: [27, 15] }]
    },
    midPatrol: [[0, -12], [16, -12], [6, 2], [-10, 2], [28, 4]],
    links: [],
    zoneFn: (x, z) => {
      if (x < -44) return 'Raven Docks';
      const s = siteAt(x, z); if (s) return 'Site ' + s.name;
      if (z < -26) return 'Quay';
      if (x > 54) return 'Vanguard Pier';
      if (z > 20) return x < 30 ? 'South Road' : 'Warehouse';
      if (x > 28) return 'Pier Gate';
      return 'Container Yard';
    }
  };

  const data = {
    name: 'SECTOR-17',
    bounds: { minX: -62, maxX: 62, minZ: -44, maxZ: 44 },
    spawns: {
      attack: [[-56, -3], [-56, 3], [-53, 0], [-58, 0], [-53, -5], [-53, 5], [-58, -6]],
      defend: [[55, -3], [55, 3], [58, 0], [52, 0], [58, -6], [58, 6], [52, 6]]
    },
    spawnCenter: { attack: [-55, 0], defend: [55, 0] },
    sites: [
      { name: 'A', min: [36, -40], max: [50, -22], center: [43, -31], plant: [[44, -30, 1.2], [38, -36, 0], [42, -24, 0]],
        defend: [[44, -28, 1.2, -Math.PI / 2], [30.5, -36, 0, Math.PI * 0.75], [54, -22, 0, Math.PI * 0.25], [35, -26, 0, 0.3], [45, -32, 1.2, Math.PI * 0.6]] },
      { name: 'B', min: [34, 24, ], max: [52, 42], center: [43, 33], plant: [[43, 33, 0], [38, 28, 0], [48, 38, 0]],
        defend: [[47, 36, 0, Math.PI * 0.6], [36, 28, 0, Math.PI * 0.9], [56, 26, 0, Math.PI * 0.2], [44, 25, 0, Math.PI * 0.5], [40, 39, 0, Math.PI * 0.75]] }
    ],
    // attack routes: list of staging points for each site
    routes: {
      A: [{ name: 'long', stage: [14, -36] }, { name: 'short', stage: [26, -2] }],
      B: [{ name: 'tunnel', stage: [10, 35] }, { name: 'connector', stage: [24, 6] }]
    },
    midPatrol: [[26, -8], [34, 6], [42, 0], [22, 0], [38, -10]],
    waypoints: [
      // plaza
      [-55, 0], [-55, -20], [-55, 20], [-48, -36], [-48, 36], [-45, -10], [-45, 10], [-52, -30], [-52, 30], [-42, -30], [-42, 34],
      // north street
      [-35, -36], [-25, -36], [-13, -36], [-5, -36], [5, -36], [14, -36], [19, -36], [-13, -31], [-30, -42], [0, -41],
      // alley N
      [-13, -24], [-12.3, -16], [-13, -11.5],
      // mid
      [-35, 0], [-25, -5], [-25, 5], [-13, -5], [-13, 5], [-3, 0], [-3, 6], [8, -4], [8, 4], [15, -6], [15, 6], [-36, -7], [-36, 7],
      // alley S
      [-3, 12], [-3, 20], [-3, 28],
      // tunnel
      [-38, 35], [-25, 35], [-13, 35], [-3, 35], [8, 35], [17, 35],
      // A long doors / yard
      [25, -36], [28, -42], [28, -30], [30, -20], [36, -42], [36, -19], [52, -41], [56, -32], [55, -20], [36, -30], [34, -36], [50, -30], [50, -24], [44, -38], [44, -22],
      // A deck
      [42, -30, 1.2], [46, -28, 1.2], [46, -31, 1.2],
      // A short
      [30, -17], [30, -11],
      // mid-east
      [21, 0], [26, -8], [26, 8], [34, 6], [38, -7], [44, 0], [29, 11], [24, -11], [45, 10], [45, -11],
      // Vanguard spawn
      [54, -10], [54, 0], [54, 10], [58, -5], [58, 5],
      [54, -17], [54, 12], [54, 17],
      // B connector
      [29, 17],
      // B hall
      [26, 21], [26, 35], [36, 19], [36, 30], [36, 40], [46, 24], [46, 35], [56, 22], [56, 31], [52, 40], [28, 42], [24, 33], [41, 30], [33, 26]
    ],
    links: [[[36, -30], [42, -30, 1.2]], [[34, -36], [42, -30, 1.2]], [[44, -38], [46, -31, 1.2]], [[50, -30], [46, -28, 1.2]], [[44, -22], [46, -28, 1.2]]]
  };

  /* ---------------- baked lighting ---------------- */
  const SUN = (() => { const v = [-0.45, 0, -0.7]; const l = Math.hypot(v[0], v[2]); return [v[0] / l, 0, v[2] / l]; })();
  let wallBoxes = null;
  function isIndoor(x, y, z) {
    for (const r of indoor) if (x >= r[0] - 0.05 && x <= r[2] + 0.05 && z >= r[1] - 0.05 && z <= r[3] + 0.05 && y <= r[4] + 0.01) return true;
    return false;
  }
  function floorAO(x, z) {
    let dmin = 3;
    for (const b of wallBoxes) {
      const dx = Math.max(b.min[0] - x, 0, x - b.max[0]), dz = Math.max(b.min[2] - z, 0, z - b.max[2]);
      const d = Math.hypot(dx, dz); if (d < dmin) dmin = d;
    }
    return 0.62 + 0.38 * Math.min(1, dmin / 1.6);
  }
  /* GoldSrc-style lightmap bake: ambient sky + sun with ray-cast shadows,
     contact occlusion and sodium lamps, all stored in vertex colours. */
  const BSUN = (() => { const v = [-0.55, 0.68, -0.48]; const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; })();
  const _o = { x: 0, y: 0, z: 0 }, _e = { x: 0, y: 0, z: 0 };
  function sunVisible(x, y, z, nx, ny, nz) {
    _o.x = x + nx * 0.06 + BSUN[0] * 0.02; _o.y = y + ny * 0.06 + 0.01; _o.z = z + nz * 0.06 + BSUN[2] * 0.02;
    _e.x = _o.x + BSUN[0] * 90; _e.y = _o.y + BSUN[1] * 90; _e.z = _o.z + BSUN[2] * 90;
    return BV.Physics.los(_o, _e) ? 1 : 0;
  }
  function bakeClassic(x, y, z, nx, ny, nz) {
    const inside = isIndoor(x, y, z);
    const sky = ny > 0.5 ? 1 : ny < -0.5 ? 0.55 : 0.8;
    let amb = (inside ? 0.36 : 0.5) * sky;
    let ao = 1;
    if (Math.abs(ny) < 0.5) ao *= 0.62 + 0.38 * Math.min(1, y / 2.2);
    if (ny > 0.5 && y < 0.05) ao *= floorAO(x, z);
    const nd = nx * BSUN[0] + ny * BSUN[1] + nz * BSUN[2];
    let sun = 0;
    if (!inside && nd > 0) sun = nd * sunVisible(x, y, z, nx, ny, nz) * 0.78;
    let r = amb * ao * 0.98 + sun * 1.0, g = amb * ao * 0.97 + sun * 0.9, b = amb * ao * 1.02 + sun * 0.74;
    for (const L of lamps) {
      const dx = x - L.x, dy = y - L.y, dz = z - L.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < L.r) {
        let k = (1 - d / L.r); k = k * k * L.i * (inside ? 3.0 : 1.3);
        const facing = d > 0.01 ? Math.max(0.2, -(dx * nx + dy * ny + dz * nz) / d) : 1;
        k *= facing * ao; r += k * L.c[0]; g += k * L.c[1]; b += k * L.c[2];
      }
    }
    // classic gamma: period renderers lifted lightmap mid-tones (brightness/gamma ramp)
    const gm = (v) => Math.min(1.6, Math.pow(Math.max(0, v), 0.82) * 1.05);
    return [gm(r), gm(g), gm(b)];
  }
  function bake(x, y, z, nx, ny, nz, mat) {
    if (BV.classic) return bakeClassic(x, y, z, nx, ny, nz);
    // Direct sunlight now comes from a real shadow-casting light; vertex colours
    // only carry ambient occlusion, interior darkening and sodium lamps.
    let c = ny < -0.5 ? 0.8 : 1.0;
    if (Math.abs(ny) < 0.5) c *= 0.55 + 0.45 * Math.min(1, y / 2.6);           // contact occlusion
    if (ny > 0.5 && y < 0.05) c *= floorAO(x, z);                               // floor AO near walls
    const inside = isIndoor(x, y, z);
    if (inside) c *= 0.5;
    let r = c, g = c * 0.98, b = c * 0.95;
    for (const L of lamps) {
      const dx = x - L.x, dy = y - L.y, dz = z - L.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < L.r) {
        let k = (1 - d / L.r); k = k * k * L.i * (inside ? 2.4 : 1.4);
        const facing = d > 0.01 ? Math.max(0.25, -(dx * nx + dy * ny + dz * nz) / d) : 1;
        k *= facing; r += k * L.c[0]; g += k * L.c[1]; b += k * L.c[2];
      }
    }
    return [Math.min(r, 2), Math.min(g, 2), Math.min(b, 2)];
  }

  /* ---------------- geometry building ---------------- */
  const TEX_SCALE = BV.TEX_SCALE = { officewall: 2.2, carpet: 2.5, ceiling: 3.6, officetile: 1.6, sand: 4, adobe: 2.6, brick2: 2.4, asphaltCracked: 3, plate: 1.2, paintLow: 1.5, roadLine: 1, siteLine: 1, manhole: 1, drain: 1, concrete: 4, concreteDark: 4, brick: 1.6, plaster: 3, metal: 3, roof: 4, crate: 1.4, crateMil: 1.6, container: 3,
    asphalt: 2.6, tile: 3, dirt: 5, hazard: 1.2, window: 1, door: 1, car: 2, car2: 2, glass: 2, trim: 2, barrel: 1 };

  const ROUGH = { metal: 0.5, roof: 0.6, container: 0.55, hazard: 0.7, trim: 0.6, glass: 0.08, window: 0.15, door: 0.6, tile: 0.7, crateMil: 0.75 };
  const METAL = { metal: 0.45, roof: 0.35, container: 0.3, trim: 0.35, glass: 0.2, window: 0.3, door: 0.3 };
  const NORMAL_STR = { officewall: 0.7, carpet: 0.8, ceiling: 1.0, officetile: 1.2, sand: 1.3, adobe: 1.0, brick2: 2.6, asphaltCracked: 1.0, brick: 2.6, concrete: 1.0, concreteDark: 1.0, metal: 3, roof: 3, container: 4, crate: 2.6, crateMil: 1.4, asphalt: 0.9, tile: 1.8, dirt: 1.3, plaster: 1.1, door: 2 };

  const NO_RMAP = { window: 1, glass: 1, hazard: 1, door: 0, roadLine: 1, siteLine: 1, manhole: 1, drain: 1, paintLow: 0, plate: 0 };

  const FACES = {
    px: { n: [1, 0, 0], o: (a, b) => [b[0], a[1], b[2]], u: (a, b) => [0, 0, -(b[2] - a[2])], v: (a, b) => [0, b[1] - a[1], 0], uc: 2, us: -1, vc: 1 },
    nx: { n: [-1, 0, 0], o: (a) => [a[0], a[1], a[2]], u: (a, b) => [0, 0, b[2] - a[2]], v: (a, b) => [0, b[1] - a[1], 0], uc: 2, us: 1, vc: 1 },
    pz: { n: [0, 0, 1], o: (a, b) => [a[0], a[1], b[2]], u: (a, b) => [b[0] - a[0], 0, 0], v: (a, b) => [0, b[1] - a[1], 0], uc: 0, us: 1, vc: 1 },
    nz: { n: [0, 0, -1], o: (a, b) => [b[0], a[1], a[2]], u: (a, b) => [-(b[0] - a[0]), 0, 0], v: (a, b) => [0, b[1] - a[1], 0], uc: 0, us: -1, vc: 1 },
    py: { n: [0, 1, 0], o: (a, b) => [a[0], b[1], a[2]], u: (a, b) => [0, 0, b[2] - a[2]], v: (a, b) => [b[0] - a[0], 0, 0], uc: 0, us: 1, vc: 2, swap: true },
    ny: { n: [0, -1, 0], o: (a) => [a[0], a[1], a[2]], u: (a, b) => [b[0] - a[0], 0, 0], v: (a, b) => [0, 0, b[2] - a[2]], uc: 0, us: 1, vc: 2 }
  };

  /* v6.11 wall bases. Outdoor walls collect dirt, damp and splash marks at their foot (darker, broken up by noise);
     office walls get a skirting board. World-space (the level geometry is built in world coordinates), vertical faces only. */
  const GRIME_MATS = { brick: 1, brick2: 1, concrete: 1, concreteDark: 1, plaster: 1, adobe: 1, metal: 1, container: 1, white: 1, trim: 1 };
  function wallBase(m, mat) {
    const kind = mat === 'officewall' ? 2 : GRIME_MATS[mat] ? 1 : 0; if (!kind) return;
    const dry = data.env && data.env.sky === 'sky_desert';   // desert: dust and sand instead of damp
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWbP; varying vec3 vWbN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWbP = position; vWbN = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWbP; varying vec3 vWbN;
        float wbH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float wbN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(wbH(i), wbH(i + vec2(1, 0)), f.x), mix(wbH(i + vec2(0, 1)), wbH(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        {
          float vert = 1.0 - smoothstep(0.35, 0.7, abs(vWbN.y));
          float along = dot(vWbP.xz, vec2(abs(vWbN.z), abs(vWbN.x)));   // distance along the wall
          float h = vWbP.y;
          ${kind === 2 ? `
          // skirting board: 11 cm, dark satin, a thin lighter top edge
          float sk = (1.0 - step(0.11, h)) * vert * step(-0.05, h);
          float lip = (step(0.105, h) - step(0.12, h)) * vert;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.07, 0.065), sk);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.21, 0.2), lip);
          roughnessFactor = mix(roughnessFactor, 0.45, sk + lip);
          ` : `
          // dirt line: uneven height, patchy, with fine splash speckle near the ground
          float top = 0.6 + 0.8 * wbN(vec2(along * 0.35, 0.0)) + 0.3 * wbN(vec2(along * 1.7, 3.0));
          float g = (1.0 - smoothstep(0.0, top, h)) * vert * step(-0.1, h);
          float patchy = 0.55 + 0.45 * wbN(vec2(along * 2.3, h * 3.0));
          float speck = step(0.78, wbH(floor(vec2(along, h) * 55.0))) * (1.0 - smoothstep(0.0, 0.35, h)) * vert;
          g = clamp(g * patchy + speck * 0.5, 0.0, 1.0);
          vec3 tint = ${dry ? 'vec3(0.6, 0.48, 0.34)' : 'vec3(0.42, 0.4, 0.36)'};
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * tint, g * ${dry ? '0.75' : '0.9'});
          roughnessFactor = clamp(roughnessFactor + g * 0.06, 0.0, 1.0);
          `}
        }`);
    };
    m.customProgramCacheKey = () => 'wallbase' + kind + (dry ? 'd' : '');
  }
  /* v6.11 weeds and dry grass tufts at the foot of outdoor walls: one instanced mesh of crossed cards (one draw call) */
  function buildWeeds(scene) {
    if (BV.classic || data.noWeeds) return null;
    const dry = data.env && data.env.sky === 'sky_desert', night = data.env && data.env.sunI !== undefined && data.env.sunI < 2;
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = BV.U.rng(4242);
    const pal = dry ? ['#b59a62', '#9c8350', '#c9b07a', '#8a7448'] : ['#5d6b34', '#4a5a2a', '#6f7a3c', '#7d6f3a'];
    for (let i = 0; i < 26; i++) {
      const x0 = 20 + r() * 88, h = 50 + r() * 74, lean = (r() - 0.5) * 50, w = 2 + r() * 3;
      g.strokeStyle = pal[Math.floor(r() * pal.length)]; g.lineWidth = w; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x0, 128); g.quadraticCurveTo(x0 + lean * 0.3, 128 - h * 0.6, x0 + lean, 128 - h); g.stroke();
    }
    const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding;
    const mat = BV.mat({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.95, metalness: 0, color: night ? 0x9aa0a8 : 0xffffff });
    const card = new THREE.PlaneGeometry(1, 1); card.translate(0, 0.5, 0);
    const card2 = card.clone().rotateY(Math.PI / 2);
    const geo = THREE.BufferGeometryUtils && THREE.BufferGeometryUtils.mergeBufferGeometries ? THREE.BufferGeometryUtils.mergeBufferGeometries([card, card2]) : (() => {
      const g2 = new THREE.BufferGeometry(); const a = card.toNonIndexed(), b = card2.toNonIndexed();
      for (const k of ['position', 'normal', 'uv']) { const A = a.attributes[k].array, Bv = b.attributes[k].array, o = new Float32Array(A.length + Bv.length); o.set(A); o.set(Bv, A.length); g2.setAttribute(k, new THREE.BufferAttribute(o, a.attributes[k].itemSize)); }
      return g2; })();
    // up-facing normals: the tufts take the ground's light instead of turning black on their back faces
    const N = geo.attributes.normal; for (let i = 0; i < N.count; i++) N.setXYZ(i, 0, 1, 0);
    const spots = [], rr = BV.U.rng(911);
    const blocked = (x, z) => boxes.some(b => b.solid && x > b.min[0] - 0.05 && x < b.max[0] + 0.05 && z > b.min[2] - 0.05 && z < b.max[2] + 0.05 && b.min[1] < 0.3 && b.max[1] > 0.05);
    for (const b of boxes) {
      if (!b.solid || (b.max[1] - b.min[1]) < 1.2 || b.min[1] > 0.2 || !GRIME_MATS[b.mat]) continue;
      const faces = [[b.min[0], b.max[0], b.min[2] - 0.12, 0], [b.min[0], b.max[0], b.max[2] + 0.12, 0], [b.min[2], b.max[2], b.min[0] - 0.12, 1], [b.min[2], b.max[2], b.max[0] + 0.12, 1]];
      for (const [a0, a1, off, ax] of faces) for (let t = a0 + 0.3 + rr() * 1.5; t < a1 - 0.3; t += (dry ? 1.4 : 0.7) + rr() * (dry ? 3 : 1.8)) {
        const x = ax ? off : t, z = ax ? t : off;
        if (blocked(x, z) || isIndoor(x, 0.5, z) || x < data.bounds.minX || x > data.bounds.maxX || z < data.bounds.minZ || z > data.bounds.maxZ) continue;
        const n = 1 + Math.floor(rr() * 3);   // small clumps
        for (let k = 0; k < n; k++) spots.push([x + (rr() - 0.5) * (ax ? 0.18 : 0.7), z + (rr() - 0.5) * (ax ? 0.7 : 0.18), (dry ? 0.24 : 0.3) + rr() * (dry ? 0.26 : 0.42), rr() * Math.PI]);
      }
    }
    if (!spots.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, spots.length), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    spots.forEach(([x, z, h, rot], i) => { M4.compose(P.set(x, 0, z), Q.setFromAxisAngle(Y, rot), S.set(h * (0.8 + rr() * 0.5), h, h)); im.setMatrixAt(i, M4); });
    im.castShadow = false; im.receiveShadow = true; im.frustumCulled = false;
    scene.add(im); data.weeds = im; return im;
  }
  function buildGeometry(scene) {
    const groups = {};
    wallBoxes = boxes.filter(b => b.solid && b.max[1] - b.min[1] > 0.9 && b.min[1] < 0.5);
    for (const b of boxes) {
      const faces = b.faces || (b.min[1] <= 0.001 ? ['px', 'nx', 'pz', 'nz', 'py'] : ['px', 'nx', 'pz', 'nz', 'py', 'ny']);
      if (!faces.length) continue;
      const G = groups[b.mat] || (groups[b.mat] = { p: [], n: [], c: [], uv: [] });
      const sc = TEX_SCALE[b.mat] || 3;
      for (const fk of faces) {
        const F = FACES[fk];
        const o = F.o(b.min, b.max), U = F.u(b.min, b.max), V = F.v(b.min, b.max);
        const lu = Math.hypot(U[0], U[1], U[2]), lv = Math.hypot(V[0], V[1], V[2]);
        if (lu < 1e-4 || lv < 1e-4) continue;
        const cell = BV.classic ? (fk === 'py' || fk === 'ny' ? 0.6 : 0.9) : (fk === 'py' || fk === 'ny' ? 2 : 2.5);
        const nu = b.fit ? 1 : Math.max(1, Math.ceil(lu / cell)), nv = b.fit ? 1 : Math.max(1, Math.ceil(lv / cell));
        const pt = (i, j) => [o[0] + U[0] * i / nu + V[0] * j / nv, o[1] + U[1] * i / nu + V[1] * j / nv, o[2] + U[2] * i / nu + V[2] * j / nv];
        const bi = boxes.indexOf(b), uo = ((bi * 0.618) % 1), vo = ((bi * 0.382) % 1);
        const uvOf = (p, i, j) => {
          if (b.fit) return [i / nu, j / nv];
          if (fk === 'py' || fk === 'ny') return [p[0] / sc + uo, p[2] / sc + vo];
          return [p[F.uc] * F.us / sc + uo, p[1] / sc];
        };
        const verts = [];
        for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
          const p = pt(i, j);
          const col = b.noBake ? [1, 1, 1] : bake(p[0], p[1], p[2], F.n[0], F.n[1], F.n[2], b.mat);
          verts.push({ p, col, uv: uvOf(p, i, j) });
        }
        const idx = (i, j) => verts[j * (nu + 1) + i];
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
          const a = idx(i, j), bb = idx(i + 1, j), c = idx(i + 1, j + 1), d = idx(i, j + 1);
          [a, bb, c, a, c, d].forEach(v => { G.p.push(v.p[0], v.p[1], v.p[2]); G.n.push(F.n[0], F.n[1], F.n[2]); G.c.push(v.col[0], v.col[1], v.col[2]); G.uv.push(v.uv[0], v.uv[1]); });
        }
      }
    }
    const meshes = [];
    for (const mat in groups) {
      const G = groups[mat];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(G.p, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(G.n, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(G.c, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(G.uv, 2));
      geo.computeBoundingSphere();
      const ns = NORMAL_STR[mat];
      const m = BV.classic ? new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: BV.Textures.make(mat), vertexColors: true })) : new THREE.Mesh(geo, BV.mat({
        map: BV.Textures.make(mat), vertexColors: true,
        normalMap: ns ? BV.Textures.normal(mat, ns) : null, normalScale: new THREE.Vector2(1, 1),
        roughnessMap: NO_RMAP[mat] ? null : BV.Textures.roughness(mat, ROUGH[mat] !== undefined ? ROUGH[mat] : 0.92, 0.7),
        roughness: NO_RMAP[mat] ? (ROUGH[mat] !== undefined ? ROUGH[mat] : 0.92) : 1, metalness: METAL[mat] || 0, envMapIntensity: 0.6
      }));
      if (!BV.classic) wallBase(m.material, mat);
      m.castShadow = true; m.receiveShadow = true;
      m.matrixAutoUpdate = false; m.updateMatrix();
      scene.add(m); meshes.push(m);
    }
    // cylinders (barrels, pipes)
    const barrelTex = barrelTexture();
    for (const c of cyls) {
      let mesh;
      if (c.mat === 'barrel') {
        const shade = isIndoor(c.x, 0.5, c.z) ? 0.5 : 0.95;
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(c.r, c.r, c.h, 18), BV.mat({ map: barrelTex, roughness: 0.55, metalness: 0.45, color: new THREE.Color(shade, shade * 0.97, shade * 0.9) }));
        const rim = new THREE.Mesh(new THREE.TorusGeometry(c.r, 0.025, 6, 18), BV.mat({ color: 0x2b3a36, roughness: 0.5, metalness: 0.6 }));
        rim.rotation.x = Math.PI / 2; rim.position.y = c.h / 2 - 0.02; mesh.add(rim);
        const rim2 = rim.clone(); rim2.position.y = -0.1; mesh.add(rim2);
        mesh.position.set(c.x, c.h / 2, c.z); mesh.rotation.y = Math.random() * 6;
      } else if (c.mat === 'vpipe' || c.mat === 'tank') {
        const tank = c.mat === 'tank';
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(c.r, c.r, c.h, tank ? 20 : 8), BV.mat({ color: tank ? 0x5b5e57 : 0x3c3f3b, roughness: 0.6, metalness: 0.5, map: tank ? BV.Textures.make('metal') : null }));
        mesh.position.set(c.x, c.y + c.h / 2, c.z);
        if (tank) { const cap = new THREE.Mesh(new THREE.ConeGeometry(c.r * 1.03, 0.5, 20), mesh.material); cap.position.y = c.h / 2 + 0.25; mesh.add(cap); }
      } else {
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(c.r, c.r, c.h, 10), BV.mat({ color: 0x3a3e3a, roughness: 0.5, metalness: 0.6 }));
        mesh.rotation.z = Math.PI / 2; mesh.position.set(c.x + c.h / 2, c.y, c.z);
      }
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.updateMatrixWorld(true); scene.add(mesh);
    }
    let t1 = performance.now();
    buildProps(scene); BV.timings.props1 = performance.now() - t1; t1 = performance.now();
    buildAtmosphere(scene); BV.timings.atmos = performance.now() - t1; t1 = performance.now();
    // industrial wall dressing (not in the office)
    if (!data.noIndustrial) BV.Props.build(scene, boxes, isIndoor); BV.timings.props2 = performance.now() - t1; data.boxes = boxes;
    // lamp fixtures + glow sprites
    const glowMat = new THREE.SpriteMaterial({ map: BV.Textures.glow(), color: 0xffc070, transparent: true, opacity: 0.45, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });
    const glowMatCool = glowMat.clone(); glowMatCool.color = new THREE.Color(0x9cc4ff);
    BV.hdr(glowMat, 2.2); BV.hdr(glowMatCool, 2.2);   // v6.23: emissive sources are brighter than lit surfaces in the HDR pipeline
    const fixMat = BV.hdr(new THREE.MeshBasicMaterial({ color: 0xffe2a8, toneMapped: false }), 5);
    const bracketMat = BV.mat({ color: 0x2a2c2a, roughness: 0.5, metalness: 0.6 });
    const fixGeo = new THREE.BoxGeometry(0.42, 0.05, 0.22);
    const coolFix = BV.hdr(new THREE.MeshBasicMaterial({ color: 0xcfe2ff, toneMapped: false }), 4);
    const lampGroup = new THREE.Group();
    const H_PANEL = 3.595, panelGeo = new THREE.PlaneGeometry(1.2, 0.6).rotateX(Math.PI / 2);
    const panelLed = BV.hdr(new THREE.MeshBasicMaterial({ color: 0xf4f6ff, toneMapped: false }), 3.2), frameMat = BV.mat({ color: 0xc9ccd0, roughness: 0.4, metalness: 0.7 });
    const gp = [], gc = [];
    for (const L of lamps) {
      if (L.sky || L.fest) continue;
      if (L.exit) {   // green emergency light box on the tunnel wall
        const f = new THREE.Mesh(L.ax === 'x' ? new THREE.BoxGeometry(0.5, 0.2, 0.16) : new THREE.BoxGeometry(0.16, 0.2, 0.5), BV.hdr(new THREE.MeshBasicMaterial({ color: 0x5cff8a, toneMapped: false }), 2.6));
        f.position.set(L.x, L.y, L.z); lampGroup.add(f); gp.push(L.x, L.y, L.z); gc.push(0.3, 1, 0.5); continue;
      }
      if (L.panel) {   // recessed 1.2 x 0.6 m LED panel in the ceiling grid: emissive diffuser + thin aluminium frame
        const f = new THREE.Mesh(panelGeo, panelLed); f.position.set(L.x, H_PANEL, L.z); lampGroup.add(f);
        for (const [w, d, ox, oz] of [[1.24, 0.03, 0, 0.315], [1.24, 0.03, 0, -0.315], [0.03, 0.6, 0.615, 0], [0.03, 0.6, -0.615, 0]]) {
          const fr = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, d), frameMat); fr.position.set(L.x + ox, H_PANEL - 0.005, L.z + oz); lampGroup.add(fr); }
        continue;   // no glow sprite: the HDR panel blooms by itself
      }
      if (L.wall) {   // caged bulkhead on a short bracket
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.18), fixMat); f.position.set(L.x, L.y, L.z); lampGroup.add(f);
        const cage = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.26, 0.24), bracketMat); cage.scale.set(1, 0.25, 1); cage.position.set(L.x, L.y + 0.13, L.z); lampGroup.add(cage);
      } else if (!L.noFix) {
        const f = new THREE.Mesh(fixGeo, L.c[2] > 0.9 ? coolFix : fixMat);
        f.position.set(L.x, L.y + 0.05, L.z); lampGroup.add(f);
        const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 0.22, 10, 1, true), bracketMat);
        hood.position.set(L.x, L.y + 0.18, L.z); lampGroup.add(hood);
      }
      gp.push(L.x, L.y - 0.05, L.z); const cc = new THREE.Color(L.c[2] > 0.9 ? 0x9cc4ff : L.c[1] > 0.9 ? 0xfff4e0 : 0xffc070); gc.push(cc.r, cc.g, cc.b);
    }
    BV.Models.mergeTree(lampGroup); scene.add(lampGroup);
    // all lamp glows in a single draw call
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3));
    scene.add(new THREE.Points(gg, BV.hdr(new THREE.PointsMaterial({ map: BV.Textures.glow(), size: 1.5, vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), 2)));
    // decals
    for (const d of decals) {
      const mat = BV.mat({ map: d.tex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.9 });
      const isLit = !isIndoor(d.pos[0], d.pos[1], d.pos[2]); mat.color = new THREE.Color(isLit ? 1 : 0.7, isLit ? 1 : 0.68, isLit ? 1 : 0.65);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(d.size, d.h || d.size), mat);
      m.position.set(d.pos[0], d.pos[1], d.pos[2]);
      m.lookAt(d.pos[0] + d.n[0], d.pos[1] + d.n[1], d.pos[2] + d.n[2]);
      m.receiveShadow = true; scene.add(m);
    }
    return meshes;
  }
  /* ---------------- detailed props ---------------- */
  function buildProps(scene) {
    const S = (o) => BV.mat(o);
    const bagMat = S({ map: burlapTexture(), roughness: 0.95, color: 0xb8a27c });
    const bagGeo = new THREE.SphereGeometry(0.5, 10, 6); bagGeo.scale(0.55, 0.2, 0.3);
    for (const p of props) {
      if (p.type === 'sandbags') {
        const g = new THREE.Group();
        const alongX = (p.x1 - p.x0) > (p.z1 - p.z0), len = alongX ? p.x1 - p.x0 : p.z1 - p.z0;
        const n = Math.max(2, Math.round(len / 0.52)), rows = Math.round(p.h / 0.2);
        for (let r = 0; r < rows; r++) for (let i = 0; i < n - (r % 2); i++) {
          const b = new THREE.Mesh(bagGeo, bagMat);
          const t = (i + 0.5 + (r % 2) * 0.5) / n * len;
          const cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2;
          if (alongX) b.position.set(p.x0 + t, 0.1 + r * 0.19, cz + (Math.random() - 0.5) * 0.06);
          else { b.position.set(cx + (Math.random() - 0.5) * 0.06, 0.1 + r * 0.19, p.z0 + t); b.rotation.y = Math.PI / 2; }
          b.rotation.y += (Math.random() - 0.5) * 0.25; b.rotation.z = (Math.random() - 0.5) * 0.08;
          b.castShadow = true; b.receiveShadow = true; g.add(b);
        }
        BV.Models.mergeTree(g); scene.add(g);
      } else if (p.type === 'wagon') {
        const g = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(p.len, p.h - 0.6, 3.0), S({ color: p.kind === 'diesel' ? 0x2f5a34 : 0x3e4a52, roughness: 0.8, metalness: 0.3 }));
        body.position.y = 0.6 + (p.h - 0.6) / 2; body.castShadow = true; body.receiveShadow = true; g.add(body); g.position.set(p.x, 0, p.z); scene.add(g);
        (data.wagons = data.wagons || []).push({ g, p });
      } else if (p.type === 'car') {
        const g = carModel(p.color); g.position.set(p.x, 0, p.z); g.rotation.y = p.rot; BV.Models.mergeTree(g); scene.add(g);
        if (p.model) (data.cars = data.cars || []).push({ g, p });   // swapped for the real model once it is loaded
      } else if (p.type in DRESS) { if (p.type === 'generator') (data.emitters = data.emitters || []).push({ kind: 'generator', x: p.x, z: p.z }); const g = DRESS[p.type](p, S); g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); BV.Models.mergeTree(g); scene.add(g);
      } else if (p.type === 'puddle') {
        const m = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), S({ color: 0x16181a, roughness: 0.08, metalness: 0.0, transparent: true, opacity: 0.7, envMapIntensity: 0.7, polygonOffset: true, polygonOffsetFactor: -1 }));
        m.scale.set(p.w, p.d, 1); m.rotation.x = -Math.PI / 2; m.position.set(p.x, 0.012, p.z); m.receiveShadow = true; scene.add(m);
      }
    }
    if (beacons.length) {   // blinking red obstruction lights (one draw call)
      const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(beacons.flat(), 3));
      const bm = BV.hdr(new THREE.PointsMaterial({ map: BV.Textures.glow(), color: 0xff2a14, size: 1.1, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), 2.6);
      const pts = new THREE.Points(bg, bm); pts.frustumCulled = false;
      pts.onBeforeRender = () => { const t = performance.now() / 1000 % 1.6; bm.opacity = t < 0.25 ? 1 : t < 0.5 ? 1 - (t - 0.25) * 3.6 : 0.08; };
      scene.add(pts);
      const lensM = BV.hdr(new THREE.MeshBasicMaterial({ color: 0xff3018, toneMapped: false }), 4);
      for (const b of beacons) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), lensM); m.position.set(b[0], b[1], b[2]); scene.add(m); }
    }
  }
  /* ---- v6.12 set dressing models (SECTOR-17) ---- */
  const DRESS = (() => {
    const box = (g, m, w, h, d, x, y, z, rx, ry, rz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.set(rx || 0, ry || 0, rz || 0); g.add(o); return o; };
    const cyl = (g, m, r0, r1, h, x, y, z, rx, rz, seg) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg || 10), m); o.position.set(x, y, z); o.rotation.set(rx || 0, 0, rz || 0); g.add(o); return o; };
    const M = {};
    const mm = (k, o) => M[k] || (M[k] = BV.mat(o));
    const steel = () => mm('steel', { color: 0x2c2f2d, roughness: 0.5, metalness: 0.65 });
    const galv = () => mm('galv', { color: 0x8b908c, roughness: 0.45, metalness: 0.7 });
    const rubber = () => mm('rubber', { color: 0x131313, roughness: 0.9 });
    return {
      lamppost(p) {
        const g = new THREE.Group(), m = steel(), dx = p.hx - p.x, dz = p.hz - p.z, L = Math.hypot(dx, dz);
        cyl(g, m, 0.08, 0.12, p.h, p.x, p.h / 2, p.z, 0, 0, 10);
        cyl(g, m, 0.2, 0.24, 0.5, p.x, 0.25, p.z, 0, 0, 10);                         // base plinth
        const arm = cyl(g, m, 0.045, 0.045, L + 0.1, (p.x + p.hx) / 2, p.h, (p.z + p.hz) / 2, Math.PI / 2, 0, 6);
        arm.rotation.set(Math.PI / 2, 0, 0); arm.rotation.order = 'YXZ'; arm.rotation.y = Math.atan2(dx, dz);
        const brace = cyl(g, m, 0.03, 0.03, L * 0.75, p.x + dx * 0.3, p.h - 0.35, p.z + dz * 0.3, 0, 0, 5);
        brace.rotation.order = 'YXZ'; brace.rotation.y = Math.atan2(dx, dz); brace.rotation.x = 1.0;
        box(g, mm('cab', { color: 0x4a4f4a, roughness: 0.6, metalness: 0.4 }), 0.22, 0.34, 0.14, p.x, 1.3, p.z + (p.z > -40 ? -0.14 : 0.14)); // fuse box
        return g;
      },
      mast(p) {
        const g = new THREE.Group(), m = galv();
        cyl(g, m, 0.12, 0.2, p.h, p.x, p.h / 2, p.z, 0, 0, 8);
        cyl(g, steel(), 0.35, 0.4, 0.4, p.x, 0.2, p.z, 0, 0, 8);
        const ry = Math.atan2(p.dx, p.dz), hx = p.x + p.dx * 0.6, hz = p.z + p.dz * 0.6;
        const bar = box(g, m, 2.4, 0.12, 0.12, hx, 9.0, hz); bar.rotation.y = ry;
        const lens = mm('floodLens', { color: 0xffffff, emissive: 0xfff2d8, emissiveIntensity: 2.2, roughness: 0.2 });
        for (const s of [-0.75, 0.75]) {
          const ox = Math.cos(ry) * s, oz = -Math.sin(ry) * s;
          const head = new THREE.Group(); head.position.set(hx + ox + p.dx * 0.3, 8.75, hz + oz + p.dz * 0.3); head.rotation.order = 'YXZ'; head.rotation.y = ry; head.rotation.x = 0.55;
          const hb = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.48, 0.22), steel()); head.add(hb);
          const hl = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.38), lens); hl.position.z = 0.115; head.add(hl);
          g.add(head);
        }
        // ladder rungs up the mast
        for (let y = 0.6; y < p.h - 0.6; y += 0.45) box(g, m, 0.34, 0.025, 0.025, p.x - p.dz * 0.22, y, p.z + p.dx * 0.22, 0, ry, 0);
        return g;
      },
      festoon(p) {
        const g = new THREE.Group(), pts = [];
        for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push(new THREE.Vector3(p.a[0] + (p.b[0] - p.a[0]) * t, p.a[1] - Math.sin(t * Math.PI) * p.sag, p.a[2] + (p.b[2] - p.a[2]) * t)); }
        g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 4), rubber()));
        const bulb = mm('bulb', { color: 0xffffff, emissive: 0xffc27a, emissiveIntensity: 3, roughness: 0.3 });
        const gp = [];
        for (let i = 1; i < 14; i++) { const t = i / 14, x = p.a[0] + (p.b[0] - p.a[0]) * t, y = p.a[1] - Math.sin(t * Math.PI) * p.sag - 0.09, z = p.a[2] + (p.b[2] - p.a[2]) * t;
          cyl(g, bulb, 0.045, 0.045, 0.1, x, y, z, 0, 0, 6); gp.push(x, y - 0.02, z); }
        for (const e of [p.a, p.b]) box(g, steel(), 0.08, 0.08, 0.3, e[0], e[1], e[2] + (e[2] < 0 ? 0.12 : -0.12));   // wall anchors
        const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
        const glow = new THREE.Points(gg, BV.hdr(new THREE.PointsMaterial({ map: BV.Textures.glow(), color: 0xffb862, size: 0.7, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), 2.4));
        g.add(glow);
        return g;
      },
      dumpster(p) {
        const g = new THREE.Group(), body = mm('dump', { color: 0x4b8a58, roughness: 0.7, metalness: 0.2, map: BV.Textures.make('metal') });
        box(g, body, 2.0, 1.05, 1.25, 0, 0.62, 0);
        box(g, body, 2.08, 0.1, 1.33, 0, 0.62 + 0.45, 0);                               // rim
        box(g, mm('lid', { color: 0x1d1f1d, roughness: 0.85 }), 2.0, 0.05, 0.66, 0, 1.2, 0.31, -0.18);
        box(g, mm('lid', { color: 0x1d1f1d, roughness: 0.85 }), 2.0, 0.05, 0.66, 0, 1.24, -0.27, 0.32);                    // one lid propped open
        for (const sx of [-0.85, 0.85]) for (const sz of [-0.5, 0.5]) cyl(g, rubber(), 0.08, 0.08, 0.06, sx, 0.08, sz, Math.PI / 2, 0, 10);
        box(g, steel(), 2.15, 0.08, 0.08, 0, 0.75, 0.66);                                // fork pockets
        const tag = box(g, mm('tag', { color: 0xd8c27a, roughness: 0.6 }), 0.5, 0.3, 0.01, 0.5, 0.75, 0.632);
        g.position.set(p.x, 0, p.z); g.rotation.y = p.ry; return g;
      },
      forklift(p) {
        const g = new THREE.Group(), yel = mm('fork', { color: 0xc99318, roughness: 0.5, metalness: 0.3 }), blk = steel();
        box(g, yel, 1.15, 0.75, 2.0, 0, 0.62, 0.15);                                     // chassis
        box(g, blk, 1.1, 0.6, 0.5, 0, 0.55, 1.2);                                        // counterweight
        box(g, mm('seat', { color: 0x141414, roughness: 0.8 }), 0.5, 0.12, 0.45, 0, 1.08, 0.45);
        box(g, mm('seat', { color: 0x141414, roughness: 0.8 }), 0.5, 0.5, 0.1, 0, 1.32, 0.7);
        for (const sx of [-0.52, 0.52]) for (const sz of [-0.7, 0.95]) { box(g, blk, 0.06, 1.3, 0.06, sx, 1.65, sz); }   // overhead guard posts
        box(g, blk, 1.1, 0.06, 1.75, 0, 2.3, 0.12);
        for (let i = -3; i <= 3; i++) box(g, blk, 0.04, 0.04, 1.7, i * 0.15, 2.34, 0.12);
        for (const sx of [-0.35, 0.35]) box(g, blk, 0.1, 2.15, 0.12, sx, 1.08, -0.95);    // mast
        box(g, blk, 0.85, 0.1, 0.1, 0, 2.1, -0.95);
        box(g, blk, 0.85, 0.5, 0.06, 0, 0.35, -1.06);                                    // carriage
        for (const sx of [-0.28, 0.28]) box(g, galv(), 0.1, 0.05, 1.05, sx, 0.08, -1.6);  // forks on the ground
        box(g, mm('woodp', { color: 0x8a6a42, roughness: 0.85 }), 1.0, 0.13, 1.1, 0, 0.17, -1.6);   // pallet on the forks
        for (const sz of [-0.55, 0.95]) for (const sx of [-0.55, 0.55]) cyl(g, rubber(), 0.3, 0.3, 0.24, sx, 0.3, sz, 0, Math.PI / 2, 14);
        cyl(g, blk, 0.012, 0.012, 0.35, 0.18, 1.25, -0.25, 0.6, 0, 6);                    // steering column
        g.position.set(p.x, 0, p.z); g.rotation.y = p.ry; return g;
      },
      generator(p) {
        const g = new THREE.Group(), body = mm('gen', { color: 0x8a9c6c, roughness: 0.6, metalness: 0.2, map: BV.Textures.make('metal') });
        box(g, body, 2.9, 1.3, 1.6, 0, 0.8, 0);
        box(g, steel(), 3.0, 0.15, 1.7, 0, 0.08, 0);                                     // skid
        for (let i = 0; i < 9; i++) box(g, steel(), 0.04, 0.8, 0.02, -1.1 + i * 0.08, 0.85, 0.81);   // louvres
        box(g, mm('panel', { color: 0x1d1f1c, roughness: 0.5 }), 0.6, 0.45, 0.02, 0.8, 1.0, 0.81);
        cyl(g, steel(), 0.08, 0.08, 0.9, 1.1, 1.9, -0.4, 0, 0, 8);                        // exhaust
        cyl(g, steel(), 0.1, 0.08, 0.12, 1.1, 2.37, -0.4, 0, 0, 8);
        const ledM = BV.hdr(new THREE.MeshBasicMaterial({ color: 0x40ff60, toneMapped: false }), 3);
        box(g, ledM, 0.05, 0.05, 0.02, 0.62, 1.12, 0.825);
        g.position.set(p.x, 0, p.z); g.rotation.y = p.ry || 0; return g;
      },
      drum(p) {
        const g = new THREE.Group(), w = mm('drumw', { color: 0x7a5a36, roughness: 0.85 });
        for (const dz of [-0.36, 0.36]) cyl(g, w, 0.75, 0.75, 0.08, 0, 0.75, dz, Math.PI / 2, 0, 18);
        cyl(g, mm('cablek', { color: 0x1a1a1a, roughness: 0.6 }), 0.5, 0.5, 0.66, 0, 0.75, 0, Math.PI / 2, 0, 16);
        g.position.set(p.x, 0, p.z); return g;
      },
      pipes(p) {
        const g = new THREE.Group(), m = mm('pipeR', { color: 0xa8714a, roughness: 0.6, metalness: 0.25, map: BV.Textures.make('metal') }), L = p.x1 - p.x0;
        const rows = [[-0.62, 0, 0.62], [-0.31, 0.31], [0]];
        rows.forEach((row, k) => row.forEach(dz => cyl(g, m, 0.3, 0.3, L, (p.x0 + p.x1) / 2, 0.3 + k * 0.52, p.z + dz * 0.95, 0, Math.PI / 2, 12)));
        for (const x of [p.x0 + 0.8, p.x1 - 0.8]) box(g, mm('woodp', { color: 0x8a6a42, roughness: 0.85 }), 0.12, 0.1, 1.7, x, 0.05, p.z);
        return g;
      },
      scaffold(p) {
        const g = new THREE.Group(), m = galv(), plank = mm('plank', { color: 0x8c6c44, roughness: 0.9 }), top = Math.max(...p.levels) + 0.9;
        for (let x = p.x0; x <= p.x1 + 0.01; x += 4) for (const z of [p.z0, p.z1]) cyl(g, m, 0.045, 0.045, top, x, top / 2, z, 0, 0, 6);
        for (const y of p.levels) {
          for (const z of [p.z0, p.z1]) cyl(g, m, 0.04, 0.04, p.x1 - p.x0, (p.x0 + p.x1) / 2, y, z, 0, Math.PI / 2, 6);
          cyl(g, m, 0.04, 0.04, p.x1 - p.x0, (p.x0 + p.x1) / 2, y + 0.95, p.z0, 0, Math.PI / 2, 6);   // guard rail
          for (let i = 0; i < 3; i++) box(g, plank, p.x1 - p.x0, 0.05, 0.3, (p.x0 + p.x1) / 2, y + 0.05, p.z0 + 0.2 + i * 0.33);
        }
        for (let x = p.x0; x < p.x1 - 0.01; x += 4) { const d = cyl(g, m, 0.035, 0.035, Math.hypot(4, p.levels[0]), x + 2, p.levels[0] / 2, p.z0, 0, Math.atan2(4, p.levels[0]), 6); }
        const net = mm('net', { color: 0x2f6a8a, roughness: 0.9, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
        box(g, net, p.x1 - p.x0, 2.0, 0.01, (p.x0 + p.x1) / 2, p.levels[2] + 0.1, p.z0 - 0.05);
        return g;
      },
      rack(p) {
        const g = new THREE.Group(), m = mm('rackB', { color: 0x2d4f86, roughness: 0.5, metalness: 0.5 }), o = mm('rackO', { color: 0xd06a1a, roughness: 0.5, metalness: 0.4 });
        const W = p.x1 - p.x0, cz = (p.z0 + p.z1) / 2, D = p.z1 - p.z0;
        for (let x = p.x0 + 0.05; x <= p.x1; x += W / 2 - 0.05) for (const z of [p.z0 + 0.05, p.z1 - 0.05]) box(g, m, 0.08, 2.8, 0.08, x, 1.4, z);
        const cr = [BV.Textures.make('crate'), BV.Textures.make('crateMil')].map(t => t || null);
        for (const y of [0.12, 1.35, 2.55]) {
          box(g, o, W, 0.1, 0.06, (p.x0 + p.x1) / 2, y, p.z0 + 0.05); box(g, o, W, 0.1, 0.06, (p.x0 + p.x1) / 2, y, p.z1 - 0.05);
          if (y > 2.5) continue;
          for (let x = p.x0 + 0.7; x < p.x1 - 0.5; x += 1.45) { const s = 0.75 + ((x * 7.3) % 0.35); box(g, mm('cr' + (x | 0) % 2, cr[(x | 0) % 2] ? { map: cr[(x | 0) % 2], roughness: 0.8 } : { color: (x | 0) % 2 ? 0x4f5a3c : 0x8a6a42, roughness: 0.8 }), s * 1.2, s, D * 0.8, x, y + 0.05 + s / 2, cz); }
        }
        return g;
      },
      signal(p) {   // railway signal: mast, head with red / green lenses, hood
        const g = new THREE.Group(), m = steel();
        cyl(g, m, 0.06, 0.08, 4.4, 0, 2.2, 0, 0, 0, 8);
        box(g, mm('sigHead', { color: 0x101010, roughness: 0.6 }), 0.42, 1.0, 0.25, 0, 4.1, 0);
        const red = BV.hdr(new THREE.MeshBasicMaterial({ color: 0xff2a1a, toneMapped: false }), 4), dim = mm('sigDim', { color: 0x1c2a1c, roughness: 0.3 });
        cyl(g, red, 0.1, 0.1, 0.04, 0, 4.35, 0.14, Math.PI / 2, 0, 12); cyl(g, dim, 0.1, 0.1, 0.04, 0, 3.95, 0.14, Math.PI / 2, 0, 12);
        box(g, mm('sigHood', { color: 0x0c0c0c, roughness: 0.6 }), 0.3, 0.03, 0.16, 0, 4.47, 0.2);
        box(g, m, 0.7, 0.04, 0.04, 0, 3.0, -0.1);                                       // ladder landing
        const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute([0, 4.35, 0.2], 3));
        g.add(new THREE.Points(gg, BV.hdr(new THREE.PointsMaterial({ map: BV.Textures.glow(), color: 0xff3020, size: 1.0, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), 2.4)));
        g.position.set(p.x, 0, p.z); g.rotation.y = p.ry; return g;
      },
      laundry(p) {   // washing line with hanging cloths (desert alleys)
        const g = new THREE.Group(), pts = [];
        for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector3(p.a[0] + (p.b[0] - p.a[0]) * t, p.a[1] + (p.b[1] - p.a[1]) * t - Math.sin(t * Math.PI) * 0.35, p.a[2] + (p.b[2] - p.a[2]) * t)); }
        g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.01, 4), mm('rope', { color: 0x5a4c38, roughness: 0.9 })));
        const cols = [0xb8452e, 0xe2d6b8, 0x3d6f8f, 0xd6a12c, 0x6e8a4a, 0xc9c0ae], dx = p.b[0] - p.a[0], dz = p.b[2] - p.a[2], ry = Math.atan2(dx, dz) + Math.PI / 2;
        for (let i = 1; i < 6; i++) { const t = i / 6 + (i % 2 ? 0.02 : -0.02), w = 0.5 + (i * 0.37 % 0.4), h = 0.55 + (i * 0.23 % 0.5);
          const c = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mm('cloth' + i % 6, { color: cols[i % 6], roughness: 0.95, side: THREE.DoubleSide }));
          c.position.set(p.a[0] + dx * t, p.a[1] + (p.b[1] - p.a[1]) * t - Math.sin(t * Math.PI) * 0.35 - h / 2, p.a[2] + dz * t); c.rotation.y = ry; c.rotation.z = (i % 3 - 1) * 0.04; g.add(c); }
        return g;
      },
      plant(p) {
        const g = new THREE.Group();
        cyl(g, mm('pot', { color: 0x3a3632, roughness: 0.6 }), 0.28, 0.22, 0.5, 0, 0.25, 0, 0, 0, 14);
        const leaf = mm('leaf', { color: 0x3f6b2e, roughness: 0.7, side: THREE.DoubleSide });
        for (let i = 0; i < 9; i++) { const a = i * 2.4, l = 0.55 + (i % 3) * 0.15;
          const lf = new THREE.Mesh(new THREE.PlaneGeometry(0.16, l), leaf); lf.position.set(Math.sin(a) * 0.12, 0.5 + l * 0.45, Math.cos(a) * 0.12); lf.rotation.order = 'YXZ'; lf.rotation.y = a; lf.rotation.x = 0.45 + (i % 2) * 0.25; g.add(lf); }
        g.position.set(p.x, 0, p.z); return g;
      },
      vending(p) {
        const g = new THREE.Group();
        box(g, mm('vend', { color: 0xa8231c, roughness: 0.4, metalness: 0.3 }), 1.1, 1.9, 0.84, 0, 0.95, 0);
        box(g, mm('vendGlass', { color: 0xffffff, emissive: 0xdde8ff, emissiveIntensity: 0.9, roughness: 0.1 }), 0.68, 1.3, 0.02, -0.15, 1.1, 0.425);
        for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) box(g, mm('can' + (r + c) % 3, { color: [0xd03a2a, 0x2a6ed0, 0xe8c030][(r + c) % 3], roughness: 0.4, metalness: 0.5 }), 0.1, 0.16, 0.05, -0.4 + c * 0.17, 0.62 + r * 0.25, 0.44);
        box(g, mm('vendPanel', { color: 0x1a1a1a, roughness: 0.5 }), 0.22, 0.5, 0.03, 0.36, 1.25, 0.43);
        g.position.set(p.x, 0, p.z); g.rotation.y = p.ry; return g;
      },
      cooler(p) {
        const g = new THREE.Group();
        box(g, mm('coolerB', { color: 0xe6e6e2, roughness: 0.5 }), 0.36, 1.0, 0.36, 0, 0.5, 0);
        cyl(g, mm('coolerW', { color: 0x9cc8ea, roughness: 0.05, transparent: true, opacity: 0.75 }), 0.15, 0.15, 0.42, 0, 1.22, 0, 0, 0, 14);
        box(g, mm('coolerT', { color: 0x2a5ea8, roughness: 0.4 }), 0.06, 0.04, 0.04, 0.06, 0.82, 0.19); box(g, mm('coolerR', { color: 0xc0302a, roughness: 0.4 }), 0.06, 0.04, 0.04, -0.06, 0.82, 0.19);
        g.position.set(p.x, 0, p.z); return g;
      },
      printer(p) {
        const g = new THREE.Group(), w = mm('printer', { color: 0xd8d8d2, roughness: 0.5 });
        box(g, w, 0.8, 0.7, 0.66, 0, 0.35, 0); box(g, mm('printerD', { color: 0x3a3c3e, roughness: 0.5 }), 0.8, 0.28, 0.66, 0, 0.84, 0);
        box(g, w, 0.6, 0.04, 0.4, 0, 1.0, 0.05, -0.2); box(g, mm('paperW', { color: 0xf4f4f0, roughness: 0.9 }), 0.3, 0.02, 0.4, 0.1, 0.72, 0.35);
        g.position.set(p.x, 0, p.z); g.rotation.y = p.ry; return g;
      },
      board(p) {   // whiteboard on a wall, with scribbles
        const g = new THREE.Group(), c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
        x.fillStyle = '#f2f3f0'; x.fillRect(0, 0, 256, 128); x.lineWidth = 3;
        for (let i = 0; i < 7; i++) { x.strokeStyle = ['#1d3f8a', '#b0241c', '#1f6a3a'][i % 3]; x.beginPath(); const y = 18 + i * 15; x.moveTo(14 + (i % 2) * 20, y); for (let k = 0; k < 8; k++) x.lineTo(30 + k * 22 + (i % 2) * 20, y + Math.sin(k * 1.7 + i) * 4); x.stroke(); }
        x.strokeStyle = '#1d3f8a'; x.strokeRect(160, 60, 70, 50); x.beginPath(); x.moveTo(160, 110); x.lineTo(195, 70); x.lineTo(230, 95); x.stroke();
        const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
        box(g, mm('boardFrame', { color: 0x9a9da0, roughness: 0.4, metalness: 0.6 }), p.w + 0.08, 1.28, 0.03, 0, 1.6, 0);
        const f = new THREE.Mesh(new THREE.PlaneGeometry(p.w, 1.2), BV.mat({ map: t, roughness: 0.25 })); f.position.set(0, 1.6, 0.02); f.userData.keep = true; g.add(f);
        box(g, mm('boardFrame', {}), p.w * 0.6, 0.04, 0.08, 0, 0.98, 0.04);
        g.position.set(p.x, 0, p.z); g.rotation.y = p.ry; return g;
      },
      roofbox(p) {   // rooftop AC unit with fan grille
        const g = new THREE.Group(); box(g, mm('acBox', { color: 0xbfc1bd, roughness: 0.5, metalness: 0.4 }), 1.6, 0.9, 1.1, 0, p.y + 0.45, 0);
        cyl(g, mm('acFan', { color: 0x202224, roughness: 0.6 }), 0.38, 0.38, 0.02, 0, p.y + 0.91, 0, 0, 0, 16);
        g.position.set(p.x, 0, p.z); return g;
      },
      bench(p) {
        const g = new THREE.Group(), cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2, L = p.z1 - p.z0, W = p.x1 - p.x0;
        box(g, mm('benchTop', { color: 0x5a4a36, roughness: 0.8 }), W, 0.06, L, cx, 0.92, cz);
        box(g, steel(), W, 0.05, L, cx, 0.3, cz);
        for (const dz of [-L / 2 + 0.06, L / 2 - 0.06]) for (const dx of [-W / 2 + 0.06, W / 2 - 0.06]) box(g, steel(), 0.06, 0.9, 0.06, cx + dx, 0.45, cz + dz);
        box(g, mm('vice', { color: 0x2f5aa0, roughness: 0.4, metalness: 0.6 }), 0.25, 0.18, 0.2, cx - 0.1, 1.04, cz - 1.1);
        box(g, mm('toolbox', { color: 0xa11c18, roughness: 0.45, metalness: 0.4 }), 0.35, 0.22, 0.55, cx, 1.06, cz + 0.8);
        const wx = p.side < 0 ? p.x0 + 0.02 : p.x1 - 0.02, ix = p.side < 0 ? 0.04 : -0.04;
        box(g, mm('pegboard', { color: 0x6e624e, roughness: 0.9 }), 0.03, 1.2, L, wx, 1.75, cz);
        for (let i = 0; i < 8; i++) box(g, steel(), 0.04, 0.22, 0.04, wx + ix, 1.5 + (i % 2) * 0.4, p.z0 + 0.4 + i * 0.37, 0, 0, 0.3 * ((i % 3) - 1));   // hanging tools
        return g;
      }
    };
  })();
  /* ---------------- atmosphere & far scenery ---------------- */
  function facadeTexture(seed) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d'), r = BV.U.rng(seed);
    g.fillStyle = '#2a2b2a'; g.fillRect(0, 0, 128, 256);
    const e = document.createElement('canvas'); e.width = 128; e.height = 256; const ge = e.getContext('2d');
    ge.fillStyle = '#000'; ge.fillRect(0, 0, 128, 256);
    for (let y = 6; y < 250; y += 12) for (let x = 6; x < 124; x += 10) {
      const lit = r() < 0.22;
      g.fillStyle = lit ? '#6b5a3a' : '#1b1d1e'; g.fillRect(x, y, 6, 7);
      if (lit) { ge.fillStyle = r() < 0.7 ? '#ffcc80' : '#bcd8ff'; ge.fillRect(x, y, 6, 7); }
    }
    const t = new THREE.CanvasTexture(c), te = new THREE.CanvasTexture(e);
    t.encoding = te.encoding = THREE.sRGBEncoding; return [t, te];
  }
  function buildAtmosphere(scene) {
    // distant industrial skyline beyond the compound walls
    const sky = new THREE.Group();
    const [ft, fe] = facadeTexture(5);
    const fm = BV.mat({ map: ft, emissiveMap: fe, emissive: 0xffffff, emissiveIntensity: BV.classic ? 0.5 : 0.9, roughness: 0.9, color: BV.classic ? 0x8c949b : 0x8a8a88 });
    const r = BV.U.rng(77);
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2 + r() * 0.08, dist = 95 + r() * 70;
      const w = 10 + r() * 22, d = 10 + r() * 18, h = 12 + r() * 38;
      const geo = new THREE.BoxGeometry(w, h, d);
      const uv = geo.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * w / 14, uv.getY(k) * h / 28);
      const m = new THREE.Mesh(geo, fm); m.position.set(Math.cos(a) * dist * 1.15, h / 2 - 1, Math.sin(a) * dist); m.rotation.y = r() * 0.6;
      sky.add(m);
      if (r() < 0.3) { const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, 22, 10), fm); ch.position.set(m.position.x + 3, h + 10, m.position.z); sky.add(ch); }
    }
    BV.Models.mergeTree(sky); scene.add(sky); data.skyline = sky;
    if (data.noCity) sky.visible = false;   // open desert horizon
    // two harbour gantry cranes
    const cm = BV.mat({ color: 0x7a2a1c, roughness: 0.7, metalness: 0.4 });
    const crane = (x, z, rot) => {
      const g = new THREE.Group();
      const leg = (lx, lz) => { const l = new THREE.Mesh(new THREE.BoxGeometry(1.2, 34, 1.2), cm); l.position.set(lx, 17, lz); g.add(l); };
      leg(-8, -6); leg(8, -6); leg(-8, 6); leg(8, 6);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 70), cm); beam.position.set(0, 35, 8); g.add(beam);
      const beam2 = beam.clone(); beam2.position.x = 6; g.add(beam2);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(5, 4, 5), cm); cab.position.set(3, 31, 18); g.add(cab);
      for (let k = 0; k < 8; k++) { const br = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 17), cm); br.position.set(-8 + (k % 2) * 16, 6 + Math.floor(k / 2) * 7.5, 0); br.rotation.x = 0.8 * (k % 4 < 2 ? 1 : -1); g.add(br); }
      g.position.set(x, 0, z); g.rotation.y = rot; BV.Models.mergeTree(g); scene.add(g);
    };
    if (!data.noCity) { crane(110, -95, 0.4); crane(140, -60, 0.4); }
    if (BV.MAP_ID === 'sector17') {
    // sagging overhead cables
    const wm = BV.mat({ color: 0x151515, roughness: 0.6 });
    const cable = (a, b, sag) => {
      const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag, a[2] + (b[2] - a[2]) * t)); }
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.025, 4), wm); scene.add(m);
    };
    cable([-34, 7.6, -28.3], [-34, 9.6, -44], 1.2); cable([-22, 7.6, -28.3], [-20, 9.6, -44], 1.3); cable([8, 6.6, -28.3], [10, 9.6, -44], 1.2);
    cable([-30, 7.6, -9.7], [-30, 7.6, 9.7], 1.6); cable([-18, 7.6, -9.7], [-16, 7.6, 9.7], 1.8); cable([4, 6.6, -9.7], [6, 6.6, 9.7], 1.5);
    cable([-40.3, 7.4, -20], [-62, 9.6, -24], 1.4); cable([-40.3, 7.4, 20], [-62, 9.6, 18], 1.4);
    }
    // dry grass tufts and gravel (instanced)
    const gc = document.createElement('canvas'); gc.width = 64; gc.height = 64; const gg = gc.getContext('2d');
    for (let i = 0; i < 40; i++) { gg.strokeStyle = `rgb(${78 + Math.random() * 30 | 0},${80 + Math.random() * 25 | 0},${48 + Math.random() * 15 | 0})`; gg.lineWidth = 2; gg.beginPath(); const x = 8 + Math.random() * 48; gg.moveTo(x, 64); gg.quadraticCurveTo(x + (Math.random() - 0.5) * 10, 40, x + (Math.random() - 0.5) * 22, 10 + Math.random() * 30); gg.stroke(); }
    const gt = new THREE.CanvasTexture(gc); gt.encoding = THREE.sRGBEncoding;
    const tuftGeo = new THREE.PlaneGeometry(0.7, 0.55); tuftGeo.translate(0, 0.27, 0);
    const tg2 = tuftGeo.clone(); tg2.rotateY(Math.PI / 2);
    const both = new THREE.BufferGeometry();
    ['position', 'normal', 'uv'].forEach(k => { const a = tuftGeo.toNonIndexed().attributes[k].array, b2 = tg2.toNonIndexed().attributes[k].array; const o = new Float32Array(a.length + b2.length); o.set(a); o.set(b2, a.length); both.setAttribute(k, new THREE.BufferAttribute(o, k === 'uv' ? 2 : 3)); });
    const spots = [];
    const free = (x, z) => !BV.Physics.collide(x, 0.05, z, 0.3, 0.5);
    for (let i = 0; i < 1600 && spots.length < 700; i++) {
      let x, z;
      if (i % 3 === 0) { x = -61 + r() * 20; z = -43 + r() * 86; }                                   // plaza
      else { const b = boxes[Math.floor(r() * boxes.length)]; if (!b.solid || b.max[1] < 3 || b.min[1] > 0.1) continue;   // wall bases
        const side = Math.floor(r() * 4); x = side < 2 ? b.min[0] + r() * (b.max[0] - b.min[0]) : (side === 2 ? b.min[0] - 0.25 : b.max[0] + 0.25);
        z = side >= 2 ? b.min[2] + r() * (b.max[2] - b.min[2]) : (side === 0 ? b.min[2] - 0.25 : b.max[2] + 0.25); }
      if (Math.abs(x) > 61.6 || Math.abs(z) > 43.6 || !free(x, z) || isIndoor(x, 0.5, z)) continue;
      spots.push([x, z]);
    }
    const im = new THREE.InstancedMesh(both, BV.mat({ map: gt, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 }), spots.length);
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    spots.forEach((p, i) => { q.setFromAxisAngle(BV.UP, r() * 6.28); const k = 0.6 + r() * 0.9; sc.set(k, k * (0.7 + r() * 0.6), k); ps.set(p[0], 0, p[1]); mtx.compose(ps, q, sc); im.setMatrixAt(i, mtx); });
    im.receiveShadow = true; scene.add(im);
    const rock = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.12, 0), BV.mat({ color: 0x6f6a60, roughness: 0.95 }), 260);
    for (let i = 0; i < 260; i++) { const p = spots[i % spots.length]; q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3)); const k = 0.4 + r() * 1.3; sc.set(k, k * 0.6, k); ps.set(p[0] + (r() - 0.5) * 1.2, 0.03, p[1] + (r() - 0.5) * 1.2); mtx.compose(ps, q, sc); rock.setMatrixAt(i, mtx); }
    rock.castShadow = true; rock.receiveShadow = true; scene.add(rock);
    if (BV.MAP_ID === 'sector17') {
    // skylight panels + volumetric light shafts in the B hall
    const shaftC = document.createElement('canvas'); shaftC.width = 32; shaftC.height = 128; const sg = shaftC.getContext('2d');
    const lg = sg.createLinearGradient(0, 0, 0, 128); lg.addColorStop(0, 'rgba(255,240,215,0.9)'); lg.addColorStop(1, 'rgba(255,240,215,0)');
    sg.fillStyle = lg; sg.fillRect(0, 0, 32, 128);
    const hg = sg.createLinearGradient(0, 0, 32, 0); hg.addColorStop(0, 'rgba(0,0,0,1)'); hg.addColorStop(0.3, 'rgba(0,0,0,0)'); hg.addColorStop(0.7, 'rgba(0,0,0,0)'); hg.addColorStop(1, 'rgba(0,0,0,1)');
    sg.globalCompositeOperation = 'destination-out'; sg.fillStyle = hg; sg.fillRect(0, 0, 32, 128);
    const st = new THREE.CanvasTexture(shaftC);
    const shaftMat = new THREE.MeshBasicMaterial({ map: st, transparent: true, opacity: BV.classic ? 0.09 : 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
    const panelMat = BV.hdr(new THREE.MeshBasicMaterial({ color: 0x9aa6b2, toneMapped: false }), 2.2);
    for (const [x, z] of skylights) {
      const pnl = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), panelMat); pnl.rotation.x = Math.PI / 2; pnl.position.set(x, 5.98, z); scene.add(pnl);
      for (let k = 0; k < 3; k++) {
        const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 7.2), shaftMat);
        sh.position.set(x + 1.1, 2.6, z + 0.6); sh.rotation.set(0.0, k * Math.PI / 3, -0.32);
        scene.add(sh);
      }
    }
    }
  }
  function carModel(color) {
    const g = new THREE.Group();
    const paint = BV.mat({ color, roughness: 0.35, metalness: 0.55 });
    const dark = BV.mat({ color: 0x151515, roughness: 0.8 });
    const glass = BV.mat({ color: 0x222a2e, roughness: 0.05, metalness: 0.6 });
    const chrome = BV.mat({ color: 0xbfc4c6, roughness: 0.2, metalness: 1 });
    // body: box with chamfered top edges (move top verts inward)
    const body = new THREE.BoxGeometry(4, 0.75, 1.9, 4, 1, 2);
    const pos = body.attributes.position;
    for (let i = 0; i < pos.count; i++) { if (pos.getY(i) > 0) { pos.setZ(i, pos.getZ(i) * 0.94); if (Math.abs(pos.getX(i)) > 1.9) pos.setY(i, pos.getY(i) - 0.12); } }
    body.computeVertexNormals();
    const b = new THREE.Mesh(body, paint); b.position.y = 0.72; g.add(b);
    // cabin: trapezoid
    const cab = new THREE.BoxGeometry(2.2, 0.62, 1.66);
    const cp = cab.attributes.position;
    for (let i = 0; i < cp.count; i++) if (cp.getY(i) > 0) { cp.setX(i, cp.getX(i) * 0.72 - 0.1); cp.setZ(i, cp.getZ(i) * 0.86); }
    cab.computeVertexNormals();
    const c = new THREE.Mesh(cab, glass); c.position.set(-0.15, 1.38, 0); g.add(c);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 1.4), paint); roof.position.set(-0.25, 1.7, 0); g.add(roof);
    const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 16); wheelGeo.rotateX(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.27, 10); hubGeo.rotateX(Math.PI / 2);
    for (const [x, z] of [[1.3, 0.86], [1.3, -0.86], [-1.3, 0.86], [-1.3, -0.86]]) {
      const w = new THREE.Mesh(wheelGeo, dark); w.position.set(x, 0.36, z); g.add(w);
      const h = new THREE.Mesh(hubGeo, chrome); h.position.set(x, 0.36, z); g.add(h);
    }
    const bump = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 1.84), chrome); bump.position.set(2.02, 0.55, 0); g.add(bump);
    const bump2 = bump.clone(); bump2.position.x = -2.02; g.add(bump2);
    const lightM = new THREE.MeshBasicMaterial({ color: 0x5a1a14 });
    [[-2.03, 0.78, 0.7], [-2.03, 0.78, -0.7]].forEach(p => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.3), lightM); l.position.set(p[0], p[1], p[2]); g.add(l); });
    const headM = BV.mat({ color: 0xd8d4c4, roughness: 0.1, metalness: 0.4 });
    [[2.03, 0.8, 0.65], [2.03, 0.8, -0.65]].forEach(p => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.32), headM); l.position.set(p[0], p[1], p[2]); g.add(l); });
    const under = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.2, 1.6), dark); under.position.y = 0.32; g.add(under);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }
  function burlapTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.fillStyle = '#9b8562'; g.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 64; i += 2) { g.fillStyle = 'rgba(60,45,25,0.25)'; g.fillRect(i, 0, 1, 64); g.fillRect(0, i, 64, 1); }
    for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '40,30,15' : '200,180,140'},0.25)`; g.fillRect(Math.random() * 64, Math.random() * 64, 2, 1); }
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
  }
  function barrelTexture() {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d');
    g.fillStyle = '#5a3b24'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#2f5a52'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 14, 64, 3); g.fillRect(0, 46, 64, 3);
    g.fillStyle = 'rgba(130,70,30,0.5)'; for (let i = 0; i < 12; i++) g.fillRect(Math.random() * 64, Math.random() * 30, 2, 10 + Math.random() * 20);
    g.fillStyle = 'rgba(230,200,60,0.85)'; g.fillRect(20, 24, 24, 14);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
  }

  /* ---------------- sky ---------------- */
  function buildSky(scene) {
    const tex = (BV.Real && BV.Real.skyTexture(data.env && data.env.sky)) || BV.Textures.make('sky', { size: 512, h: 256 });
    tex.wrapT = THREE.ClampToEdgeWrapping;
    const geo = new THREE.SphereGeometry(400, 24, 12);
    const mat = BV.HDR.invAces(new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));   // v6.23: same look in the HDR pipeline
    const sky = new THREE.Mesh(geo, mat); sky.renderOrder = -1;
    scene.add(sky); return sky;
  }

  /* ---------------- waypoint graph ---------------- */
  function buildGraph() {
    const nodes = data.waypoints.map((w, i) => ({ id: i, x: w[0], y: w[2] || 0, z: w[1], nb: [] }));
    const link = (a, b) => {
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (!a.nb.find(n => n.id === b.id)) a.nb.push({ id: b.id, d });
      if (!b.nb.find(n => n.id === a.id)) b.nb.push({ id: a.id, d });
    };
    const P = BV.Physics;
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j];
      if (Math.abs(a.y - b.y) > 0.1) continue;
      const d = Math.hypot(a.x - b.x, a.z - b.z); if (d > (data.linkDist || 24)) continue;
      // three parallel rays (body width) at knee and chest height
      const px = -(b.z - a.z) / d * 0.42, pz = (b.x - a.x) / d * 0.42;
      let clear = true;
      for (const off of [-1, 0, 1]) for (const h of [0.6, 1.4]) {
        if (!P.los({ x: a.x + px * off, y: a.y + h, z: a.z + pz * off }, { x: b.x + px * off, y: b.y + h, z: b.z + pz * off })) { clear = false; break; }
        if (!clear) break;
      }
      if (clear) link(a, b);
    }
    const find = (p) => nodes.find(n => Math.abs(n.x - p[0]) < 0.01 && Math.abs(n.z - p[1]) < 0.01);
    for (const l of data.links) { const a = find(l[0]), b = find(l[1]); if (a && b) link(a, b); }
    data.nodes = nodes;
    return nodes;
  }

  function nearestNode(x, y, z, requireLos) {
    let best = null, bd = 1e9;
    for (const n of data.nodes) {
      const d = Math.hypot(n.x - x, n.z - z) + Math.abs(n.y - y) * 3;
      if (d < bd) {
        if (requireLos && d > 1 && !BV.Physics.los({ x, y: y + 0.9, z }, { x: n.x, y: n.y + 0.9, z: n.z })) continue;
        bd = d; best = n;
      }
    }
    return best || nearestNode(x, y, z, false);
  }

  /* A* path between world positions -> array of {x,y,z} */
  function findPath(from, to) {
    const s = nearestNode(from.x, from.y, from.z, true), g = nearestNode(to.x, to.y, to.z, true);
    if (!s || !g) return [];
    const N = data.nodes, open = [s.id], came = {}, gS = { [s.id]: 0 }, fS = { [s.id]: 0 };
    const h = (n) => Math.hypot(n.x - g.x, n.z - g.z);
    const closed = new Set();
    let guard = 0;
    while (open.length && guard++ < 2000) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (fS[open[i]] < fS[open[bi]]) bi = i;
      const cur = open.splice(bi, 1)[0];
      if (cur === g.id) {
        const path = []; let c = cur;
        while (c !== undefined) { const n = N[c]; path.unshift({ x: n.x, y: n.y, z: n.z, id: n.id }); c = came[c]; }
        return path;
      }
      closed.add(cur);
      for (const e of N[cur].nb) {
        if (closed.has(e.id)) continue;
        const t = gS[cur] + e.d * (0.9 + Math.random() * 0.25); // small noise = varied routes
        if (gS[e.id] === undefined || t < gS[e.id]) {
          came[e.id] = cur; gS[e.id] = t; fS[e.id] = t + h(N[e.id]);
          if (!open.includes(e.id)) open.push(e.id);
        }
      }
    }
    return [];
  }

  function siteList(word) {   // 'A or B' / 'A, B or C'
    const n = (data.sites || []).map(s => s.name); return n.length < 2 ? (n[0] || '') : n.slice(0, -1).join(', ') + ' ' + word + ' ' + n[n.length - 1];
  }
  function siteAt(x, z) {
    for (const s of data.sites) if (x >= s.min[0] && x <= s.max[0] && z >= s.min[1] && z <= s.max[1]) return s;
    return null;
  }
  function nearestSite(x, z) {
    let best = null, bd = 1e9;
    for (const s of data.sites) { const d = Math.hypot(s.center[0] - x, s.center[1] - z); if (d < bd) { bd = d; best = s; } }
    return { site: best, dist: bd };
  }
  /* zone label for HUD/radio */
  function zoneName(x, z) {
    if (data.zoneFn) return data.zoneFn(x, z);
    if (x < -40) return 'Raven Plaza';
    const s = siteAt(x, z); if (s) return 'Site ' + s.name;
    if (z < -28 && x < 22) return 'North Street';
    if (x >= 22 && z < -14) return 'A Yard';
    if (x >= 22 && z > 14) return 'B Hall';
    if (z > 30) return 'South Tunnel';
    if (x > -15 && x < -11 && z < -10) return 'North Alley';
    if (x > -5 && x < -1 && z > 10) return 'South Alley';
    if (x > 46) return 'Vanguard Gate';
    if (x > 18) return 'Market';
    return 'Mid';
  }

  let built = false;
  function build(scene) {
    if (!built) { (BV.MAP_ID === 'harbor9' ? defineHarbor : BV.MAP_ID === 'dustline' ? defineDustline : BV.MAP_ID === 'meridian' ? defineMeridian : BV.MAP_ID === 'railyard12' ? defineRailyard : defineSector17)(); built = true; }
    BV.Physics.setBoxes(boxes);
    const T = (BV.timings = BV.timings || {}); let t0 = performance.now();
    buildGeometry(scene); T.geometry = performance.now() - t0; t0 = performance.now();
    try { buildWeeds(scene); } catch (e) { console.warn('weeds skipped', e); }
    buildSky(scene);
    if (!data.nodes) buildGraph(); T.graph = performance.now() - t0;
    return data;
  }

  data.lamps = lamps;
  /* v6.14: floor surface under a point, for footstep sounds (cached per 0.5 m cell) */
  const SURF = { metal: 'metal', plate: 'metal', container: 'metal', roof: 'metal', hazard: 'metal', trim: 'metal', car: 'metal', car2: 'metal', barrel: 'metal',
    dirt: 'gravel', sand: 'gravel', sandbag: 'gravel', carpet: 'soft', crate: 'wood', crateMil: 'wood' };
  const surfCache = new Map();
  function surfaceAt(x, z, y) {
    const key = Math.round(x * 2) + ',' + Math.round(z * 2) + ',' + Math.round((y || 0) * 2);
    let v = surfCache.get(key); if (v) return v;
    let best = null, top = -1e9; const yy = y || 0;
    for (const b of boxes) {
      if (x < b.min[0] || x > b.max[0] || z < b.min[2] || z > b.max[2]) continue;
      const t = b.max[1]; if (t > yy + 0.3 || t < yy - 0.4 || t < top) continue;
      if (b.faces && b.faces.length && !b.faces.includes('py')) continue;
      top = t; best = b;
    }
    v = best ? (SURF[best.mat] || 'hard') : (BV.MAP_ID === 'dustline' ? 'gravel' : 'hard');
    if (BV.MAP_ID === 'railyard12' && best && best.mat === 'dirt') v = 'gravel';
    if (surfCache.size > 20000) surfCache.clear(); surfCache.set(key, v); return v;
  }
  data.sunVisible = (x, y, z) => !isIndoor(x, y, z) && sunVisible(x, y, z, 0, 1, 0) === 1;
  return { build, data, surfaceAt, findPath, nearestNode, siteAt, siteList, nearestSite, zoneName, isIndoor, indoorRegions: () => indoor, get boxes() { return boxes; } };
})();
