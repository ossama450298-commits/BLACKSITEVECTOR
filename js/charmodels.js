/* =====================================================================
   charmodels.js — realistic operators (v3.0)
   Model: "Rigged and Textured Mid-Poly Soldier" by DenisAlbu (CC BY-SA),
   Mixamo skeleton. Animations: Universal Animation Library (Quaternius,
   CC0) retargeted offline to this skeleton (see realassets.js).
   Layered animation: legs = locomotion, upper body = aim (blended by pitch),
   shoot, reload, hit; death is full body. Long guns are shouldered with
   two-hand IK. Same API as before; hitboxes are untouched.
   ===================================================================== */
'use strict';
BV.CharModels = (function () {
  const LOWER = /(Hips|UpLeg|Leg|Foot|ToeBase)_\d+\.(quaternion|position)$/;
  const upper = {}, lower = {}; let ready = false;
  function load() {
    return BV.Real.load().then(ok => {
      if (!ok || !BV.Real.soldier) return false;
      for (const n in BV.Real.clips) {
        const c = BV.Real.clips[n];
        upper[n] = new THREE.AnimationClip(n + '_up', c.duration, c.tracks.filter(t => !LOWER.test(t.name)));
        lower[n] = new THREE.AnimationClip(n + '_lo', c.duration, c.tracks.filter(t => LOWER.test(t.name)));
      }
      ready = true; return true;
    });
  }
  /* ---------- analytic two-bone IK (world space) ---------- */
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d1 = new THREE.Vector3(), _d2 = new THREE.Vector3(), _ax = new THREE.Vector3();
  const _pq = new THREE.Quaternion(), _bq = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _id = new THREE.Quaternion();
  function rotWorld(bone, q) { bone.parent.getWorldQuaternion(_pq); bone.getWorldQuaternion(_bq); _bq.premultiply(q); bone.quaternion.copy(_pq.invert().multiply(_bq)); bone.updateMatrixWorld(true); }
  function ik(upperB, lowerB, end, target, weight) {
    if (weight <= 0.001) return;
    upperB.getWorldPosition(_a); lowerB.getWorldPosition(_b); end.getWorldPosition(_c);
    const l1 = _a.distanceTo(_b), l2 = _b.distanceTo(_c);
    const d = BV.U.clamp(_d1.copy(target).sub(_a).length(), 0.02, l1 + l2 - 0.002);
    const want = Math.acos(BV.U.clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
    const ba = _d2.copy(_a).sub(_b).normalize(), bc = _ax.copy(_c).sub(_b).normalize();
    const cur = Math.acos(BV.U.clamp(ba.dot(bc), -1, 1));
    const axis = new THREE.Vector3().crossVectors(bc, ba); if (axis.lengthSq() < 1e-8) axis.set(1, 0, 0); axis.normalize();
    rotWorld(lowerB, _rq.setFromAxisAngle(axis, -(want - cur) * weight));
    end.getWorldPosition(_c);
    const from = _d2.copy(_c).sub(_a).normalize(), to = _ax.copy(target).sub(_a).normalize();
    _rq.setFromUnitVectors(from, to); if (weight < 1) _rq.slerp(_id, 1 - weight);
    rotWorld(upperB, _rq);
  }

  function create(teamId, variant, opts) {
    const hostage = !!(opts && opts.scene);
    const T = BV.TEAMS[teamId], V = teamId === 'VANGUARD', M = BV.Models;
    const root = new THREE.Group(), bodyG = new THREE.Group(); root.add(bodyG);
    const list = BV.Real.characters ? BV.Real.characters(teamId) : [], pick = list.length ? list[(variant || 0) % list.length] : null;
    const model = THREE.SkeletonUtils.clone(hostage ? opts.scene : pick ? pick.scene : BV.Real.soldier.scene), isBase = !hostage && (!pick || pick.id === 'operator');
    model.rotation.y = Math.PI;
    bodyG.add(model);
    const bones = {}; model.traverse(o => { if (o.isBone) bones[o.name.replace(/^mixamorig/, '').replace(/_\d+$/, '')] = o; });
    // defuse kit: wire cutter hanging at the right hip (shown while the soldier carries a kit)
    let kitObj = null;
    if (BV.Real.cutterModel && bones.Hips) { const C = BV.Real.cutterModel(); if (C) { kitObj = C.group;
      kitObj.scale.setScalar(1.15); kitObj.rotation.set(0, 0, Math.PI / 2 + 0.25); kitObj.visible = false; root.add(kitObj);
      kitObj.userData.hip = bones.Hips; } }   // placed every frame at the right hip (root space: x = right, y = up)
    const mats = [];
    if (!BV.classic) { if (pick && pick.id === 'char_swat') smoothModel(model); var yr = modelYRange(model); }
    // per-instance materials; Raven gets a darker, earthier uniform tint
    const tint = V || !isBase || hostage ? null : new THREE.Color(0x8c7b66);   // new characters keep their own colours
    model.traverse(o => {
      if (!o.isMesh) return;
      const hiQ = BV.settings.quality !== 'low';   // v6.9: operators cast real shadows from Medium up (they looked like they floated)
      o.frustumCulled = false; o.castShadow = hiQ; o.receiveShadow = true;
      const fix = (m) => { const n = m.clone(); const skin = /skin|face|head|body_m|eye/i.test(n.name || ''); if (tint && !skin && n.color) n.color.multiply(tint);
        if (V && !hostage && (isBase ? /Topmat|Bottommat|Hatmat/i : /^Body\.|^material_7$|^Bottom$|Mail_Warrior_Material_1_(clothes|fabric|armor)/).test(n.name || '')   /* shirt and trousers; 'Body' alone is skin in Fuse models */) (isBase ? policeBlue : policeBlueTex)(n);   // hostages keep their own colours   // Vanguard: police-blue uniform (texture tint for imported characters)
        if (!BV.classic) enhance(n, yr, !!(V && !hostage));
        n.userData.base = n.color ? n.color.clone() : null; mats.push(n); return n; };
      o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
    });
    const mixer = new THREE.AnimationMixer(model);
    if (BV.Real.clips.Pistol_Aim_Neutral) { mixer.clipAction(BV.Real.clips.Pistol_Aim_Neutral).play(); mixer.update(0.01); mixer.stopAllAction(); }
    root.updateMatrixWorld(true);
    const attachWorld = (bone, obj, pos, quat) => {
      const want = new THREE.Matrix4().compose(pos, quat || new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
      const local = new THREE.Matrix4().copy(bone.matrixWorld).invert().multiply(want);
      local.decompose(obj.position, obj.quaternion, obj.scale); bone.add(obj);
    };
    const wp = (b) => b.getWorldPosition(new THREE.Vector3());
    // team armband (only team marker: the soldier model already carries its own gear); hostages wear none
    if (!hostage && bones.LeftArm && bones.LeftForeArm) {
      const a = wp(bones.LeftArm), b = wp(bones.LeftForeArm), dir = b.clone().sub(a).normalize();
      const bm = BV.mat({ color: T.accent, side: THREE.DoubleSide }); bm.userData.base = bm.color.clone(); mats.push(bm);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.07, 12, 1, true), bm);
      attachWorld(bones.LeftArm, band, a.clone().addScaledVector(dir, 0.11), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    }
    const gunHolder = new THREE.Group(); bodyG.add(gunHolder);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.4, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.015; root.add(shadow);
    const act = (clip) => { if (!clip) return null; const a = mixer.clipAction(clip); a.play(); a.setEffectiveWeight(0); return a; };
    const L = { idle: act(lower.Idle_Loop), walk: act(lower.Walk_Loop), jog: act(lower.Jog_Fwd_Loop), sprint: act(lower.Sprint_Loop), cidle: act(lower.Crouch_Idle_Loop), cwalk: act(lower.Crouch_Fwd_Loop) };
    const U = { aim: act(upper.Pistol_Aim_Neutral), up: act(upper.Pistol_Aim_Up), down: act(upper.Pistol_Aim_Down), shoot: act(upper.Pistol_Shoot), reload: act(upper.Pistol_Reload), run: act(upper.Sprint_Loop) };
    const hit = upper.Hit_Chest ? mixer.clipAction(upper.Hit_Chest) : null; if (hit) hit.setLoop(THREE.LoopOnce, 1);
    // v6.21: several death clips (Quaternius UAL 1 + 2, CC0): 0 Death01, 1 Death02 (knock-back), 2 Death03 (collapse)
    const deaths = ['Death01', 'Death02', 'Death03'].map(n => { const c = BV.Real.clips[n]; if (!c) return null; const a = mixer.clipAction(c); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; return a; });
    let death = deaths[0];
    // kneel-and-work (planting / defusing the charge): the middle of the Mixamo clip, looped, full body
    let wP = 0, workT = 0;   // planting / defusing blend and clock
    const kneelClip = BV.Real.clips.Plant ? THREE.AnimationUtils.subclip(BV.Real.clips.Plant, 'Kneel', 42, 138, 30) : null;
    const kneel = kneelClip ? mixer.clipAction(kneelClip) : null; if (kneel) { kneel.play(); kneel.setEffectiveWeight(0); }
    let wK = 0;
    /* v6.25 locomotion. Measured from the clips (stance-foot speed relative to the hips, m/s, and the phase where the
       left foot is forward): the clips are now driven by one shared gait phase, so walk/jog/sprint stay in step while
       they blend, and the phase advances with the real ground speed, so the feet no longer slide. */
    const GAIT = { walk: { v: 0.87, off: 0 }, jog: { v: 4.95, off: 0.942 }, sprint: { v: 7.2, off: 0.85 }, cwalk: { v: 0.7, off: 0 } };
    for (const n in GAIT) { const a = L[n]; GAIT[n].stride = a ? GAIT[n].v * a.getClip().duration : 1; if (a) a.timeScale = 0; }
    let gaitPh = 0, hipW = null, hipBack = false, turning = false, lastYaw = null, bank = 0, lastMoveYaw = null;
    const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _ax2 = new THREE.Vector3(), _fw = new THREE.Vector3();
    // rotate a bone about a world axis (its parent chain unchanged)
    function twistBone(b, axisW, ang) { if (!b || Math.abs(ang) < 1e-4) return; b.getWorldQuaternion(_q1); _ax2.copy(axisW).applyQuaternion(_q2.copy(_q1).invert()); b.quaternion.multiply(_q1.setFromAxisAngle(_ax2, ang)); }
    const wL = {}, wU = {}; for (const k in L) wL[k] = 0; for (const k in U) wU[k] = 0;
    const supportLocal = new THREE.Vector3(), _tw = new THREE.Vector3(), _belt = new THREE.Vector3(), _sh = new THREE.Vector3(), _v = new THREE.Vector3();
    let currentGun = null, dying = false, lastDie = 0, kick = 0, relPh = 0, ikW = 0, cls = 'rifle', lodAcc = 0, lodN = 0;
    // hostage on its knees: torso straightened, hands clasped on the head (IK), over the kneel clip
    const restQ = {}; for (const n of ['Spine', 'Spine1', 'Spine2', 'Neck', 'Head']) if (bones[n]) restQ[n] = bones[n].quaternion.clone();
    const _hp = new THREE.Vector3(), _ht = new THREE.Vector3();
    function hostagePose(w) {
      for (const n in restQ) bones[n].quaternion.slerp(restQ[n], w * (n === 'Head' || n === 'Neck' ? 0.6 : 0.85));
      root.updateMatrixWorld(true);
      if (!bones.Head) return;
      bones.Head.getWorldPosition(_hp); bodyG.worldToLocal(_hp);
      if (bones.LeftArm && bones.LeftForeArm && bones.LeftHand) { _ht.copy(_hp).add(_v.set(0.075, 0.09, -0.03)); bodyG.localToWorld(_ht); ik(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, _ht, w); }
      if (bones.RightArm && bones.RightForeArm && bones.RightHand) { _ht.copy(_hp).add(_v.set(-0.075, 0.09, -0.03)); bodyG.localToWorld(_ht); ik(bones.RightArm, bones.RightForeArm, bones.RightHand, _ht, w); }
    }
    const api = {
      root, body: bodyG, torso: bodyG, head: bodyG, gunHolder, shadow, flashAnchor: null, ejectAnchor: null, state: null, shade: 1, skinned: true,
      kitObj, setWeapon(def) {
        if (currentGun) gunHolder.remove(currentGun.group);
        currentGun = M.gun(def.model);
        this.silObj = currentGun.group.userData.silencer || null;   // suppressor shown only while fitted
        const s = def.cls === 'melee' ? 1.2 : 1.0; currentGun.group.scale.set(s, s, s);
        currentGun.group.traverse(o => { if (o.isMesh) o.castShadow = false; });
        gunHolder.add(currentGun.group);
        api.flashAnchor = currentGun.muzzle; api.ejectAnchor = currentGun.eject;
        cls = def.cls;
        const len = -currentGun.muzzle.position.z * s;
        supportLocal.set(0, Math.min(0.06, currentGun.muzzle.position.y * s * 0.45), -len * (def.cls === 'shotgun' ? 0.6 : 0.52));
      },
      animate(dt, speed, crouch, pitch, phase, firing) {
        if (dying) return;
        // animation LOD: distant operators update every 2nd / 3rd frame with the accumulated time
        lodAcc += dt;
        const far = BV.camPos ? root.position.distanceTo(BV.camPos) : 0, step = far > 40 ? 3 : far > 20 ? 2 : 1;
        if (lodN++ % step) return;            // the first update after a (re)spawn is never skipped
        dt = lodAcc; lodAcc = 0;
        const st = api.state || {}, k = Math.min(1, dt * 9);
        const working = !!(st.kneel && !hostage);              // planting / defusing: crouched, hands on the charge
        wK += ((st.kneel && kneel && hostage ? 1 : 0) - wK) * Math.min(1, dt * 5); if (kneel) kneel.setEffectiveWeight(wK);
        wP += ((working ? 1 : 0) - wP) * Math.min(1, dt * 6); workT += dt; api._work = st.work;
        gunHolder.visible = wK < 0.4 && wP < 0.4;              // weapon slung while the hands work on the charge
        const crouching = crouch > 0.5 || working, moving = speed > 0.35 && !working;
        // ---- lower body follows the movement, upper body the aim (v6.25) ----
        // the hips turn toward the direction of travel (or away from it when backing up, the legs then play backwards);
        // standing still they keep their place until the aim has turned ~50° away, then step round to face it
        const yaw = st.yaw != null ? st.yaw : root.rotation.y;
        if (hipW == null) hipW = yaw;
        let stepTurn = 0;
        if (moving && st.moveYaw != null) {
          const rel = BV.U.angDiff(yaw, st.moveYaw);
          if (Math.abs(rel) > 1.72) hipBack = true; else if (Math.abs(rel) < 1.5) hipBack = false;   // ~99° / ~86°: hysteresis, no flip-flop
          const want = hipBack ? st.moveYaw + Math.PI : st.moveYaw;
          hipW += BV.U.angDiff(hipW, want) * Math.min(1, dt * 10); turning = false;
        } else if (!working) {
          const d = BV.U.angDiff(hipW, yaw);
          if (Math.abs(d) > 0.85) turning = true; else if (Math.abs(d) < 0.08) turning = false;
          if (turning) { const stp = BV.U.clamp(d, -dt * 5, dt * 5); hipW += stp; stepTurn = Math.abs(stp) / Math.max(dt, 1e-3); }
          hipBack = false;
        } else { hipW = yaw; hipBack = false; }
        // never more than 75° between hips and chest
        const LIM = 1.3; let off = BV.U.angDiff(yaw, hipW); if (off > LIM) { off = LIM; hipW = yaw + LIM; } else if (off < -LIM) { off = -LIM; hipW = yaw - LIM; }
        api._hipOff = off;
        const tL = { idle: 0, walk: 0, jog: 0, sprint: 0, cidle: 0, cwalk: 0 };
        let gSpeed = speed;
        if (crouching) tL[moving ? 'cwalk' : 'cidle'] = 1;
        else if (!moving) { if (stepTurn > 0.5) { tL.walk = 1; gSpeed = 0.75; } else tL.idle = 1; }
        else if (st.sprint) tL.sprint = 1;
        else { const w = BV.U.clamp((speed - 1.0) / 2.6, 0, 1); tL.walk = 1 - w; tL.jog = w; }
        for (const n in L) { if (!L[n]) continue; wL[n] += (tL[n] - wL[n]) * k; L[n].setEffectiveWeight(wL[n] * (1 - wK)); }
        // one gait phase for every moving clip: cycles per second = ground speed / blended stride
        let sw = 0, stride = 0; for (const n in GAIT) if (L[n]) { sw += wL[n]; stride += wL[n] * GAIT[n].stride; }
        stride = sw > 0.01 ? stride / sw : 1.2;
        let cad = gSpeed / stride; if (crouching) cad = Math.min(cad, 1.0);   // a crouch-walk never runs at a silly cadence
        gaitPh += (hipBack ? -1 : 1) * cad * dt; gaitPh -= Math.floor(gaitPh);
        for (const n in GAIT) { const a = L[n]; if (!a) continue; const ph = gaitPh + GAIT[n].off; a.time = (ph - Math.floor(ph)) * a.getClip().duration; }
        if (firing) kick = Math.min(1, kick + dt * 30); else kick = Math.max(0, kick - dt * 9);
        if (st.reloading) relPh = Math.min(3, relPh + dt * 2.2); else relPh = Math.max(0, relPh - dt * 4);
        const tU = { aim: 0, up: 0, down: 0, shoot: 0, reload: 0, run: 0 };
        const pu = BV.U.clamp(pitch / 0.9, -1, 1);
        if (st.sprint && !firing) tU.run = 1; else if (st.reloading && cls === 'pistol') tU.reload = 1; else if (firing && cls === 'pistol') tU.shoot = 1;
        else { tU.aim = 1 - Math.abs(pu); if (pu > 0) tU.up = pu; else tU.down = -pu; }
        if (U.reload && tU.reload && wU.reload < 0.05) U.reload.time = 0;
        for (const n in U) { if (!U[n]) continue; wU[n] += (tU[n] - wU[n]) * Math.min(1, dt * 14); U[n].setEffectiveWeight(wU[n] * (1 - wK) * (1 - wP)); }
        mixer.update(dt);
        // hips turned toward the travel direction, the spine turned back so the chest, head and gun keep the aim
        if (!hostage && bones.Hips && Math.abs(off) > 0.002 && wK < 0.5) {
          twistBone(bones.Hips, _up, off);
          twistBone(bones.Spine, _up, -off * 0.3); twistBone(bones.Spine1, _up, -off * 0.35); twistBone(bones.Spine2, _up, -off * 0.35);
        }
        // a slight bank into curves when running (the body leans toward the inside of the turn)
        if (!hostage && st.moveYaw != null && moving && lastMoveYaw != null) {
          const yr = BV.U.angDiff(lastMoveYaw, st.moveYaw) / Math.max(dt, 1e-3);
          bank += (BV.U.clamp(yr * speed * 0.035, -0.16, 0.16) - bank) * Math.min(1, dt * 6);
        } else bank *= Math.max(0, 1 - dt * 6);
        lastMoveYaw = moving ? st.moveYaw : null;
        if (Math.abs(bank) > 0.003 && bones.Spine) { _fw.set(-Math.sin(yaw), 0, -Math.cos(yaw)); twistBone(bones.Spine, _fw, -bank); }
        if (wP > 0.01) {   // lean over the charge
          if (bones.Spine) bones.Spine.rotation.x += 0.22 * wP;
          if (bones.Spine1) bones.Spine1.rotation.x += 0.26 * wP;
          if (bones.Spine2) bones.Spine2.rotation.x += 0.2 * wP;
          if (bones.Neck) bones.Neck.rotation.x += 0.25 * wP;
        }
        bodyG.position.y = 0.045;           // mesh sits ~4 cm low in the source rig
        if (hostage && wK > 0.01) hostagePose(wK);
        api.place(pitch, st);
      },
      place(pitch, st) {
        root.updateMatrixWorld(true);
        if (api._magProp) api._magProp.visible = false;   // shown again below while a long gun is being reloaded
        if (wP > 0.01) {   // hands on the charge on the floor in front: typing the code, or holding it and working the wires
          const def = api._work === 'defuse', t = workT;
          const tapR = def ? Math.sin(t * 5) * 0.035 : Math.max(0, Math.sin(t * 13)) * 0.035, tapL = def ? 0 : Math.max(0, Math.sin(t * 13 + 2.4)) * 0.03;
          if (bones.RightArm && bones.RightForeArm && bones.RightHand) { _tw.set(-0.09 + (def ? Math.cos(t * 5) * 0.03 : 0), 0.16 + tapR, -0.46); bodyG.localToWorld(_tw); ik(bones.RightArm, bones.RightForeArm, bones.RightHand, _tw, wP); }
          if (bones.LeftArm && bones.LeftForeArm && bones.LeftHand) { _tw.set(0.1, 0.15 + tapL, -0.44); bodyG.localToWorld(_tw); ik(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, _tw, wP); }
          if (wP > 0.5) return;
        }
        if (!currentGun) return;
        // v6.17: grenade throw seen from outside: wind up above / behind the head, the left arm points, overhand release, follow-through
        if (st && st.throwT != null && wP < 0.1) {
          const t = st.throwT, rl = st.throwRel || 0.1, E = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
          const A = _v.set(0.24, 1.22, -0.25), W = new THREE.Vector3(0.3, 1.78, 0.22), Rl = new THREE.Vector3(0.14, 1.62, -0.58), F = new THREE.Vector3(-0.06, 1.0, -0.36);
          let h, w = 1;
          if (t < rl) h = A.clone().lerp(W, E(t / rl));
          else if (t < rl + 0.12) { const k = (t - rl) / 0.12; h = W.clone().lerp(Rl, k * k); h.y += Math.sin(k * Math.PI) * 0.08; }
          else if (t < rl + 0.4) h = Rl.clone().lerp(F, E((t - rl - 0.12) / 0.28));
          else { h = F.clone(); w = 1 - E((t - rl - 0.4) / 0.25); }
          if (bones.RightArm && bones.RightForeArm && bones.RightHand) { _tw.copy(h); bodyG.localToWorld(_tw); ik(bones.RightArm, bones.RightForeArm, bones.RightHand, _tw, w); }
          if (bones.LeftArm && bones.LeftForeArm && bones.LeftHand) { _tw.set(-0.12, 1.45, -0.55).lerp(_v.set(-0.2, 1.0, -0.2), E((t - rl) / 0.4)); bodyG.localToWorld(_tw); ik(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, _tw, w * 0.9); }
          if (bones.RightHand) { root.updateMatrixWorld(true); bones.RightHand.getWorldPosition(_tw); bodyG.worldToLocal(_tw); gunHolder.position.copy(_tw).add(_v.set(0, -0.03, -0.07)); }
          gunHolder.visible = t < rl;   // it has left the hand
          return;
        }
        if (cls === 'pistol' || cls === 'melee' || cls === 'grenade' || (st && st.sprint)) {
          ikW = Math.max(0, ikW - 0.25);
          if (bones.RightHand) { bones.RightHand.getWorldPosition(_tw); bodyG.worldToLocal(_tw); gunHolder.position.copy(_tw).add(_v.set(0.0, -0.03, cls === 'melee' ? -0.03 : -0.07)); }
          // knives: held low and ready in the right hand, blade forward and down (not aimed like a pistol)
          if (cls === 'melee') gunHolder.rotation.set((st && st.sprint ? -1.1 : -0.75 + pitch * 0.3) + kick * 0.6, 0.25, 0);
          else gunHolder.rotation.set((st && st.sprint ? -0.5 : pitch * 0.85) + kick * 0.15, 0, 0);
          return;
        }
        if (bones.Spine2) { bones.Spine2.getWorldPosition(_sh); bodyG.worldToLocal(_sh); }
        const p = BV.U.clamp(pitch, -1.1, 1.1);
        // v6.19: a real reload for long guns, driven by the reload progress: the gun is brought in, canted and tipped up,
        // the left hand strips the magazine, fetches a fresh one from the belt pouch, inserts and slaps it, then works the
        // charging handle (shotgun: shell after shell into the loading port, then the pump)
        const rp = st && st.reloadP != null ? BV.U.clamp(st.reloadP, 0, 1) : null, SM = (x) => { x = BV.U.clamp(x, 0, 1); return x * x * (3 - 2 * x); };
        const renv = rp == null ? 0 : SM(rp / 0.12) * (1 - SM((rp - 0.9) / 0.1));
        const slap = rp == null ? 0 : Math.exp(-Math.pow((rp - 0.71) / 0.025, 2));
        gunHolder.position.set(_sh.x + 0.14 - 0.06 * renv, _sh.y + 0.1 + Math.sin(p) * 0.25 - 0.08 * renv + slap * 0.02, _sh.z - 0.3 * Math.cos(p) + kick * 0.04 + 0.1 * renv);
        gunHolder.rotation.set(p + kick * 0.1 + (rp != null ? 0.3 * renv : 0), rp != null ? 0.25 * renv : 0, rp != null ? 0.55 * renv : (relPh > 0 ? Math.sin(Math.min(1, relPh) * Math.PI * 0.5) * 0.45 : 0));
        gunHolder.updateMatrixWorld(true);
        ikW += (1 - ikW) * 0.3;
        if (bones.RightArm && bones.RightForeArm && bones.RightHand) { _tw.set(0, -0.02, 0.04); gunHolder.localToWorld(_tw); ik(bones.RightArm, bones.RightForeArm, bones.RightHand, _tw, ikW * (1 - wK)); }
        if (bones.LeftArm && bones.LeftForeArm && bones.LeftHand) {
          _tw.copy(supportLocal); gunHolder.localToWorld(_tw);
          if (rp != null) {
            const G = (x, y, z) => gunHolder.localToWorld(new THREE.Vector3(x, y, z)), Bd = (x, y, z) => bodyG.localToWorld(new THREE.Vector3(x, y, z));
            const sup = _tw.clone(), well = G(0, -0.1, supportLocal.z * 0.42), below = G(0, -0.26, supportLocal.z * 0.42), pouch = Bd(-0.13, 1.06, -0.17);
            const handle = G(0.06, 0.05, supportLocal.z * 0.08), handleBack = G(0.06, 0.05, supportLocal.z * 0.08 + 0.09), port = G(0.0, -0.05, supportLocal.z * 0.2);
            const seg = (a, b, k) => a.clone().lerp(b, SM(k));
            let h, held = false;
            if (cls === 'shotgun') {
              if (rp < 0.1) h = seg(sup, pouch, rp / 0.1);
              else if (rp < 0.84) { const c = ((rp - 0.1) / 0.74 * 4) % 1; h = c < 0.5 ? seg(pouch, port, c / 0.5) : seg(port, pouch, (c - 0.5) / 0.5); held = c < 0.5; }
              else if (rp < 0.9) h = seg(pouch, sup, (rp - 0.84) / 0.06);
              else { const k = Math.sin((rp - 0.9) / 0.1 * Math.PI); h = sup.clone().lerp(G(0, supportLocal.y, supportLocal.z + 0.1), k); }   // pump
            } else {
              if (rp < 0.12) h = seg(sup, well, rp / 0.12);
              else if (rp < 0.25) { h = seg(well, below, (rp - 0.12) / 0.13); held = true; }
              else if (rp < 0.45) { h = seg(below, pouch, (rp - 0.25) / 0.2); held = rp < 0.3; }
              else if (rp < 0.5) h = pouch.clone();
              else if (rp < 0.62) { h = seg(pouch, below, (rp - 0.5) / 0.12); held = true; }
              else if (rp < 0.7) { h = seg(below, well, (rp - 0.62) / 0.08); held = true; }
              else if (rp < 0.76) h = well.clone();
              else if (rp < 0.84) h = seg(well, handle, (rp - 0.76) / 0.08);
              else if (rp < 0.9) h = seg(handle, handleBack, (rp - 0.84) / 0.04);
              else h = seg(handleBack, sup, (rp - 0.9) / 0.1);
            }
            _tw.copy(h);
            // the magazine (or the shell) in the left hand
            if (!api._magProp) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.07), new THREE.MeshStandardMaterial({ color: 0x1d1e1f, roughness: 0.55, metalness: 0.5 })); m.castShadow = true; bodyG.add(m); api._magProp = m; }
            const mp = api._magProp; mp.visible = held; if (held) { mp.position.copy(h); bodyG.worldToLocal(mp.position); mp.rotation.copy(gunHolder.rotation); mp.scale.setScalar(cls === 'shotgun' ? 0.45 : 1); }
          } else if (api._magProp) api._magProp.visible = false;
          if (rp == null && relPh > 0) { _belt.set(-0.15, 1.0, -0.12); bodyG.localToWorld(_belt); _tw.lerp(_belt, Math.sin(BV.U.clamp(relPh / 1.4, 0, 1) * Math.PI)); }
          ik(bones.LeftArm, bones.LeftForeArm, bones.LeftHand, _tw, ikW * (1 - wK));
        }
      },
      flinch() { if (hit && !dying) { hit.reset(); hit.setEffectiveWeight(0.8); hit.fadeOut(0.3); hit.play(); } },
      torsoPos(out) { root.updateMatrixWorld(true); return (bones.Spine1 || bones.Spine || bones.Hips).getWorldPosition(out); },
      die(t, D) {
        if (!dying) {
          dying = true; lastDie = 0;
          for (const n in L) if (L[n]) L[n].setEffectiveWeight(0);
          for (const n in U) if (U[n]) U[n].setEffectiveWeight(0);
          death = (D && D.clip != null && deaths[D.clip]) || deaths[0]; api._dClip = deaths.indexOf(death); api._dBlend = false;
          if (death) { death.reset(); death.setEffectiveWeight(1); death.play(); }
        }
        const tt = t * 0.6, dt = Math.max(0, tt - lastDie); lastDie = tt;
        // the knock-back clip gets up again at the end: while airborne, blend into the end of Death01 (lying on the back)
        if (api._dClip === 1 && !api._dBlend && death && death.time > 0.5 && deaths[0]) {
          api._dBlend = true; const a = deaths[0]; a.reset(); a.time = a.getClip().duration - 0.02; a.setEffectiveWeight(1); a.play(); death.crossFadeTo(a, 0.35, false);
        }
        mixer.update(dt);
        // v6.20: the gun has left the hand (it falls to the floor as a pickup), a headshot snaps the head back first
        gunHolder.visible = false; if (api._magProp) api._magProp.visible = false;
        if (D && D.head && tt < 0.5) { const s = Math.sin(Math.min(1, tt / 0.12) * Math.PI * 0.5) * Math.exp(-Math.max(0, tt - 0.12) * 6); if (bones.Head) bones.Head.rotation.x -= 0.7 * s; if (bones.Neck) bones.Neck.rotation.x -= 0.35 * s; }
        if (D && tt < 0.35) { const s = Math.sin(tt / 0.35 * Math.PI) * (D.blast ? 0.5 : 0.25); if (bones.Spine1) bones.Spine1.rotation.x -= s; if (bones.Spine2) bones.Spine2.rotation.x -= s * 0.6; }   // the hit doubles the chest back
        if (currentGun) { root.updateMatrixWorld(true); if (bones.RightHand) { bones.RightHand.getWorldPosition(_tw); bodyG.worldToLocal(_tw); gunHolder.position.copy(_tw); } gunHolder.rotation.set(-0.8 * Math.min(1, t * 2), 0, 0); }
        const e = Math.min(1, t); shadow.scale.set(1 + e * 0.6, 1 + e * 1.2, 1);
      },
      reset() {
        dying = false; lastDie = 0; bodyG.position.y = 0.045;
        deaths.forEach(a => a && a.stop());
        wK = 0; if (kneel) kneel.setEffectiveWeight(0); gunHolder.visible = true;
        for (const n in L) if (L[n]) { L[n].stop(); L[n].play(); wL[n] = n === 'idle' ? 1 : 0; L[n].setEffectiveWeight(wL[n]); }
        for (const n in U) if (U[n]) { U[n].stop(); U[n].play(); wU[n] = n === 'aim' ? 1 : 0; U[n].setEffectiveWeight(wU[n]); }
        hipW = null; hipBack = false; turning = false; bank = 0; lastMoveYaw = null; gaitPh = Math.random();
        lodN = 0; lodAcc = 0; mixer.update(0.001);   // posed before the first render (never shown in the T-pose)
        shadow.scale.set(1, 1, 1);
      },
      setShade(k) {
        if (Math.abs(k - api.shade) < 0.01) return; api.shade = k;
        for (const m of mats) if (m.color && m.userData.base) m.color.copy(m.userData.base).multiplyScalar(k);
      }
    };
    api.reset();
    return api;
  }
  /* police blue: keep the fabric's light and detail (luminance) but recolour it navy */
  // police blue baked into a copy of the texture: no shader change, so the material stays a plain one
  // (a shared shader key on imported characters left a uniform undefined and aborted the frame's rendering)
  const blueCache = new Map();

  /* ---------- v6.7 material pass for operators ----------
     Every operator material gets: a physically sensible roughness for its kind (cloth, skin, hard
     gear, glass), procedural micro-detail (fabric weave and folds, pores, scuffs) bump-mapped in the
     shader from the bind-pose position (works without UVs: the SWAT model has none), dust on boots and
     lower legs, and a faint rim light that separates the silhouette from the background. */
  function modelYRange(model) {
    let lo = Infinity, hi = -Infinity;
    model.traverse(o => { if (o.isMesh && o.geometry) { const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); lo = Math.min(lo, g.boundingBox.min.y); hi = Math.max(hi, g.boundingBox.max.y); } });
    return isFinite(lo) && hi > lo ? [lo, hi] : [0, 1.8];
  }
  function kindOf(name) {
    if (/glass|eyewear|^eyes?$|ai_eye|visor|lens/i.test(name)) return 'glass';
    if (/skin|face|head|body_m|^bodymat$|^body$|flesh/i.test(name)) return 'skin';
    if (/iron|metal|armor|helmet|hatmat|goggle|night_vis|accessor|elements|mask|pouch/i.test(name)) return 'hard';
    return 'cloth';
  }
  const DETAIL_GLSL = `
    varying vec3 vCharP; varying vec3 vCharN;
    float chHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float chNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(chHash(i), chHash(i + vec3(1,0,0)), f.x), mix(chHash(i + vec3(0,1,0)), chHash(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(chHash(i + vec3(0,0,1)), chHash(i + vec3(1,0,1)), f.x), mix(chHash(i + vec3(0,1,1)), chHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
    float chWeave(vec3 p, vec3 n){ vec3 w = abs(n); w /= (w.x + w.y + w.z + 1e-4);
      vec3 q = p * 220.0;
      float a = sin(q.y) * sin(q.z), b = sin(q.x) * sin(q.z), c = sin(q.x) * sin(q.y);
      return (a * w.x + b * w.y + c * w.z) * 0.5 + 0.5; }`;
  function enhance(m, yr, police) {
    if (!m.isMeshStandardMaterial) return;
    const kind = kindOf(m.name || '');
    if (kind === 'cloth') { m.roughness = Math.max(m.roughness, m.roughnessMap ? 0.9 : 0.86); m.metalness = 0; }
    else if (kind === 'skin') { m.roughness = m.roughnessMap ? m.roughness : 0.58; m.metalness = 0; }
    else if (kind === 'hard') { if (!m.roughnessMap) m.roughness = Math.min(m.roughness, 0.55); }
    else { m.roughness = 0.08; m.metalness = 0.2; }
    m.envMapIntensity = kind === 'glass' ? 1.6 : kind === 'hard' ? 1.0 : 0.75;
    // one shared program per base shader: every per-kind number is a uniform, not a #define
    const K = { cloth: [1, 0.11, 0.55, 1, 0.08, 0.07], skin: [2, 0.04, 0.12, 0, 0.08, 0.07], hard: [3, 0.07, 0.3, 0.6, 0.22, 0.07], glass: [4, 0, 0, 0, 0, 0] }[kind];
    const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
    const U = { chY: { value: new THREE.Vector2(yr[0], yr[1]) }, chK: { value: new THREE.Vector4(K[0], K[1], K[2], K[3]) }, chK2: { value: new THREE.Vector2(K[4], K[5]) } };
    m.onBeforeCompile = (sh, r) => {
      if (prev) prev.call(m, sh, r);
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCharP; varying vec3 vCharN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCharP = position; vCharN = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 chY; uniform vec4 chK; uniform vec2 chK2;' + DETAIL_GLSL)
        .replace('#include <map_fragment>', `#include <map_fragment>
          float chH = max(chY.y - chY.x, 1e-3);
          vec3 chP = (vCharP - vec3(0.0, chY.x, 0.0)) / chH * 1.8;            // metres-ish, feet at 0
          float chFold = chNoise(chP * 7.0) * 0.6 + chNoise(chP * 19.0) * 0.4;
          float chFine = chK.x == 1.0 ? chWeave(chP, vCharN) : chNoise(chP * (chK.x == 2.0 ? 160.0 : 70.0));
          chFine = mix(0.5, chFine, 1.0 - smoothstep(3.0, 9.0, length(vViewPosition)));   // no shimmer far away
          float chHgt = (chFine * 0.0008 + chFold * 0.005) * chK.z;          // metres
          diffuseColor.rgb *= 1.0 + (chFold - 0.5) * chK.y * 2.0;             // mottling and wear
          float chDust = (1.0 - smoothstep(0.05, 0.62, chP.y)) * chK.w * (0.55 + 0.45 * chNoise(chP * 11.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.135, 0.105) * (0.7 + 0.6 * chFold), chDust * 0.42);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor + (chFine - 0.5) * chK2.x + chDust * 0.12, 0.04, 1.0);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {   // bump from the procedural height (screen-space derivatives)
            vec3 chSx = dFdx(-vViewPosition), chSy = dFdy(-vViewPosition);
            vec3 chR1 = cross(chSy, normal), chR2 = cross(normal, chSx);
            float chDet = dot(chSx, chR1);
            vec2 chD = vec2(dFdx(chHgt), dFdy(chHgt));
            vec3 chG = sign(chDet) * (chD.x * chR1 + chD.y * chR2);
            normal = normalize(abs(chDet) * normal - chG);
          }`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          {   // rim light: soft sky-coloured edge that keeps operators readable against busy backgrounds
            float chNV = saturate(dot(normal, normalize(vViewPosition)));
            float chRim = pow(1.0 - chNV, 4.0) * chK2.y;
            reflectedLight.indirectDiffuse += chRim * mix(vec3(0.55, 0.62, 0.75), diffuseColor.rgb * 3.0, 0.5) * (0.4 + 0.6 * saturate(normal.y + 0.6));
            if (chK.x == 2.0) { reflectedLight.directDiffuse *= vec3(1.06, 0.97, 0.93); reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.06, 0.018, 0.012); }   // skin warmth
          }`);
    };
    m.customProgramCacheKey = () => prevKey + '|op7';
    m.needsUpdate = true;
  }
  /* faceted (flat-shaded) imports: smooth normals across edges sharper than 50° stay hard */
  function smoothModel(model) {
    model.traverse(o => {
      if (!o.isMesh || !o.geometry || o.geometry.userData.smoothed) return;
      const g = o.geometry, pos = g.attributes.position, nor = g.attributes.normal; if (!pos || !nor) return;
      g.userData.smoothed = true;
      const idx = g.index ? g.index.array : null, triN = idx ? idx.length / 3 : pos.count / 3;
      const vi = (t, k) => idx ? idx[t * 3 + k] : t * 3 + k;
      const fn = new Float32Array(pos.count * 3), groups = new Map(), key = (i) => Math.round(pos.getX(i) * 1e4) + ',' + Math.round(pos.getY(i) * 1e4) + ',' + Math.round(pos.getZ(i) * 1e4);
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), f = new THREE.Vector3();
      const faceN = new Float32Array(triN * 3);
      for (let t = 0; t < triN; t++) {
        a.fromBufferAttribute(pos, vi(t, 0)); b.fromBufferAttribute(pos, vi(t, 1)); c.fromBufferAttribute(pos, vi(t, 2));
        f.subVectors(c, b).cross(a.sub(b));   // area-weighted
        faceN[t * 3] = f.x; faceN[t * 3 + 1] = f.y; faceN[t * 3 + 2] = f.z;
        for (let k = 0; k < 3; k++) { const v = vi(t, k), kk = key(v); let L = groups.get(kk); if (!L) groups.set(kk, L = []); L.push(t); }
      }
      const out = new Float32Array(pos.count * 3), own = new THREE.Vector3(), acc = new THREE.Vector3(), cos = Math.cos(50 * Math.PI / 180);
      for (let v = 0; v < pos.count; v++) {
        own.fromBufferAttribute(nor, v).normalize(); acc.set(0, 0, 0);
        for (const t of groups.get(key(v)) || []) { f.set(faceN[t * 3], faceN[t * 3 + 1], faceN[t * 3 + 2]); const l = f.length(); if (l > 0 && f.dot(own) / l >= cos) acc.add(f); }
        if (acc.lengthSq() < 1e-12) acc.copy(own); acc.normalize();
        out[v * 3] = acc.x; out[v * 3 + 1] = acc.y; out[v * 3 + 2] = acc.z;
      }
      g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
    });
  }
  function policeBlueTex(m) {
    if (!m.map && m.color) { const l = m.color.r * 0.299 + m.color.g * 0.587 + m.color.b * 0.114; const k = 0.12 + l * 0.6; m.color.setRGB(0.008 + k * 0.055, 0.011 + k * 0.07, 0.021 + k * 0.125); return; }   // untextured (flat colour): same navy
    const src = m.map; if (!src || !src.image) return;
    let t = blueCache.get(src.uuid);
    if (!t) {
      const img = src.image, w = img.width || 512, h = img.height || 512, c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h); const d = g.getImageData(0, 0, w, h), a = d.data;
      // dark police navy in sRGB (the canvas is sRGB), keeps the texture's folds and seams
      for (let i = 0; i < a.length; i += 4) { const l = 0.16 + 0.68 * (a[i] * 0.299 + a[i + 1] * 0.587 + a[i + 2] * 0.114) / 255;
        a[i] = Math.min(255, (0.04 + l * 0.15) * 255); a[i + 1] = Math.min(255, (0.055 + l * 0.18) * 255); a[i + 2] = Math.min(255, (0.10 + l * 0.29) * 255); }
      g.putImageData(d, 0, 0);
      t = new THREE.CanvasTexture(c); t.encoding = src.encoding; t.flipY = src.flipY; t.wrapS = src.wrapS; t.wrapT = src.wrapT; t.anisotropy = src.anisotropy;
      blueCache.set(src.uuid, t);
    }
    m.map = t; if (m.color) m.color.setRGB(1, 1, 1); m.needsUpdate = true;
  }
  function policeBlue(m) {
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>',
        '#include <map_fragment>\n  { float l = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)); l = mix(0.32, l, 0.5); diffuseColor.rgb = vec3(0.010, 0.014, 0.027) + vec3(l) * vec3(0.068, 0.088, 0.155); }');
    };
    m.customProgramCacheKey = () => 'police-blue';
    if (m.color) m.color.setRGB(1, 1, 1);
    m.needsUpdate = true;
  }
  return { load, create, ik, policeBlue, get ready() { return ready; } };
})();
