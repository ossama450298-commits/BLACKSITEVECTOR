/* =====================================================================
   main.js — engine bootstrap: renderer, scenes, cameras, game loop,
   UI state machine (menu / play / buy / pause / over) and the
   attract-mode camera that flies over SECTOR-17 behind the menu.
   ===================================================================== */
'use strict';
(function () {
  const canvas = document.getElementById('view');
  const E = window.BV.engine = {
    state: 'menu', thirdPerson: !!(BV.settings && BV.settings.thirdPerson), punch: 0, fpsT: 0, fpsN: 0, deathCam: 0,
    _v: new THREE.Vector3(), _v2: new THREE.Vector3()
  };

  /* ---------- height fog: ground haze that thickens near the floor ---------- */
  if (!BV.classic) {
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n\tvarying float fogDepth;\n\tvarying float vFogH;\n#endif';
  THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n\tfogDepth = - mvPosition.z;\n\tvFogH = dot( viewMatrix[1].xyz, mvPosition.xyz - viewMatrix[3].xyz );\n#endif';
  THREE.ShaderChunk.fog_pars_fragment = THREE.ShaderChunk.fog_pars_fragment.replace('varying float fogDepth;', 'varying float fogDepth;\n\tvarying float vFogH;');
  THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\n\tfloat fogFactor = smoothstep( fogNear, fogFar, fogDepth );\n\tfloat hFog = ( 1.0 - exp( - fogDepth * 0.02 ) ) * exp( - max( vFogH, 0.0 ) * 0.3 ) * 0.42;\n\tfogFactor = clamp( max( fogFactor, hFog ), 0.0, 1.0 );\n\tgl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );\n#endif';
  }
  /* v7: aerial perspective. Distance fog thins with height above the eye (tall far buildings keep
     their silhouettes and fade into the sky instead of turning into flat cut-outs), and the haze is
     lit by the sun: warmer and brighter toward it. Constants are baked once the map's light is known. */
  function atmosphereFog(sunDir, sunCol, k) {
    if (BV.classic) return;
    const f = (x) => x.toFixed(4), v3 = (a, b, c) => 'vec3(' + f(a) + ',' + f(b) + ',' + f(c) + ')';
    THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n\tvarying float fogDepth;\n\tvarying float vFogH;\n\tvarying vec3 vFogDir;\n#endif';
    THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n\tfogDepth = - mvPosition.z;\n\tvFogH = dot( viewMatrix[1].xyz, mvPosition.xyz - viewMatrix[3].xyz );\n\tvFogDir = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;\n#endif';
    THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n\tuniform vec3 fogColor;\n\tvarying float fogDepth;\n\tvarying float vFogH;\n\tvarying vec3 vFogDir;\n\t#ifdef FOG_EXP2\n\t\tuniform float fogDensity;\n\t#else\n\t\tuniform float fogNear;\n\t\tuniform float fogFar;\n\t#endif\n#endif';
    THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\n' +
      '\tvec3 fdir = vFogDir / max( length( vFogDir ), 1e-3 );\n' +
      '\tfloat fx = max( fogDepth - fogNear, 0.0 ) / max( fogFar - fogNear, 1.0 ) * 1.75;\n' +
      '\tfloat fogFactor = 1.0 - exp( - fx * fx );\n' +
      '\tfogFactor *= mix( 1.0, exp( - max( vFogDir.y, 0.0 ) * 0.028 ), 0.62 );\n' +
      '\tfloat hFog = ( 1.0 - exp( - fogDepth * 0.02 ) ) * exp( - max( vFogH, 0.0 ) * 0.3 ) * 0.42;\n' +
      '\tfogFactor = clamp( max( fogFactor, hFog ), 0.0, 0.985 );\n' +
      '\tfloat sunAmt = pow( max( dot( fdir, ' + v3(sunDir.x, sunDir.y, sunDir.z) + ' ), 0.0 ), 6.0 );\n' +
      '\tvec3 fcol = fogColor * mix( vec3( 0.93, 0.97, 1.04 ), vec3( 1.0 ), 0.5 + 0.5 * sunAmt ) + ' + v3(sunCol.r * k, sunCol.g * k, sunCol.b * k) + ' * sunAmt;\n' +
      '\tgl_FragColor.rgb = mix( gl_FragColor.rgb, fcol, fogFactor );\n#endif';
  }

  /* ---------- renderer & scenes ---------- */
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    try { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); E.gpuName = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (e) {}
  } catch (err) {
    document.getElementById('load-text').textContent = 'WebGL is not available in this browser. Enable hardware acceleration and reload.';
    return;
  }
  renderer.autoClear = false;
  renderer.setClearColor(0x55534d);
  renderer.outputEncoding = THREE.sRGBEncoding;
  // classic: plain sRGB output, no filmic tone curve (era-correct direct colour)
  renderer.toneMapping = BV.classic ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15; BV.HDR.uni.exposure.value = 1.15;
  if (BV.classic) document.body.classList.add('classic');
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  E.renderer = renderer;
  const scene = E.scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x8d8274, 35, 190);
  const camera = E.camera = new THREE.PerspectiveCamera(BV.settings.fov, 1, 0.05, 600);
  BV.camPos = camera.position;                // used by animation LOD
  camera.rotation.order = 'YXZ'; scene.add(camera);
  // lighting: sky/ground ambience + a low dusk sun with soft shadows
  // classic: these lights only shade models/props (Gouraud); the world uses its baked lightmap
  const hemi = E.hemi = new THREE.HemisphereLight(0xb4c2d2, 0x6a5840, BV.classic ? 0.75 : 0.95); scene.add(hemi);
  const sun = E.sun = new THREE.DirectionalLight(0xffd7a8, BV.classic ? 0.85 : 2.6);
  sun.position.set(-70, 28, -35); sun.target.position.set(0, 0, 0); scene.add(sun); scene.add(sun.target);
  sun.castShadow = true;
  const SH_R = 46; // shadow frustum follows the camera; snapped to texels to avoid shimmering
  const sc = sun.shadow.camera; sc.left = -SH_R; sc.right = SH_R; sc.top = SH_R; sc.bottom = -SH_R; sc.near = 1; sc.far = 220;
  const sunDir = new THREE.Vector3(-70, 28, -35).normalize();
  function followShadow() {
    const texel = (SH_R * 2) / sun.shadow.mapSize.x, c = camera.position;
    const x = Math.round(c.x / texel) * texel, z = Math.round(c.z / texel) * texel;
    sun.target.position.set(x, 0, z); sun.position.set(x + sunDir.x * 90, sunDir.y * 90, z + sunDir.z * 90);
    sun.target.updateMatrixWorld();
  }
  sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.03; sun.shadow.radius = 2.5; sun.shadow.mapSize.set(2048, 2048);
  const vmScene = E.vmScene = new THREE.Scene();
  const vmCamera = E.vmCamera = new THREE.PerspectiveCamera(BV.classic ? 64 : 50, 1, 0.01, 10);   // narrower than the world FOV: weapons read larger and closer
  vmScene.add(vmCamera);
  const vmHemi = new THREE.HemisphereLight(0xc0c8d0, 0x4a4234, BV.classic ? 0.7 : 0.55); vmScene.add(vmHemi);
  const vmSun = new THREE.DirectionalLight(0xffe2bc, BV.classic ? 0.75 : 1.25); vmSun.position.set(-0.6, 1, 0.3); vmScene.add(vmSun);
  const vmRim = new THREE.DirectionalLight(0x8fb0d0, 0.45); vmRim.position.set(0.8, 0.2, 1); vmScene.add(vmRim);

  /* ---------- v6.9: view-model lighting follows the map ----------
     The weapon and arms used fixed studio lights. Now their sun comes from the map's real sun (direction
     relative to the camera, colour and strength), it fades out when the eye is in shadow (a ray toward the
     sun, smoothed), the sky/ground fill uses the map's hemisphere colours and the reflections dim in shade. */
  const _vq = new THREE.Quaternion(), _vs = new THREE.Vector3(), _vl = new THREE.Vector3(), _vc = new THREE.Color();
  let vmShade = 1, vmShadeTo = 1, vmShadeT = 0, vmLampI = 0, vmLampTo = 0;
  // v6.9.1: a soft key that never goes out (dark metal is otherwise black at night / in shade) and the nearest lamps
  const vmFill = new THREE.DirectionalLight(0xdfe6f0, 0); vmFill.position.set(-0.35, 0.8, 0.6); if (!BV.classic) vmScene.add(vmFill);
  const vmLamp = new THREE.DirectionalLight(0xffb870, 0); if (!BV.classic) vmScene.add(vmLamp);
  const vmLampDir = new THREE.Vector3(0, 1, 0), vmLampCol = new THREE.Color(0xffb870);
  E.vmMats = [];
  function updateVmLights(dt) {
    if (BV.classic) return;
    _vq.copy(camera.quaternion).invert();
    vmSun.position.copy(_vs.copy(sunDir).applyQuaternion(_vq));
    vmHemi.position.copy(_vs.set(0, 1, 0).applyQuaternion(_vq));
    if ((vmShadeT -= dt) <= 0) {
      vmShadeT = 0.08;
      const indoor = BV.Map.isIndoor && BV.Map.isIndoor(camera.position.x, camera.position.y, camera.position.z);
      vmShadeTo = indoor || BV.Physics.raycast(camera.position, sunDir, 150) ? 0 : 1;
      // street / ceiling lamps near the eye light the weapon with their colour, from their direction
      let w = 0; _vl.set(0, 0, 0); _vc.setRGB(0, 0, 0);
      for (const L of (BV.Map.data && BV.Map.data.lamps) || []) {
        const dx = L.x - camera.position.x, dy = L.y - camera.position.y, dz = L.z - camera.position.z, d = Math.hypot(dx, dy, dz), R = L.r * 1.25;
        if (d > R) continue;
        const k = (L.i || 1) * (1 - d / R) * (1 - d / R); w += k;
        _vl.x += dx / d * k; _vl.y += dy / d * k; _vl.z += dz / d * k; _vc.r += L.c[0] * k; _vc.g += L.c[1] * k; _vc.b += L.c[2] * k;
      }
      vmLampTo = Math.min(1.6, w * 1.4);
      if (w > 0) { vmLampDir.copy(_vl).normalize(); vmLampCol.setRGB(_vc.r / w, _vc.g / w, _vc.b / w); }
    }
    vmShade += (vmShadeTo - vmShade) * Math.min(1, dt * 7);
    vmSun.color.copy(sun.color); vmSun.intensity = sun.intensity * 0.6 * (0.06 + 0.94 * vmShade);
    vmHemi.color.copy(hemi.color); vmHemi.groundColor.copy(hemi.groundColor); vmHemi.intensity = hemi.intensity * 0.85;
    vmRim.intensity = 0.16 + 0.1 * vmShade;
    vmFill.intensity = 0.5 * (1 - 0.45 * vmShade);   // stronger when the sun is not on the weapon
    vmLampI += (vmLampTo - vmLampI) * Math.min(1, dt * 5);
    vmLamp.intensity = vmLampI; vmLamp.color.copy(vmLampCol); vmLamp.position.copy(_vs.copy(vmLampDir).applyQuaternion(_vq));
    const ei = 0.62 + 0.26 * vmShade;
    for (const m of E.vmMats) m.envMapIntensity = ei;
  }

  /* ---------- post-processing, muzzle light, dust ---------- */
  const post = E.post = new BV.PostFX(renderer);
  post.setGrade(BV.PostFX.GRADES[BV.MAP_ID]);   // v6.24: colour grade of this map
  const muzzleLight = new THREE.PointLight(0xffb060, 0, 10, 2); scene.add(muzzleLight);
  E.flashLight = (pos, k) => { if (blastT > 0) return; muzzleLight.position.copy(pos); muzzleLight.intensity = Math.max(muzzleLight.intensity, 4 * (k || 1)); };
  /* v6.23: explosions light the surroundings for half a second (warm, wide, flickering) with the same light —
     no extra light in the scene, so no extra per-pixel cost and no shader recompiles */
  let blastT = 0, blastK = 0; const BLAST_T = 0.6;
  E.blastLight = (pos, k) => { muzzleLight.position.copy(pos); muzzleLight.distance = 24; muzzleLight.color.setHex(0xffa050); blastT = BLAST_T; blastK = k; };
  const dustN = 420, dustPos = new Float32Array(dustN * 3), dustSeed = new Float32Array(dustN);
  for (let i = 0; i < dustN; i++) { dustPos[i * 3] = (Math.random() - 0.5) * 24; dustPos[i * 3 + 1] = Math.random() * 6; dustPos[i * 3 + 2] = (Math.random() - 0.5) * 24; dustSeed[i] = Math.random() * 100; }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffe6c0, map: dustTex, size: 0.045, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: true }));
  dust.frustumCulled = false; scene.add(dust); dust.visible = !BV.classic;
  let dustT = 0;
  function updateDust(dt) {
    dustT += dt; const c = camera.position;
    for (let i = 0; i < dustN; i++) {
      let x = dustPos[i * 3], y = dustPos[i * 3 + 1], z = dustPos[i * 3 + 2]; const sd = dustSeed[i];
      x += Math.sin(dustT * 0.3 + sd) * 0.004 + 0.003; y += Math.sin(dustT * 0.5 + sd * 2) * 0.002; z += Math.cos(dustT * 0.25 + sd) * 0.004;
      // wrap around the camera
      if (x - c.x > 12) x -= 24; if (x - c.x < -12) x += 24; if (z - c.z > 12) z -= 24; if (z - c.z < -12) z += 24;
      if (y > 6) y = 0.1; if (y < 0) y = 6;
      dustPos[i * 3] = x; dustPos[i * 3 + 1] = y; dustPos[i * 3 + 2] = z;
    }
    dustGeo.attributes.position.needsUpdate = true;
    if (blastT > 0) {
      blastT -= dt; const t = 1 - Math.max(0, blastT) / BLAST_T;
      muzzleLight.intensity = blastK * (t < 0.06 ? 1 : Math.exp(-(t - 0.06) * 5.5)) * (0.82 + Math.random() * 0.36);
      if (blastT <= 0) { muzzleLight.intensity = 0; muzzleLight.distance = 10; muzzleLight.color.setHex(0xffb060); }
    } else muzzleLight.intensity *= Math.exp(-dt * 30);
  }

  /* ---------- world ---------- */
  const t0 = performance.now();
  BV.Map.build(scene);
  // per-map environment (sky is picked by the map itself): light, fog colour, exposure, water
  (function applyMapEnv() {
    const env = BV.Map.data.env; if (!env) return;
    if (env.hemiSky !== undefined) { hemi.color.setHex(env.hemiSky); hemi.groundColor.setHex(env.hemiGround); hemi.intensity = env.hemi * (BV.classic ? 0.85 : 1); }
    if (env.sun !== undefined) { sun.color.setHex(env.sun); sun.intensity = env.sunI * (BV.classic ? 0.6 : 1); }
    if (env.fog !== undefined) scene.fog.color.setHex(env.fog);
    if (env.exposure) { renderer.toneMappingExposure = env.exposure; BV.HDR.uni.exposure.value = env.exposure; }
    if (BV.Map.data.water) {   // dark harbour water beyond the quay, with soft moving highlights
      const wm = new THREE.MeshStandardMaterial({ color: 0x0a1722, roughness: 0.18, metalness: 0.55 });
      wm.onBeforeCompile = (sh) => { sh.uniforms.uT = { value: 0 }; wm.userData.sh = sh;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uT; varying vec3 vWp;').replace('#include <normal_fragment_maps>',
          '#include <normal_fragment_maps>\n  { vec2 p = vWp.xz * 0.35; float a = sin(p.x * 1.7 + uT * 0.9) + sin(p.y * 2.3 - uT * 0.7) + sin((p.x + p.y) * 3.1 + uT * 1.3);\n    float b = cos(p.x * 2.1 - uT * 0.8) + cos(p.y * 1.5 + uT * 1.1); normal = normalize(normal + vec3(a, 0.0, b) * 0.06); }'); };
      const water = new THREE.Mesh(new THREE.PlaneGeometry(900, 300), wm); water.rotation.x = -Math.PI / 2; water.position.set(0, -1.2, -45 - 150); scene.add(water);
      E.water = water;
    }
  })();
  // per-map strength of the sun shafts and of the sun glow in the haze (dusk/day strong, night subtle)
  E.sunVisual = BV.Map.data.env && BV.Map.data.env.sunI !== undefined && BV.Map.data.env.sunI < 2 ? 0.12 : (BV.MAP_ID === 'meridian' ? 0.3 : 0.62);
  atmosphereFog(sunDir, sun.color, E.sunVisual * 0.2);
  E.smokeAmbient = E.sunVisual < 0.2 ? 0.6 : BV.MAP_ID === 'meridian' ? 0.85 : 1;   // v6.23: unlit smoke sprites follow the map's light level
  // sun (or moon) disc + halo on the sky, aligned with the real light so shafts and glare have a source
  if (!BV.classic) {
    const night = E.sunVisual < 0.2;
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    if (night) { gr.addColorStop(0, 'rgba(235,240,255,1)'); gr.addColorStop(0.16, 'rgba(225,232,255,0.9)'); gr.addColorStop(0.2, 'rgba(150,170,220,0.18)'); gr.addColorStop(0.5, 'rgba(110,130,190,0.04)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); }
    else { gr.addColorStop(0, 'rgba(255,252,240,1)'); gr.addColorStop(0.05, 'rgba(255,246,220,1)'); gr.addColorStop(0.08, 'rgba(255,214,150,0.55)'); gr.addColorStop(0.3, 'rgba(255,170,90,0.14)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); }
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    const tx = new THREE.CanvasTexture(c); tx.encoding = THREE.sRGBEncoding;
    const sunDisc = E.sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, color: night ? 0x9aa6c0 : 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, transparent: true }));
    sunDisc.scale.setScalar(night ? 26 : 150); sunDisc.renderOrder = -1; sunDisc.frustumCulled = false;
    sunDisc.onBeforeRender = () => { sunDisc.position.copy(camera.position).addScaledVector(sunDir, 360); };
    if (BV.MAP_ID !== 'meridian') scene.add(sunDisc);
  }
  /* v6.23 indoor ambient: under a roof the sky/ground fill and the sky reflections are dimmed (they used to light
     interiors exactly like the open street, which made rooms flat). Done in the shared lighting chunk by world
     position against the map's roofed regions, before any material is compiled: no extra lights, passes or draw
     calls. The real lamp lights near the player are not affected. */
  if (!BV.classic && BV.Map.indoorRegions) (function indoorAmbient() {
    const R = BV.Map.indoorRegions().slice(0, 16); if (!R.length) return;
    const K = (E.sunVisual < 0.2 ? 0.5 : 0.55).toFixed(3), f = (v) => (+v).toFixed(2);
    let body = '';
    for (const r of R) body += `  { vec2 a = p.xz - vec2(${f(r[0])}, ${f(r[1])}), b = vec2(${f(r[2])}, ${f(r[3])}) - p.xz; float d = min(min(min(a.x, a.y), min(b.x, b.y)), ${f(r[4])} - p.y); k = min(k, mix(1.0, ${K}, clamp(d / 0.12, 0.0, 1.0))); }\n`;
    const C = THREE.ShaderChunk;
    C.lights_pars_begin += `\nfloat bvIndoorK(vec3 p) {\n  float k = 1.0;\n${body}  return k;\n}\n`;
    C.lights_fragment_end = `#if defined( RE_IndirectDiffuse ) || defined( RE_IndirectSpecular )
  vec3 bvV = - vViewPosition;
  float bvK = bvIndoorK( cameraPosition + vec3( dot( viewMatrix[ 0 ].xyz, bvV ), dot( viewMatrix[ 1 ].xyz, bvV ), dot( viewMatrix[ 2 ].xyz, bvV ) ) );
#endif
#if defined( RE_IndirectDiffuse )
  irradiance *= bvK; iblIrradiance *= bvK;
#endif
#if defined( RE_IndirectSpecular )
  radiance *= bvK;
#endif
` + C.lights_fragment_end;
    E.indoorAmbient = +K;
  })();
  BV.timings.mapTotal = performance.now() - t0; const tEnv = performance.now();
  // image-based lighting: capture the level once into a prefiltered env map (modern style only)
  if (!BV.classic) try {
    const shWas = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false;
    const cubeRT = new THREE.WebGLCubeRenderTarget(96, { encoding: THREE.sRGBEncoding, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cubeCam = new THREE.CubeCamera(0.5, 400, cubeRT); cubeCam.position.set(0, 4, 0); scene.add(cubeCam);
    cubeCam.update(renderer, scene);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromCubemap(cubeRT.texture).texture;
    scene.environment = env; vmScene.environment = env; E.env = env;
    vmScene.traverse(o => { if (o.material) o.material.envMapIntensity = 0.8; });
    scene.remove(cubeCam); pmrem.dispose(); renderer.shadowMap.enabled = shWas;
  } catch (err) { console.warn('env map unavailable', err); }
  BV.timings.env = performance.now() - tEnv;
  BV.Effects.init(scene, vmScene); BV.Effects.setAmbient(E.smokeAmbient);
  const game = E.game = new BV.Game(E);
  E.viewmodel = new BV.Viewmodel(vmScene, vmCamera);
  BV.HUD.init(game, E);
  BV.Menu.init(E);
  BV.Input.init(canvas);
  E.buildMs = Math.round(performance.now() - t0);

  /* ---------- settings ---------- */
  /* real lights at interior lamps (count depends on quality).
     v6.23: the lights follow the player — every 0.25 s the N slots go to the N interior lamps nearest the camera
     (before, the first N lamps of the map were lit for the whole match and every other room had no real light).
     A slot that changes lamp fades out, moves and fades in (no popping); the light count never changes, so no
     shader recompiles. Office ceiling panels (MERIDIAN) use downward spot lights: pools of light on the floor and
     desks instead of hot circles on the ceiling. */
  const lampLights = [], lampCands = [];
  let lampT = 0;
  function setLampLights(n) {
    while (lampLights.length > n) { const s = lampLights.pop(); scene.remove(s.l); if (s.l.target) scene.remove(s.l.target); }
    lampCands.length = 0;
    for (const L of BV.Map.data.lamps) if (BV.Map.isIndoor(L.x, L.y - 0.5, L.z) || L.sky) lampCands.push(L);
    for (let i = lampLights.length; i < Math.min(n, lampCands.length); i++) {
      let l;
      if (BV.Map.data.office) { l = new THREE.SpotLight(0xf2f0ea, 0, 11, 0.95, 0.9, 2); scene.add(l.target); }
      else l = new THREE.PointLight(0xffbe78, 0, 10, 2);
      scene.add(l); lampLights.push({ l, L: null, want: null, k: 0 });
    }
    lampT = 0; updateLampLights(1);
    scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
  }
  function placeLamp(s) {
    const L = s.L, l = s.l; if (!L) return;
    if (l.isSpotLight) { l.position.set(L.x, L.y - 0.02, L.z); l.target.position.set(L.x, 0, L.z); l.target.updateMatrixWorld(); l.distance = L.r * 1.25; l.userData.base = 2.6 * (L.i || 1); }
    else { l.position.set(L.x, L.y - 0.3, L.z); l.color.setHex(L.sky ? 0xc4d6ea : 0xffbe78); l.distance = L.r * 1.35; l.userData.base = L.sky ? 1.5 : 1.25; }
  }
  function updateLampLights(dt) {
    if (!lampLights.length) return;
    if ((lampT -= dt) <= 0) {
      lampT = 0.25; const c = camera.position;
      // nearest lamps (skylights count a little closer: they light whole halls)
      const d2 = (L) => { const dx = L.x - c.x, dy = (L.y - c.y) * 0.5, dz = L.z - c.z; return (dx * dx + dy * dy + dz * dz) * (L.sky ? 0.5 : 1); };
      const best = lampCands.slice().sort((a, b) => d2(a) - d2(b)).slice(0, lampLights.length);
      const free = lampLights.filter(s => !best.includes(s.want));
      for (const L of best) if (!lampLights.some(s => s.want === L)) { const s = free.shift(); if (s) s.want = L; }
    }
    for (const s of lampLights) {
      if (s.want !== s.L) { s.k -= dt * 6; if (s.k <= 0) { s.k = 0; s.L = s.want; placeLamp(s); } }
      else if (s.k < 1) s.k = Math.min(1, s.k + dt * 4);
      s.l.intensity = (s.l.userData.base || 0) * s.k;
    }
  }
  E.QUALITY = {
    low:    { pr: 0.6,  shadow: 0,    far: 110, props: 0, lights: 0,  post: false, bloom: 0,    ao: false, rays: false, sharpen: 0 },
    medium: { pr: 0.8,  shadow: 1024, far: 160, props: 1, lights: 2,  post: true,  bloom: 0.45, ao: false, rays: true,  sharpen: 0.4 },
    high:   { pr: 1.0,  shadow: 2048, far: 210, props: 2, lights: 8,  post: true,  bloom: 0.55, ao: true,  rays: true,  sharpen: 0.25 },
    ultra:  { pr: 1.0,  shadow: 4096, far: 260, props: 2, lights: 12, post: true,  bloom: 0.6,  ao: true,  rays: true,  sharpen: 0.2 }
  };
  /* internal performance metrics: BV.stats() in the console */
  BV.stats = function () {
    const i = renderer.info;
    return { fps: Math.round(1000 / (E.frameMs || 16.7)), frameMs: +(E.frameMs || 0).toFixed(2), drawCalls: i.render.calls, triangles: i.render.triangles,
      geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs ? i.programs.length : 0, quality: BV.settings.quality };
  };
  E.applySettings = function () {
    const s = BV.settings, Q = E.QUALITY[s.quality] || E.QUALITY.medium;
    if (!E.autoChanging) s.qualityMax = s.quality;   // a manual choice is the ceiling for automatic recovery
    const dpr = window.devicePixelRatio || 1;
    const q = s.quality === 'ultra' ? Math.min(dpr, 2) : s.quality === 'high' ? Math.min(dpr, 1.5) : Q.pr;
    renderer.setPixelRatio(q);
    const nLights = BV.classic ? 0 : Q.lights;
    if (lampLights.length !== nLights) setLampLights(nLights);
    BV.Props.setLevel(Q.props);
    if (BV.Map.data.weeds) BV.Map.data.weeds.visible = Q.props > 0;   // v6.11: wall-foot weeds from Medium up
    post.mComp.uniforms.bloom.value = Q.bloom;
    post.ao = !!Q.ao && post.hasDepth && s.ssao !== false; post.rays = !!Q.rays && post.hasDepth && s.sunShafts !== false;
    post.sharpen = Q.sharpen || 0; post.rayStrength = E.sunVisual;
    post.mComp.uniforms.rayColor.value.copy(sun.color);
    post.enabled = !BV.classic && Q.post && s.postfx !== false;
    // v6.23: with the post chain the materials render linear HDR and the composite applies ACES
    const hdr = post.enabled && post.hasDepth, tm = BV.classic ? THREE.NoToneMapping : hdr ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    if (renderer.toneMapping !== tm) {
      renderer.toneMapping = tm;
      [scene, vmScene].forEach(sc => sc.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); }));
    }
    BV.HDR.apply(hdr);
    document.getElementById('vignette').style.display = post.enabled || BV.classic ? 'none' : '';
    const shadowSize = BV.classic ? 0 : Q.shadow;
    const wantShadows = shadowSize > 0;
    if (renderer.shadowMap.enabled !== wantShadows || sun.shadow.mapSize.x !== (shadowSize || sun.shadow.mapSize.x)) {
      renderer.shadowMap.enabled = wantShadows;
      if (wantShadows) sun.shadow.mapSize.set(shadowSize, shadowSize);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
    }
    canvas.style.imageRendering = 'auto';
    scene.fog.far = BV.classic ? Q.far * 0.85 : Q.far; scene.fog.near = BV.classic ? 30 : 35; camera.far = Q.far + 420; camera.updateProjectionMatrix();
    BV.HUD.fps(s.showFps, (E.fpsShown || 0) + ' FPS');
    resize();
  };
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    post.setSize(w, h, renderer.getPixelRatio());
    camera.aspect = w / h; camera.updateProjectionMatrix();
    vmCamera.aspect = w / h; vmCamera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  E.applySettings();

  /* ---------- hooks used by game.js ---------- */
  E.uiBlocking = () => E.state !== 'play';
  E.zoomFov = () => {
    const p = game.player; const base = BV.settings.fov;
    if (!p || !p.alive || !p.zoom || !p.weapon) return base;
    const d = p.weapon.def;
    if (d.cls === 'sniper') return p.zoom === 1 ? 32 : 11;
    return 42;
  };
  E.onPlayerShot = (def, sil) => {
    E.viewmodel.shot(def, sil); E.punch += def.kick * (sil ? 0.75 : 0.9);
    const p = game.player, d = p.dir(E._v2); if (!sil) E.flashLight(p.eye(E._v).addScaledVector(d, 0.9), def.cls === 'pistol' ? 0.7 : 1.1);
    const mz = E.viewmodel.muzzleWorld(E._mz || (E._mz = new THREE.Vector3()), camera);
    BV.Effects.puff(mz.x, mz.y, mz.z, 0.12, 0.6, 0.18, 0xc8c4ba);
    const dx = d.x, dz = d.z;
    const eject = () => {
      const ej = E.viewmodel.ejectWorld(E._ej || (E._ej = new THREE.Vector3()), camera); if (!ej) return;
      const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      BV.Effects.ejectShell(ej, new THREE.Vector3(rx * (1.6 + Math.random() * 0.8) + p.vel.x - dx * 0.4, 1.7 + Math.random() * 0.7, rz * (1.6 + Math.random() * 0.8) + p.vel.z - dz * 0.4), def.cls);
    };
    if (def.cls === 'shotgun') setTimeout(eject, 260); else if (def.cls === 'sniper') setTimeout(eject, 520); else eject();
    if (BV.settings.viewBob !== false) E.camKick = (E.camKick || 0) + def.kick * 0.5;
  };
  E.playerMuzzle = (out) => E.viewmodel.muzzleWorld(out, camera);
  E.onRoundStart = () => {
    const p = game.player;
    E.viewmodel.equip(p.weapon.def, p.team); E.deathCam = 0; E.punch = 0;
  };
  E.onPlayerDeath = (att, def, head) => { BV.HUD.deathMessage(att, def, head); E.deathCam = 0; E.deathPos = game.player.pos.clone(); E.deathYaw = game.player.yaw; };
  // next map in the rotation (the map is built on load, so switching means a reload with auto-start)
  E.nextMapId = () => { const L = BV.MAPS, i = L.findIndex(m => m.id === BV.MAP_ID); return L[(i + 1) % L.length]; };
  E.goNextMap = () => {
    const nx = E.nextMapId(); BV.settings.map = nx.id; BV.saveSettings();
    try { sessionStorage.setItem('bv-autostart', JSON.stringify(E.lastOpts || BV.Menu.opts)); } catch (e) {}
    const ld = document.getElementById('loading'), lt = document.getElementById('load-text');
    if (ld) ld.classList.remove('hidden'); if (lt) lt.textContent = 'Loading ' + nx.name + '…';
    setTimeout(() => location.reload(), 60);
  };
  E.onMatchOver = (winner) => {
    E.state = 'over'; BV.Input.unlock();
    const p = game.player, draw = !winner, won = winner === p.team;
    const t = document.getElementById('mo-title');
    t.textContent = draw ? 'DRAW' : won ? 'VICTORY' : 'DEFEAT'; t.classList.toggle('lose', !won && !draw);
    { const nx = E.nextMapId(); const n = document.getElementById('mo-next'); if (n) n.textContent = 'Next map: ' + nx.name + ' — ' + nx.desc; }
    document.getElementById('mo-score').innerHTML = `<span style="color:${BV.TEAMS.VANGUARD.css}">VANGUARD ${game.score.VANGUARD}</span> — <span style="color:${BV.TEAMS.RAVEN.css}">${game.score.RAVEN} RAVEN</span>`;
    const s = game.stats, acc = s.shots ? Math.round(s.hits / s.shots * 100) : 0;
    document.getElementById('mo-stats').textContent = `Your record: ${p.kills} kills · ${p.deaths} deaths · ${s.heads} headshot hits · ${acc}% accuracy`;
    document.getElementById('matchover').classList.remove('hidden'); document.getElementById('clickcatch').classList.add('hidden');
    BV.HUD.scoreboard(false); BV.HUD.buyMenu(false);
    BV.Audio.roundStinger(won);
  };

  /* ---------- UI state machine ---------- */
  const clickcatch = document.getElementById('clickcatch');
  function lockAndPlay() {
    E.state = 'play';
    clickcatch.classList.remove('hidden'); // shown until the lock succeeds
    BV.Input.lock();
  }
  clickcatch.addEventListener('click', () => { BV.Audio.resume(); BV.Input.lock(); });
  BV.Input.onLockChange = (locked) => {
    if (locked) { clickcatch.classList.add('hidden'); return; }
    if (E.state === 'play') pause();
  };
  E.startMatch = (opts) => {
    BV.Audio.resume(); BV.Audio.stopMusic(); BV.Audio.startAmbience();
    BV.Menu.hideMenu();
    document.getElementById('matchover').classList.add('hidden');
    document.getElementById('pause').classList.add('hidden');
    E.lastOpts = opts;
    game.newMatch(opts);
    BV.HUD.show(true);
    lockAndPlay();
  };
  function pause() {
    if (E.state !== 'play') return;
    E.state = 'pause';
    BV.HUD.scoreboard(false);
    document.getElementById('pause').classList.remove('hidden');
    clickcatch.classList.add('hidden');
  }
  E.resume = () => { document.getElementById('pause').classList.add('hidden'); lockAndPlay(); };
  E.restart = () => { document.getElementById('pause').classList.add('hidden'); E.startMatch(E.lastOpts || BV.Menu.opts); };
  E.toMenu = () => {
    E.state = 'menu';
    ['pause', 'matchover'].forEach(id => document.getElementById(id).classList.add('hidden'));
    clickcatch.classList.add('hidden');
    BV.HUD.show(false); BV.HUD.buyMenu(false); BV.HUD.scoreboard(false);
    game.clearEntities(); game.phase = 'menu'; game.chargeMesh.visible = false; BV.Effects.clear();
    BV.Audio.stopAmbience(); BV.Audio.startMusic();
    BV.Menu.showMenu('p-main');
    BV.Input.unlock();
  };
  E.openBuy = () => {
    if (E.state !== 'play' || game.canBuy() !== 'ok') { if (E.state === 'play') BV.HUD.notice(game.canBuy() === 'zone' ? 'Buying is only possible in your spawn zone' : 'Buy time is over', 'warn', 1.6); return; }
    E.state = 'buy'; BV.HUD.buyMenu(true); BV.Input.unlock();
  };
  // F9 diagnostics: record for 5 s everything that could make the buy menu flicker on this PC, then show a report
  E.flickerProbe = () => {
    if (E._probe) return; const R = E._probe = { t0: performance.now(), frames: 0, slow: 0, maxDt: 0, ev: {}, mut: {}, states: {}, errors: [] };
    const bump = (k) => { R.ev[k] = (R.ev[k] || 0) + 1; };
    const onEv = (e) => bump(e.type), evs = ['pointerlockchange', 'pointerlockerror', 'resize', 'blur', 'focus', 'visibilitychange', 'fullscreenchange', 'keydown', 'keyup', 'mousedown', 'mouseup'];
    evs.forEach(n => (n === 'resize' || n === 'blur' || n === 'focus' ? window : document).addEventListener(n, onEv, true));
    const onErr = (e) => R.errors.push(String(e.message || e).slice(0, 80)); window.addEventListener('error', onErr);
    const mo = new MutationObserver(ms => { for (const m of ms) { const t = m.target, k = (t.id || (typeof t.className === 'string' ? t.className.split(' ')[0] : t.tagName)) + ':' + (m.attributeName || m.type); R.mut[k] = (R.mut[k] || 0) + 1; } });
    mo.observe(document.body, { subtree: true, attributes: true, childList: true });
    let last = performance.now();
    const tick = () => { const now = performance.now(), dt = now - last; last = now; R.frames++; if (dt > 50) R.slow++; R.maxDt = Math.max(R.maxDt, dt);
      const k = E.state + (document.getElementById('buymenu').classList.contains('hidden') ? '' : '+menu') + (document.pointerLockElement ? '+lock' : ''); R.states[k] = (R.states[k] || 0) + 1;
      if (now - R.t0 < 5000) requestAnimationFrame(tick); else finish(); };
    const finish = () => {
      mo.disconnect(); evs.forEach(n => (n === 'resize' || n === 'blur' || n === 'focus' ? window : document).removeEventListener(n, onEv, true)); window.removeEventListener('error', onErr);
      const top = Object.entries(R.mut).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => k + ' ×' + v).join('\n');
      const txt = `BLACKSITE ${BV.VERSION} · flicker probe · ${BV.MAP_ID} · ${innerWidth}×${innerHeight} @${devicePixelRatio}\n` +
        `FPS ${(R.frames / 5).toFixed(0)} · slow frames ${R.slow} · worst ${R.maxDt.toFixed(0)} ms\n` +
        `states: ${Object.entries(R.states).map(([k, v]) => k + ' ' + v).join(' | ')}\n` +
        `events: ${Object.entries(R.ev).map(([k, v]) => k + ' ' + v).join(' | ') || 'none'}\n` +
        `DOM changes (top):\n${top || 'none'}\nerrors: ${R.errors.join(' / ') || 'none'}\nGPU: ${E.gpuName || '?'}`;
      let box = document.getElementById('probe-box'); if (!box) { box = document.createElement('pre'); box.id = 'probe-box'; document.body.appendChild(box); box.addEventListener('click', () => box.remove()); }
      box.textContent = txt + '\n\n(take a screenshot of this box and send it · click to close)'; E._probe = null;
      try { navigator.clipboard && navigator.clipboard.writeText(txt); } catch (e) {}
    };
    requestAnimationFrame(tick); BV.HUD.notice('Recording 5 s… keep the buy menu open', '', 2);
  };
  E.closeBuy = () => { if (E.state !== 'buy') return; BV.HUD.buyMenu(false); lockAndPlay(); };

  BV.Input.listeners.key.push((code, down, ev) => {
    if (code === 'Tab' && (E.state === 'play' || E.state === 'buy')) BV.HUD.scoreboard(down);
    if (!down) return;
    // toggles (buy menu, camera) ignore the keyboard's auto-repeat: holding B used to open/close the menu ~30 times a second
    if (ev && ev.repeat && (code === 'KeyB' || code === 'KeyV')) return;
    if (code === 'KeyB') { const now = performance.now(); if (now - (E._buyToggleT || 0) < 300) return; E._buyToggleT = now; }
    if (code === 'KeyF' && E.state === 'play' && game.player && game.player.alive) E.viewmodel.inspect();
    if (code === 'F9' && (E.state === 'buy' || E.state === 'play')) { E.flickerProbe(); return; }
    if (ev && ev.repeat && code === 'KeyX') return;
    if (code === 'KeyV' && E.state === 'play') { E.thirdPerson = !E.thirdPerson; BV.settings.thirdPerson = E.thirdPerson; BV.saveSettings(); BV.HUD.notice(E.thirdPerson ? 'Third-person view (V) · X: switch shoulder' : 'First-person view (V)', '', 1.6); }
    if (code === 'KeyX' && E.state === 'play' && E.thirdPerson) { BV.settings.tpSide = -(BV.settings.tpSide || 1); BV.saveSettings(); BV.HUD.notice(BV.settings.tpSide > 0 ? 'Right shoulder (X)' : 'Left shoulder (X)', '', 1.0); }
    if (code === 'KeyB') { if (E.state === 'play') E.openBuy(); else if (E.state === 'buy') E.closeBuy(); }
    if (code === 'Escape') {
      if (E.state === 'buy') E.closeBuy();
      else if (E.state === 'play' && !BV.Input.locked) pause();
    }
  });

  /* ---------- cameras ---------- */
  const flyPath = new THREE.CatmullRomCurve3([
    [-50, 7, -2], [-30, 9, -36], [5, 6, -38], [30, 11, -36], [46, 9, -22], [40, 8, 2], [12, 6, 0], [-20, 7, 4],
    [-30, 3, 35], [10, 3, 35], [34, 4.5, 30], [52, 4.5, 22], [44, 10, 6], [0, 14, -2], [-40, 10, 20]
  ].map(a => new THREE.Vector3(a[0], a[1], a[2])), true, 'centripetal');
  let flyT = Math.random();
  function menuCamera(dt) {
    flyT = (flyT + dt * 0.006) % 1;
    const p = flyPath.getPointAt(flyT), q = flyPath.getPointAt((flyT + 0.012) % 1);
    camera.position.copy(p); camera.lookAt(q.x, q.y - 0.8, q.z);
    camera.fov = 70; camera.updateProjectionMatrix();
  }
  function playCamera(dt) {
    const p = game.player;
    E.punch *= Math.exp(-dt * 12);
    const fov = E.zoomFov() + (game.player && game.player.sprint && !game.player.zoom ? 5 : 0);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 22); if (Math.abs(camera.fov - fov) < 0.3) camera.fov = fov; camera.updateProjectionMatrix(); }
    const sh = BV.Effects.shakeOffset();
    if (p.alive) {
      p.eye(camera.position);
      // weighty camera: head bob, landing dip (spring), strafe roll, recoil kick
      const spd = Math.hypot(p.vel.x, p.vel.z), bobOn = BV.settings.viewBob !== false && p.onGround;
      const bk = bobOn ? Math.min(1.2, spd / 4.6) * (p.sprint ? 1.5 : 1) : 0;
      E.camBobPh = (E.camBobPh || 0) + dt * (spd > 0.3 ? 3.2 + spd * 1.15 : 0);
      E.landY = E.landY || 0; E.landV = E.landV || 0;
      if (p.landSpeed > 3) { E.landV -= Math.min(0.9, p.landSpeed * 0.07); E.viewmodel.land(p.landSpeed); p.landSpeed = 0; }
      E.landV += -E.landY * 160 * dt; E.landV *= Math.max(0, 1 - 16 * dt); E.landY += E.landV * dt;
      camera.position.y += -Math.abs(Math.cos(E.camBobPh)) * 0.032 * bk + E.landY * 0.2;
      camera.position.x += Math.cos(p.yaw) * Math.sin(E.camBobPh) * 0.012 * bk; camera.position.z += -Math.sin(p.yaw) * Math.sin(E.camBobPh) * 0.012 * bk;
      const lateral = p.vel.x * Math.cos(p.yaw) - p.vel.z * Math.sin(p.yaw);
      E.roll = (E.roll || 0) + ((-lateral * 0.0045 + Math.sin(E.camBobPh) * 0.004 * bk) - (E.roll || 0)) * Math.min(1, dt * 8);
      E.camKick = (E.camKick || 0) * Math.exp(-dt * 14);
      E.strafe = BV.U.clamp(lateral / 4.6, -1, 1);
      // v6.16: planting / defusing tilts the view down to the charge on the floor (your own pitch comes back after)
      const busyUse = !!(p.planting || p.defusing);
      E.useLook = (E.useLook || 0) + ((busyUse ? 1 : 0) - (E.useLook || 0)) * Math.min(1, dt * (busyUse ? 4.5 : 3));
      const lk = E.useLook * E.useLook * (3 - 2 * E.useLook), usePitch = p.defusing ? -0.74 : -0.68;
      E.viewPitch = p.pitch + (usePitch - p.pitch) * lk;
      // v6.18: reloading has weight: the view leans into the weapon, dips as the magazine comes out,
      // jolts when the new one is seated and kicks when the bolt / slide goes home (shotgun: a nod per shell)
      let rlR = 0, rlP = 0;
      if (p.reloading && p.weapon && p.weapon.def.reload) {
        const pr = BV.U.clamp(1 - p.reloadT / p.weapon.def.reload, 0, 1), sm = (x) => { x = BV.U.clamp(x, 0, 1); return x * x * (3 - 2 * x); }, bump = (c, w) => Math.exp(-Math.pow((pr - c) / w, 2));
        const env = sm(pr / 0.15) * (1 - sm((pr - 0.85) / 0.15));
        if (p.weapon.def.cls === 'shotgun') { rlR = 0.02 * env; rlP = -0.006 * Math.max(0, Math.sin(pr * 5 * Math.PI * 2)) * env; }
        else { rlR = 0.032 * env; rlP = 0.008 * bump(0.22, 0.05) - 0.014 * bump(0.62, 0.025) - 0.011 * bump(0.86, 0.025); }
      }
      E.rlR = (E.rlR || 0) + (rlR - (E.rlR || 0)) * Math.min(1, dt * 10); E.rlP = (E.rlP || 0) + (rlP - (E.rlP || 0)) * Math.min(1, dt * 18);
      camera.rotation.set(E.viewPitch + E.punch + E.camKick + E.rlP + (Math.random() - 0.5) * sh * 0.1, p.yaw + (Math.random() - 0.5) * sh * 0.1, E.roll + E.rlR);
      // third-person view (V), v6.15: smooth blend in/out, shoulder swap (X) that slides across, the camera eases in
      // quickly when a wall is behind and back out slowly, crouch lowers it, a scope drops you into first person,
      // and the shot goes where the crosshair points (aim point traced from the camera, not from the eye)
      const scoped = !!(p.zoom && p.weapon && p.weapon.def.zoom);
      E.tpK = (E.tpK || 0) + ((E.thirdPerson && !scoped ? 1 : 0) - (E.tpK || 0)) * Math.min(1, dt * 9);
      if (E.tpK < 0.002) E.tpK = 0; if (E.tpK > 0.998) E.tpK = 1;
      E.tpSide = (E.tpSide === undefined ? (BV.settings.tpSide || 1) : E.tpSide) + ((BV.settings.tpSide || 1) - (E.tpSide === undefined ? (BV.settings.tpSide || 1) : E.tpSide)) * Math.min(1, dt * 7);
      p.aimPoint = null;
      if (E.tpK > 0) {
        const ease = E.tpK * E.tpK * (3 - 2 * E.tpK), crouchK = BV.U.clamp(p.crouch || 0, 0, 1);
        const fwd = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation), right = new THREE.Vector3(1, 0, 0).applyEuler(camera.rotation), eye = camera.position.clone();
        const D = 2.35 - crouchK * 0.35, SIDE = 0.62 * E.tpSide, LIFT = 0.16 - crouchK * 0.08;
        // collision: march out along the final camera path, keep a margin from the first wall
        let want = D;
        for (let s = 0.25; s <= D + 0.001; s += 0.12) { const c = eye.clone().addScaledVector(fwd, -s).addScaledVector(right, SIDE * s / D); c.y += LIFT * s / D; if (!BV.Physics.los(eye, c)) { want = Math.max(0.3, s - 0.3); break; } }
        E.tpDist = E.tpDist === undefined ? want : E.tpDist + (want - E.tpDist) * Math.min(1, dt * (want < E.tpDist ? 22 : 4));
        const d = Math.min(E.tpDist, want) * ease;
        camera.position.addScaledVector(fwd, -d).addScaledVector(right, SIDE * d / D); camera.position.y += LIFT * d / D;
        if (E.tpK > 0.5) {   // aim point: what is under the crosshair, starting from the player's plane (never behind them)
          const from = camera.position.clone().addScaledVector(fwd, d + 0.3), hit = BV.Physics.raycast(from, fwd, 250);
          p.aimPoint = from.addScaledVector(fwd, hit ? hit.dist : 250);
        }
      }
      E.tpShow = E.tpK > 0.12 && (E.tpDist === undefined || E.tpDist > 0.45);   // too close (wall right behind): hide the body, don't look through the head
      if (p.model) p.model.root.visible = E.tpShow;
    } else {
      const sp = game.spectate;
      if (sp && sp.t > 0 || !sp || !sp.target) {
        // death cam: rise above the body looking down at it
        E.deathCam += dt;
        const k = Math.min(1, E.deathCam / 1.5), dp = E.deathPos || p.pos;
        camera.position.set(dp.x + Math.sin(E.deathYaw) * 2.2 * k, dp.y + 0.6 + k * 2.6, dp.z + Math.cos(E.deathYaw) * 2.2 * k);
        camera.lookAt(dp.x, dp.y + 0.2, dp.z);
      } else {
        const t = sp.target, eye = t.eye(E._v);
        const fwd = t.dir(E._v2).setY(0).normalize();
        const back = new THREE.Vector3(-fwd.x, 0.28, -fwd.z).normalize();
        const hit = BV.Physics.raycast(eye, back, 2.8);
        const d = hit ? Math.max(0.3, hit.dist - 0.25) : 2.8;
        camera.position.copy(eye).addScaledVector(back, d);
        camera.lookAt(eye.x + fwd.x * 6, eye.y - 0.2, eye.z + fwd.z * 6);
      }
    }
    BV.Audio.setListener(camera.position.x, camera.position.y, camera.position.z, p.alive ? p.yaw : Math.atan2(-(E._v2.x || 0), -(E._v2.z || 1)));
  }

  /* ---------- main loop ---------- */
  let last = performance.now();
  E.frameErrors = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.1) dt = 0.1; if (dt <= 0) dt = 0.001;
    if (E.timeScale != null) dt = Math.max(1e-4, dt * E.timeScale);   // debug slow motion (BV_DEBUG.engine.timeScale), used to inspect effects
    try { step(dt); } catch (err) { E.frameErrors++; if (E.frameErrors < 5) console.error(err); }
    E.fpsN++; E.fpsT += dt;
    if (E.fpsT >= 0.5) { E.fpsShown = Math.round(E.fpsN / E.fpsT); E.fpsN = 0; E.fpsT = 0; BV.HUD.fps(BV.settings.showFps, E.fpsShown + ' FPS'); }
    // frame-time metrics (exponential average) for adaptive quality and BV.stats()
    if (E.water && E.water.material.userData.sh) E.water.material.userData.sh.uniforms.uT.value += dt;
    E.frameMs = E.frameMs ? E.frameMs * 0.95 + dt * 1000 * 0.05 : dt * 1000;
    // adaptive quality with hysteresis: drop one level after ~4 s below 40 FPS, recover one level
    // after ~15 s above 58 FPS (never above the level the player chose), at most one change per 8 s
    if (E.state === 'play' && BV.settings.autoQuality !== false && document.visibilityState === 'visible') {
      const order = ['low', 'medium', 'high', 'ultra'], cur = order.indexOf(BV.settings.quality);
      if (BV.settings.qualityMax === undefined || order.indexOf(BV.settings.qualityMax) < 0) BV.settings.qualityMax = BV.settings.quality;
      const max = order.indexOf(BV.settings.qualityMax), fps = 1000 / E.frameMs;
      E.aqCool = Math.max(0, (E.aqCool || 0) - dt);
      E.aqLow = fps < 40 ? (E.aqLow || 0) + dt : Math.max(0, (E.aqLow || 0) - dt * 2);
      E.aqHigh = fps > 58 ? (E.aqHigh || 0) + dt : 0;
      let to = -1;
      if (E.aqLow > 4 && cur > 0) to = cur - 1;
      else if (E.aqHigh > 15 && cur < max) to = cur + 1;
      if (to >= 0 && E.aqCool <= 0) {
        BV.settings.quality = order[to]; E.autoChanging = true; BV.saveSettings && BV.saveSettings(); E.applySettings(); E.autoChanging = false;
        E.aqLow = E.aqHigh = 0; E.aqCool = 8;
        if (BV.HUD.notice) BV.HUD.notice('Calidad automática: ' + order[to].toUpperCase());
      }
    }
  }
  function step(dt) {
    renderer.info.autoReset = false; renderer.info.reset();   // per-frame totals (world + view-model) for BV.stats()
    const playing = E.state === 'play' || E.state === 'buy';
    if (E.state === 'menu') {
      menuCamera(dt);
      BV.Effects.update(dt, camera);
    } else if (playing || E.state === 'over') {
      // fixed sub-steps keep physics stable on slow frames
      // fixed sub-steps only below 30 FPS, and only the simulation is sub-stepped: animation,
      // model sync and radar spotting run once per rendered frame (no slow-frame spiral)
      const n = dt > 1 / 30 ? 2 : 1, h = dt / n;
      const mdx = BV.Input.mouse.dx, mdy = BV.Input.mouse.dy;
      for (let i = 0; i < n; i++) {
        if (E.state !== 'over') BV.Player.update(game, h, E);
        game.lightStep = i < n - 1;
        game.update(h);
        if (i === 0 && n > 1) BV.Input.endFrame(); // edges/mouse deltas are consumed once
      }
      game.lightStep = false;
      BV.Effects.update(dt, camera);
      playCamera(dt);
      const p = game.player;
      E.viewmodel.update(dt, {
        speed: Math.hypot(p.vel.x, p.vel.z), onGround: p.onGround, crouch: p.crouch > 0.5, sprint: p.sprint,
        mdx, mdy,
        nadesLeft: p.hasGrenade ? (p.hasGrenade() ? 1 : 0) : 1, nadeModel: p.slot === 4 && p.weapon && p.weapon.def.cls === 'grenade' ? p.weapon.def.model : null,
        kit: !!p.hasKit, shield: !!(p.hasShield && p.slot === 2), silT: p.silT || 0, silOn: !!p.silOn, silenced: !!(p.weapon && p.weapon.def.silencer && p.weapon.silenced !== false),
        busy: p.planting || p.defusing, planting: !!p.planting, defusing: !!p.defusing, useP: game.planter === p ? game.plantProgress : game.defuser === p ? game.defuseProgress : 0,
        useLook: E.useLook || 0, viewPitch: E.viewPitch || 0, eyeH: p.eyeHeight, chargeT: game.chargeT || 0, visible: p.alive && !(E.tpK > 0.12) && !(p.zoom && p.weapon && p.weapon.def.zoom), strafe: E.strafe || 0
      });
      BV.HUD.update(dt);
    } else if (E.state === 'pause') {
      // world frozen; keep rendering the current frame
    }
    BV.Input.endFrame();
    updateDust(dt); updateLampLights(dt);
    BV.Props.update(performance.now() / 1000);
    if (renderer.shadowMap.enabled) {
      // shadow map: every frame on High/Ultra, every 2nd frame on Low/Medium
      E.shadowFrame = (E.shadowFrame || 0) + 1;
      const every = (BV.settings.quality === 'high' || BV.settings.quality === 'ultra') ? 1 : 2;
      renderer.shadowMap.autoUpdate = false;
      if (E.shadowFrame % every === 0) { followShadow(); renderer.shadowMap.needsUpdate = true; }
    }
    const vm = playing && game.player && game.player.alive;
    if (vm) updateVmLights(dt);
    if (post.enabled) {
      post.begin();
      renderer.render(scene, camera);
      post.afterWorld(camera, sunDir);
      if (vm) { renderer.clearDepth(); renderer.render(vmScene, vmCamera); }
      post.end(dt, 0, vm);
    } else {
      renderer.setRenderTarget(null);
      renderer.clear();
      renderer.render(scene, camera);
      if (vm) { renderer.clearDepth(); renderer.render(vmScene, vmCamera); }
    }
  }

  // skinned operator models are decoded asynchronously; the menu opens once they are ready
  document.getElementById('load-text').textContent = 'Deploying operators…';
  requestAnimationFrame(frame);
  Promise.all([BV.CharModels.load(), BV.Textures.whenReady()]).then(([ok]) => {
    E.operatorsLoaded = ok;
    // a match started before the animated packs finished loading: swap the weapon in hand for its animated version
    try { const V = E.viewmodel; if (V && V.def && !V.pack && BV.Real.fpPack && BV.Real.fpPack(V.def.id)) V.equip(V.def, V.team); } catch (err) { console.warn('re-equip skipped', err); }
    try {
      if (BV.Real.placeCity(scene) && BV.Map.data.skyline) BV.Map.data.skyline.visible = false;
      E.outpostPieces = BV.Real.placeOutpost(scene);
      BV.Real.placeWarehouse(scene);
      if (BV.Real.placeCars) BV.Real.placeCars(scene);
      if (BV.Real.placeTrains) BV.Real.placeTrains(scene);
      E.kitProps = BV.Real.dressMap(scene);
      if (BV.Real.placeOffice) E.officeProps = BV.Real.placeOffice(scene);
    } catch (err) { console.warn('scenery dressing failed', err); }
    try { E.hiddenCasters = cullHiddenCasters(); } catch (err) { console.warn('caster pass skipped', err); }
    // shader warm-up: compile operator, weapon and arm programs now instead of on first sight
    try {
      const tmp = new THREE.Group(); scene.add(tmp);
      for (const t of ['VANGUARD', 'RAVEN']) { const m = BV.CharModels.ready ? BV.CharModels.create(t) : null; if (m) { m.setWeapon(BV.WEAPONS.arx17); tmp.add(m.root); } }
      for (const id of ['viper9', 'specter9', 'hammer12', 'arx17', 'halberd4', 'lynx7']) { const w = BV.Models.gun(BV.WEAPONS[id].model); if (w) tmp.add(w.group); }
      tmp.position.set(0, -50, 0); renderer.compile(scene, camera); scene.remove(tmp);
    } catch (err) { console.warn('shader warm-up skipped', err); }
    document.getElementById('loading').classList.add('hidden');
    // 'Keep playing' from the previous match: start straight away on this (new) map with the same settings
    let auto = null; try { auto = JSON.parse(sessionStorage.getItem('bv-autostart') || 'null'); sessionStorage.removeItem('bv-autostart'); } catch (e) {}
    if (auto) { E.startMatch(auto); return; }
    BV.Menu.showMenu('p-main');
  });

  /* v6.23 shadow pass: a static object whose bounding-box corners all have the sun blocked (under a roof, deep in
     a building) can only cast its shadow where the sun never reaches, so it leaves the sun's shadow pass. In MERIDIAN
     that is ~810 of ~870 casters (the office furniture), i.e. most of the frame's draw calls. Runs once, after
     the deferred scenery is placed; characters, weapons and anything added later are not touched. */
  function cullHiddenCasters() {
    const sd = sunDir, bb = new THREE.Box3(), V = new THREE.Vector3(); let n = 0;
    scene.traverse(o => {
      if (!o.isMesh || !o.castShadow || o.isSkinnedMesh) return;
      bb.setFromObject(o); if (bb.isEmpty()) return;
      for (let i = 0; i < 8; i++) {
        V.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).addScaledVector(sd, 0.05);
        if (!BV.Physics.raycast(V, sd, 80)) return;   // some sun reaches it: keep its shadow
      }
      o.castShadow = false; n++;
    });
    return n;
  }

  /* debug/test handle */
  window.BV_DEBUG = { engine: E, game };
})();
