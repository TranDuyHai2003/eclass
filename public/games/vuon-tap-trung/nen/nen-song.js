/* Nền sống: một ảnh chụp nét, máy của học sinh tự làm lá đung đưa, nước gợn, mây trôi. Không dùng phim nên nhẹ và không nhoè. */
window.NenSong = function (cv, THONG) {
  const gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' }) || cv.getContext('webgl', { alpha: false, antialias: false, depth: false }); if (!gl) return null;
  const g2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  const VS = 'attribute vec2 p; varying vec2 v; void main(){ v = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }';
  const FS = `precision highp float; varying vec2 v; uniform sampler2D uA, uM, uK, uT; uniform vec4 uF; uniform float uAsp, uAm, uCh, uTi, uGio, uLoe, uSong, uMay;
  float h2(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float no(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
  vec4 may(vec2 u, float s){ float c = max(u.y - uCh, 0.0); vec2 q = vec2(u.x + s * (0.35 + 1.9 * c), u.y); q.x = abs(q.x); q.x = 1.0 - abs(1.0 - q.x); return texture2D(uK, q); }
  void main(){ vec2 u = (v - 0.5) * uF.xy + 0.5 + uF.zw; u.x = abs(u.x); vec2 p = vec2(u.x * uAsp, u.y); vec4 m = texture2D(uM, u); float a = m.r * m.r * uAm;
    float g = 0.62 + 0.38 * sin(uTi * 0.43 + p.x * 1.9) * sin(uTi * 0.19 + 1.7), s1 = p.x * 5.0 + p.y * 3.0, s2 = p.x * 19.0 + p.y * 13.0;
    vec2 d = vec2(sin(uTi * 1.05 + s1) * 0.62 + sin(uTi * 2.3 + s2) * 0.26 + sin(uTi * 4.1 + p.x * 47.0 - p.y * 31.0) * 0.12, 0.42 * sin(uTi * 1.4 + p.x * 7.0 - p.y * 5.0) + 0.16 * sin(uTi * 3.2 + p.y * 37.0 + p.x * 23.0)) * a * g * uGio;
    float k = max(uCh - u.y, 0.004), w = m.g * step(u.y, uCh); vec2 q = vec2((p.x - uAsp * 0.5) / k, 1.0 / k); float n1 = no(vec2(q.x * 1.3 + uTi * 0.16, q.y * 1.7 - uTi * 0.55)) - 0.5, n2 = no(vec2(q.x * 3.1 - uTi * 0.22, q.y * 3.7 + uTi * 0.42)) - 0.5;
    d += vec2(n1 + n2 * 0.6, (n1 * 0.6 + n2) * 0.55) * min(k * 0.085, 0.0065) * w * uSong; d.y += sin(uTi * 0.55 + p.x * 1.1) * 0.0034 * w * smoothstep(0.10, 0.20, k) * uLoe;
    vec2 u2 = clamp(u - d / vec2(uAsp, 1.0), 0.0008, 0.9992); vec3 c = texture2D(uA, u2).rgb;
    float l = dot(c, vec3(0.3, 0.59, 0.11)), tw = no(vec2(q.x * 9.0 + uTi * 0.35, q.y * 15.0 - uTi * 0.8)) * no(vec2(q.x * 7.0 - uTi * 0.5, q.y * 11.0 + uTi * 0.6)); c += w * uLoe * (vec3(1.0, 0.86, 0.55) * (smoothstep(0.30, 0.62, tw) * 0.34 - 0.045) * smoothstep(0.42, 0.80, l)); c *= 1.0 + w * (n1 + n2) * 0.10 * uSong;
    if (m.b > 0.004) { vec4 a1 = may(u, uMay), a0 = may(u, 0.0); vec3 b = texture2D(uT, u).rgb; c += m.b * (mix(b, a1.rgb, a1.a) - mix(b, a0.rgb, a0.a)); }
    c += (h2(gl_FragCoord.xy + fract(uTi) * 0.0) - 0.5) / 255.0; gl_FragColor = vec4(c, 1.0); }`;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  let P; try { P = gl.createProgram(); gl.attachShader(P, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(P); gl.useProgram(P); } catch (e) { console.warn('nền sống:', e); return null; }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(P, 0, 'p'); gl.linkProgram(P); gl.useProgram(P); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(P, n), u = {}; ['uA', 'uM', 'uK', 'uT', 'uF', 'uAsp', 'uAm', 'uCh', 'uTi', 'uGio', 'uLoe', 'uSong', 'uMay'].forEach(n => u[n] = U(n)); ['uA', 'uM', 'uK', 'uT'].forEach((n, i) => gl.uniform1i(u[n], i));
  const MAXT = gl.getParameter(gl.MAX_TEXTURE_SIZE), kho = {};
  const anh = url => new Promise((ok, loi) => { const i = new Image(); i.onload = () => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(() => ok(i)); i.onerror = loi; i.src = url; });
  const nap = (im, mip) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (mip && g2) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameterf(gl.TEXTURE_2D, gl.TEXTURE_MIN_LOD, 0); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4); } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); return t; };
  let nay = null, xin = 0, W = 1, H = 1, dx = 0, cuoi = -1, mat = false; const S = { ti: 1, nhip: 30, to: true, san: false };
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); mat = true; S.san = false; cv.classList.remove('san'); });
  const co = () => { const px = Math.min(2, window.devicePixelRatio || 1) * S.ti, a = nay ? nay.w / nay.h : 2, k = Math.min(1, (S.to ? 3840 : 1920) * (a < 1 ? 0.56 : 1) / (W * px)); cv.width = Math.max(2, Math.round(W * px * k)); cv.height = Math.max(2, Math.round(H * px * k)); gl.viewport(0, 0, cv.width, cv.height); cuoi = -1; };
  Object.assign(S, {
    async doi(map, khung) { // tải bản nhỏ trước cho hiện ngay, máy khoẻ thì đổi sang bản lớn
      const k = map + '-' + khung, id = ++xin, d = 'nen/' + k, tt = THONG[k];
      try { if (!kho[k]) { const [a, m, y, t] = await Promise.all(['-nho', '-mn', '-may', '-troi'].map(x => anh(d + x + '.webp'))); if (mat) return; kho[k] = { a: nap(a, true), m: nap(m), k: nap(y), t: nap(t), w: a.naturalWidth, h: a.naturalHeight, tt }; }
        if (id !== xin) return; nay = kho[k]; co(); S.san = true; cv.classList.add('san');
        if (S.to && !nay.lon && MAXT >= 3840 && khung === 'ngang' && W * Math.min(2, devicePixelRatio || 1) > 1300 || S.to && !nay.lon && khung === 'doc' && MAXT >= 2880 && H * Math.min(2, devicePixelRatio || 1) > 1900) { const g = nay, a = await anh(d + '.webp'); if (mat) return; const cu = g.a; g.a = nap(a, true); g.lon = true; g.w = a.naturalWidth; g.h = a.naturalHeight; gl.deleteTexture(cu); cuoi = -1; }
      } catch (e) { console.warn('nền sống:', e && e.message || 'không tải được ảnh'); if (id === xin) { S.san = false; cv.classList.remove('san'); } }
      Object.keys(kho).forEach(q => { if (kho[q] !== nay && q !== k) { const o = kho[q]; [o.a, o.m, o.k, o.t].forEach(x => gl.deleteTexture(x)); delete kho[q]; } });
    },
    coMoi(w, h, d) { W = w; H = h; dx = d || 0; co(); },
    mucDo(ti, nhip, to) { S.ti = ti; S.nhip = nhip; S.to = to; co(); },
    ve(t, gio) { if (!S.san || !nay || mat) return; if (cuoi >= 0 && (S.nhip <= 0 || t - cuoi < 1 / S.nhip - 0.004 && t >= cuoi)) return; cuoi = t; const A = nay.w / nay.h, a = W / H, fx = a > A ? 1 : a / A, fy = a > A ? A / a : 1;
      [nay.a, nay.m, nay.k, nay.t].forEach((x, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); }); gl.uniform4f(u.uF, fx, fy, -dx / W * fx, 0); gl.uniform1f(u.uAsp, A); gl.uniform1f(u.uAm, nay.tt.am); gl.uniform1f(u.uCh, nay.tt.chan); gl.uniform1f(u.uTi, t % 3600); gl.uniform1f(u.uGio, gio); gl.uniform1f(u.uLoe, nay.tt.loe); gl.uniform1f(u.uSong, 1); gl.uniform1f(u.uMay, Math.sin(t * 0.0052) * 0.16); gl.drawArrays(gl.TRIANGLES, 0, 3); return true; }
  });
  return S;
};
