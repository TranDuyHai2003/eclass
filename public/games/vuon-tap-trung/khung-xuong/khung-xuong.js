/* =====================================================================
   KHUNG XƯƠNG NHÂN VẬT · dựng từ ảnh gốc chữ T của 4 nhân vật
   - Mỗi bộ phận (đầu, thân, tay, chân, tai, đuôi) cắt từ ảnh gốc, thổi phồng thành khối, gắn xương
   - Tay, chân tự với tới đúng điểm cần chạm (bàn chân bám đất, bút chạm vở, tay cầm bình tưới)
   - Chuyển từ hành động này sang hành động khác bằng cách trộn tư thế, không nhảy khung
   Quy ước: đơn vị trong khung = 1 lần chiều cao nhân vật; +z là phía trước mặt; 'L' là bên trái ảnh (tay phải của nhân vật)
   ===================================================================== */
(function () {
  const T = THREE, V3 = T.Vector3, Q = T.Quaternion, PI = Math.PI, sin = Math.sin, cos = Math.cos;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
  const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const cache = {};
  function bytes(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; }
  function asset(id) {
    if (cache[id]) return cache[id];
    const D = window.VTT_RIG && window.VTT_RIG[id]; if (!D) return null;
    const g = new T.BufferGeometry(), p16 = new Int16Array(bytes(D.pos)), p = new Float32Array(p16.length);
    for (let i = 0; i < p.length; i++) p[i] = p16[i] / 32767 * D.scale;
    g.setAttribute('position', new T.BufferAttribute(p, 3));
    g.setAttribute('normal', new T.BufferAttribute(new Int8Array(bytes(D.nor)), 3, true));
    g.setAttribute('uv', new T.BufferAttribute(new Uint16Array(bytes(D.uv)), 2, true));
    g.setAttribute('skinIndex', new T.BufferAttribute(new Uint8Array(bytes(D.bi)), 4));
    g.setAttribute('skinWeight', new T.BufferAttribute(new Uint8Array(bytes(D.bw)), 4, true));
    g.setIndex(new T.BufferAttribute(new Uint16Array(bytes(D.ix)), 1));
    const tex = new T.Texture(); tex.minFilter = T.LinearMipmapLinearFilter; tex.magFilter = T.LinearFilter; tex.anisotropy = 8;
    const im = new Image(); im.onload = () => { tex.image = im; tex.needsUpdate = true; }; im.src = D.tex;
    return (cache[id] = { D, g, tex });
  }
  const SKINV = `
    #include <common>
    #include <skinning_pars_vertex>
    varying vec2 vUv; varying vec3 vN, vW; varying float vH; uniform float uGround, uSize;
    void main(){
      vUv = uv; vec3 objectNormal = normal; vec3 transformed = position;
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <skinning_vertex>
      vec4 w = modelMatrix * vec4(transformed, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * objectNormal; vH = (w.y - uGround) / uSize;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`;
  const SKINF = `
    uniform sampler2D uMap; uniform vec2 uTex, uEyeOff; uniform vec4 uEye[2]; uniform float uEyeB[2], uEyes, uBlink, uHappy, uDim, uRim, uDusk, uOut;
    uniform vec3 uSun, uShade, uWarm, uRimC, uLash, uNight; varying vec2 vUv; varying vec3 vN, vW; varying float vH;
    vec3 T2(vec2 p){ return texture2D(uMap, vec2(p.x / uTex.x, 1.0 - p.y / uTex.y)).rgb; }
    void main(){
      vec3 c = texture2D(uMap, vUv).rgb;
      if (uEyes > 0.5 && uBlink > 0.01) {
        vec2 p = vec2(vUv.x * uTex.x, (1.0 - vUv.y) * uTex.y);
        for (int i = 0; i < 2; i++) {
          vec2 d = p - uEye[i].xy, r = uEye[i].zw + 5.0; float x = d.x / r.x, q = dot(d / r, d / r);
          if (q < 1.0) {
            float yT = -r.y * sqrt(max(1.0 - x * x, 0.0)), yB = mix(uEyeB[i] - 9.0 * x * x, uEyeB[i] - 17.0 + 15.0 * x * x, uHappy);
            float lid = mix(yT, yB, uBlink), in1 = smoothstep(1.0, 0.86, q);
            vec3 skin = T2(p + uEyeOff);
            c = mix(c, skin, in1 * max(smoothstep(1.0, -1.0, d.y - lid), smoothstep(0.70, 0.95, uBlink)));
            float w = 4.4 * (1.0 - 0.55 * x * x);
            c = mix(c, uLash, smoothstep(w, w - 2.2, abs(d.y - lid)) * smoothstep(1.0, 0.93, abs(x)) * smoothstep(0.05, 0.3, uBlink));
          }
        }
      }
      vec3 col = pow(c, vec3(2.2)), N = normalize(vN), V = normalize(cameraPosition - vW), L = normalize(uSun);
      float k = smoothstep(-0.55, 0.85, dot(N, normalize(vec3(L.x * 1.2, 0.62, L.z * 0.55 + 0.25))));
      col *= mix(uShade, uWarm, k);
      col *= mix(0.74, 1.0, smoothstep(0.0, 0.14, vH));
      float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.6) * smoothstep(-0.05, 0.55, dot(N, normalize(vec3(L.x, 0.35, L.z))));
      col += uRimC * rim * uRim;
      col *= mix(vec3(1.0), uNight, uDusk) * uDim;
      gl_FragColor = vec4(uOut > 0.5 ? pow(max(col, 0.0), vec3(1.0 / 2.2)) : col, 1.0);
    }`;

  /* ---------- tư thế = bộ số, trộn được với nhau ---------- */
  const KEYS = { hip: 3, hipR: 3, spR: 3, hdR: 3, aL: 3, aR: 3, pL: 3, pR: 3, wL: 3, wR: 3, fL: 3, fR: 3, fp: 2, fy: 2, face: 2 };
  function blank() { const o = {}; for (const k in KEYS) o[k] = new Array(KEYS[k]).fill(0); return o; }
  function mixPose(o, a, b, f) { for (const k in KEYS) for (let i = 0; i < KEYS[k]; i++) o[k][i] = lerp(a[k][i], b[k][i], f); return o; }

  function create(id, height, U) {
    const A = asset(id); if (!A) return null;
    const D = A.D, B = {}, R = {}, root = new T.Group(), rig = new T.Group(), bones = [];
    D.bones.forEach(([n, p, x, y, z]) => {
      const b = new T.Bone(); b.name = n; R[n] = new V3(x, y, z); const pr = p < 0 ? null : D.bones[p];
      b.position.set(x - (pr ? pr[2] : 0), y - (pr ? pr[3] : 0), z - (pr ? pr[4] : 0)); b.userData.rest = b.position.clone();
      if (pr) bones[p].add(b); bones.push(b); B[n] = b;
    });
    const inv = D.bones.map(b => new T.Matrix4().makeTranslation(-b[2], -b[3], -b[4]));
    const e = D.eyes, u = Object.assign({
      uMap: { value: A.tex }, uTex: { value: new T.Vector2(D.size[0], D.size[1]) }, uEyes: { value: e.length ? 1 : 0 }, uBlink: { value: 0 }, uHappy: { value: 0 },
      uEye: { value: [0, 1].map(i => e[i] ? new T.Vector4(e[i].c[0], e[i].c[1], e[i].r[0], e[i].r[1]) : new T.Vector4()) }, uEyeB: { value: [0, 1].map(i => e[i] ? e[i].b : 0) },
      uEyeOff: { value: new T.Vector2(...(D.eyeOff || [0, 0])) }, uLash: { value: new T.Vector3(D.lash[0] / 255, D.lash[1] / 255, D.lash[2] / 255) },
      uDim: { value: 1 }, uRim: { value: 1 }, uGround: { value: 0 }, uSize: { value: height },
      uSun: { value: new V3(0.3, 0.2, -0.9) }, uShade: { value: new V3(0.72, 0.60, 0.62) }, uWarm: { value: new V3(1.08, 0.92, 0.80) }, uRimC: { value: new V3(1.0, 0.62, 0.32) },
      uNight: { value: new V3(0.70, 0.68, 0.95) }, uDusk: { value: 0 }, uOut: { value: 0 }
    }, U || {});
    const mat = new T.ShaderMaterial({ uniforms: u, vertexShader: SKINV, fragmentShader: SKINF, skinning: true });
    const mesh = new T.SkinnedMesh(A.g, mat); mesh.add(bones[0]); mesh.bind(new T.Skeleton(bones, inv), new T.Matrix4());
    mesh.castShadow = true; mesh.frustumCulled = false; rig.add(mesh); rig.scale.setScalar(height); root.add(rig);

    const len = (a, b) => R[a].distanceTo(R[b]), M = { arm: len('armL', 'foreL'), fore: len('foreL', 'handL'), leg: len('legL', 'shinL'), shin: len('shinL', 'footL') };
    const AL = M.arm + M.fore, ank = R.footL.y, SH = R.armL, FX = Math.abs(R.footL.x), hasTail = !!B.tail0, hasEar = !!B.earL0, wide = id === 'dog' ? 1 : 0;
    const HIP = R.hips.y, SHX = Math.abs(SH.x);

    /* ---- các hành động: trả về tư thế tại thời điểm t (giây) ---- */
    const at = (s, dx, dy, dz) => [(s ? 1 : -1) * (Math.abs(SH.x) + dx), SH.y + dy, dz]; // điểm tính từ vai, dx hướng ra ngoài
    function stand(t) {
      const p = blank(), b = sin(t * 1.9), w = sin(t * 0.62);
      p.hip = [w * 0.010, -0.004 + b * 0.0022, 0]; p.hipR = [0, 0, w * 0.018]; p.spR = [0.015 + b * 0.012, w * 0.03, -w * 0.030]; p.hdR = [-b * 0.012 + 0.01, sin(t * 0.41) * 0.10, sin(t * 0.53 + 1) * 0.035];
      const o = 0.045 + wide * 0.10, dn = -AL * (0.955 - wide * 0.05);
      p.aL = at(0, o + b * 0.004, dn + b * 0.004, 0.030 + w * 0.008); p.aR = at(1, o + b * 0.004, dn + b * 0.004, 0.030 - w * 0.008);
      p.pL = [-0.7, -0.2, -1]; p.pR = [0.7, -0.2, -1]; p.fL = [-FX, ank, 0]; p.fR = [FX, ank, 0]; p.fy = [-0.14, 0.14];
      return p;
    }
    const ACT = {
      stand,
      walk(t, c) { // c.ph: pha bước tính từ quãng đường thật nên bàn chân không trượt; c.k: độ mạnh 0..1
        const p = stand(t * 0.6), k = c.k === undefined ? 1 : c.k, S = c.step || 0.115;
        const foot = th => { th = ((th % (2 * PI)) + 2 * PI) % (2 * PI); if (th < PI) return [S * (1 - 2 * th / PI), 0, -0.10 * ss(0.7, 0, th) + 0.42 * ss(PI - 0.75, PI, th)]; const q = (th - PI) / PI; return [-S * cos(q * PI), 0.062 * sin(q * PI) * (1 - 0.25 * q), lerp(0.42, -0.10, ss(0, 0.8, q))]; };
        const a = foot(c.ph), b = foot(c.ph + PI), sw = cos(c.ph);
        p.fL = [-FX * 0.72, ank + a[1] * k + Math.max(0, a[2]) * 0.045 * k, a[0] * k]; p.fR = [FX * 0.72, ank + b[1] * k + Math.max(0, b[2]) * 0.045 * k, b[0] * k]; p.fp = [a[2] * k, b[2] * k]; p.fy = [-0.04, 0.04];
        const bob = -cos(c.ph * 2); p.hip = [sin(c.ph) * -0.012 * k, (-0.020 + bob * 0.011) * k, 0]; p.hipR = [0.03 * k, -sw * 0.16 * k, sin(c.ph) * 0.045 * k];
        p.spR = [0.06 * k, sw * 0.26 * k, -sin(c.ph) * 0.055 * k]; p.hdR = [-0.05 * k + bob * 0.018 * k, -sw * 0.08 * k + (c.look || 0), sin(c.ph) * 0.030 * k];
        const o = 0.050 + wide * 0.10, arm = q => [o, -AL * (0.93 - Math.abs(q) * 0.14 - (q > 0 ? q * 0.12 : 0)), 0.02 + q * AL * 0.60];
        const r = arm(-sw * k), l = arm(sw * k); p.aL = at(0, ...r); p.aR = at(1, ...l); p.pL = [-0.45, -0.3, -1]; p.pR = [0.45, -0.3, -1];
        return p;
      },
      wave(t) {
        const p = stand(t), h = sin(t * 7.2), s = 0; p.hip[1] += -0.004 + Math.abs(sin(t * 3.6)) * 0.004;
        p.aL = at(s, 0.085 + h * 0.050, AL * 0.80, 0.075); p.pL = [-1, -0.6, -0.1]; p.wL = [0, 0, h * 0.35]; p.spR = [0.0, 0.05, -0.05]; p.hdR = [-0.04, 0.06, 0.10 + sin(t * 3.6) * 0.03]; p.face = [0.0, 1];
        const c = t % 2.4; p.face[0] = ss(0.5, 0.7, c) * ss(1.9, 1.7, c); return p;
      },
      plant(t) { // ngồi xổm, hai tay vun cát
        const p = stand(t), h = sin(t * 5.2), g = sin(t * 5.2 + PI);
        p.hip = [0, -0.092, -0.045]; p.hipR = [0.34, 0, 0]; p.spR = [0.42 + h * 0.012, 0, 0]; p.hdR = [-0.34, sin(t * 0.9) * 0.10, 0.02];
        p.fL = [-FX * 1.25, ank, -0.03]; p.fR = [FX * 1.25, ank, 0.025]; p.fy = [-0.3, 0.3];
        p.aL = [-0.070 + h * 0.018, 0.075 + Math.max(0, h) * 0.022, 0.30 + h * 0.014]; p.aR = [0.070 + g * -0.018, 0.075 + Math.max(0, g) * 0.022, 0.30 + g * 0.014]; p.pL = [-1, -0.1, -0.3]; p.pR = [1, -0.1, -0.3]; return p;
      },
      water(t, c) { // hai tay giữ bình tưới; c.can = vị trí tay cầm trong khung
        const p = stand(t), w = sin(t * 1.5), h = c.can || [0, 0.36, 0.27]; p.hipR = [0.05, 0, 0]; p.spR = [0.16, w * 0.06, 0]; p.hdR = [0.14, w * 0.09, 0.05];
        p.aL = [h[0] - 0.035, h[1], h[2]]; p.aR = [h[0] + 0.045, h[1] - 0.035, h[2] - 0.02]; p.pL = [-1, -0.7, -0.2]; p.pR = [1, -0.7, -0.2]; return p;
      },
      hop(t) { // reo vui tại chỗ
        const p = stand(t), f = (t * 1.55) % 1, up = f < 0.62 ? sin(f / 0.62 * PI) : 0, sq = f >= 0.62 ? sin((f - 0.62) / 0.38 * PI) : 0;
        p.hip = [0, up * 0.075 - sq * 0.040, 0]; p.fL[1] += up * 0.070; p.fR[1] += up * 0.070; p.fp = [up * 0.5, up * 0.5]; p.spR = [-0.04 + sq * 0.10, 0, 0]; p.hdR = [-0.06, 0, sin(t * 4.8) * 0.07];
        const h = sin(t * 9.7) * 0.02; p.aL = at(0, 0.10 + h, AL * (0.78 + up * 0.10), 0.03); p.aR = at(1, 0.10 - h, AL * (0.78 + up * 0.10), 0.03); p.pL = [-1, -0.5, -0.2]; p.pR = [1, -0.5, -0.2]; p.face = [1, 1]; return p;
      },
      sad(t) { const p = stand(t * 0.6); p.hip[1] -= 0.012; p.spR = [0.20, 0, 0]; p.hdR = [0.26 + sin(t * 0.8) * 0.02, sin(t * 0.5) * 0.12, 0.05]; p.aL[2] = 0.06; p.aR[2] = 0.06; p.face = [0.55, 0]; return p; },
      ground(t, c) { // ngồi bệt trên cát, duỗi chân, đung đưa bàn chân
        const p = blank(), b = sin(t * 1.8), w = sin(t * 0.55), y = c && c.lift || 0.105; p.hip = [0, y - HIP + 0.012 + b * 0.0015, -0.02];
        p.hipR = [-0.10, 0, 0]; p.spR = [0.02 + b * 0.012, w * 0.07, w * 0.035]; p.hdR = [-0.03 + b * 0.012, sin(t * 0.37) * 0.24, sin(t * 0.7) * 0.055];
        const k = sin(t * 2.3) * 0.16; p.fL = [-FX * 1.35, ank * 0.9, 0.235]; p.fR = [FX * 1.35, ank * 0.9, 0.235]; p.fp = [-0.95 + k, -0.95 - k]; p.fy = [-0.25, 0.25];
        p.aL = at(0, 0.075, -AL * 0.86 + (y - HIP) * 0, -0.055); p.aR = at(1, 0.075, -AL * 0.86, -0.055); p.aL[1] = p.aR[1] = 0.055; p.pL = [-1, 0, -0.6]; p.pR = [1, 0, -0.6]; return p;
      },
      clap(t, c) { const p = ACT.ground(t, c), h = Math.abs(sin(t * 7)); p.aL = [-0.02 - h * 0.075, SH.y - 0.20, 0.20]; p.aR = [0.02 + h * 0.075, SH.y - 0.20, 0.20]; p.hdR = [-0.06, 0, sin(t * 3.5) * 0.08]; p.hip[1] += h * 0.006; p.face = [1, 1]; return p; },

      /* --- ngồi bàn: c.seat (cao mặt ghế), c.paper, c.mug, c.desk đều đã đổi về khung nhân vật --- */
      sit(t, c) {
        const p = blank(), b = sin(t * 1.7), y = c.seat + 0.055; p.hip = [0, y - HIP + b * 0.0015, 0]; p.spR = [0.06 + b * 0.010, 0, 0];
        const a = sin(t * 1.35), a2 = sin(t * 1.35 + 0.7), fy = Math.max(ank, y - M.leg * 0.25 - M.shin * 0.95);
        p.fL = [-FX * 0.95, fy + Math.abs(a) * 0.006, M.leg * 0.92 + a * 0.045]; p.fR = [FX * 0.95, fy + Math.abs(a2) * 0.006, M.leg * 0.92 - a2 * 0.045]; p.fp = [-0.10 - a * 0.22, -0.10 + a2 * 0.22]; p.fy = [-0.1, 0.1];
        p.aL = [c.paper[0] - 0.13, c.desk + 0.028, c.paper[2] - 0.02]; p.aR = [c.paper[0] + 0.13, c.desk + 0.028, c.paper[2] - 0.02]; p.pL = [-1, -0.55, -0.35]; p.pR = [1, -0.55, -0.35]; return p;
      },
      write(t, c) {
        const p = ACT.sit(t, c), L = 3.1, f = (t % L) / L, line = Math.floor(t / L) % 4, go = f < 0.80 ? f / 0.80 : 1 - ss(0.80, 1, f), pen = f < 0.80 ? 1 : 0;
        const jx = sin(t * 13.7) * 0.0048 + sin(t * 8.3) * 0.0035, jz = cos(t * 15.1) * 0.0052;
        // quay mặt về người xem: dòng chữ chạy từ bên phải nhân vật sang trái
        p.aL = [c.paper[0] - 0.080 + go * 0.105 + jx * pen, c.desk + 0.034 + (1 - pen) * 0.016 * sin((f - 0.8) / 0.2 * PI), c.paper[2] - 0.028 + line * 0.011 + jz * pen];
        p.aR = [c.paper[0] + 0.125, c.desk + 0.024, c.paper[2] - 0.012 + sin(t * 0.7) * 0.004]; p.pL = [-1, -0.35, -0.5]; p.wL = [0.05 + jz * 5, 0, jx * 9];
        p.spR = [0.20 + sin(t * 1.7) * 0.010, 0.03 + go * 0.03, 0.02]; p.hdR = [0.17 + sin(t * 0.9) * 0.018, -0.05 + go * 0.11, -0.05 + sin(t * 0.47) * 0.025]; p.face = [0.16, 0]; return p;
      },
      think(t, c) { const p = ACT.sit(t, c), n = Math.max(0, sin(t * 5.4)); p.aL = [-0.055, R.head.y + p.hip[1] - 0.010 + n * 0.008, 0.215]; p.pL = [-1, -1, 0.1]; p.spR = [0.04, 0.03, 0.03]; p.hdR = [-0.13, 0.20 + sin(t * 0.8) * 0.05, 0.10]; return p; },
      look(t, c) { const p = ACT.sit(t, c), w = c.look || [0, 0]; p.spR = [0.03 + sin(t * 1.7) * 0.01, w[0] * 0.25, 0]; p.hdR = [w[1] + sin(t * 0.8) * 0.015, w[0] + sin(t * 0.5) * 0.05, 0.05 + sin(t * 0.6) * 0.02]; return p; },
      sip(t, c) { // cầm cốc đưa lên miệng rồi đặt xuống; chu trình 5,2 giây
        const p = ACT.sit(t, c), m = c.mug, f = t % 5.2, g = ss(0, 0.7, f) * ss(5.2, 4.5, f), up = ss(0.9, 1.9, f) * ss(4.1, 3.2, f), tip = ss(1.9, 2.4, f) * ss(3.3, 2.9, f), sd = m[0] >= 0 ? 'aR' : 'aL', k = m[0] >= 0 ? 1 : -1;
        const a = [m[0] + k * 0.045, m[1] + 0.05, m[2]], b = [k * 0.070, R.head.y + p.hip[1] + 0.012, 0.225], h = [0, 1, 2].map(i => lerp(p[sd][i], lerp(a[i], b[i], up), g));
        h[2] += sin(up * PI) * 0.03; p[sd] = h; p[k > 0 ? 'pR' : 'pL'] = [k, -0.9, -0.1]; p.spR = [0.07 - tip * 0.05 + g * (1 - up) * 0.20, k * 0.10 * g * (1 - up), 0]; p.hdR = [0.04 - tip * 0.16 - g * (1 - up) * 0.10, k * 0.10 * (1 - up) * g, 0]; p.face = [tip, 0.4];
        p.cup = [ss(0.62, 0.95, f) * ss(4.62, 4.25, f), tip * 0.75, k]; return p;
      },
      stretch(t, c) { // vươn vai
        const p = ACT.sit(t, c), f = clamp(t / 2.6, 0, 1), u = ss(0, 0.35, f) * ss(1, 0.78, f), h = sin(t * 9) * 0.004 * u; const up = SH.y + p.hip[1] + AL * 0.93;
        p.aL = [lerp(p.aL[0], -SHX - 0.085, u), lerp(p.aL[1], up + h, u), lerp(p.aL[2], -0.02, u) + sin(u * PI) * 0.12]; p.aR = [lerp(p.aR[0], SHX + 0.085, u), lerp(p.aR[1], up + h, u), lerp(p.aR[2], -0.02, u) + sin(u * PI) * 0.12];
        p.pL = [-1, 0.1, -0.2]; p.pR = [1, 0.1, -0.2]; p.spR = [lerp(0.06, -0.14, u), 0, sin(t * 2.2) * 0.07 * u]; p.hdR = [lerp(0.04, -0.17, u), 0, sin(t * 2.2 + 0.4) * 0.08 * u]; p.face = [u, 0.6]; return p;
      },
      cheer(t, c) { const p = ACT.sit(t, c), b = Math.abs(sin(t * 4.4)), up = SH.y + p.hip[1] + AL * (0.74 + b * 0.14), h = sin(t * 8.8) * 0.02; p.hip[1] += b * 0.014; p.aL = [-Math.abs(SH.x) - 0.11 - h, up, 0.05]; p.aR = [Math.abs(SH.x) + 0.11 - h, up, 0.05]; p.pL = [-1, -0.4, -0.2]; p.pR = [1, -0.4, -0.2]; p.spR = [-0.04, 0, sin(t * 4.4) * 0.05]; p.hdR = [-0.07, 0, sin(t * 4.4 + 0.5) * 0.09]; p.face = [1, 1]; return p; },
      headdown(t, c) { const p = ACT.sit(t, c), b = sin(t * 1.2); p.spR = [0.52 + b * 0.012, 0, 0.04]; p.hdR = [0.20, 0.18, 0.24]; p.aL = [c.paper[0] - 0.10, c.desk + 0.03, c.paper[2] - 0.03]; p.aR = [c.paper[0] + 0.16, c.desk + 0.03, c.paper[2] - 0.05]; p.face = [1, 0]; return p; }
    };

    /* ---- giải khớp ---- */
    const a1 = new V3(), a2 = new V3(), a3 = new V3(), a4 = new V3(), E = new V3(), W = new V3(), q1 = new Q(), q2 = new Q(), q3 = new Q(), qp = new Q(), eu = new T.Euler(), rest = {};
    for (const s of ['L', 'R']) { rest['u' + s] = R['fore' + s].clone().sub(R['arm' + s]).normalize(); rest['f' + s] = R['hand' + s].clone().sub(R['fore' + s]).normalize(); rest['t' + s] = R['shin' + s].clone().sub(R['leg' + s]).normalize(); rest['s' + s] = R['foot' + s].clone().sub(R['shin' + s]).normalize(); }
    function solve(S, G, la, lb, pole) {
      a1.copy(G).sub(S); let L = a1.length(); const mx = (la + lb) * 0.9995; a1.divideScalar(L || 1); L = clamp(L, Math.abs(la - lb) + 0.012, mx);
      const ca = clamp((la * la + L * L - lb * lb) / (2 * la * L), -1, 1), sa = Math.sqrt(1 - ca * ca);
      a2.set(pole[0], pole[1], pole[2]); a2.addScaledVector(a1, -a2.dot(a1)).normalize(); E.copy(S).addScaledVector(a1, la * ca).addScaledVector(a2, la * sa); W.copy(S).addScaledVector(a1, L);
    }
    const inRig = (b, out) => out.set(0, 0, 0).applyMatrix4(b.matrixWorld).applyMatrix4(invM), invM = new T.Matrix4();
    function limb(upper, lower, end, par, rU, rL, target, pole, la, lb) {
      inRig(B[upper], a4); const S = a4.clone(); solve(S, target, la, lb, pole);
      a3.copy(E).sub(S).normalize(); q1.setFromUnitVectors(rU, a3); B[upper].quaternion.copy(qp.copy(par).invert()).multiply(q1);
      a3.copy(W).sub(E).normalize(); a1.copy(rL).applyQuaternion(q1); q2.setFromUnitVectors(a1, a3).multiply(q1); B[lower].quaternion.copy(q1).invert().multiply(q2); return q2;
    }
    const gA = new V3(), qh = new Q(), qs = new Q();
    function charQuat(b, out) { b.getWorldQuaternion(out); rig.getWorldQuaternion(q3).invert(); return out.premultiply(q3); }
    function apply(p) {
      root.updateMatrixWorld(true); invM.copy(rig.matrixWorld).invert();
      const h = B.hips; h.position.copy(h.userData.rest); h.position.x += p.hip[0]; h.position.y += p.hip[1]; h.position.z += p.hip[2];
      h.quaternion.setFromEuler(eu.set(...p.hipR)); B.spine.quaternion.setFromEuler(eu.set(...p.spR)); B.head.quaternion.setFromEuler(eu.set(...p.hdR)); h.updateMatrixWorld(true);
      charQuat(h, qh); charQuat(B.spine, qs);
      for (const s of ['L', 'R']) {
        const i = s === 'L' ? 0 : 1, a = p['a' + s], w = p['w' + s], f = p['f' + s];
        limb('arm' + s, 'fore' + s, 'hand' + s, qs, rest['u' + s], rest['f' + s], gA.set(a[0], a[1], a[2]), p['p' + s], M.arm, M.fore); B['hand' + s].quaternion.setFromEuler(eu.set(w[0], w[1], w[2]));
        const qq = limb('leg' + s, 'shin' + s, 'foot' + s, qh, rest['t' + s], rest['s' + s], gA.set(f[0], f[1], f[2]), [i ? 0.12 : -0.12, 0.12, 1], M.leg, M.shin).clone();
        B['foot' + s].quaternion.copy(qq.invert()).multiply(q1.setFromEuler(eu.set(p.fp[i], p.fy[i], 0, 'YXZ'))); eu.order = 'XYZ';
        B['skirt' + s].quaternion.identity().slerp(B['leg' + s].quaternion, 0.72);
      }
    }
    /* ---- tai, đuôi đung đưa theo quán tính ---- */
    const sp = { x: 0, vx: 0, y: 0, vy: 0, lx: null, lh: 0, svx: 0 };
    function follow(dt, t, wag) {
      const wx = root.position.x, hy = B.hips.position.y; if (sp.lx === null) { sp.lx = wx; sp.lh = hy; }
      if (dt > 0) { const v = clamp((wx - sp.lx) / dt / height, -2.5, 2.5), vh = clamp((hy - sp.lh) / dt, -1.2, 1.2); sp.svx = lerp(sp.svx, v, 0.2); const n = Math.min(4, Math.ceil(dt / 0.012)), d = dt / n;
        for (let i = 0; i < n; i++) { sp.vx += ((-Math.abs(sp.svx) * 0.30 - sp.x) * 60 - sp.vx * 7) * d; sp.x += sp.vx * d; sp.vy += ((-vh * 0.55 - sp.y) * 90 - sp.vy * 8) * d; sp.y += sp.vy * d; } }
      sp.lx = wx; sp.lh = hy; const hr = B.head.rotation;
      if (hasEar) for (const s of ['L', 'R']) { const k = s === 'L' ? 1 : -1, w = sin(t * 1.5 + (k > 0 ? 0 : 0.8)) * 0.030; [1, 1.25, 1.5].forEach((g, i) => B['ear' + s + i].rotation.set((sp.x * -0.5 - hr.x * 0.75) * (i ? 0.35 : 1), 0, k * (sp.y * 0.45 * g - 0.05) + w * g - hr.z * (i ? 0.2 : 0.85))); }
      if (hasTail) { const w = wag || 1; [1, 1.4, 1.9].forEach((g, i) => B['tail' + i].rotation.set(sp.x * 0.25 + sp.y * 0.15, 0, (sin(t * 1.9 * w - i * 0.75) * 0.045 * g * (0.6 + w * 0.4) + sp.y * 0.10 * g))); }
    }

    let cur = stand(0), from = null, name = '', t0 = 0, mixT = 0, mixD = 0.45, yaw = null, nextBlink = 1.5, blinkT = -1;
    const out = blank();
    /* act: tên hành động; o: {t, dt, x, y, z, yaw, c, blend, frozen} */
    function update(act, o) {
      const c = o.c || {}, dt = o.dt || 0, t = o.t;
      root.position.set(o.x, o.y, o.z); u.uGround.value = o.y;
      if (yaw === null || o.frozen) yaw = o.yaw || 0; else { let d = (o.yaw || 0) - yaw; d = ((d + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI; yaw += d * (1 - Math.exp(-dt * 7.5)); }
      rig.rotation.y = yaw;
      if (act !== name) { from = name && !o.frozen ? mixPose(blank(), cur, cur, 0) : null; mixT = 0; mixD = o.blend || 0.45; name = act; t0 = t; }
      const tt = o.frozen ? (o.at === undefined ? 1.3 : o.at) : t - t0, p = ACT[act](tt, c); mixT += dt;
      if (from && mixT < mixD) mixPose(out, from, p, ss(0, mixD, mixT)); else { from = null; mixPose(out, p, p, 0); }
      cur = mixPose(cur, out, out, 0); cur.cup = p.cup; apply(cur); follow(dt, t, o.wag);
      if (blinkT < 0 && t > nextBlink) { blinkT = 0; } let bl = 0; if (blinkT >= 0 && !o.frozen) { blinkT += dt; bl = ss(0, 0.07, blinkT) * ss(0.20, 0.10, blinkT); if (blinkT > 0.21) { blinkT = -1; nextBlink = t + (Math.random() < 0.18 ? 0.12 : 2.2 + Math.random() * 3.4); } }
      u.uBlink.value = Math.max(bl, cur.face[0]); u.uHappy.value = cur.face[1]; root.updateMatrixWorld(true); return cur;
    }
    const tipOff = { L: new V3(-0.055, -0.012, 0), R: new V3(0.055, -0.012, 0) };
    return {
      id, root, rig, mesh, uniforms: u, bones: B, height, shoulderUp: SH.y - HIP, actions: Object.keys(ACT), update, get yaw() { return yaw; }, set yaw(v) { yaw = v; },
      hand(s, out3) { return out3.copy(tipOff[s]).applyMatrix4(B['hand' + s].matrixWorld); },
      toLocal(v) { return rig.worldToLocal(v.clone()).toArray(); },
      dispose() { mat.dispose(); }
    };
  }
  // đổi một điểm ngoài cảnh về khung của nhân vật đứng tại (x,y,z), xoay yaw, cao h
  function local(v, x, y, z, yaw, h) { const dx = v.x - x, dz = v.z - z, c = cos(yaw), s = sin(yaw); return [(dx * c - dz * s) / h, (v.y - y) / h, (dx * s + dz * c) / h]; }
  window.VTTChar = { create, local, ready: id => !!(window.VTT_RIG && window.VTT_RIG[id]) };
})();