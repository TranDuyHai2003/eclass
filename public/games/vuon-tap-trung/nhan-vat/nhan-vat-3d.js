/* NHÂN VẬT 3D THẬT: từng bộ phận nặn riêng trong Blender (nguon-blender/be3d.py), gắn chung một bộ xương.
   Đơn vị trong khung = 1 lần chiều cao; +z là trước mặt; 'L' là bên trái ảnh (tay phải của nhân vật). */
(function () {
  const T = THREE, V3 = T.Vector3, Q = T.Quaternion, PI = Math.PI, sin = Math.sin, cos = Math.cos, abs = Math.abs;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const back = x => { x = clamp(x, 0, 1); const c = 1.4; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };       // tới nơi hơi quá đà rồi về
  const wob = (t, s) => sin(t * 0.73 + s) * 0.5 + sin(t * 1.31 + s * 2.1) * 0.3 + sin(t * 2.17 + s * 3.7) * 0.2;                      // lắc tự nhiên, không lặp đều
  const cache = {}, bytes = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
  function asset(id) {
    if (cache[id]) return cache[id]; const D = window.VTT_RIG3D && VTT_RIG3D[id]; if (!D) return null;
    const g = new T.BufferGeometry(), f = (s, k) => { const a = new Int16Array(bytes(s)), o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] / 32767 * k; return o; }, B = (n, a, k, nm) => g.setAttribute(n, new T.BufferAttribute(a, k, nm));
    const P = f(D.pos, D.scale); B('position', P, 3); B('normal', new Int8Array(bytes(D.nor)), 3, true); B('uv', new Uint16Array(bytes(D.uv)), 2, true); B('aMat', new Float32Array(new Uint8Array(bytes(D.mat))), 1);
    B('aCol', new Uint8Array(bytes(D.col)), 4, true); B('skinIndex', new Uint8Array(bytes(D.bi)), 4); B('skinWeight', new Uint8Array(bytes(D.bw)), 4, true); g.setIndex(new T.BufferAttribute(new Uint16Array(bytes(D.ix)), 1));
    const mi = new Uint16Array(bytes(D.mi)); for (const k in D.mo) { const s = f(D.mo[k], D.ms), o = new Float32Array(D.n * 3); mi.forEach((v, i) => o.set(s.subarray(i * 3, i * 3 + 3), v * 3)); B('m_' + k, o, 3); }
    g.addGroup(0, D.split, 0); g.addGroup(D.split, g.index.count - D.split, 1); const tex = new T.Texture(), im = new Image(); tex.flipY = false; tex.anisotropy = 4; tex.generateMipmaps = true; im.onload = () => { tex.needsUpdate = true; D.xong = true; }; im.src = D.tex; tex.image = im; return (cache[id] = { D, g, tex });
  }
  const VS = `
    #include <common>
    #include <skinning_pars_vertex>
    attribute float aMat; attribute vec4 aCol; varying vec4 vC; attribute vec3 m_blink, m_joy, m_open, m_smile, m_sad; uniform float uBlink, uHappy, uMouth, uSad, uGround, uSize; uniform vec2 uGaze; uniform mat4 uKM;
    varying vec3 vN, vW, vR, vK; varying vec2 vUv2; varying float vM, vH;
    void main(){
      vM = aMat; vC = aCol; vUv2 = uv; vR = position; vec3 hc = vec3(0.0, 0.795, -0.012), objectNormal = normal; bool head = position.y > 0.655;
      if (aMat < 0.5 && head) objectNormal = normalize(mix(normal, normalize((position - vec3(0.0, 0.76, -0.03)) * vec3(1.0, 0.70, 1.1)), 0.45)); if (abs(aMat - 2.0) < 0.5) objectNormal = normalize(mix(normal, normalize((position - vec3(0.0, 0.79, -0.02)) * vec3(1.0, 0.9, 1.0)), 0.30));
      vec3 transformed = position + m_blink * uBlink * (1.0 - uHappy) + m_joy * uBlink * uHappy + m_open * uMouth * 0.85 + m_smile * max(uHappy, 0.45 * (1.0 - uSad)) * (1.0 - uMouth * 0.4) + m_sad * uSad;
      if (aMat > 8.5 && aMat < 10.5) { vec2 gz = uGaze * vec2(0.0062, 0.0042) * (1.0 - uBlink); transformed.xy += gz; transformed.z += -dot(normal.xy, gz) / max(normal.z, 0.3) + 0.0010; if (aMat > 9.5) transformed.z -= 0.05 * step(0.35, uBlink); }
      #ifdef NET
        transformed += normal * (aMat > 7.5 ? -0.004 : head ? 0.0013 : 0.0016);
      #endif
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <skinning_vertex>
      vec4 w = modelMatrix * vec4(transformed, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * objectNormal; vH = (w.y - uGround) / uSize; vK = (uKM * vec4(w.xyz + normalize(vN) * 0.010 * uSize, 1.0)).xyz * 0.5 + 0.5; gl_Position = projectionMatrix * viewMatrix * w;
      #ifdef NET
        gl_Position.z += (abs(aMat - 2.0) < 0.5 ? 0.0011 : 0.00025) * gl_Position.w;
      #endif
      #ifdef PHU
        gl_Position.z -= (0.0012 + 0.00006 * (aMat - 8.0)) * gl_Position.w;
      #endif
    }`;
  const PCF = `
    #include <packing>
    float lit_(sampler2D m, vec3 p, float r, float b){ if (any(lessThan(p.xy, vec2(0.0))) || any(greaterThan(p.xy, vec2(1.0)))) return 1.0; float s = 0.0; for (int i = 0; i < 12; i++) { float f = float(i), a = f * 2.399963, d = sqrt((f + 0.5) / 12.0) * r; s += step(p.z - b, unpackRGBAToDepth(texture2DLodEXT(m, p.xy + vec2(cos(a), sin(a)) * d, 0.0))); } return s / 12.0; }`;
  const FS = `
    uniform sampler2D uTex, uKD; uniform float uDim, uRim, uDusk, uOut, uTg, uSize, uLom; uniform vec3 uSun, uKey, uShade, uWarm, uRimC, uNight, uTroi, uDat;
    varying vec3 vN, vW, vR, vK; varying vec2 vUv2; varying float vM, vH; varying vec4 vC; ` + PCF + `
    bool is(float m){ return abs(vM - m) < 0.5; }
    float n1(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(12.9, 78.2)), dot(i + vec2(1, 0), vec2(12.9, 78.2)), dot(i + vec2(0, 1), vec2(12.9, 78.2)), dot(i + vec2(1, 1), vec2(12.9, 78.2)))) * 43758.5); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
    float mui(vec2 c, out float mo){ vec2 w = fwidth(c); mo = 1.0 - smoothstep(0.16, 0.50, max(min(w.x, 9.0), min(w.y, 9.0))); float s = fract(c.x) - 0.5, v = fract(c.y + abs(s) * 1.05); float a = 1.0 - abs(s) * 1.9, b = 1.0 - pow(abs(v - 0.5) * 2.0, 2.2); return clamp(sqrt(max(a, 0.0)) * (0.35 + 0.65 * b), 0.0, 1.0); }
    float gan(float c, out float mo){ mo = 1.0 - smoothstep(0.18, 0.50, min(fwidth(c), 9.0)); return 0.5 + 0.5 * cos(c * 6.2832); }
    vec3 noi(vec3 N, float h, float k){ vec3 dx = dFdx(vW), dy = dFdy(vW), r1 = cross(dy, N), r2 = cross(N, dx); float d = dot(dx, r1); vec3 g = sign(d) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(d) * N - k * g); }
    void main(){
      vec4 tx = texture2D(uTex, vUv2); float al = 1.0;
      #ifdef PHU
        al = tx.a; if (al < 0.02) discard;
      #endif
      vec3 b = pow(max(tx.rgb * vC.rgb, 0.0001), vec3(2.2)), N = normalize(vN), V = normalize(cameraPosition - vW), L = normalize(uSun), K = normalize(uKey), col; float ao = clamp(vC.a, 0.0, 1.0); bool skin = vM < 1.5, eye = vM > 7.5, toc = is(2.0), len_ = is(3.0) || is(6.0) || is(4.0);
      if (!gl_FrontFacing && !eye) N = -N;
      if (len_) { float h = 0.5, mo = 0.0; vec3 p = vR; float g = atan(p.x, p.z);                          // vân len đan: áo, khăn, cổ tất
        if (is(3.0)) { if (abs(p.x) > 0.122 && p.y > 0.49) { float a = atan(p.z, p.y - 0.549) * 5.73; if (abs(p.x) > 0.291) h = gan(a * 0.72, mo); else h = mui(vec2(a, abs(p.x) / 0.0068), mo); } else { float a = g * 14.32; if (p.y < 0.353) h = gan(a * 0.62, mo); else h = mui(vec2(a, p.y / 0.0068), mo); } }
        else if (is(6.0)) { if (p.y < 0.578 && p.z > 0.05) h = p.y < 0.499 ? gan(p.x / 0.0055, mo) : mui(vec2(p.x / 0.0085, p.y / 0.0068), mo); else h = mui(vec2(p.y / 0.0085, g * 13.0), mo); }
        else h = gan(g * 11.0, mo);
        N = normalize(mix(N, noi(N, h * uSize, 0.0022), mo * 0.8)); b *= mix(0.94, 0.74 + 0.36 * h, mo); }
      if (toc) { float g = atan(vR.x, vR.z + 0.018), s = n1(vec2(g * 34.0, vR.y * 2.0)) * 0.6 + n1(vec2(g * 90.0, vR.y * 3.0)) * 0.4; b *= 0.88 + 0.24 * s; N = normalize(N + noi(N, (n1(vec2(g * 13.0, vR.y * 1.5)) + s * 0.25) * uSize, 0.011 * (1.0 - smoothstep(0.88, 0.96, vR.y))) * 0.9); }
      float sw = lit_(uKD, vK, 0.0120, 0.0034), nk = dot(N, K), k = smoothstep(-0.28, 0.78, nk) * mix(0.16, 1.0, sw); if (eye) k = mix(0.55, 0.92, sw);
      vec2 dp = vec2(vW.x - vW.z * 0.4, vW.y * 0.9 - vW.z * 0.5) / uSize * 5.2 + vec2(sin(uTg * 0.5), cos(uTg * 0.37)) * 0.16; float da = smoothstep(0.34, 0.60, n1(dp) * 0.7 + n1(dp * 2.1 + 7.0) * 0.3); if (!eye) k *= mix(1.0 - uLom * (skin ? 0.55 : 0.9), 1.0, da);
      float a2 = pow(ao, toc ? 1.25 : 0.95); vec3 aoc = skin ? mix(vec3(0.62, 0.30, 0.24), vec3(1.0), a2) : mix(vec3(0.20, 0.17, 0.22), vec3(1.0), a2); if (eye) aoc = vec3(1.0);
      vec3 sh = skin ? uShade * vec3(1.42, 1.06, 0.98) : uShade * 1.05; if (eye) sh *= 1.35;
      col = b * mix(sh, uWarm * (skin ? 1.04 : 1.12), k);
      if (skin) col += b * vec3(0.17, 0.045, 0.02) * (1.0 - abs(k * 2.0 - 1.0));
      col += b * mix(uDat, uTroi, N.y * 0.5 + 0.5) * (1.0 - k * 0.5); col *= aoc;
      vec3 H = normalize(K + V); float nh = max(dot(N, H), 0.0), fr = 1.0 - clamp(dot(N, V), 0.0, 1.0);
      if (toc) { col += vec3(1.0, 0.74, 0.56) * (pow(nh, 9.0) * 0.12 + pow(nh, 46.0) * 0.13) * sw * ao + b * vec3(1.0, 0.9, 0.8) * pow(fr, 3.0) * 0.35 * ao; }
      if (is(7.0)) col += vec3(1.0, 0.94, 0.84) * (pow(nh, 38.0) * 0.30 * sw + pow(fr, 4.0) * 0.10) * ao;
      if (len_) col += b * pow(fr, 2.2) * 0.45 * ao;
      if (skin) col += vec3(1.0, 0.86, 0.78) * pow(nh, 22.0) * 0.045 * sw;
      float rim = smoothstep(0.45, 0.95, fr) * smoothstep(-0.05, 0.60, dot(N, L)); if (!eye) col += uRimC * (b * 1.4 + 0.07) * rim * uRim * (skin ? 0.45 : 0.75) * (0.4 + 0.6 * ao);
      if (is(10.0)) col = vec3(1.05);
      col *= mix(0.66, 1.0, smoothstep(-0.02, 0.14, vH)); col *= mix(vec3(1.0), uNight, uDusk) * uDim; gl_FragColor = vec4(uOut > 0.5 ? pow(max(col, 0.0), vec3(1.0 / 2.2)) : col, al);
    }`;
  const FD = `#include <packing>
    varying float vM; void main(){ if (vM > 7.5) discard; gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }`;
  const FG = `uniform sampler2D uSD; uniform float uA, uSize; uniform vec3 uC; varying vec3 vS; varying vec2 vP; ` + PCF + `
    void main(){ float d = length(vP) / uSize, s = 1.0 - lit_(uSD, vS * 0.5 + 0.5, mix(0.006, 0.022, clamp(d * 0.9, 0.0, 1.0)), 0.001); float a = s * uA * (1.0 - smoothstep(0.7, 1.5, d) * 0.6) * (1.0 - smoothstep(0.95, 1.62, d)); if (a < 0.004) discard; gl_FragColor = vec4(uC, a); }`;
  const KEYS = { hip: 3, hipR: 3, spR: 3, hdR: 3, aL: 3, aR: 3, pL: 3, pR: 3, wL: 3, wR: 3, fL: 3, fR: 3, fp: 2, fy: 2, face: 2, gz: 2, mo: 1, gr: 2, chR: 3, loc: 2, tb: 2, sf: 1, sq: 1 };
  const blank = () => { const o = {}; for (const k in KEYS) o[k] = new Array(KEYS[k]).fill(0); o.sf[0] = 1; return o; };
  const mix = (o, a, b, f) => { for (const k in KEYS) for (let i = 0; i < KEYS[k]; i++) o[k][i] = lerp(a[k][i], b[k][i], f); return o; };

  function create(id, height, U) {
    const A = asset(id); if (!A) return null; const D = A.D, B = {}, R = {}, root = new T.Group(), rig = new T.Group(), bones = [];
    D.bones.forEach(([n, p, x, y, z]) => { const b = new T.Bone(); b.name = n; R[n] = new V3(x, y, z); const q = p < 0 ? null : D.bones[p]; b.position.set(x - (q ? q[2] : 0), y - (q ? q[3] : 0), z - (q ? q[4] : 0)); b.userData.rest = b.position.clone(); if (q) bones[p].add(b); bones.push(b); B[n] = b; });
    const inv = D.bones.map(b => new T.Matrix4().makeTranslation(-b[2], -b[3], -b[4])), u = Object.assign({ uBlink: { value: 0 }, uHappy: { value: 0 }, uMouth: { value: 0 }, uSad: { value: 0 }, uTex: { value: A.tex }, uKD: { value: null }, uSD: { value: null }, uKM: { value: new T.Matrix4() }, uSM: { value: new T.Matrix4() }, uKey: { value: new V3(0.46, 0.66, 0.60).normalize() }, uA: { value: 0.66 }, uC: { value: new T.Color(0.012, 0.022, 0.040) }, uGaze: { value: new T.Vector2() }, uDim: { value: 1 }, uRim: { value: 1 }, uGround: { value: 0 }, uTg: { value: 0 }, uSize: { value: height }, uLom: { value: 0.55 }, uTroi: { value: new V3(0.13, 0.16, 0.20) }, uDat: { value: new V3(0.06, 0.06, 0.04) },
      uSun: { value: new V3(0.668, 0.682, -0.297) }, uShade: { value: new V3(0.72, 0.60, 0.62) }, uWarm: { value: new V3(1.08, 0.92, 0.80) }, uRimC: { value: new V3(1.0, 0.62, 0.32) }, uNight: { value: new V3(0.70, 0.68, 0.95) }, uDusk: { value: 0 }, uOut: { value: 0 } }, U || {});
    const MB = { blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneMinusSrcAlphaFactor }, mk = (fs, o) => new T.ShaderMaterial(Object.assign({ uniforms: u, vertexShader: VS, fragmentShader: fs, skinning: true, extensions: { derivatives: true, shaderTextureLOD: true } }, o));
    const mat = mk(FS, { side: T.DoubleSide }), phu = mk(FS, Object.assign({ defines: { PHU: 1 }, depthWrite: false }, MB)), net = mk(FS, { defines: { NET: 1 }, side: T.BackSide }), sau = mk(FD, { side: T.DoubleSide }), an = new T.MeshBasicMaterial({ visible: false });
    const mesh = new T.SkinnedMesh(A.g, [mat, phu]); mesh.add(bones[0]); const skel = new T.Skeleton(bones, inv); mesh.bind(skel, new T.Matrix4()); mesh.frustumCulled = false; rig.add(mesh); rig.scale.setScalar(height); root.add(rig);
    const bong = new T.SkinnedMesh(A.g, [sau, an]); for (const m of [bong]) { m.bind(skel, new T.Matrix4()); m.frustumCulled = false; rig.add(m); } bong.layers.set(7);
    const san = new T.Mesh(new T.PlaneGeometry(4.4, 4.4).rotateX(-PI / 2), new T.ShaderMaterial(Object.assign({ uniforms: u, depthWrite: false, vertexShader: 'uniform mat4 uSM; varying vec3 vS; varying vec2 vP; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = position.xz; vS = (uSM * w).xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: FG, extensions: { shaderTextureLOD: true } }, MB))); san.position.y = 0.012; san.renderOrder = -24; san.frustumCulled = false; root.add(san);
    const rtO = { minFilter: T.NearestFilter, magFilter: T.NearestFilter }, rt = [new T.WebGLRenderTarget(768, 768, rtO), new T.WebGLRenderTarget(512, 512, rtO)], lc = [0, 1].map(() => { const c = new T.OrthographicCamera(-0.80 * height, 0.80 * height, 0.80 * height, -0.80 * height, 0.1, 6); c.layers.set(7); return c; }), pc = new T.Color(); u.uKD.value = rt[0].texture; u.uSD.value = rt[1].texture;
    const DAT = (u.uDatHuong = { value: new V3(0.50, 0.60, -0.62).normalize() }).value;
    function doBong(r) {                                             // chụp hình người từ phía nguồn sáng: để tóc đổ bóng lên mặt và người đổ bóng xuống sân
      const o = r.getRenderTarget(), ca = r.getClearAlpha(), ac = r.autoClear, xr = r.shadowMap.autoUpdate; r.getClearColor(pc); r.setClearColor(0xffffff, 1); r.autoClear = true; const cx = root.position;
      [u.uKey.value, DAT].forEach((d, i) => { const c = lc[i]; c.position.set(cx.x + d.x * 3, cx.y + 0.5 * height + d.y * 3, cx.z + d.z * 3); c.lookAt(cx.x, cx.y + 0.5 * height, cx.z); c.updateMatrixWorld(true); (i ? u.uSM : u.uKM).value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); r.setRenderTarget(rt[i]); r.clear(); r.render(rig, c); });
      r.setRenderTarget(o); r.setClearColor(pc, ca); r.autoClear = ac;
    }
    const len = (a, b) => R[a].distanceTo(R[b]), M = { arm: len('armL', 'foreL'), fore: len('foreL', 'handL'), leg: len('legL', 'shinL'), shin: len('shinL', 'footL') }, AL = M.arm + M.fore, ank = R.footL.y, SH = R.armL, SHX = abs(SH.x), FX = abs(R.footL.x), HIP = R.hips.y, LK = (M.leg + M.shin) / 0.314, NG = p => p.ngoi ? 1 : LK;
    // điểm tay tính từ vai (dx hướng ra ngoài); tay theo góc khớp: vai đưa trước a, khuỷu gập e
    const at = (s, dx, dy, dz) => [(s ? 1 : -1) * (SHX + dx), SH.y + dy, dz], arm = (s, a, e, out) => at(s, out, -(M.arm * cos(a) + M.fore * cos(a + e)) * 0.985, M.arm * sin(a) + M.fore * sin(a + e));
    // bàn chân lăn quanh gót (mũi nhấc) hoặc quanh ức chân (gót nhấc): z0 là chỗ đặt chân, th > 0 là nhấc gót
    const BALL = R.toeL.z, roll = (x, z0, th, y) => { const pz = th > 0 ? BALL : -0.030, a = -pz, c = cos(th), s = sin(th); return [x, (y || 0) + ank * c - a * s, z0 + pz + ank * s + a * c]; };
    function stand(t) {                                              // dồn trọng tâm từ hông lên vai rồi tới đầu, chân không trụ thì chùng gối
      const p = blank(), T0 = 0.50, w = Math.tanh(2.2 * sin(t * T0)), w1 = Math.tanh(2.2 * sin((t - 0.18) * T0)), w2 = Math.tanh(2.2 * sin((t - 0.38) * T0)), b = sin(t * 1.65), b1 = sin(t * 1.65 - 0.6), lk = Math.tanh(3 * sin(t * 0.37 + 1));
      p.hip = [w * 0.020, -0.007 - abs(w) * 0.004 + b * 0.0014, 0]; p.hipR = [0.01, w * 0.08, w * 0.060]; p.spR = [0.004 + b * 0.012, -w1 * 0.07, -w1 * 0.085]; p.chR = [b1 * 0.014, -w1 * 0.03, -w1 * 0.025];
      p.hdR = [0.01 - b1 * 0.014 + wob(t, 2) * 0.03, lk * 0.22 + wob(t, 0) * 0.06, w2 * 0.075 + wob(t, 5) * 0.03]; p.gz = [lk * 0.55, wob(t * 1.4, 4) * 0.25];
      p.loc = [1, 1]; p.aL = arm(0, 0.03 + b1 * 0.018 + w2 * 0.05, 0.30 + w2 * 0.05, 0.026 + b1 * 0.004); p.aR = arm(1, 0.03 + b1 * 0.018 - w2 * 0.05, 0.30 - w2 * 0.05, 0.026 + b1 * 0.004); p.pL = [-0.45, -0.1, -1]; p.pR = [0.45, -0.1, -1];
      const fl = ss(0.1, 0.9, w), fr = ss(0.1, 0.9, -w); p.fp = [fl * 0.20, fr * 0.20]; p.tb = [1, 1]; p.fL = roll(-FX * 1.02, 0.006 + fl * 0.010, p.fp[0]); p.fR = roll(FX * 1.02, fr * 0.010, p.fp[1]); p.fy = [-0.22, 0.22]; p.gr = [0.30, 0.30]; return p;
    }
    const ACT = {
      stand,
      walk(t, c) {                                                   // hông đi cùng chân, ngực và tay xoay ngược lại, đầu giữ hướng; khuỷu, cổ tay trễ nhịp
        const p = stand(t * 0.4), k = c.k === undefined ? 1 : c.k, S = c.step || 0.125, P = c.ph, wr = th => ((th % (2 * PI)) + 2 * PI) % (2 * PI);
        const fo = (x, th0) => { const th = wr(th0); let z, r, y = 0, tb = 1;
          if (th < PI) { const s = th / PI; z = S * (1 - 2 * s); r = -0.42 * ss(0.17, 0, s) + 0.78 * Math.pow(clamp((s - 0.52) / 0.48, 0, 1), 1.5); }
          else { const q = (th - PI) / PI, e = q * q * (3 - 2 * q) * 0.6 + q * 0.4; z = -S + 2 * S * e; y = 0.050 * Math.pow(Math.max(0, sin(PI * Math.pow(q, 0.72))), 1.1); r = q < 0.22 ? lerp(0.78, 0.98, ss(0, 0.22, q)) : lerp(0.98, -0.42, ss(0.22, 0.92, q)); tb = ss(0.45, 0, q); }
          return [roll(x, z * k, r * k, y * k), r * k, tb]; };
        const a = fo(-FX * 0.52, P), b = fo(FX * 0.52, P + PI), C = cos(P), C1 = cos(P - 0.35), C2 = cos(P - 0.75), Sn = sin(P - 0.15), bob = -cos(P * 2 - 0.42), bob1 = -cos(P * 2 - 1.5), bob2 = -cos(P * 2 - 2.2);
        p.fL = a[0]; p.fR = b[0]; p.fp = [a[1], b[1]]; p.tb = [a[2], b[2]]; p.fy = [-0.06, 0.06]; const m = (u, v) => lerp(u, v, k);
        p.hip = [-Sn * 0.020 * k, m(-0.007, -0.0135 + bob * 0.0150), 0.006 * k]; p.hipR = [0.05 * k, C * 0.20 * k, -Sn * 0.085 * k]; p.spR = [(0.045 + bob1 * 0.030) * k, -C1 * 0.30 * k, Sn * 0.10 * k]; p.chR = [bob1 * 0.018 * k, -C1 * 0.16 * k, sin(P - 0.5) * 0.045 * k];
        p.hdR = [(-0.05 - bob2 * 0.050) * k, C2 * 0.20 * k + (c.look || 0), -sin(P - 0.8) * 0.055 * k]; p.gz = [clamp(-(c.look || 0) * 0.5, -0.5, 0.5), 0];
        const ar = (s, x) => { const u = cos(P - 0.30) * x, e = cos(P - 0.95) * x; return arm(s, m(0.03, -0.04 + u * 0.56), m(0.30, 0.46 + e * 0.32), m(0.026, 0.030 - Math.max(0, u) * 0.040)); }; p.aL = ar(0, -1); p.aR = ar(1, 1); p.pL = [-0.40, -0.15, -1]; p.pR = [0.40, -0.15, -1]; p.gr = [0.45, 0.45]; p.face = [0, 0.3]; p.sq = [bob1 * 0.010 * k]; p.sf = [2.4]; return p;
      },
      rock(t) {                                                      // nhón chân ngắm biển, hai tay để sau lưng, đung đưa
        const p = stand(t * 0.5), u = ss(0, 0.5, t), v = Math.max(0, sin(t * 2.6 - 0.8)), e = v * v * (3 - 2 * v) * u, d = Math.max(0, -sin(t * 2.6 - 0.8)) * u, y = sin(t * 1.3 - 0.4) * u; p.hip = [y * 0.010, -0.010 - d * 0.020 + e * 0.030, 0.010 * e]; p.hipR = [0.02, y * 0.10, y * 0.03]; p.spR = [-0.05 * e + d * 0.08, y * 0.10, -y * 0.05]; p.fp = [e * 0.55, e * 0.55]; p.fL = roll(-FX * 0.9, 0, e * 0.55); p.fR = roll(FX * 0.9, 0, e * 0.55); p.fy = [-0.10, 0.10];
        p.aL = [lerp(p.aL[0], -0.030, u), lerp(p.aL[1], SH.y - AL * 0.80, u), lerp(p.aL[2], -0.115, u)]; p.aR = [lerp(p.aR[0], 0.030, u), lerp(p.aR[1], SH.y - AL * 0.78, u), lerp(p.aR[2], -0.120, u)]; p.pL = [-1, 0, -0.45]; p.pR = [1, 0, -0.45]; p.hdR = [-0.16 * e + 0.02, y * 0.26, y * 0.10]; p.gz = [y * 0.4, 0.35 * e]; p.face = [0, 0.7]; return p;
      },
      wave(t) {                                                      // nhún lấy đà, cả người nghiêng theo tay, cẳng tay vẫy, bàn tay trễ sau
        const p = stand(t * 0.5), an = sin(clamp(t / 0.32, 0, 1) * PI), u = back((t - 0.16) / 0.55), h = sin(t * 8.4 - 0.4) * ss(0.45, 0.8, t), l = arm(0, 0.03, 0.30, 0.026), hand = [-(SHX + 0.110 + h * 0.055), SH.y + 0.150 - abs(h) * 0.014, 0.070];
        p.aL = [0, 1, 2].map(i => lerp(l[i], hand[i], u)); p.aL[0] -= sin(clamp((t - 0.16) / 0.5, 0, 1) * PI) * 0.06; p.pL = [-0.8, -1, -0.10]; p.gr[0] = lerp(0.30, -0.12, u); p.aR = arm(1, -0.10 * u + sin(t * 4.2 - 0.8) * 0.05 * u, 0.40, 0.034);
        const s = sin(t * 4.2); p.hip = [0.024 * u, -0.008 - an * 0.026 + abs(s) * 0.006 * u, 0]; p.hipR = [0, 0.06 * u, 0.090 * u + s * 0.018 * u]; p.spR = [an * 0.10 - 0.02 * u, 0.08 * u, -0.150 * u + sin(t * 4.2 - 0.5) * 0.035 * u]; p.chR = [0, 0, -0.03 * u + sin(t * 4.2 - 0.8) * 0.02 * u];
        p.hdR = [an * 0.08 - 0.04 * u, 0.05, -0.07 * u + sin(t * 4.2 - 1.2) * 0.055 * u]; p.fp = [0, 0.32 * u]; p.fL = roll(-FX, 0, 0); p.fR = roll(FX * 1.1, 0.012 * u, 0.32 * u); p.gz = [0, 0.05]; const c = t % 2.6; p.face = [ss(0.7, 0.85, c) * ss(2.0, 1.85, c), 1]; p.mo = [0.85 * u]; return p;
      },
      plant(t) {                                                     // cúi nhìn, khuỵu gối ngồi xuống, đặt hạt, vun cát, vỗ nhẹ, nghiêng đầu ngắm
        const p = stand(t * 0.4), an = sin(clamp(t / 0.30, 0, 1) * PI), d = back(clamp((t - 0.12) / 0.80, 0, 1)), put = ss(0.75, 1.35, t), rel = ss(1.45, 1.62, t), pat = ss(1.80, 2.0, t), f1 = Math.pow(Math.max(0, sin((t - 1.85) * 8.4)), 1.4) * pat, f2 = Math.pow(Math.max(0, sin((t - 1.85) * 8.4 + PI)), 1.4) * pat, sc = sin(clamp((t - 1.42) / 0.48, 0, 1) * PI);
        p.hip = [0, -0.215 * d - 0.010 * put + an * 0.010 + (f1 + f2) * 0.003, -0.055 * d]; p.hipR = [0.24 * d, 0.10 * d, 0]; p.spR = [0.34 * d + 0.16 * put - sc * 0.04, (f1 - f2) * 0.07, (f2 - f1) * 0.03]; p.chR = [0.10 * d, 0, 0]; p.hdR = [-0.20 * d + an * 0.12 - 0.05 * put, 0.06 * wob(t, 1) - 0.10 * pat, 0.05 + pat * 0.12]; p.gz = [0, -0.55 * d];
        p.fp = [0.05 * d, 0.62 * d]; p.tb = [1, 1]; p.fL = roll(-FX * 1.25, 0.045 * d, 0.05 * d); p.fR = roll(FX * 1.25, -0.055 * d, 0.62 * d); p.fy = [-0.36 * d, 0.36 * d]; const y = lerp(0.30, 0.075, put), al = arm(0, 0.03, 0.30, 0.026), g = ss(0.05, 0.6, t);
        const h1 = [-0.036 - sc * 0.060 - 0.014 * pat, y + 0.046 * f1, 0.235 + 0.015 * put], h2 = [0.036 + sc * 0.060 + 0.014 * pat, y + 0.046 * f2, 0.235 + 0.015 * put]; p.loc = [1 - g, 1 - g]; p.aL = h1.map((v, i) => lerp(al[i], v, g)); p.aR = h2.map((v, i) => lerp(i ? al[i] : -al[i], v, g)); p.pL = [-1, -0.1, -0.35]; p.pR = [1, -0.1, -0.35]; p.gr = [0.8 * (1 - rel), 0.8 * (1 - rel)]; p.wL = [0, 0, 0.25 * pat]; p.wR = [0, 0, -0.25 * pat]; p.face = [0, 0.6]; p.sf = [1.5]; return p;
      },
      water(t, c) {
        const p = stand(t * 0.5), w = sin(t * 1.5), w1 = sin(t * 1.5 - 0.5), h = c.can || [0, 0.40, 0.24]; p.hip = [0.006 + w * 0.012, -0.020 - abs(w) * 0.004, -0.024]; p.hipR = [0.10, w * 0.05, w * 0.03]; p.spR = [0.13, w * 0.09, -w1 * 0.04]; p.chR = [0.05, w * 0.03, 0]; p.hdR = [0.14, 0.05 + w1 * 0.12, 0.09 + w1 * 0.04]; p.gz = [0.1, -0.5];
        p.fp = [0, 0.22]; p.fL = roll(-FX, 0.040, 0); p.fR = roll(FX * 1.15, -0.050, 0.22); p.loc = [0, 0]; p.aL = [h[0] - 0.040, h[1] + 0.006, h[2] - 0.045]; p.aR = [h[0] + 0.050, h[1] - 0.030, h[2] - 0.060]; p.pL = [-1, -0.7, -0.2]; p.pR = [1, -0.7, -0.2]; p.gr = [1, 1]; p.face = [0, 0.6]; p.sf = [1.6]; return p;
      },
      hop(t) {                                                       // nhún sâu, bật, tay vung lên trễ, tiếp đất chùng gối
        const p = stand(t * 0.4), f = (t * 1.15) % 1, sq = f < 0.30 ? Math.pow(sin(f / 0.30 * PI), 1.2) : f > 0.74 ? sin(clamp((f - 0.74) / 0.26, 0, 1) * PI) * 0.75 : 0, x = clamp((f - 0.27) / 0.48, 0, 1), up = 4 * x * (1 - x), fl = f > 0.27 && f < 0.75 ? 1 : 0, tuck = up * 0.035; p.hip = [0, up * 0.125 - sq * 0.075 - 0.006, -sq * 0.020]; p.hipR = [sq * 0.16, 0, 0]; p.spR = [sq * 0.26 - up * 0.10, 0, 0]; p.chR = [sq * 0.08 - up * 0.05, 0, 0]; p.hdR = [-sq * 0.16 - up * 0.10, 0, sin(t * 3.6) * 0.07];
        const th = fl ? lerp(0.85, 0.10, x) : f < 0.27 ? 0.55 * ss(0.20, 0.27, f) : 0; p.fp = [th, th]; p.tb = [fl ? 0.3 : 1, fl ? 0.3 : 1]; p.fL = roll(-FX, 0, th, up * 0.125 + tuck); p.fR = roll(FX, 0.0, th, up * 0.125 + tuck * 0.6); const g = clamp(up * 1.15 + (f > 0.27 && f < 0.6 ? 0.1 : 0), 0, 1);
        p.aL = arm(0, lerp(-0.30 * sq, 1.9, g), lerp(0.35, 0.55, g), 0.030 + g * 0.075); p.aR = arm(1, lerp(-0.30 * sq, 1.9, g), lerp(0.35, 0.55, g), 0.030 + g * 0.075); p.pL = [-1, -0.4, -0.5]; p.pR = [1, -0.4, -0.5]; p.sq = [up > 0.02 && up < 0.8 ? 0.022 : -sq * 0.030]; p.sf = [2.6]; p.face = [1, 1]; p.mo = [0.9]; return p;
      },
      sad(t) { const p = stand(t * 0.6); p.hip[1] -= 0.012; p.spR[0] = 0.16; p.chR[0] = 0.14; p.hdR = [0.26 + wob(t, 1) * 0.02, wob(t * 0.6, 0) * 0.12, 0.05]; p.gz = [0, -0.7]; p.face = [0.22, 0]; return p; },
      ground(t) { const p = blank(), b = sin(t * 1.8), k = sin(t * 2.3) * 0.16; p.hip = [0, 0.105 - HIP + 0.012, -0.02]; p.hipR = [-0.10, 0, 0]; p.spR = [0.02 + b * 0.012, 0, wob(t, 1) * 0.03]; p.hdR = [-0.03, wob(t * 0.6, 0) * 0.24, 0]; p.fL = [-FX * 1.35, ank * 0.9, 0.235]; p.fR = [FX * 1.35, ank * 0.9, 0.235]; p.fp = [-0.95 + k, -0.95 - k]; p.fy = [-0.25, 0.25]; p.aL = [-(SHX + 0.075), 0.055, -0.055]; p.aR = [SHX + 0.075, 0.055, -0.055]; p.pL = [-1, 0, -0.6]; p.pR = [1, 0, -0.6]; return p; },
      clap(t) { const p = ACT.ground(t), h = abs(sin(t * 7)); p.aL = [-0.02 - h * 0.075, SH.y - 0.17, 0.19]; p.aR = [0.02 + h * 0.075, SH.y - 0.17, 0.19]; p.face = [1, 1]; p.mo = [0.8]; return p; },
      /* --- ngồi bàn --- */
      sit(t, c) {
        const p = blank(), b = sin(t * 1.7), b1 = sin(t * 1.7 - 0.6), y = c.seat + 0.050, a = wob(t * 1.6, 0), a2 = wob(t * 1.6, 3); p.hip = [0, y - HIP + b * 0.0012, 0]; p.spR = [0.05 + b * 0.016, wob(t * 0.5, 2) * 0.05, wob(t * 0.4, 1) * 0.045]; p.chR = [b1 * 0.014, 0, wob(t * 0.4 - 0.2, 1) * 0.03]; p.hipR = [0, 0, -wob(t * 0.4 + 0.2, 1) * 0.035]; p.hdR = [-b1 * 0.012, wob(t * 0.6, 4) * 0.08, wob(t * 0.5, 6) * 0.06];
        const fy = Math.max(ank, y - M.leg * 0.25 - M.shin * 0.95); p.fL = [-FX * 0.95, fy + abs(a) * 0.008, M.leg * 0.92 + a * 0.050]; p.fR = [FX * 0.95, fy + abs(a2) * 0.008, M.leg * 0.92 + a2 * 0.050]; p.fp = [0.06 - a * 0.30, 0.06 - a2 * 0.30]; p.fy = [-0.1, 0.1];
        p.aL = [c.paper[0] - 0.125, c.desk + 0.026, c.paper[2] - 0.035]; p.aR = [c.paper[0] + 0.125, c.desk + 0.026, c.paper[2] - 0.035]; p.pL = [-1, -0.55, -0.35]; p.pR = [1, -0.55, -0.35]; p.gr = [0.3, 0.3]; return p;
      },
      write(t, c) {                                                  // viết từng cụm chữ, nhấc bút, nghĩ một nhịp, xuống dòng
        const p = ACT.sit(t, c), L = 4.6, f = (t % L) / L, ln = Math.floor(t / L) % 4, words = [0, 0.17, 0.21, 0.42, 0.46, 0.66], tw = [0, 0.30, 0.30, 0.62, 0.62, 1.0]; let go = 1; for (let i = 0; i < 5; i++) if (f >= words[i] && f < words[i + 1]) go = lerp(tw[i], tw[i + 1], (f - words[i]) / (words[i + 1] - words[i])); if (f >= 0.80) go = 1 - ss(0.80, 0.97, f);
        const up = f < 0.66 ? ((f > 0.17 && f < 0.21) || (f > 0.42 && f < 0.46) ? 0.35 : 0) : ss(0.66, 0.70, f) * ss(1, 0.965, f), pen = 1 - Math.min(1, up * 2.5), jx = (sin(t * 17.3) * 0.0030 + sin(t * 10.1) * 0.0026) * pen, jz = (cos(t * 14.9) * 0.0042 + sin(t * 23.0) * 0.0018) * pen;
        const tip = [c.paper[0] - 0.050 + go * 0.105 + jx, c.desk + 0.002 + up * 0.016, c.paper[2] + 0.004 + ln * 0.011 - 0.014 + jz]; p.tip = tip; p.aL = [tip[0] - 0.036, c.desk + 0.040 + up * 0.012, tip[2] - 0.058]; p.pL = [-1, -0.45, -0.35]; p.wL = [0.0, 0.10, 0.10]; p.gr = [1, 0.15];
        p.aR = [c.paper[0] + 0.105, c.desk + 0.026, c.paper[2] - 0.030 + wob(t * 0.5, 2) * 0.004]; const th = ss(0.68, 0.76, f) * ss(0.98, 0.88, f) * (ln % 2);
        p.spR = [0.15 + sin(t * 1.7) * 0.016 - th * 0.10, 0.05 + go * 0.05, 0.05 + wob(t * 0.45, 2) * 0.04 - th * 0.05]; p.chR = [0.10 + sin(t * 1.7 - 0.6) * 0.012 - th * 0.08, go * 0.03, 0.02]; p.hdR = [0.14 - th * 0.26 + wob(t * 0.8, 1) * 0.03 + sin(t * 3.1) * 0.010 * pen, 0.02 + go * 0.12 + th * 0.22, -0.10 + th * 0.20 + wob(t * 0.6, 3) * 0.05]; p.sf = [1.6]; p.gz = [(go - 0.5) * 0.5 + th * 0.5, -0.62 + th * 1.0]; p.face = [0.20 * (1 - th), 0.15]; return p;
      },
      think(t, c) { const p = ACT.sit(t, c), u = back(t / 0.5), n = Math.max(0, sin(t * 6.2)) * ss(0.9, 1.2, t) * (sin(t * 1.1) > 0 ? 1 : 0); p.aL = [-0.048, R.head.y + p.hip[1] - 0.012 + n * 0.008, 0.150]; p.pL = [-1, -1, 0.1]; p.gr = [1, 0.2]; p.spR = [0.03 + wob(t * 0.7, 1) * 0.03, 0.06, 0.09 * u + wob(t * 0.6, 2) * 0.04]; p.chR = [0, 0, 0.05 * u]; p.hdR = [-0.12 * u, 0.22 * u + wob(t, 0) * 0.08, 0.17 * u + wob(t * 0.7, 3) * 0.05]; p.gz = [0.75, 0.70]; p.face = [0, 0.1]; return p; },
      look(t, c) { const p = ACT.sit(t, c), w = c.look || [0, 0], u = ss(0, 0.8, t); const u1 = ss(0.12, 1.1, t); p.spR = [0.03 + sin(t * 1.7) * 0.014, w[0] * 0.28 * u1, -w[0] * 0.10 * u1]; p.chR = [-0.03 * u1, w[0] * 0.18 * u1, 0]; p.hdR = [w[1] * u + wob(t, 1) * 0.03, w[0] * 0.85 * u + wob(t * 0.7, 0) * 0.08, 0.10 * u1 + wob(t * 0.8, 3) * 0.05]; p.gz = [clamp(w[0] * 1.6, -1, 1) * u, 0.1]; p.face = [0, 0.5]; return p; },
      sip(t, c) {                                                    // với tay lấy cốc, đưa lên miệng, ngửa nhẹ, đặt xuống
        const p = ACT.sit(t, c), m = c.mug, f = t % 5.2, g = ss(0, 0.65, f) * ss(5.2, 4.6, f), up = ss(0.85, 1.75, f) * ss(4.2, 3.35, f), tp = ss(1.75, 2.25, f) * ss(3.25, 2.85, f), k = m[0] >= 0 ? 1 : -1, sd = k > 0 ? 'aR' : 'aL', a = [m[0] + k * 0.070, m[1] + 0.045, m[2] - 0.040], b = [k * 0.080, R.head.y + p.hip[1] + 0.026 + tp * 0.010, 0.120], h = [0, 1, 2].map(i => lerp(p[sd][i], lerp(a[i], b[i], up), g));
        h[2] += sin(up * PI) * 0.045; h[1] += sin(g * PI) * 0.015; p[sd] = h; p[k > 0 ? 'pR' : 'pL'] = [k, -0.9, -0.1]; p.gr = k > 0 ? [0.3, g] : [g, 0.3]; const rc = g * (1 - up); p.spR = [0.06 - tp * 0.08 + rc * 0.14, k * 0.16 * rc, -k * 0.09 * rc]; p.chR = [-tp * 0.05 + rc * 0.06, k * 0.06 * rc, 0]; p.hdR = [0.06 * up - tp * 0.20 - rc * 0.08, k * 0.20 * rc, k * 0.05 * rc + tp * 0.04 * k]; p.gz = [k * 0.6 * g * (1 - up), -0.35 * (1 - up)]; p.face = [tp, 0.5];
        p.cup = [ss(0.60, 0.85, f) * ss(4.62, 4.35, f), tp * 0.80, k]; return p;
      },
      stretch(t, c) {                                                // co người lấy đà, duỗi dần từ hông lên tay, giữ, thả lỏng
        const p = ACT.sit(t, c), f = t / 2.6, an = sin(clamp(f / 0.20, 0, 1) * PI), u0 = ss(0.08, 0.34, f) * ss(1, 0.80, f), u = ss(0.12, 0.42, f) * ss(1, 0.76, f), u2 = ss(0.18, 0.48, f) * ss(1, 0.72, f), arc = sin(u * PI), tr = sin(t * 22) * 0.0012 * u, sw = sin(t * 2.3 - 0.8) * u;
        const hi = (s, k) => [s * (SHX + 0.060 + arc * 0.06), SH.y + AL * 0.90 + tr, 0.01 + arc * 0.12]; p.loc = [u, u]; p.aL = hi(-1).map((v, i) => lerp(p.aL[i], v, u)); p.aR = hi(1).map((v, i) => lerp(p.aR[i], v, u)); p.pL = [-1, 0.1, -0.2]; p.pR = [1, 0.1, -0.2]; p.gr = [0.3 + u * 0.7, 0.3 + u * 0.7];
        p.hip[1] += u0 * 0.008 - an * 0.004; p.spR = [0.05 + an * 0.12 - u0 * 0.18, 0, sw * 0.13]; p.chR = [an * 0.08 - u * 0.12, 0, sw * 0.08]; p.hdR = [an * 0.14 - u2 * 0.18, 0, sin(t * 2.3 - 1.4) * 0.10 * u2]; p.face = [u2, 0.5]; p.mo = [0.8 * ss(0.5, 0.9, u2)]; return p;
      },
      cheer(t, c) {
        const p = ACT.sit(t, c), q = t * 4.2, b = abs(sin(q)), b1 = abs(sin(q - 0.45)), s = sin(q), h = sin(q * 2 - 0.6) * 0.014; p.hip[1] += b * 0.020; p.hip[0] = s * 0.008; p.loc = [1, 1]; p.aL = [-SHX - 0.095 - h, SH.y + AL * (0.56 + b1 * 0.30), 0.06]; p.aR = [SHX + 0.095 - h, SH.y + AL * (0.56 + abs(sin(q - 0.6)) * 0.30), 0.06]; p.pL = [-1, -0.4, -0.2]; p.pR = [1, -0.4, -0.2]; p.gr = [1, 1];
        p.spR = [0.03 - b * 0.09, 0, s * 0.09]; p.chR = [-b1 * 0.05, 0, sin(q - 0.4) * 0.06]; p.hdR = [-0.02 - b1 * 0.08, 0, sin(q - 0.9) * 0.13]; p.face = [1, 1]; p.mo = [0.95]; p.sf = [2.2]; return p;
      },
      headdown(t, c) { const p = ACT.sit(t, c), b = sin(t * 1.2); p.spR = [0.34 + b * 0.014, 0, 0.04]; p.chR = [0.26, 0, 0]; p.hdR = [0.16, 0.18, 0.24]; p.aL = [c.paper[0] - 0.10, c.desk + 0.03, c.paper[2] - 0.03]; p.aR = [c.paper[0] + 0.15, c.desk + 0.03, c.paper[2] - 0.05]; p.face = [1, 0]; return p; }
    };
    /* ---- giải khớp tay chân ---- */
    const a1 = new V3(), a2 = new V3(), a3 = new V3(), a4 = new V3(), E = new V3(), W = new V3(), q1 = new Q(), q2 = new Q(), q3 = new Q(), qp = new Q(), eu = new T.Euler(), rest = {}, invM = new T.Matrix4(), gA = new V3(), qh = new Q(), qs = new Q();
    for (const s of ['L', 'R']) { const d = (a, b) => R[b + s].clone().sub(R[a + s]).normalize(); rest['u' + s] = d('arm', 'fore'); rest['f' + s] = d('fore', 'hand'); rest['t' + s] = d('leg', 'shin'); rest['s' + s] = d('shin', 'foot'); }
    function solve(S, G, la, lb, pole) { a1.copy(G).sub(S); let L = a1.length(); a1.divideScalar(L || 1); L = clamp(L, abs(la - lb) + 0.012, (la + lb) * 0.9995); const ca = clamp((la * la + L * L - lb * lb) / (2 * la * L), -1, 1), sa = Math.sqrt(1 - ca * ca); a2.set(pole[0], pole[1], pole[2]); a2.addScaledVector(a1, -a2.dot(a1)).normalize(); E.copy(S).addScaledVector(a1, la * ca).addScaledVector(a2, la * sa); W.copy(S).addScaledVector(a1, L); }
    function limb(up, lo, par, rU, rL, target, pole, la, lb) { a4.set(0, 0, 0).applyMatrix4(B[up].matrixWorld).applyMatrix4(invM); const S = a4.clone(); solve(S, target, la, lb, pole); a3.copy(E).sub(S).normalize(); q1.setFromUnitVectors(rU, a3); B[up].quaternion.copy(qp.copy(par).invert()).multiply(q1); a3.copy(W).sub(E).normalize(); a1.copy(rL).applyQuaternion(q1); q2.setFromUnitVectors(a1, a3).multiply(q1); B[lo].quaternion.copy(q1).invert().multiply(q2); return q2; }
    const charQ = (b, out) => { b.getWorldQuaternion(out); rig.getWorldQuaternion(q3).invert(); return out.premultiply(q3); };
    const Mc = new T.Matrix4(), Mr = new T.Matrix4().makeTranslation(-R.chest.x, -R.chest.y, -R.chest.z), g2 = new V3(), hv = { L: { p: new V3(), v: new V3(), s: false }, R: { p: new V3(), v: new V3(), s: false } }, X = new V3(1, 0, 0), qk = new Q();
    function apply(p, dt) {
      const sq = p.sq[0]; rig.scale.set(height * (1 - sq * 0.5), height * (1 + sq), height * (1 - sq * 0.5)); root.updateMatrixWorld(true); invM.copy(rig.matrixWorld).invert(); const h = B.hips; h.position.copy(h.userData.rest); h.position.x += p.hip[0]; h.position.y += p.hip[1] * NG(p) + 0.004; h.position.z += p.hip[2]; h.quaternion.setFromEuler(eu.set(...p.hipR));
      B.spine.quaternion.setFromEuler(eu.set(p.spR[0] * 0.48, p.spR[1] * 0.45, p.spR[2] * 0.48)); B.chest.quaternion.setFromEuler(eu.set(p.spR[0] * 0.52 + p.chR[0], p.spR[1] * 0.55 + p.chR[1], p.spR[2] * 0.52 + p.chR[2])); B.neck.quaternion.setFromEuler(eu.set(p.hdR[0] * 0.40, p.hdR[1] * 0.40, p.hdR[2] * 0.40)); B.head.quaternion.setFromEuler(eu.set(p.hdR[0] * 0.60, p.hdR[1] * 0.60, p.hdR[2] * 0.60));
      h.updateMatrixWorld(true); charQ(h, qh); Mc.copy(invM).multiply(B.chest.matrixWorld).multiply(Mr);
      for (const s of ['L', 'R']) { const i = s === 'L' ? 0 : 1, sg = i ? 1 : -1, a = p['a' + s], w = p['w' + s], f = p['f' + s], H = hv[s];
        gA.set(a[0], a[1], a[2]); g2.copy(gA).applyMatrix4(Mc); gA.lerp(g2, p.loc[i]);
        g2.set(sg * SHX, SH.y, 0).applyMatrix4(Mc); const el = clamp((gA.y - g2.y) / AL + 0.55, 0, 1.4) * 0.30, fw = clamp((gA.z - g2.z) / AL, -0.8, 1) * 0.30; B['sh' + s].rotation.set(0, -sg * fw, sg * el); B['sh' + s].updateMatrixWorld(true); charQ(B['sh' + s], qs);
        const q = limb('arm' + s, 'fore' + s, qs, rest['u' + s], rest['f' + s], gA, p['p' + s], M.arm, M.fore);
        if (dt > 0) { if (H.s) { a1.copy(W).sub(H.p).divideScalar(dt); if (a1.length() > 5) a1.set(0, 0, 0); H.v.lerp(a1, Math.min(1, dt * 11)); } H.p.copy(W); H.s = true; } else H.v.set(0, 0, 0);
        a1.copy(H.v).applyQuaternion(qk.copy(q).invert()).multiplyScalar(-0.42 / Math.max(1, p.sf[0] * 0.6)); a1.x = 0; if (a1.length() > 0.55) a1.setLength(0.55); a1.add(rest['f' + s]).normalize(); B['hand' + s].quaternion.setFromUnitVectors(rest['f' + s], a1).multiply(q1.setFromEuler(eu.set(w[0], w[1], w[2])));   // bàn tay trễ theo cẳng tay
        const qq = limb('leg' + s, 'shin' + s, qh, rest['t' + s], rest['s' + s], gA.set(f[0], f[1], f[2]), [i ? 0.12 : -0.12, 0.12, 1], M.leg, M.shin).clone(); B['foot' + s].quaternion.copy(qq.invert()).multiply(q1.setFromEuler(eu.set(p.fp[i], p.fy[i], 0, 'YXZ'))); eu.order = 'XYZ'; B['toe' + s].rotation.x = -Math.max(0, p.fp[i]) * p.tb[i]; B['skirt' + s].quaternion.identity().slerp(B['leg' + s].quaternion, 0.90); }
      for (let i = 0; i < 2; i++) { const s = i ? 'R' : 'L', sg = i ? -1 : 1, g = clamp(p.gr[i], -0.15, 1), n = !i && (name === 'write' || name === 'think') ? 1 : 0; for (let k = 1; k < 4; k++) { const c = [0.95, 1.15, 0.80][k - 1] * g + [0.10, 0.16, 0.12][k - 1]; B['Mid' + k + s].rotation.set(0, 0, sg * c); B['Index' + k + s].rotation.set(0, 0, sg * lerp(c * 0.86, [0.75, 0.70, 0.30][k - 1], n)); } B['Thumb1' + s].rotation.set(0.15 * g, sg * -0.35 * g, sg * 0.45 * g); B['Thumb2' + s].rotation.set(0, sg * -0.35 * g, 0); B['Thumb3' + s].rotation.set(0, sg * -0.30 * g, 0); } u.uGaze.value.set(p.gz[0], p.gz[1]); u.uSad.value = name === 'sad' ? 1 : 0; u.uMouth.value = p.mo[0]; root.updateMatrixWorld(true);
    }
    /* ---- lò xo cho cả người: bộ phận càng xa hông càng trễ và hơi quá đà ---- */
    const DY = { hip: [3.6, 0.72, 1.0], hipR: [3.2, 0.66, 0.8], spR: [2.7, 0.58, 0.7], chR: [2.3, 0.55, 0.5], hdR: [2.0, 0.55, 0.4], aL: [2.9, 0.62, 0.8], aR: [2.8, 0.62, 0.8] }, ds = {};
    function dyn(o, dt, reset) {
      for (const k in DY) { const c = DY[k], x = o[k], s = ds[k] || (ds[k] = { x: x.slice(), y: x.slice(), v: x.map(() => 0) }); if (reset || !(dt > 0)) { s.x = x.slice(); s.y = x.slice(); s.v.fill(0); continue; }
        const f = c[0] * o.sf[0], k1 = c[1] / (PI * f), k2 = 1 / Math.pow(2 * PI * f, 2), k3 = c[2] * c[1] / (2 * PI * f), n = Math.max(1, Math.ceil(dt / 0.009)), d = dt / n, K2 = Math.max(k2, d * d / 2 + d * k1 / 2, d * k1);
        for (let i = 0; i < x.length; i++) { const xd = (x[i] - s.x[i]) / dt; let xi = s.x[i]; for (let j = 0; j < n; j++) { xi += xd * d; s.y[i] += d * s.v[i]; s.v[i] += d * (xi + k3 * xd - s.y[i] - k1 * s.v[i]) / K2; } s.x[i] = x[i]; x[i] = s.y[i]; } }
      o.hdR[0] -= clamp(ds.spR.v[0] * 0.045, -0.12, 0.12); o.hdR[1] -= clamp((ds.spR.v[1] + ds.hipR.v[1]) * 0.030, -0.12, 0.12); o.hdR[2] -= clamp(ds.spR.v[2] * 0.060, -0.12, 0.12);
    }
    /* ---- tóc, khăn đung đưa theo quán tính của đầu và thân ---- */
    const SP = [['hairL', 95, 7.5, 0.55, 0.60], ['hairR', 95, 7.5, 0.55, 0.60], ['hairB', 80, 7.0, 0.60, 0.65], ['hairF', 170, 10, 0.18, 0.12], ['ahoge', 210, 6.0, -1.5, -0.25], ['scarf', 60, 5.0, 1.10, 0.85]].map(a => ({ n: a[0], k: a[1], d: a[2], g: a[3], h: a[4], x: 0, z: 0, vx: 0, vz: 0 })), pos = new V3(), lp = new V3(), vel = new V3(), acc = new V3(), qi = new Q(); let has = false;
    function follow(dt, t) {
      B.head.getWorldPosition(pos); if (!has) { lp.copy(pos); has = true; } const e = dt > 0 ? Math.min(1, dt * 14) : 0; if (dt > 0) { a1.copy(pos).sub(lp).divideScalar(dt * height); if (a1.length() > 6) a1.set(0, 0, 0); a2.copy(a1).sub(vel); vel.lerp(a1, e); acc.copy(a2).multiplyScalar(6); a1.copy(vel).applyQuaternion(qi.setFromAxisAngle(a3.set(0, 1, 0), -rig.rotation.y)); acc.applyQuaternion(qi); } lp.copy(pos);
      const hr = { x: B.head.rotation.x + B.neck.rotation.x, z: B.head.rotation.z + B.neck.rotation.z }, sr = { x: B.spine.rotation.x + B.chest.rotation.x, z: B.spine.rotation.z + B.chest.rotation.z }, hx = B.hips.rotation; for (const s of SP) { const sc = s.n === 'scarf', rx = sc ? sr.x + hx.x : hr.x + sr.x + hx.x, rz = sc ? sr.z + hx.z : hr.z + sr.z + hx.z, w = wob(t * 1.3, s.k) * 0.035;
        const tx = clamp((dt > 0 ? a1.z * 0.30 + acc.z * 0.030 : 0) * s.g - rx * s.h - (sc ? 0.02 : 0), -0.55, 0.55) + w * abs(s.g), tz = clamp((dt > 0 ? -a1.x * 0.30 - acc.x * 0.030 : 0) * s.g - rz * s.h, -0.5, 0.5) + w * 0.7 * abs(s.g); const n = Math.max(1, Math.ceil(dt / 0.01)), d = dt / n;
        if (dt > 0) for (let i = 0; i < n; i++) { s.vx += ((tx - s.x) * s.k - s.vx * s.d) * d; s.x += s.vx * d; s.vz += ((tz - s.z) * s.k - s.vz * s.d) * d; s.z += s.vz * d; } else { s.x = tx; s.z = tz; }
        B[s.n].rotation.set(sc ? Math.min(s.x, 0.10) : s.n === 'hairB' ? Math.max(s.x, -0.10) : s.x * 0.6, 0, s.n === 'hairL' ? Math.min(s.z, 0.10) : s.n === 'hairR' ? Math.max(s.z, -0.10) : s.z); }
    }
    let cur = stand(0), from = null, name = '', t0 = 0, mixT = 0, mixD = 0.45, yaw = null, nb = 1.5, bt = -1, shown = blank(); const out = blank();
    function update(act, o) {
      const c = o.c || {}, dt = o.dt || 0, t = o.t; root.position.set(o.x, o.y, o.z); u.uGround.value = o.y; let dy = 0;
      if (yaw === null || o.frozen) yaw = o.yaw || 0; else { dy = (o.yaw || 0) - yaw; dy = ((dy + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI; yaw += dy * (1 - Math.exp(-dt * 6.5)); } rig.rotation.y = yaw;
      if (act !== name) { from = name && !o.frozen ? mix(blank(), cur, cur, 0) : null; mixT = 0; mixD = o.blend || 0.45; name = act; t0 = t; }
      const tt = o.frozen ? (o.at === undefined ? 1.3 : o.at) : t - t0, p = ACT[act](tt, c); mixT += dt; const e = from && mixT < mixD ? ss(0, mixD, mixT) : 1; if (e < 1) { mix(out, from, p, e); const k = sin(e * PI) * 0.018; out.aL[1] += k; out.aR[1] += k; } else { from = null; mix(out, p, p, 0); }
      out.hdR[1] += clamp(dy, -0.8, 0.8) * 0.35;                     // quay đầu trước, thân theo sau
      cur = mix(cur, out, out, 0); shown = mix(shown, out, out, 0); dyn(shown, dt, o.frozen); shown.cup = p.cup; shown.tip = e > 0.85 ? p.tip : null; apply(shown, o.frozen ? 0 : dt); follow(dt, t);
      if (bt < 0 && t > nb) bt = 0; let bl = 0; if (bt >= 0 && !o.frozen) { bt += dt; bl = ss(0, 0.06, bt) * ss(0.20, 0.10, bt); if (bt > 0.21) { bt = -1; nb = t + (Math.random() < 0.18 ? 0.12 : 2.2 + Math.random() * 3.4); } }
      u.uBlink.value = Math.max(bl, cur.face[0]); u.uHappy.value = cur.face[1]; root.updateMatrixWorld(true); rig.visible = !!A.D.xong; u.uTg.value = t; if (VTTChar.renderer && !VTTChar.nghiBong) doBong(VTTChar.renderer); return shown;
    }
    const pinch = { L: new V3(-0.056, -0.030, 0.022), R: new V3(0.056, -0.030, 0.022) };
    return { id, root, rig, mesh, uniforms: u, bones: B, height, shoulderUp: SH.y - HIP, actions: Object.keys(ACT), update, get yaw() { return yaw; }, set yaw(v) { yaw = v; }, hand(s, o) { return o.copy(pinch[s]).applyMatrix4(B['hand' + s].matrixWorld); }, world(a, o) { return o.fromArray(a).applyMatrix4(rig.matrixWorld); }, toLocal(v) { return rig.worldToLocal(v.clone()).toArray(); }, dispose() { [mat, phu, net, sau, san.material].forEach(m => m.dispose()); rt.forEach(x => x.dispose()); } };
  }
  function local(v, x, y, z, yaw, h) { const dx = v.x - x, dz = v.z - z, c = cos(yaw), s = sin(yaw); return [(dx * c - dz * s) / h, (v.y - y) / h, (dx * s + dz * c) / h]; }
  window.VTTChar = { create, local, ready: id => !!(window.VTT_RIG3D && VTT_RIG3D[id]), anh: id => !!(asset(id) && asset(id).D.xong) };
})();
