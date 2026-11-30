/* =====================================================================
   postfx.js — cinematic post-processing chain (custom, no extra libs):
   scene → MSAA HDR target (+ depth texture)
     → SSAO (half res, depth-aware blur)          [High / Ultra]
     → sun shafts (sky mask + radial blur, 1/4 res) [Medium+]
     → bright-pass → separable blur (2 scales)
   → composite: AO, bloom, sun shafts + glare, contrast-adaptive
     sharpening, colour grading (split-toning, filmic curve, saturation),
     subtle chromatic aberration, vignette, film grain, sRGB output.
   The world is rendered first; afterWorld() reads its depth before the
   view-model is drawn on top, so the gun and arms never receive AO.
   ===================================================================== */
'use strict';
BV.PostFX = class {
  constructor(renderer) {
    this.r = renderer; this.enabled = true;
    this.ao = true; this.aoQuality = 1; this.rays = true; this.rayStrength = 0.6; this.sharpen = 0.35;
    const gl2 = renderer.capabilities.isWebGL2;
    const opts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: true };
    this.rtScene = gl2 && THREE.WebGLMultisampleRenderTarget ? new THREE.WebGLMultisampleRenderTarget(1, 1, opts) : new THREE.WebGLRenderTarget(1, 1, opts);
    if (this.rtScene.samples !== undefined) this.rtScene.samples = 4;
    // depth texture (24-bit, same format as the MSAA depth renderbuffer so the resolve can blit it)
    this.hasDepth = gl2 || renderer.extensions.get('WEBGL_depth_texture');
    if (this.hasDepth) {
      const dt = new THREE.DepthTexture(1, 1); dt.type = THREE.UnsignedIntType; dt.format = THREE.DepthFormat;
      dt.minFilter = dt.magFilter = THREE.NearestFilter; this.rtScene.depthTexture = dt;
    } else { this.ao = false; this.rays = false; }
    const small = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    // 0,1: bloom 1/4 · 2,3: bloom 1/8 · 4,5: AO 1/2 · 6,7: shafts 1/4
    this.rt = [0, 1, 2, 3, 4, 5, 6, 7].map(() => new THREE.WebGLRenderTarget(1, 1, small));
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    const DEPTH = `uniform sampler2D tDepth; uniform mat4 projInv; uniform float cNear, cFar;
      float rawDepth(vec2 uv){ return texture2D(tDepth, uv).x; }
      vec3 viewPos(vec2 uv, float d){ vec4 p = projInv * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
      float linDepth(float d){ float z = d * 2.0 - 1.0; return 2.0 * cNear * cFar / (cFar + cNear - z * (cFar - cNear)); }`;
    const mk = (uniforms, fs) => new THREE.ShaderMaterial({ uniforms, vertexShader: vs, fragmentShader: fs, depthTest: false, depthWrite: false });

    /* ---------- SSAO (Alchemy-style, screen-space disk, view-space falloff) ---------- */
    this.mAO = mk({
      tDepth: { value: null }, projInv: { value: new THREE.Matrix4() }, cNear: { value: 0.05 }, cFar: { value: 600 },
      projScale: { value: new THREE.Vector2(1, 1) }, texel: { value: new THREE.Vector2() }, radius: { value: 1.1 },
      intensity: { value: 2.4 }, frame: { value: 0 }
    }, `${DEPTH} uniform vec2 projScale, texel; uniform float radius, intensity, frame; varying vec2 vUv;
      #define N 12
      void main(){
        float d = rawDepth(vUv);
        if (d >= 0.99999) { gl_FragColor = vec4(1.0, 1.0, 0.0, 1.0); return; }
        vec3 P = viewPos(vUv, d);
        // normal from the smaller of the forward/backward depth differences (clean edges)
        vec3 pr = viewPos(vUv + vec2(texel.x, 0.0), rawDepth(vUv + vec2(texel.x, 0.0)));
        vec3 pl = viewPos(vUv - vec2(texel.x, 0.0), rawDepth(vUv - vec2(texel.x, 0.0)));
        vec3 pu = viewPos(vUv + vec2(0.0, texel.y), rawDepth(vUv + vec2(0.0, texel.y)));
        vec3 pd = viewPos(vUv - vec2(0.0, texel.y), rawDepth(vUv - vec2(0.0, texel.y)));
        vec3 dx = abs(pr.z - P.z) < abs(P.z - pl.z) ? pr - P : P - pl;
        vec3 dy = abs(pu.z - P.z) < abs(P.z - pd.z) ? pu - P : P - pd;
        vec3 n = normalize(cross(dx, dy));
        float z = -P.z;
        float rUv = radius / z;                         // radius in NDC/2 units
        float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) + frame * 0.618;
        float ao = 0.0;
        for (int i = 0; i < N; i++) {
          float fi = float(i);
          float a = (fi + noise) * 2.39996;
          float rr = sqrt((fi + 0.5) / float(N));
          vec2 off = vec2(cos(a), sin(a)) * rr * rUv * projScale;
          vec2 suv = vUv + off;
          float sd = rawDepth(suv);
          vec3 S = viewPos(suv, sd);
          vec3 v = S - P; float vv = dot(v, v);
          float fall = max(0.0, 1.0 - vv / (radius * radius * 1.6));
          ao += fall * max(0.0, dot(v, n) - 0.012 * z) / (vv + 0.015);
        }
        ao = clamp(1.0 - ao * intensity * radius * 0.9 / float(N), 0.0, 1.0);
        ao = mix(ao, 1.0, smoothstep(45.0, 90.0, z));    // fades out with distance
        gl_FragColor = vec4(ao, z, 0.0, 1.0);
      }`);
    this.mAOBlur = mk({ tAO: { value: null }, dir: { value: new THREE.Vector2() } },
      `uniform sampler2D tAO; uniform vec2 dir; varying vec2 vUv;
      void main(){
        vec2 c = texture2D(tAO, vUv).rg; float s = c.r, w = 1.0;
        for (int i = -3; i <= 3; i++) { if (i == 0) continue;
          vec2 t = texture2D(tAO, vUv + dir * float(i)).rg;
          float k = exp(-abs(t.g - c.g) / max(c.g * 0.04, 0.02)) * (1.0 - abs(float(i)) * 0.12);
          s += t.r * k; w += k; }
        gl_FragColor = vec4(s / w, c.g, 0.0, 1.0);
      }`);

    /* ---------- sun shafts: bright sky mask → radial blur toward the sun ---------- */
    this.mRayMask = mk({ tDepth: { value: null }, tScene: { value: null }, sunUv: { value: new THREE.Vector2(0.5, 0.5) }, aspect: { value: 1 } },
      `uniform sampler2D tDepth, tScene; uniform vec2 sunUv; uniform float aspect; varying vec2 vUv;
      void main(){
        float sky = step(0.99999, texture2D(tDepth, vUv).x);
        vec3 c = texture2D(tScene, vUv).rgb;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        vec2 d = (vUv - sunUv) * vec2(aspect, 1.0);
        float g = exp(-dot(d, d) * 9.0);
        gl_FragColor = vec4(c * sky * (smoothstep(0.25, 0.95, l) * 0.8 + 0.2) * g, 1.0);
      }`);
    this.mRayBlur = mk({ tDiffuse: { value: null }, sunUv: { value: new THREE.Vector2(0.5, 0.5) }, stepK: { value: 1 } },
      `uniform sampler2D tDiffuse; uniform vec2 sunUv; uniform float stepK; varying vec2 vUv;
      #define S 24
      void main(){
        vec2 dlt = (sunUv - vUv) * stepK / float(S);
        vec2 uv = vUv; vec3 acc = vec3(0.0); float decay = 1.0, wsum = 0.0;
        for (int i = 0; i < S; i++) { acc += texture2D(tDiffuse, uv).rgb * decay; wsum += decay; decay *= 0.955; uv += dlt; }
        gl_FragColor = vec4(acc / wsum, 1.0);
      }`);

    /* ---------- bloom ---------- */
    this.mBright = mk({ tDiffuse: { value: null }, threshold: { value: 0.72 }, knee: { value: 0.35 } },
      `uniform sampler2D tDiffuse; uniform float threshold, knee; varying vec2 vUv;
        void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float l = max(max(c.r,c.g),c.b);
          float s = clamp((l - threshold + knee) / (2.0*knee), 0.0, 1.0); s = s*s*knee*2.0;
          float w = max(s, l - threshold) / max(l, 1e-4); gl_FragColor = vec4(c * w, 1.0); }`);
    this.mBlur = mk({ tDiffuse: { value: null }, dir: { value: new THREE.Vector2() } },
      `uniform sampler2D tDiffuse; uniform vec2 dir; varying vec2 vUv;
        void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb * 0.227027;
          c += texture2D(tDiffuse, vUv + dir*1.3846).rgb * 0.316216; c += texture2D(tDiffuse, vUv - dir*1.3846).rgb * 0.316216;
          c += texture2D(tDiffuse, vUv + dir*3.2308).rgb * 0.070270; c += texture2D(tDiffuse, vUv - dir*3.2308).rgb * 0.070270;
          gl_FragColor = vec4(c, 1.0); }`);

    /* ---------- composite ---------- */
    this.mComp = mk({
      tScene: { value: null }, tBloomA: { value: null }, tBloomB: { value: null }, tAO: { value: null }, tRays: { value: null }, tDepth: { value: null },
      time: { value: 0 }, bloom: { value: 0.55 }, res: { value: new THREE.Vector2(1, 1) }, hurt: { value: 0 }, grain: { value: 0.028 },
      aoOn: { value: 0 }, aoStrength: { value: 0.85 }, vmMask: { value: 0 }, rays: { value: 0 }, rayColor: { value: new THREE.Color(1, 0.85, 0.6) },
      sunUv: { value: new THREE.Vector2(0.5, 0.5) }, glare: { value: 0 }, sharpen: { value: 0.35 }, aspect: { value: 1 }
    }, `uniform sampler2D tScene, tBloomA, tBloomB, tAO, tRays, tDepth;
        uniform float time, bloom, hurt, grain, aoOn, aoStrength, vmMask, rays, glare, sharpen, aspect;
        uniform vec3 rayColor; uniform vec2 res, sunUv; varying vec2 vUv;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
        vec3 toSRGB(vec3 c){ c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
        void main(){
          vec2 d = vUv - 0.5; float r2 = dot(d, d);
          // subtle lens chromatic aberration toward the edges
          vec2 off = d * r2 * 0.006;
          vec3 c; c.r = texture2D(tScene, vUv + off).r; c.g = texture2D(tScene, vUv).g; c.b = texture2D(tScene, vUv - off).b;
          // contrast-adaptive sharpening (restores texture detail lost to MSAA resolve / lower render scale)
          vec2 px = 1.0 / res;
          vec3 n4 = texture2D(tScene, vUv + vec2(px.x, 0.0)).rgb + texture2D(tScene, vUv - vec2(px.x, 0.0)).rgb
                  + texture2D(tScene, vUv + vec2(0.0, px.y)).rgb + texture2D(tScene, vUv - vec2(0.0, px.y)).rgb;
          vec3 mn = min(c, n4 * 0.25), mx = max(c, n4 * 0.25);
          float amp = clamp(min(min(mn.g, 1.0 - mx.g), 1.0) / max(mx.g, 1e-3), 0.0, 1.0);
          c = max(c + (c - n4 * 0.25) * sharpen * sqrt(amp) * 1.6, 0.0);
          // ambient occlusion (world only: the view-model is masked out by its own depth)
          if (aoOn > 0.5) {
            float isVm = vmMask * step(texture2D(tDepth, vUv).x, 0.99999);
            float ao = texture2D(tAO, vUv).r;
            ao = mix(1.0, ao, aoStrength * (1.0 - isVm));
            c *= ao;
          }
          vec3 b = texture2D(tBloomA, vUv).rgb * 0.6 + texture2D(tBloomB, vUv).rgb * 0.8;
          c += b * bloom;
          // volumetric sun shafts + soft glare around the sun
          if (rays > 0.0) {
            vec3 sh = texture2D(tRays, vUv).rgb;
            c += sh * rayColor * rays * 1.25;
            vec2 sd = (vUv - sunUv) * vec2(aspect, 1.0);
            float vis = clamp(dot(texture2D(tRays, sunUv).rgb, vec3(0.333)) * 4.0, 0.0, 1.0);   // the sun is hidden behind walls
            c += rayColor * glare * vis * (exp(-dot(sd, sd) * 40.0) * 0.25 + exp(-dot(sd, sd) * 4.0) * 0.06);
          }
          // colour grading: cool shadows, warm highlights, gentle S-curve and saturation
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(c, c * vec3(0.91, 0.98, 1.09), (1.0 - smoothstep(0.0, 0.45, l)) * 0.55);
          c = mix(c, c * vec3(1.07, 1.0, 0.89), smoothstep(0.45, 1.0, l) * 0.45);
          c = mix(vec3(l), c, 1.12);
          vec3 s = toSRGB(c);
          s = mix(s, s * s * (3.0 - 2.0 * s), 0.26);
          s = s * 0.985 + 0.012;                           // lifted blacks (film toe)
          // vignette + damage tint
          float v = smoothstep(0.85, 0.2, r2 * 1.6);
          s *= mix(0.6, 1.0, v);
          s = mix(s, s * vec3(1.25, 0.55, 0.5), hurt * (1.0 - v * 0.6));
          // film grain (luma-weighted: stronger in the mids)
          float gl = dot(s, vec3(0.333)); s += (hash(vUv * res + fract(time) * 91.7) - 0.5) * grain * (1.0 - abs(gl - 0.5));
          gl_FragColor = vec4(s, 1.0); }`);
    this.w = 1; this.h = 1; this.frame = 0;
    this._v = new THREE.Vector3(); this._f = new THREE.Vector3();
  }
  setSize(w, h, pr) {
    const W = Math.max(1, Math.floor(w * pr)), H = Math.max(1, Math.floor(h * pr));
    this.w = W; this.h = H;
    this.rtScene.setSize(W, H);
    if (this.rtScene.depthTexture) { this.rtScene.depthTexture.image.width = W; this.rtScene.depthTexture.image.height = H; }
    this.rt[0].setSize(W >> 2, H >> 2); this.rt[1].setSize(W >> 2, H >> 2);
    this.rt[2].setSize(W >> 3, H >> 3); this.rt[3].setSize(W >> 3, H >> 3);
    this.rt[4].setSize(W >> 1, H >> 1); this.rt[5].setSize(W >> 1, H >> 1);
    this.rt[6].setSize(W >> 2, H >> 2); this.rt[7].setSize(W >> 2, H >> 2);
    this.mComp.uniforms.res.value.set(W, H);
    this.mComp.uniforms.aspect.value = this.mRayMask.uniforms.aspect.value = W / H;
  }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  begin() { this.r.setRenderTarget(this.rtScene); this.r.clear(); this.aoDone = false; this.raysDone = false; }
  /* after the world pass, before the view-model: depth-based effects. sunDir: world direction toward the sun */
  afterWorld(camera, sunDir) {
    if (!this.hasDepth) return;
    const depth = this.rtScene.depthTexture;
    if (this.ao) {
      const U = this.mAO.uniforms, P = camera.projectionMatrix.elements;
      U.tDepth.value = depth; U.projInv.value.copy(camera.projectionMatrixInverse);
      U.cNear.value = camera.near; U.cFar.value = camera.far;
      U.projScale.value.set(P[0] * 0.5, P[5] * 0.5);
      U.texel.value.set(2 / this.w, 2 / this.h); U.frame.value = 0;
      this.pass(this.mAO, this.rt[4]);
      const B = this.mAOBlur.uniforms, a = this.rt[4], b = this.rt[5];
      B.tAO.value = a.texture; B.dir.value.set(1 / a.width, 0); this.pass(this.mAOBlur, b);
      B.tAO.value = b.texture; B.dir.value.set(0, 1 / a.height); this.pass(this.mAOBlur, a);
      this.aoDone = true;
    }
    this.rayK = 0;
    if (this.rays && sunDir && this.rayStrength > 0) {
      // sun position on screen; fade out when it is behind or far outside the view
      const v = this._v.copy(camera.position).addScaledVector(sunDir, 500).project(camera);
      const fwd = camera.getWorldDirection(this._f), facing = fwd.dot(sunDir);
      const edge = Math.max(Math.abs(v.x), Math.abs(v.y));
      const k = facing > 0 ? Math.min(1, facing * 3) * (1 - Math.min(1, Math.max(0, edge - 1.1) / 0.9)) : 0;
      if (k > 0.01) {
        const su = this.mComp.uniforms.sunUv.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
        const M = this.mRayMask.uniforms; M.tDepth.value = depth; M.tScene.value = this.rtScene.texture; M.sunUv.value.copy(su);
        this.pass(this.mRayMask, this.rt[6]);
        const R = this.mRayBlur.uniforms; R.sunUv.value.copy(su);
        R.tDiffuse.value = this.rt[6].texture; R.stepK.value = 0.65; this.pass(this.mRayBlur, this.rt[7]);
        R.tDiffuse.value = this.rt[7].texture; R.stepK.value = 0.32; this.pass(this.mRayBlur, this.rt[6]);
        this.rayK = k; this.raysDone = true;
      }
    }
    this.r.setRenderTarget(this.rtScene);
  }
  end(dt, hurt, vmDrawn) {
    const U = this.mBlur.uniforms;
    this.mBright.uniforms.tDiffuse.value = this.rtScene.texture; this.pass(this.mBright, this.rt[0]);
    const blur = (a, b, w, h, k) => {
      U.tDiffuse.value = a.texture; U.dir.value.set(k / w, 0); this.pass(this.mBlur, b);
      U.tDiffuse.value = b.texture; U.dir.value.set(0, k / h); this.pass(this.mBlur, a);
    };
    blur(this.rt[0], this.rt[1], this.rt[0].width, this.rt[0].height, 1.0);
    blur(this.rt[0], this.rt[1], this.rt[0].width, this.rt[0].height, 2.0);
    U.tDiffuse.value = this.rt[0].texture; this.pass(this.mBlur, this.rt[2]);   // downsample
    blur(this.rt[2], this.rt[3], this.rt[2].width, this.rt[2].height, 1.5);
    blur(this.rt[2], this.rt[3], this.rt[2].width, this.rt[2].height, 3.0);
    const C = this.mComp.uniforms;
    C.tScene.value = this.rtScene.texture; C.tBloomA.value = this.rt[0].texture; C.tBloomB.value = this.rt[2].texture;
    C.tDepth.value = this.rtScene.depthTexture || null;
    C.aoOn.value = this.aoDone ? 1 : 0; C.tAO.value = this.rt[4].texture; C.vmMask.value = vmDrawn ? 1 : 0;
    C.rays.value = this.raysDone ? this.rayStrength * this.rayK : 0; C.tRays.value = this.rt[6].texture;
    C.glare.value = this.raysDone ? this.rayK * this.rayStrength : 0;
    C.sharpen.value = this.sharpen;
    C.time.value += dt; C.hurt.value = hurt || 0;
    this.pass(this.mComp, null);
  }
};
