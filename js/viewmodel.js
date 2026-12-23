/* =====================================================================
   viewmodel.js — first-person weapon & arms, rendered in their own scene
   on top of the world. Animation is procedural and spring-based:
   recoil/landing/switch impulses feed damped springs, so the weapon has
   weight and settles naturally. Includes figure-eight walk bob, sprint
   carry, idle breathing, mouse sway with lag, strafe tilt, choreographed
   reloads (mag out → hand to pouch → mag in → charge), shotgun pump,
   inspect (F), per-weapon volumetric muzzle flashes and ejected brass.
   ===================================================================== */
'use strict';
BV.Viewmodel = class {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.root = new THREE.Group(); camera.add(this.root);
    this.holder = new THREE.Group(); this.root.add(this.holder);
    this.gun = null; this.arms = null; this.def = null;
    this.t = { bob: 0, draw: 0, drawMax: 0.5, reload: 0, reloadMax: 1, swing: 0, flash: 0, flashMax: 0.05, time: 0, inspect: 0, pump: 0 };
    // damped springs: position (x,y,z) + rotation (x,y,z)
    this.sp = { p: new THREE.Vector3(), pv: new THREE.Vector3(), r: new THREE.Vector3(), rv: new THREE.Vector3() };
    this.sway = { x: 0, y: 0 }; this.tilt = 0;
    // flash: star sprite + 3 crossed side planes (gives volume from any angle) + light
    const flashTex = BV.Textures.flash();
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: 0xffe0b0, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    BV.hdr(this.flash.material, 3.2);   // v6.23: the flash is a real light source in the HDR pipeline (bloom)
    this.flash.visible = false; this.flash.renderOrder = 10;
    this.cone = new THREE.Group();
    const coneTex = this.coneTexture();
    const coneMat = new THREE.MeshBasicMaterial({ map: coneTex, color: 0xffd2a0, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
    BV.hdr(coneMat, 2.6);
    for (let i = 0; i < 3; i++) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.26), coneMat); pl.rotation.set(Math.PI / 2, 0, i * Math.PI / 3); pl.position.z = -0.13; pl.renderOrder = 10; this.cone.add(pl); }
    this.cone.visible = false;
    this.flashLight = new THREE.PointLight(0xffb060, 0, 3); this.root.add(this.flashLight);
    this._v = new THREE.Vector3(); this._q = new THREE.Quaternion();
  }
  coneTexture() {
    const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d');
    for (let i = 0; i < 26; i++) {
      const x = 32 + (Math.random() - 0.5) * 26, w = 2 + Math.random() * 7;
      const gr = g.createLinearGradient(0, 128, 0, 0); gr.addColorStop(0, 'rgba(255,250,220,0.95)'); gr.addColorStop(0.4, 'rgba(255,190,90,0.55)'); gr.addColorStop(1, 'rgba(255,120,30,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(32 - 3, 128); g.lineTo(x - w, 128 - 40 - Math.random() * 88); g.lineTo(x + w, 128 - 40 - Math.random() * 80); g.lineTo(32 + 3, 128); g.fill();
    }
    const t = new THREE.CanvasTexture(c); return t;
  }
  /* per-class muzzle flash profile: size, duration, colour, cone length */
  flashProfile(def) {
    const P = {
      pistol: { s: 0.12, t: 0.035, c: 0xffd6a0, l: 0.6 }, smg: { s: 0.14, t: 0.03, c: 0xffe2b0, l: 0.7 }, shotgun: { s: 0.3, t: 0.06, c: 0xffb070, l: 1.6 },
      rifle: { s: 0.2, t: 0.04, c: 0xffd090, l: 1.0 }, dmr: { s: 0.22, t: 0.045, c: 0xffc880, l: 1.2 }, sniper: { s: 0.3, t: 0.06, c: 0xffc070, l: 1.6 }
    };
    const p = P[def.cls] || P.rifle;
    if (def.id === 'vectormp') return { s: 0.08, t: 0.025, c: 0xffeac0, l: 0.35 };   // suppressed-style shroud
    if (def.id === 'halberd4') return { s: 0.17, t: 0.035, c: 0xffe0a8, l: 0.8 };
    return p;
  }
  equip(def, team) {
    if (this.gun) this.holder.remove(this.gun.group);
    const midThrow = this.def && this.def.cls === 'grenade' && def.cls === 'grenade' && this.throwT != null;   // next grenade type selected during a throw: let the throw finish
    this.def = def; this.team = team; if (def.cls === 'grenade' && !midThrow) { this.nadeDrawT = 0; this.throwT = null; }
    this.gun = def.cls === 'charge' ? { group: new THREE.Group(), muzzle: new THREE.Object3D(), mag: null, magHome: null, eject: new THREE.Object3D() }   // the charge is drawn by the hands rig
      : BV.Models.gun(def.model);
    // ARX-17: hand-animated first-person arms + AK (draw, idle, fire, reload, empty reload)
    this.pack = null;
    if (BV.Real && BV.Real.fpPack) { const P = BV.Real.fpPack(def.id); if (P) { this.pack = P; this.gun = P.gun; } }   // both styles (classic gets retro textures)
    // pack not downloaded yet: show the simple model now and swap in the animated pack as soon as it arrives
    this.waitPack = 0;
    if (!this.pack && BV.Real && BV.Real.ensurePack) { const pr = BV.Real.ensurePack(def.id);
      // v6.19: don't flash a stand-in model while the weapon's own pack downloads (it looked like a different gun for a moment):
      // the hands stay down until it arrives, then it is drawn normally (stand-in only if the download takes over 4 s)
      if (pr && BV.Real.fpPack && def.cls !== 'charge') { this.waitPack = 1; this.waitT = 0; }
      if (pr) pr.then(() => { try { if (this.def === def && !this.pack && BV.Real.fpPack(def.id)) this.equip(def, this.team); } catch (e) { console.warn('pack swap skipped', e); } }); }
    this.arms = BV.Models.viewArms(team);
    if (this.pack || def.cls === 'charge') this.arms.group.visible = false;
    const g = this.gun.group;
    if (def.cls === 'pistol') { this.arms.left.position.set(-0.024, -0.062, 0.03); this.arms.left.rotation.set(0.45, -0.25, 1.75); this.arms.right.position.set(0.012, -0.048, 0.042); this.arms.right.rotation.set(0.15, 0.1, -1.3); this.arms.group.scale.setScalar(0.85); }
    if (def.cls === 'melee') { this.arms.left.visible = false; }
    if (def.cls === 'grenade') { this.arms.left.position.set(-0.12, -0.08, 0.05); this.arms.left.rotation.set(0.4, -0.2, 0.3); }
    if (def.cls === 'shotgun') { this.arms.left.position.set(-0.04, -0.03, -0.4); }
    if (def.cls === 'sniper') { this.arms.left.position.set(-0.06, -0.03, -0.32); }
    this.leftHome = this.arms.left.position.clone(); this.leftRot = this.arms.left.rotation.clone();
    g.add(this.arms.group);
    // realistic arms: the operator's own sleeves and gloves, posed onto the weapon with IK
    // the full-body rig looked poor this close to the camera; dedicated procedural arms are used instead
    this.rig = null; if (this.rigs) for (const k in this.rigs) this.rigs[k].group.visible = false;
    if (this.rig) { this.arms.group.traverse(o => { if (o.isMesh) o.visible = false; }); this.rig.left = def.cls !== 'melee'; }
    this.gun.muzzle.add(this.flash); this.gun.muzzle.add(this.cone);
    // materials of the weapon and arms in hand: their reflections are dimmed in shade (main.js updateVmLights)
    if (BV.engine) { const L = BV.engine.vmMats = []; const add = (root) => root && root.traverse(o => { if (o.isMesh && o.material) [].concat(o.material).forEach(m => { if (m.isMeshStandardMaterial && L.indexOf(m) < 0) L.push(m); }); });
      add(this.gun.group); if (this.arms) add(this.arms.group); }
    this.fp = this.flashProfile(def);
    this.base = def.cls === 'pistol' ? [0.13, -0.13, -0.33] : def.cls === 'melee' ? [0.17, -0.2, -0.33] : def.cls === 'grenade' ? [0.17, -0.19, -0.34]
      : def.cls === 'sniper' ? [0.17, -0.165, -0.55] : [0.17, -0.185, -0.47];
    this.baseRot = def.cls === 'melee' ? [0.1, 0.25, -0.15] : [0, 0.03, 0];
    // imported meshes carry the bore higher above the grip: drop them so the sights line up
    if (this.gun.imported) { this.base = this.base.slice(); this.base[1] -= Math.max(0, this.gun.muzzle.position.y - 0.04) * 0.9; }
    if (this.gun.real && def.cls === 'pistol') { this.base = [0.15, -0.105, -0.45]; }
    if (this.gun.real && def.cls === 'grenade') { this.base = [0.15, -0.125, -0.33]; this.baseRot = [0.15, 0.25, -0.1]; }
    if (this.gun.real && def.cls === 'shotgun') { this.base = this.base.slice(); this.base[1] += 0.05; }
    if (this.gun.real && def.cls !== 'pistol' && def.cls !== 'melee' && def.cls !== 'grenade') { this.base = this.base.slice(); this.base[1] += 0.035; this.base[2] += 0.04; }
    // geometric framing for firearms: the grip sits at a per-class point in camera space and the
    // barrel is aimed at a far point on the crosshair, so every weapon reads as held and pointed at
    // the centre of the screen regardless of the model's size
    if (def.cls !== 'melee' && def.cls !== 'grenade') {
      const G = { pistol: [0.1, -0.112, -0.3], smg: [0.115, -0.14, -0.3], shotgun: [0.12, -0.15, -0.31], sniper: [0.125, -0.15, -0.32] }[def.cls] || [0.12, -0.148, -0.315];
      const aim = new THREE.Vector3(0, -0.035, -9), grip = new THREE.Vector3(G[0], G[1], G[2]);
      const d = aim.sub(grip).normalize();
      this.base = G.slice();
      this.baseRot = [Math.asin(BV.U.clamp(d.y, -1, 1)), Math.atan2(-d.x, -d.z), def.cls === 'pistol' ? 0 : -0.04];
      if (this.gun.real && def.cls !== 'pistol') {
        // support hand on the weapon's real handguard
        const mz = this.gun.muzzle.position.z, my = this.gun.muzzle.position.y;
        // support hand under the handguard (in front of the magazine), forearm running back-left
        this.arms.left.position.set(-0.012, my * 0.3 - 0.05, mz * (def.cls === 'shotgun' ? 0.62 : def.cls === 'smg' ? 0.66 : 0.6));
        this.arms.left.rotation.set(0.32, -0.42, 1.25);
        // firing hand wrapped round the pistol grip, wrist just behind it so it stays in frame
        this.arms.right.position.set(0.006, -0.05, 0.03);
        this.arms.right.rotation.set(0.22, 0.14, -1.32);
        this.leftHome = this.arms.left.position.clone(); this.leftRot = this.arms.left.rotation.clone();
      }
    }
    // the animated knife pack is placed in view space by itself
    if (this.pack && def.cls === 'melee') { this.base = [0, 0, 0]; this.baseRot = [0, 0, 0]; }
    // classic: 90° (4:3) period field of view, weapon larger and further right in frame
    if (BV.classic) { const b = this.base; this.base = [b[0] * 0.85 + 0.03, b[1] * 0.85 - 0.004, b[2] * 0.85]; }
    this.holder.add(g);
    if (this.pack) this.pack.play('draw');
    this.t.draw = this.t.drawMax = def.cls === 'melee' ? 0.3 : (BV.classic ? 0.35 : 0.5); this.t.reload = 0; this.t.swing = 0; this.t.inspect = 0; this.t.pump = 0;
    this.sp.pv.y += 0.4; this.sp.rv.x += 2.5; // settle impulse after the raise
  }
  reload(time, empty) { this.t.reload = time; this.t.reloadMax = time; this.t.inspect = 0; if (this.pack) this.pack.play(empty ? 'reloadEmpty' : 'reload', time); }
  /* v6.17: grenades held and thrown by the realistic arms (two-bone IK): idle hold with the left hand by the pin,
     pin pulled, wind-up behind the shoulder while the left arm points, overhand release (the grenade leaves the
     hand at BV.NADE_RELEASE, when game.js spawns it), follow-through, and the next grenade comes up if there is one */
  updateNade(dt, st, bx, by, bz) {
    const want = !!(this.def && this.def.cls === 'grenade' && !st.busy && BV.Real && BV.Real.armsRig);
    if (!want) { if (this.nadeRig) this.nadeRig.g.visible = false; return false; }
    if (!this.nadeRig) {
      const rig = BV.Real.armsRig(); if (!rig) return false;
      const g = new THREE.Group(); g.add(rig.group); g.updateMatrixWorld(true);
      const sl = rig.bones.L_arm.getWorldPosition(new THREE.Vector3()), sr = rig.bones.R_arm.getWorldPosition(new THREE.Vector3());
      g.worldToLocal(sl); g.worldToLocal(sr);
      const mid = sl.clone().add(sr).multiplyScalar(0.5); rig.group.position.sub(mid).add(new THREE.Vector3(0, -0.26, 0.12));
      g.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } });
      this.root.add(g); this.nadeRig = { g, rig };
      if (BV.engine && BV.engine.vmMats) g.traverse(o => { if (o.isMesh && o.material) [].concat(o.material).forEach(m => { if (m.isMeshStandardMaterial && BV.engine.vmMats.indexOf(m) < 0) BV.engine.vmMats.push(m); }); });
    }
    const R = this.nadeRig; R.g.visible = true;
    const Tn = this._freezeThrow != null && this._freezeThrow >= 0 ? this._freezeThrow : this.throwT;
    const wantModel = st.nadeModel || this.def.model;   // after a throw the next type may be selected without a re-equip
    if (R.model !== wantModel && (Tn == null || Tn > 0.6)) {   // the grenade in the hand (with its pin) for the type being held (swapped after a throw's release)
      if (R.nade) R.g.remove(R.nade.group);
      R.nade = BV.Models.gun(wantModel); R.model = wantModel;
      R.nade.group.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } });
      R.g.add(R.nade.group);
      if (BV.engine && BV.engine.vmMats) R.nade.group.traverse(o => { if (o.isMesh && o.material) [].concat(o.material).forEach(m => { if (m.isMeshStandardMaterial && BV.engine.vmMats.indexOf(m) < 0) BV.engine.vmMats.push(m); }); });
    }
    const V = (x, y, z) => new THREE.Vector3(x, y, z), E = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
    const lerp3 = (a, b, k) => a.clone().lerp(b, k);
    if (this.throwT != null) { this.throwT += dt; if (this.throwT > 0.95) this.throwT = null; }
    if (this.nadeDrawT != null) { this.nadeDrawT += dt; if (this.nadeDrawT > 0.4) this.nadeDrawT = null; }
    const T = this._freezeThrow != null && this._freezeThrow >= 0 ? this._freezeThrow : this.throwT, rel = BV.NADE_RELEASE || 0.34;
    const more = !!(this.nadesLeft === undefined || this.nadesLeft > 0);
    // key poses (camera space: x right, y up, -z forward)
    const N0 = V(this.nadeN0 ? this.nadeN0[0] : 0.115, this.nadeN0 ? this.nadeN0[1] : -0.105, this.nadeN0 ? this.nadeN0[2] : -0.31), L0 = V(-0.045, -0.17, -0.33);
    let N = N0.clone(), Lh = L0.clone(), nadeVis = true, nRot = V(0.15, 0.25, -0.1), pinPull = 0, rPole = V(0.7, -0.6, 0.1), lPole = V(-0.6, -0.55, 0.0);
    let fL = [0.55, 0.55], fR = [0.95, 0.95];
    if (T == null) {
      const d = this.nadeDrawT != null ? E(this.nadeDrawT / 0.4) : 1;
      N.add(V(0, -0.28 * (1 - d), 0.05 * (1 - d))); Lh.add(V(0, -0.3 * (1 - d), 0));
      const sway = Math.sin(performance.now() / 650) * 0.003; N.y += sway; Lh.y += sway;
      nRot.x += 0.4 * (1 - d);
    } else {
      const N1 = V(0.24, 0.02, -0.16), N2 = V(0.05, 0.0, -0.56), N3 = V(-0.05, -0.33, -0.4);
      const L1 = V(-0.1, -0.07, -0.5), L3 = V(-0.22, -0.4, -0.3);
      if (T < 0.13) {                                   // left hand takes the ring and pulls it out
        const k = E(T / 0.13); pinPull = k;
        Lh = lerp3(L0, N0.clone().add(V(-0.06, 0.03, 0.0)), Math.min(1, k * 1.6)).add(V(-0.07 * k, 0.02 * k, 0));
        fL = [0.9, 0.9];
      } else if (T < rel - 0.06) {                      // wind-up: grenade back by the ear, the left arm points at the target
        const k = E((T - 0.13) / (rel - 0.19)); pinPull = 1;
        N = lerp3(N0, N1, k); Lh = lerp3(N0.clone().add(V(-0.13, 0.05, 0)), L1, k);
        nRot.set(0.15 - 0.9 * k, 0.25, -0.1 + 0.5 * k); rPole = lerp3(V(0.7, -0.6, 0.1), V(0.8, 0.1, 0.3), k);
        fL = [0.9 - 0.7 * k, 0.9 - 0.7 * k];
      } else if (T < rel + 0.07) {                      // release: a fast overhand arc forward
        const k = (T - (rel - 0.06)) / 0.13, kk = k * k; pinPull = 1;
        N = lerp3(N1, N2, kk); N.y += Math.sin(k * Math.PI) * 0.06; Lh = lerp3(L1, L1.clone().add(V(-0.06, -0.1, 0.12)), k);
        nRot.set(-0.75 + 1.4 * kk, 0.25, 0.4 - 0.3 * kk); rPole = V(0.8, 0.0, 0.2); fL = [0.2, 0.2];
        nadeVis = T < rel; if (!nadeVis) fR = [0.15, 0.1];
      } else if (T < 0.68) {                            // follow-through: the arm comes down across the body
        const k = E((T - rel - 0.07) / (0.68 - rel - 0.07));
        N = lerp3(N2, N3, k); Lh = lerp3(L1.clone().add(V(-0.06, -0.1, 0.12)), L3, k); nadeVis = false; fR = [0.15, 0.1]; fL = [0.3, 0.3];
        rPole = lerp3(V(0.8, 0.0, 0.2), V(0.6, -0.7, 0.1), k);
      } else {                                          // the next grenade comes up (or the hands stay down)
        const k = more ? E((T - 0.68) / 0.27) : 0;
        N = lerp3(V(0.13, -0.45, -0.3), N0, k); Lh = lerp3(L3, L0, k); nadeVis = more; pinPull = 0;
        if (!more) N = N3.clone();
      }
    }
    N.add(V(bx * 0.6, by * 0.6, bz * 0.6)); Lh.add(V(bx * 0.6, by * 0.6, bz * 0.6));
    // grenade in the right palm; the wrist sits below / behind it
    const nade = R.nade.group; nade.visible = nadeVis; nade.position.copy(N); nade.rotation.set(nRot.x, nRot.y, nRot.z);
    if (R.nade.pin) { const pin = R.nade.pin; pin.position.copy(R.nade.pinHome); pin.visible = pinPull < 0.95;
      if (pinPull > 0) { pin.position.x -= pinPull * 0.06 / Math.max(0.2, nade.scale.x); pin.position.y += pinPull * 0.02 / Math.max(0.2, nade.scale.x); } }
    const rT = N.clone().add(V(0.025, -0.045, 0.065));
    this.poseArms(R, Lh, rT, lPole, rPole, false, 0, false, { tune: this.nadeTune || { rollL: 0, rollR: 1.5, bendL: 0.2, bendR: 0.35 }, fingers: [fL[0], fL[1], fR[0], fR[1]] });
    return true;
  }
  /* first-person charge handling: the bomb in the hands, typing the code (plant) or working on the
     wires with the charge on the ground (defuse) */
  updateUse(dt, st) {
    const k = this.useK || 0;
    if (k < 0.01) {
      // v6.14.1: build the plant / defuse rig ahead of time and draw it once out of sight (behind the camera),
      // so its materials compile during normal play instead of freezing the game the first time you arm the charge
      if (!this.useRig && BV.Real && BV.Real.useReady && BV.Real.useReady()) { this.buildUseRig(); this.useRig.g.visible = true; this.useRig.g.position.z = 6; this._useWarm = 2; return; }
      if (this.useRig && this._useWarm > 0) { if (--this._useWarm === 0) { this.useRig.g.position.z = 0; this.useRig.g.visible = false; } return; }
      if (this.useRig) this.useRig.g.visible = false; return;
    }
    if (this.useRig && this._useWarm) { this._useWarm = 0; this.useRig.g.position.z = 0; }
    if (!this.useRig) this.buildUseRig();
    this._updateUse(dt, st, k);
  }
  buildUseRig() {
    {
      const g = new THREE.Group(), TB = BV.Real && BV.Real.chargeModel && BV.Real.chargeModel();
      const bomb = TB ? TB.group : null; if (bomb) { bomb.scale.setScalar(0.72); g.add(bomb); }
      // v6.16: live LCD on the charge in your hands (code being typed / timer while defusing), blinking LEDs
      let lcd = null, leds = null;
      if (TB && TB.display) {
        const c = document.createElement('canvas'); c.width = 160; c.height = 64; const x = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding;
        TB.display.material = new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.35 });
        bomb.updateMatrixWorld(true);
        const db = new THREE.Box3().setFromObject(TB.display), dmin = db.min.clone(), dmax = db.max.clone(); bomb.worldToLocal(dmin); bomb.worldToLocal(dmax);
        const lb = new THREE.Box3().setFromPoints([dmin, dmax]), sz = lb.getSize(new THREE.Vector3()), ctr = lb.getCenter(new THREE.Vector3()), along = sz.x >= sz.z;
        const face = new THREE.Mesh(new THREE.PlaneGeometry((along ? sz.x : sz.z) * 0.9, (along ? sz.z : sz.x) * 0.82), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
        face.rotation.x = -Math.PI / 2; face.rotation.z = (along ? 0 : Math.PI / 2) + Math.PI; face.position.set(ctr.x, lb.max.y + 0.0015, ctr.z); bomb.add(face);
        let last = null;
        lcd = (txt, armed) => { if (txt === last) return; last = txt; x.fillStyle = armed ? '#2a0806' : '#0b1a0b'; x.fillRect(0, 0, 160, 64);
          x.fillStyle = armed ? '#ff3a26' : '#6dff5a'; x.font = 'bold 40px "Courier New", monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
          x.shadowColor = x.fillStyle; x.shadowBlur = 8; x.fillText(txt, 80, 34); x.shadowBlur = 0; x.fillStyle = 'rgba(255,255,255,0.06)'; x.fillRect(0, 0, 160, 18); tex.needsUpdate = true; };
        lcd('--:--', false);
      }
      if (TB && TB.leds && TB.leds.length) { const lm = new THREE.MeshStandardMaterial({ color: 0x501010, emissive: 0xff2a14, emissiveIntensity: 0.3, roughness: 0.3 }); TB.leds.forEach(l => { l.material = lm; }); leds = lm; }
      // key positions on the keypad (bomb-local, measured from the model so the finger lands on the keys)
      let keys = null;
      let bTop = 0.07;
      if (bomb) {   // the charge's own bounds, in the rig's units (independent of where the camera looks)
        bomb.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(bomb.matrixWorld).invert(), bb = new THREE.Box3(), tmp = new THREE.Box3();
        bomb.traverse(o => { if (o.isMesh && o.visible && o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); tmp.copy(o.geometry.boundingBox).applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); bb.union(tmp); } });
        const sc = bomb.scale.x, w = (bb.max.x - bb.min.x) * sc, d = (bb.max.z - bb.min.z) * sc; bTop = bb.max.y * sc; keys = [];
        // keypad: right half of the top face, below the display (display at the far edge)
        for (let r = 0; r < 4; r++) for (let c2 = 0; c2 < 3; c2++) keys.push(new THREE.Vector3(0.2 * w + (c2 - 1) * 0.15 * w, bTop, 0.04 * d + (r - 1.2) * 0.12 * d));
      }
      // realistic arms (pistol pack, weapon removed) posed by two-bone IK; fallback: the procedural ones
      const rig = BV.Real && BV.Real.armsRig && BV.Real.armsRig();
      let arms = null;
      if (rig) {
        g.add(rig.group); g.updateMatrixWorld(true);
        // put the shoulders behind and below the eye, a body's width apart
        const sl = rig.bones.L_arm.getWorldPosition(new THREE.Vector3()), sr = rig.bones.R_arm.getWorldPosition(new THREE.Vector3());
        g.worldToLocal(sl); g.worldToLocal(sr);
        const mid = sl.clone().add(sr).multiplyScalar(0.5); rig.group.position.sub(mid).add(new THREE.Vector3(0, -0.26, 0.12));
      } else { arms = BV.Models.viewArms(this.team || 'VANGUARD'); g.add(arms.group); }
      g.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } });
      this.root.add(g); this.useRig = { g, bomb, arms, rig, lcd, leds, keys, top: bTop, rigBase: rig ? rig.group.position.clone() : null }; this.useT = 0;
    }
  }
  _updateUse(dt, st, k) {
    const R = this.useRig, t = (this.useT += dt), def = !!st.defusing, drop = (1 - k) * 0.28;
    R.g.visible = true;
    const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
    const V = (x, y, z) => new THREE.Vector3(x, y, z), P = st.useP || 0;
    // v6.16: while planting / defusing the rig lives in a level frame (the view is tilted down towards the floor),
    // the charge sits on the ground in front and every step of the work follows the real progress
    const L = ease(st.useLook || 0), busy = !!(st.planting || def);
    R.g.rotation.set(busy ? -(st.viewPitch || 0) * L : 0, 0, 0);
    // v6.16.1: leaning over the charge brings the shoulders forward and down, so the elbows bend instead of the arms stretching out
    if (R.rig && R.rigBase) R.rig.group.position.copy(R.rigBase).add(V(0, -(this.leanY !== undefined ? this.leanY : 0.08) * L, -(this.leanZ !== undefined ? this.leanZ : 0.15) * L));
    const G = V(0.0, -0.44, -0.44);   // where the charge goes down (kneeling and leaning over it: within the arms' reach)
    let lT, rT, lPole, rPole, rIndex = 0, bombP = null, bombR = V(0, 0, 0);
    const hold = !def && !st.planting;          // carrying the charge in both hands
    if (hold) {
      bombP = V(0.0, -0.17 - drop, -0.44); bombR.set(0.55, 0, 0);
      const sway = Math.sin(t * 1.6) * 0.004;
      lT = V(-0.128, -0.185 - drop + sway, -0.43); rT = V(0.128, -0.185 - drop + sway, -0.43);
      if (R.lcd) R.lcd('--:--', false);
    } else if (!def) {
      // 1) lower the charge from the chest to the floor (0 - 0.14), 2) steady it and type a 7-digit code
      //    in step with the keypad beeps (one key per 1/8 of the progress), 3) Enter (last 1/8)
      const a = ease(P / 0.14), S0 = V(0, -0.3, -0.4);
      bombP = S0.clone().lerp(G, a); bombP.y += Math.sin(a * Math.PI) * 0.05; bombR.set(0.35 * (1 - a), 0, 0);
      const top = bombP.clone(); top.y += (R.top || 0.07);
      if (P < 0.16) {     // both hands on the sides while lowering it
        lT = top.clone().add(V(-0.13, -0.01, 0.01)); rT = top.clone().add(V(0.13, -0.01, 0.01));
      } else {
        lT = top.clone().add(V(-0.13, 0.015, 0.07));      // left hand steadies the near-left corner
        const f = P * 8, idx = Math.min(7, Math.floor(f)), u = f - idx;
        const seq = this._code || (this._code = [1, 7, 4, 9, 2, 6, 0, 11]);
        const kp = (i) => { const kk = R.keys ? R.keys[seq[i % seq.length] % R.keys.length] : V(0, 0, 0); return top.clone().add(V(kk.x, 0, kk.z)); };
        const cur = kp(Math.max(0, idx - 1)), nxt = kp(Math.max(0, Math.min(7, idx)));
        const mv = ease((u - 0.3) / 0.55), tip = cur.clone().lerp(nxt, mv);
        const press = idx >= 1 ? Math.max(0, 1 - Math.abs(u - 0.06) / 0.14) : 0;          // just after each beep
        tip.y += 0.028 * (1 - press) + Math.sin(mv * Math.PI) * 0.025;
        rT = tip.add(V(0.075, 0.03, 0.06));            // wrist to the right of / behind the fingertip: the forearm comes in from the side
        rIndex = press;
        if (R.lcd) R.lcd(P > 0.97 ? 'ARMED' : ('*******'.slice(0, Math.max(0, idx - 1)) + '_').padEnd(7, ' ').slice(0, 7), P > 0.97);
      }
      if (R.leds) R.leds.emissiveIntensity = P > 0.9 ? (Math.sin(t * 30) > 0 ? 3 : 0.3) : 0.3 + (rIndex > 0.6 ? 2.5 : 0);
    } else {
      // defuse: hands come down (0 - 0.08), the left one holds the charge, the right one works wire after wire
      // (pinch and tug, or snip with the kit); the LCD runs the real countdown
      bombP = G.clone(); bombP.z += 0.04; bombR.set(0, 0.35, 0);
      const top = bombP.clone(); top.y += (R.top || 0.07);
      const reach = ease(P / 0.08), hi = V(0, -0.34, -0.4);
      const wires = [V(0.07, -0.02, 0.07), V(0.02, -0.025, 0.085), V(-0.04, -0.02, 0.08), V(0.09, -0.015, 0.02), V(-0.02, -0.02, 0.09)];
      const n = wires.length, f = BV.U.clamp((P - 0.08) / 0.84, 0, 0.9999) * n, wi = Math.floor(f), u = f - wi;
      const w0 = top.clone().add(wires[Math.max(0, wi - 1)]), w1 = top.clone().add(wires[wi]);
      const tip = w0.lerp(w1, ease(u / 0.35));
      const work = Math.max(0, Math.sin(Math.min(1, Math.max(0, (u - 0.35) / 0.6)) * Math.PI));
      tip.y += 0.02 * work; tip.z += 0.012 * work;                                    // tug
      lT = hi.clone().add(V(-0.1, 0, 0)).lerp(top.clone().add(V(-0.13, 0.01, 0.06)), reach);
      rT = hi.clone().add(V(0.1, 0, 0)).lerp(tip.add(V(0.07, 0.035, 0.06)), reach);
      R._snip = work;
      if (R.lcd) { const ct = Math.max(0, st.chargeT || 0), blink = (t * 2) % 1 < 0.5 || ct > 10; R.lcd(blink ? '00:' + String(Math.ceil(ct)).padStart(2, '0') : '  :  ', true); }
      if (R.leds) R.leds.emissiveIntensity = (Math.sin(t * (st.chargeT < 10 ? 18 : 7)) > 0.6 ? 3 : 0.3);
    }
    if (R.bomb && bombP) { R.bomb.position.copy(bombP); if (!busy) R.bomb.position.y -= 0; R.bomb.rotation.set(bombR.x, bombR.y, bombR.z); }
    const pk = this.poleBusy || [1.0, -0.25, -0.05]; lPole = busy ? V(-pk[0], pk[1], pk[2]) : V(-0.6, -0.55, 0.0); rPole = busy ? V(pk[0], pk[1], pk[2]) : V(0.6, -0.55, 0.0);   // elbows out to the sides over the charge
    if (R.rig) this.poseArms(R, lT, rT, lPole, rPole, def, rIndex, hold);
    else if (R.arms) { R.arms.left.position.copy(lT); R.arms.left.rotation.set(0.55, -0.35, 1.35); R.arms.right.position.copy(rT); R.arms.right.rotation.set(1.0, 0.25, -1.25); }   // fallback blocky arms
    // defuse kit: wire cutter in the right hand, jaws towards the charge, snipping
    if (def && st.kit && BV.Real && BV.Real.cutterModel) {
      if (!R.cutter) { R.cutter = BV.Real.cutterModel(); if (R.cutter) { R.cutter.group.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } }); R.g.add(R.cutter.group); } }
      if (R.cutter) { const c = R.cutter.group; c.visible = true; c.position.set(rT.x - 0.01, rT.y + 0.015, rT.z - 0.045);
        c.rotation.set(-0.75, -Math.PI / 2 + 0.25, 0.15); R.cutter.setOpen(0.05 + 0.22 * (1 - (R._snip || 0))); }
    } else if (R.cutter) R.cutter.group.visible = false;
  }
  // two-bone IK for both arms of the realistic rig (targets/poles in the use-rig's space)
  poseArms(R, lT, rT, lPole, rPole, def, rIndex, hold, opt) {
    const rig = R.rig, B = rig.bones, g = R.g;
    for (const n in rig.base) B[n].quaternion.copy(rig.base[n]);
    g.updateMatrixWorld(true);
    const W = (v) => g.localToWorld(v.clone());
    const aim = (bone, child, want) => {
      const bp = bone.getWorldPosition(new THREE.Vector3()), cp = child.getWorldPosition(new THREE.Vector3());
      const q = new THREE.Quaternion().setFromUnitVectors(cp.sub(bp).normalize(), want.clone().sub(bp).normalize());
      const nq = q.multiply(bone.getWorldQuaternion(new THREE.Quaternion())), pq = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      bone.quaternion.copy(pq.multiply(nq)); bone.updateMatrixWorld(true);
    };
    const solve = (side, target, pole) => {
      const A = B[side + '_arm'], E = B[side + '_elbow'], Wr = B[side + '_wrist']; if (!A || !E || !Wr) return;
      const a = A.getWorldPosition(new THREE.Vector3()), e = E.getWorldPosition(new THREE.Vector3()), w = Wr.getWorldPosition(new THREE.Vector3());
      const l1 = a.distanceTo(e), l2 = e.distanceTo(w), T = W(target), P = W(pole);
      const dir = T.clone().sub(a); let d = dir.length(); dir.normalize();
      d = Math.min(Math.max(d, Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-3);
      const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
      const pd = P.clone().sub(a); pd.sub(dir.clone().multiplyScalar(pd.dot(dir))).normalize();
      const elbowT = a.clone().add(dir.clone().multiplyScalar(x)).add(pd.multiplyScalar(h));
      aim(A, E, elbowT); aim(E, Wr, a.clone().add(dir.multiplyScalar(d)));
    };
    solve('L', lT, lPole); solve('R', rT, rPole);
    // wrist roll (about the forearm) and bend, so the palms face the charge instead of the sky
    const tune = (opt && opt.tune) || this.handTune || (hold ? { rollL: 1.6, rollR: -1.6, bendL: 0.15, bendR: 0.15 } : def ? (this.defTune || { rollL: 0, rollR: 0, bendL: 0.35, bendR: 0.45 }) : { rollL: 0, rollR: 0, bendL: 0.3, bendR: 0.4 });   // backs of the hands up, fingers down onto the charge
    const wrist = (side, roll, bend) => {
      const E = B[side + '_elbow'], Wr = B[side + '_wrist']; if (!E || !Wr) return;
      const fdir = Wr.getWorldPosition(new THREE.Vector3()).sub(E.getWorldPosition(new THREE.Vector3())).normalize();
      const side3 = new THREE.Vector3(0, 1, 0).applyQuaternion(g.getWorldQuaternion(new THREE.Quaternion())).cross(fdir).normalize();
      const q = new THREE.Quaternion().setFromAxisAngle(fdir, roll).multiply(new THREE.Quaternion().setFromAxisAngle(side3, bend));
      const nq = q.multiply(Wr.getWorldQuaternion(new THREE.Quaternion())), pq = Wr.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      Wr.quaternion.copy(pq.multiply(nq)); Wr.updateMatrixWorld(true);
    };
    wrist('L', tune.rollL, tune.bendL); wrist('R', tune.rollR, tune.bendR);
    if (opt && opt.fingers) { const f = opt.fingers; this.fingers(B, 'L', f[0], f[1]); this.fingers(B, 'R', f[2], f[3]); return; }
    this.fingers(B, 'L', def ? 0.55 : 0.95, def ? 0.55 : 0.95);
    if (hold) { this.fingers(B, 'R', 0.95, 0.95); return; }       // left hand: closed round the charge (plant) / half open (defuse)
    this.fingers(B, 'R', def ? 0.5 : 1.25, def ? 0.35 : 0.15 + rIndex * 0.35);  // right hand: index pointing and pressing
  }
  fingers(B, side, curl, indexCurl) {
    const ax = this.fingerAxis || (this.fingerAxis = new THREE.Vector3(0, 0, 1));
    for (const f of ['point', 'middle', 'ring', 'pink', 'thumb']) for (const j of [1, 2, 3]) {
      const b = B[side + '_' + f + j]; if (!b) continue;
      const c = f === 'point' ? indexCurl : f === 'thumb' ? curl * 0.4 : curl;
      b.rotateOnAxis(ax, (side === 'L' ? 1 : 1) * c * (j === 1 ? 0.6 : 0.5));
    }
  }
  swing() { if (this.def && this.def.cls === 'grenade') this.throwT = 0; this.t.swing = 0.32; if (this.pack && this.def && this.def.cls === 'melee') this.pack.play('attack'); }
  inspect() { if (this.t.reload <= 0 && this.t.draw <= 0 && this.def && this.def.cls !== 'grenade') this.t.inspect = 2.6; }
  land(speed) { const k = Math.min(1, speed / 12); this.sp.pv.y -= 0.9 * k; this.sp.rv.x -= 3 * k; }
  /* Colt suppressor: on/off state, and the screw-on / screw-off animation (left hand by IK) */
  coltUpdate(dt, st) {
    const P = this.pack, C = P.colt, V = THREE.Vector3, Q = THREE.Quaternion, g = P.gun.group;
    if (!this._pgBase || this._pgBase.g !== g) this._pgBase = { g, pos: g.position.clone(), rot: g.rotation.clone() };
    const sm = (x) => x * x * (3 - 2 * x), cl = (x) => Math.max(0, Math.min(1, x));
    if (!(st.silT > 0)) {
      C.silencer.visible = st.silenced; C.silencer.position.copy(C.home.pos); C.silencer.quaternion.copy(C.home.quat);
      P.gun.muzzle.position.copy(st.silenced ? C.muzzleOn : C.muzzleOff);
      g.position.copy(this._pgBase.pos); g.rotation.copy(this._pgBase.rot); return;
    }
    const u = 1 - st.silT / BV.SIL_TIME;
    const e = sm(cl(Math.min(u / 0.2, (1 - u) / 0.2)));     // raise and turn the pistol towards the left hand
    const s = cl((u - 0.2) / 0.6);                            // screwing phase
    const travel = st.silOn ? 1 - s : s;                      // 0 = screwed on, 1 = off the barrel
    const q = new Q().setFromAxisAngle(C.axis, (st.silOn ? 1 : -1) * travel * Math.PI * 6);   // three turns
    C.silencer.position.copy(C.home.pos).sub(C.pivot).applyQuaternion(q).add(C.pivot).addScaledVector(C.axis, travel * 0.16 * (C.unit || 1));
    C.silencer.quaternion.copy(q).multiply(C.home.quat);
    C.silencer.visible = travel < 0.999 || e > 0.3;
    P.gun.muzzle.position.copy(travel < 0.05 ? C.muzzleOn : C.muzzleOff);
    const b = this._pgBase; g.position.set(b.pos.x - 0.03 * e, b.pos.y + 0.035 * e, b.pos.z + 0.02 * e);
    g.rotation.set(b.rot.x + 0.15 * e, b.rot.y + 0.45 * e, b.rot.z + 0.35 * e);
    // left arm: IK to the suppressor, blended in and out with the raise
    if (!C.arm) { const f = (n) => { let r = null; P.inner.traverse(o => { if (!r && o.isBone && o.name.replace(/_\d+$/, '') === n) r = o; }); return r; };
      C.arm = { A: f('L_arm'), E: f('L_elbow'), W: f('L_wrist'), fingers: ['point', 'middle', 'ring', 'pink', 'thumb'].map(n => [1, 2, 3].map(j => f('L_' + n + j))) };
      C.silencer.geometry.computeBoundingBox(); C.silCenter = C.silencer.geometry.boundingBox.getCenter(new V()); }
    const { A, E, W } = C.arm; if (!A || !E || !W) return;
    g.updateMatrixWorld(true);
    const target = C.silencer.localToWorld(C.silCenter.clone()), pole = this.root.localToWorld(new V(-0.6, -0.6, 0.1));
    const save = [A.quaternion.clone(), E.quaternion.clone(), W.quaternion.clone()];
    const aim = (bone, child, want) => { const bp = bone.getWorldPosition(new V()), cp = child.getWorldPosition(new V());
      const r = new Q().setFromUnitVectors(cp.sub(bp).normalize(), want.clone().sub(bp).normalize());
      bone.quaternion.copy(bone.parent.getWorldQuaternion(new Q()).invert().multiply(r.multiply(bone.getWorldQuaternion(new Q())))); bone.updateMatrixWorld(true); };
    const a = A.getWorldPosition(new V()), l1 = a.distanceTo(E.getWorldPosition(new V())), l2 = E.getWorldPosition(new V()).distanceTo(W.getWorldPosition(new V()));
    const dir = target.clone().sub(a); let d = Math.min(Math.max(dir.length(), Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-3); dir.normalize();
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const pd = pole.sub(a); pd.sub(dir.clone().multiplyScalar(pd.dot(dir))).normalize();
    aim(A, E, a.clone().addScaledVector(dir, x).addScaledVector(pd, h)); aim(E, W, a.clone().addScaledVector(dir, d));
    // twist the wrist while screwing, curl the fingers round the suppressor
    if (s > 0 && s < 1) { const fd = W.getWorldPosition(new V()).sub(E.getWorldPosition(new V())).normalize();
      const tw = new Q().setFromAxisAngle(fd, Math.sin(s * Math.PI * 6) * 0.5);
      W.quaternion.copy(W.parent.getWorldQuaternion(new Q()).invert().multiply(tw.multiply(W.getWorldQuaternion(new Q())))); }
    const ik = [A.quaternion.clone(), E.quaternion.clone(), W.quaternion.clone()];
    [A, E, W].forEach((bn, i) => bn.quaternion.copy(save[i]).slerp(ik[i], e));
    const ax = new V(0, 0, 1); C.arm.fingers.forEach((jl, fi) => jl.forEach(bn => { if (bn) bn.rotateOnAxis(ax, e * (fi === 4 ? 0.35 : 0.8)); }));
  }
  shot(def, sil) {
    if (sil) { this._silShot = true; }
    const k = (def.cls === 'sniper' ? 2.6 : def.cls === 'shotgun' ? 2.2 : def.cls === 'dmr' ? 1.5 : def.cls === 'pistol' ? 1.2 : 1) * (BV.classic ? 1.35 : 1);
    // spring impulses: back, up and a little random yaw/roll
    this.sp.pv.z += 0.95 * k; this.sp.pv.y += 0.2 * k;
    this.sp.rv.x += 5.4 * k; this.sp.rv.y += (Math.random() - 0.5) * 2.2 * k; this.sp.rv.z += (Math.random() - 0.5) * 2.8 * k;
    // snappy kick (back + muzzle climb, recovers in ~70 ms) and heat that builds up during bursts
    this.t.slide = 1;
    if (this.pack) this.pack.play('fire');
    this.t.kick = 1; this.kickK = k; this.t.heat = Math.min(1, (this.t.heat || 0) + 0.18 * k);
    this.t.flashMax = this.fp.t; this.t.flash = this._silShot ? 0 : this.fp.t; this._silShot = false;   // no flash with the suppressor on
    this.flash.material.rotation = Math.random() * Math.PI * 2;
    this.flash.material.color.setHex(this.fp.c);
    const s = this.fp.s * (0.8 + Math.random() * 0.45); this.flash.scale.set(s, s, 1);
    this.cone.scale.set(0.8 + Math.random() * 0.4, 0.8 + Math.random() * 0.4, this.fp.l * (0.8 + Math.random() * 0.5));
    this.cone.rotation.z = Math.random() * Math.PI;
    if (def.cls === 'shotgun') this.t.pump = 0.55;
    this.t.inspect = 0;
  }
  /* world-space positions of view-model anchors (for tracers & brass) */
  anchorWorld(obj, out, cam) {
    this.camera.updateMatrixWorld(true); this.root.updateMatrixWorld(true);
    obj.getWorldPosition(out); this.camera.worldToLocal(out);
    return cam.localToWorld(out);
  }
  muzzleWorld(out, cam) { if (!this.gun) return out.set(0, 0, 0); return this.anchorWorld(this.gun.muzzle, out, cam); }
  ejectWorld(out, cam) { if (!this.gun || !this.gun.eject) return null; return this.anchorWorld(this.gun.eject, out, cam); }

  update(dt, st) {
    if (!this.gun) return;
    const t = this.t, def = this.def, sp = this.sp, cfg = BV.settings;
    t.time += dt;
    // ---- springs (critically-damped-ish) ----
    // fixed sub-steps keep the springs stable at any frame rate
    // classic: stiffer springs = quick, arcade snap-back like late-90s shooters
    const C = BV.classic, K = C ? 300 : 140, D = C ? 26 : 18, KR = C ? 260 : 120, DR = C ? 22 : 15, n = Math.min(14, Math.ceil(dt / 0.007)), h = dt / n;
    for (let i = 0; i < n; i++) {
      sp.pv.addScaledVector(sp.p, -K * h); sp.pv.multiplyScalar(1 - D * h); sp.p.addScaledVector(sp.pv, h);
      sp.rv.addScaledVector(sp.r, -KR * h); sp.rv.multiplyScalar(1 - DR * h); sp.r.addScaledVector(sp.rv, h);
    }
    if (!isFinite(sp.p.x + sp.r.x)) { sp.p.set(0, 0, 0); sp.pv.set(0, 0, 0); sp.r.set(0, 0, 0); sp.rv.set(0, 0, 0); }
    // ---- locomotion bob: figure-eight, stronger when sprinting ----
    const speed = st.speed, bobK = cfg.viewBob ? Math.min(1.3, speed / 4.6) * (BV.classic ? 0.8 : 1) : 0;
    t.bob += dt * (speed > 0.3 ? 3.2 + speed * 1.15 : 0);
    const sprintK = st.sprint ? 1.6 : 1;
    let bx = Math.sin(t.bob) * 0.011 * bobK * sprintK;
    let by = -Math.abs(Math.cos(t.bob)) * 0.012 * bobK * sprintK;
    let bRz = Math.sin(t.bob) * 0.025 * bobK * sprintK;
    // idle breathing
    const breathe = Math.sin(t.time * 1.7) * 0.0022, breatheR = Math.sin(t.time * 0.9) * 0.006;
    if (!st.onGround) by += 0.018;
    // ---- sway & strafe tilt ----
    this.sway.x += (BV.U.clamp(-st.mdx * 0.0005, -0.05, 0.05) - this.sway.x) * Math.min(1, dt * 9);
    this.sway.y += (BV.U.clamp(st.mdy * 0.0005, -0.05, 0.05) - this.sway.y) * Math.min(1, dt * 9);
    this.tilt += ((st.strafe || 0) * -0.05 - this.tilt) * Math.min(1, dt * 6);

    let px = this.base[0] + bx + this.sway.x + sp.p.x * 0.05, py = this.base[1] + by + breathe + this.sway.y + sp.p.y * 0.05, pz = this.base[2] + sp.p.z * 0.05;
    let rx = this.baseRot[0] + sp.r.x * 0.05 + breatheR, ry = this.baseRot[1] + this.sway.x * 2.2 + sp.r.y * 0.05, rz = this.baseRot[2] + bRz + this.tilt + sp.r.z * 0.05;
    if (st.sprint && !t.reload) { px -= 0.03; py -= 0.05; rx -= 0.3; ry += 0.6; rz += 0.2; }
    if (st.crouch) { py -= 0.008; rz -= 0.04; }
    if (this.pack) this.pack.update(dt);
    if (this.pack && this.pack.colt) this.coltUpdate(dt, st);
    // ballistic shield on the left arm, viewport at eye level (pistol stays in the right hand)
    if (st.shield && BV.Real && BV.Real.shieldModel) {
      if (!this.shieldObj) { this.shieldObj = BV.Real.shieldModel(); if (this.shieldObj) { this.shieldObj.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; } }); this.root.add(this.shieldObj); } }
      if (this.shieldObj) { const bob = Math.sin((this._shT = (this._shT || 0) + dt * (st.speed > 1 ? 7 : 1.5))) * (st.speed > 1 ? 0.012 : 0.004);
        this.shieldObj.visible = true; this.shieldObj.position.set(-0.26, -0.27 + bob, -0.52); this.shieldObj.rotation.set(0.02, 0.3, 0.02); }
    } else if (this.shieldObj) this.shieldObj.visible = false;
    // ---- slide blowback (pistols with a separate slide): snaps back and returns in ~90 ms ----
    if (this.gun.slide) {
      const sl = this.gun.slide, e = t.slide > 0 ? Math.sqrt(t.slide) : 0;   // full travel at the shot, eases home
      sl.position.z = this.gun.slideHome.z + (t.slide > 0 ? e : 0) * this.gun.slideTravel;
      // locked back on an empty magazine during the reload until it is released
      if (t.reload > 0) { const pr = 1 - Math.max(0, t.reload) / t.reloadMax; if (pr < 0.84) sl.position.z = this.gun.slideHome.z + this.gun.slideTravel * 0.9; }
      t.slide = Math.max(0, (t.slide || 0) - dt / 0.09);
    }
    // ---- firing: sharp kick and burst shake ----
    if (t.kick > 0) { const e = t.kick * t.kick, kk = this.kickK || 1; pz += e * 0.028 * kk; py += e * 0.006 * kk; rx += e * 0.075 * kk; t.kick = Math.max(0, t.kick - dt / 0.07); }
    if (t.heat > 0) {
      const h = t.heat; px += (Math.random() - 0.5) * 0.004 * h; py += (Math.random() - 0.5) * 0.004 * h; rz += (Math.random() - 0.5) * 0.03 * h; rx += h * 0.02;
      t.heat = Math.max(0, t.heat - dt * 2.2);
    }
    // ---- draw: rise with overshoot ----
    if (t.draw > 0) {
      t.draw -= dt; const d = Math.max(0, t.draw) / t.drawMax, e = d * d;
      py -= e * 0.3; rx -= e * 1.1; rz += e * 0.4;
    }
    // ---- reload choreography ----
    const left = this.arms.left, mag = this.gun.mag;
    left.position.copy(this.leftHome); left.rotation.copy(this.leftRot);
    if (mag) { mag.position.copy(this.gun.magHome); mag.visible = true; }
    if (t.reload > 0) {
      t.reload -= dt;
      const p = 1 - Math.max(0, t.reload) / t.reloadMax;
      const ease = (a, b) => { const x = BV.U.clamp((p - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
      const tiltIn = this.pack ? 0 : ease(0.0, 0.14) * (1 - ease(0.82, 1.0));   // the animated pack does its own reload
      // raise and cant the weapon so the magazine well is in view
      rz += tiltIn * 0.3; ry += tiltIn * 0.38; rx += tiltIn * 0.06; py += tiltIn * 0.012; px -= tiltIn * 0.02; pz -= tiltIn * 0.07;
      if (def.cls === 'shotgun') {
        // load shells one by one: hand cycles under the receiver
        const cyc = (p * 5) % 1, inLoad = p > 0.1 && p < 0.85;
        if (inLoad) { left.position.y += -0.08 + Math.sin(cyc * Math.PI) * 0.06; left.position.z = 0.02 - Math.sin(cyc * Math.PI) * 0.06; left.rotation.x += 0.6; }
        if (p > 0.86 && p < 0.97) { const k = Math.sin((p - 0.86) / 0.11 * Math.PI); mag.position.z = this.gun.magHome.z + k * 0.07; left.position.z += k * 0.07; }
      } else if (mag) {
        const out = ease(0.14, 0.3), away = ease(0.3, 0.45), back = ease(0.45, 0.6), seat = ease(0.6, 0.68);
        // mag drops out, hand travels to the vest and back with a fresh mag, then seats it
        const drop = out * (1 - back);
        mag.position.y = this.gun.magHome.y - drop * 0.22 - away * (1 - back) * 0.15 + (1 - seat) * back * 0.03;
        mag.position.z = this.gun.magHome.z + drop * 0.06;
        mag.visible = !(p > 0.27 && p < 0.47);
        const hx = this.leftHome.x, hy = this.leftHome.y, hz = this.leftHome.z;
        const toMag = ease(0.1, 0.22) * (1 - ease(0.62, 0.75));
        left.position.set(hx + toMag * 0.02, hy - toMag * 0.05 - away * (1 - back) * 0.25, hz + toMag * (0.16 + (hz < -0.1 ? 0.12 : 0)) + away * (1 - back) * 0.12);
        left.rotation.x += toMag * 0.5;
        if (p > 0.6 && p < 0.7) { sp.pv.y += 3.5 * dt * 60 * 0.02; sp.rv.x -= 0.3; }      // seat bump
        // charging handle / slide release
        const charge = ease(0.74, 0.84) * (1 - ease(0.84, 0.92));
        rz -= charge * 0.25; ry -= charge * 0.15; pz += charge * 0.025;
        if (p > 0.84 && p < 0.86) { sp.rv.x += 1.5; sp.pv.z += 0.4; }
      }
    }
    // ---- shotgun pump after each shot ----
    if (t.pump > 0) {
      t.pump -= dt; const p = 1 - t.pump / 0.55;
      if (p > 0.25) { const k = Math.sin(BV.U.clamp((p - 0.25) / 0.7, 0, 1) * Math.PI); if (mag) mag.position.z = this.gun.magHome.z + k * 0.08; left.position.z += k * 0.08; rx -= k * 0.05; }
    }
    // ---- grenade pin: pulled at the start of the throw, back on the next grenade ----
    if (this.gun.pin) {
      const pin = this.gun.pin;
      pin.position.copy(this.gun.pinHome); pin.visible = true;
      if (t.swing > 0) { const p = 1 - Math.max(0, t.swing) / 0.32, k = BV.U.clamp(p / 0.35, 0, 1); pin.position.x += k * 0.05; pin.position.y += k * 0.035; pin.visible = p < 0.45; }
    }
    // ---- melee swing / grenade throw ----
    if (t.swing > 0) {
      t.swing -= dt; const p = 1 - Math.max(0, t.swing) / 0.32, s = Math.sin(p * Math.PI);
      if (def.cls === 'melee') { if (!this.pack) { ry += s * 1.1; rx -= s * 0.5; px -= s * 0.1; pz -= s * 0.12; } }   // the animated knife pack cuts by itself
      else { py += s * 0.08; rx += s * 0.9; pz -= s * 0.1; }
    }
    // ---- inspect ----
    if (t.inspect > 0) {
      t.inspect -= dt; const p = 1 - t.inspect / 2.6;
      const a = Math.sin(Math.min(1, p / 0.25) * Math.PI / 2) * (1 - Math.max(0, (p - 0.75) / 0.25));
      ry += a * 0.9; rz += a * 0.35; px -= a * 0.06; py += a * 0.03; rx += Math.sin(p * Math.PI * 2) * a * 0.12;
      if (p > 0.45 && p < 0.7) { const b = Math.sin((p - 0.45) / 0.25 * Math.PI); rz -= b * 0.9; ry -= b * 0.5; }
    }
    // planting / defusing: the weapon eases away and the hands work on the charge (see updateUse)
    const holdC = this.def && this.def.cls === 'charge';
    this.useK = (this.useK || 0) + ((st.busy || holdC ? 1 : 0) - (this.useK || 0)) * Math.min(1, dt * 6);
    { const k = this.useK; py -= 0.5 * k; rx -= 0.9 * k; }
    this.updateUse(dt, st);
    this.holder.position.set(px, py, pz); this.holder.rotation.set(rx, ry, rz);
    if (st.nadesLeft !== undefined) this.nadesLeft = st.nadesLeft;
    if (this.waitPack) this.waitT = (this.waitT || 0) + Math.min(dt, 0.1);   // rendered time (a long parse freezes the page: wall time would jump)
    const waiting = !!this.waitPack && this.waitT < 4;
    { const on = this.updateNade(dt, st, px - this.base[0], py - this.base[1], pz - this.base[2]); this.holder.visible = !on && !waiting; }
    // ---- muzzle flash ----
    if (t.flash > 0) {
      t.flash -= dt; const k = Math.max(0, t.flash / t.flashMax);
      this.flash.visible = this.cone.visible = true; this.flash.material.opacity = k; this.cone.children[0].material.opacity = k;
      this.flashLight.intensity = 2.6 * k; this.flashLight.color.setHex(this.fp.c);
    } else { this.flash.visible = this.cone.visible = false; this.flashLight.intensity = 0; }
    this.root.visible = st.visible;
    if (this.rig) this.poseRig();
  }
  /* ---------- realistic first-person arms ---------- */
  armsRig(team) {
    if (!BV.Real || !BV.Real.ready || !BV.CharModels.ready || !BV.Real.soldier) return null;
    this.rigs = this.rigs || {};
    if (this.rigs[team]) { this.rigs[team].group.visible = true; for (const k in this.rigs) if (k !== team) this.rigs[k].group.visible = false; return this.rigs[team]; }
    const model = THREE.SkeletonUtils.clone(BV.Real.soldier.scene), bones = {};
    model.traverse(o => { if (o.isBone) bones[o.name.replace(/^mixamorig/, '').replace(/_\d+$/, '')] = o; });
    const tint = team === 'VANGUARD' ? null : new THREE.Color(0x8c7b66);
    model.traverse(o => {
      if (!o.isMesh) return;
      o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false;
      const fix = (m) => { const n = m.clone(); if (tint && n.color && !/skin|face|head|body_m|eye/i.test(n.name || '')) n.color.multiply(tint); return n; };
      o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
    });
    // pose: two-handed pistol aim (natural elbows and curled fingers), captured once
    const mixer = new THREE.AnimationMixer(model), clip = BV.Real.clips.Pistol_Aim_Neutral;
    if (clip) { mixer.clipAction(clip).play(); mixer.update(0.2); }
    const chain = ['RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand'];
    const pose = {}; model.traverse(o => { if (o.isBone) pose[o.uuid] = o.quaternion.clone(); });
    // keep only the arms: triangles whose vertices are driven mainly by arm / forearm / hand bones
    model.traverse(o => {
      if (!o.isSkinnedMesh) { if (o.isMesh) o.visible = false; return; }
      const g = o.geometry.clone(), sk = o.skeleton, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
      if (!g.index) { const n = g.attributes.position.count, ix = new Uint32Array(n); for (let i = 0; i < n; i++) ix[i] = i; g.setIndex(new THREE.BufferAttribute(ix, 1)); }
      const armBone = sk.bones.map(b => /(Arm|ForeArm|Hand)/.test(b.name) && !/Shoulder/.test(b.name));
      const G4 = ['getX', 'getY', 'getZ', 'getW'];   // works for interleaved attributes too
      const isArm = (v) => { let wa = 0, wt = 0; for (let k = 0; k < 4; k++) { const w = SW[G4[k]](v), j = SI[G4[k]](v); wt += w; if (armBone[j]) wa += w; } return wt > 0 && wa / wt > 0.6; };
      const idx = g.index.array, groups = g.groups.length ? g.groups : [{ start: 0, count: idx.length, materialIndex: 0 }], out = [], ng = [];
      for (const gr of groups) {
        const st = out.length;
        for (let t = gr.start; t < gr.start + gr.count; t += 3) if (isArm(idx[t]) && isArm(idx[t + 1]) && isArm(idx[t + 2])) out.push(idx[t], idx[t + 1], idx[t + 2]);
        if (out.length > st) ng.push({ start: st, count: out.length - st, materialIndex: gr.materialIndex });
      }
      if (!out.length) { o.visible = false; return; }
      g.setIndex(out); g.clearGroups(); if (g.groups !== undefined && groups.length > 1) ng.forEach(x => g.addGroup(x.start, x.count, x.materialIndex));
      o.geometry = g;
    });
    // place the body so the eye sits at the camera: shoulders just below and behind the view
    const group = new THREE.Group(); group.add(model);
    model.rotation.y = Math.PI; model.position.set(0.0, -1.58, 0.16);
    this.root.add(group);
    // shift the body so the right shoulder sits just below/behind the eye (camera space)
    this.root.updateMatrixWorld(true);
    if (bones.RightArm) {
      const sh = bones.RightArm.getWorldPosition(new THREE.Vector3()); this.root.worldToLocal(sh);
      model.position.add(new THREE.Vector3(0.16, -0.2, 0.1).sub(sh));
    }
    const rig = { group, model, bones, pose, chain, left: true };
    this.rigs[team] = rig; for (const k in this.rigs) if (k !== team) this.rigs[k].group.visible = false;
    return rig;
  }
  poseRig() {
    const R = this.rig, B = R.bones, ik = BV.CharModels.ik;
    // restore the captured aim pose, then solve both arms onto the weapon
    R.model.traverse(o => { if (o.isBone && R.pose[o.uuid] && R.chain.includes(o.name.replace(/^mixamorig/, '').replace(/_\d+$/, ''))) o.quaternion.copy(R.pose[o.uuid]); });
    this.root.updateMatrixWorld(true);
    // wrist targets: behind and right of the grip (fingers wrap it), under the handguard for the support hand
    const pistol = this.def.cls === 'pistol';
    const grip = this.gun.group.localToWorld(new THREE.Vector3(0.03, pistol ? 0.005 : 0.0, pistol ? 0.06 : 0.08));
    ik(B.RightArm, B.RightForeArm, B.RightHand, grip, 1);
    if (this.handAlign) this.alignHand(B.RightHand, 0);
    if (R.left) {
      // support point: real handguard position for long guns, plus the animated reload offset
      const lp = this.arms.left.position, dl = lp.clone().sub(this.leftHome);
      const mz = this.gun.muzzle.position.z, my = this.gun.muzzle.position.y;
      const base = pistol ? lp.clone().sub(dl) : new THREE.Vector3(0, my * 0.35 - 0.02, mz * (this.def.cls === 'shotgun' ? 0.58 : 0.5));
      const sup = this.gun.group.localToWorld(base.add(dl).add(new THREE.Vector3(pistol ? -0.01 : -0.045, pistol ? -0.03 : -0.045, pistol ? 0.05 : 0.02)));
      ik(B.LeftArm, B.LeftForeArm, B.LeftHand, sup, 1);
      if (this.handAlign) this.alignHand(B.LeftHand, 1);
    }
  }
  // full hand orientation: fingers + palm directions expressed in the weapon's axes
  alignHand(hand, side) {
    const R = this.rig;
    if (!R.handAxes) {
      // local finger / palm axes from the T-pose bind (model faces +Z: right hand on -X, palms down)
      let sk = null; R.model.traverse(o => { if (!sk && o.isSkinnedMesh) sk = o.skeleton; });
      R.handAxes = {};
      for (const [nm, fx] of [['RightHand', -1], ['LeftHand', 1]]) {
        const b = R.bones[nm], i = sk ? sk.bones.indexOf(b) : -1; if (i < 0) continue;
        const q = new THREE.Quaternion(); new THREE.Matrix4().copy(sk.boneInverses[i]).invert().decompose(new THREE.Vector3(), q, new THREE.Vector3());
        const qi = q.clone().invert();
        R.handAxes[nm] = { f: new THREE.Vector3(fx, 0, 0).applyQuaternion(qi).normalize(), p: new THREE.Vector3(0, -1, 0).applyQuaternion(qi).normalize() };
      }
    }
    const ax = R.handAxes[side === 0 ? 'RightHand' : 'LeftHand']; if (!ax) return;
    const gq = this.gun.group.getWorldQuaternion(new THREE.Quaternion());
    const F = new THREE.Vector3(0, 0, -1).applyQuaternion(gq), U = new THREE.Vector3(0, 1, 0).applyQuaternion(gq), X = new THREE.Vector3(1, 0, 0).applyQuaternion(gq);
    const pistol = this.def.cls === 'pistol';
    let wf, wp;
    if (side === 0) { wf = F.clone().multiplyScalar(0.55).addScaledVector(U, -0.83); wp = X.clone().negate(); }                       // grip: palm on the left of the hand, fingers forward-down
    else if (pistol) { wf = F.clone().multiplyScalar(0.6).addScaledVector(U, -0.6).addScaledVector(X, 0.3); wp = X.clone().multiplyScalar(0.75).addScaledVector(U, 0.65); } // cup the right hand
    else { wf = F.clone().multiplyScalar(0.45).addScaledVector(X, 0.9); wp = U.clone(); }                                         // under the handguard, palm up
    wf.normalize(); wp.addScaledVector(wf, -wp.dot(wf)).normalize();
    const lp = ax.p.clone().addScaledVector(ax.f, -ax.p.dot(ax.f)).normalize();
    const A = new THREE.Matrix4().makeBasis(ax.f, lp, new THREE.Vector3().crossVectors(ax.f, lp));
    const Bm = new THREE.Matrix4().makeBasis(wf, wp, new THREE.Vector3().crossVectors(wf, wp));
    const Rm = Bm.multiply(A.transpose());
    const want = new THREE.Quaternion().setFromRotationMatrix(Rm);
    const pq = hand.parent.getWorldQuaternion(new THREE.Quaternion());
    hand.quaternion.copy(pq.invert().multiply(want)); hand.updateMatrixWorld(true);
  }
};
