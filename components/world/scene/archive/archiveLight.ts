/**
 * Thư khố — lưới ánh sáng nội suy (hết đường nối sáng / tối thẳng tắp ở mép ô).
 *
 * Trước: mỗi instance nhân lightmap với MỘT hệ số hằng (ô sáng 1, ô tối spill²…) → mép giữa ô sáng và ô tối là một đường thẳng.
 * Giờ: một DataTexture nhỏ (LG_N × LG_N texel, mỗi texel = một ô quanh người chơi, tâm texel = tâm ô) chứa hệ số ánh sáng
 * (R = sàn / trần, G = tường / cửa / cột / kệ — xem fillLightGrid trong lib/world/archiveLayout.ts). Shader lấy mẫu theo vị trí
 * thế giới của từng điểm ảnh, nội suy song tuyến với trọng số smoothstep (4 texelFetch) → ánh sáng chuyển mượt qua mép ô.
 *  • Tường / cửa: lấy mẫu lệch 2 m theo pháp tuyến (vào giữa ô mà nó quay mặt) → chỉ nội suy dọc theo tường, không bị ô đặc
 *    phía sau kéo tối.
 *  • Đèn huỳnh quang: phát xạ theo texel của chính ô (chập chờn ghi thẳng vào texel → ánh sáng tràn sang mép ô kề cũng chớp).
 *  • Màu theo độ sâu (ấm → lạnh, yếu dần) tính trong shader từ vị trí thế giới (liền mạch), nhân thêm màu theo tầng (uLGf).
 * Không cấp phát mỗi khung: dữ liệu Float32Array dựng sẵn, chỉ ghi texel rồi needsUpdate.
 */
import * as THREE from "three";

/** cạnh lưới (ô): cửa sổ 9 × 9 + viền 2 ô mỗi phía (mẫu lệch / cột ở góc ngoài cùng) */
export const LG_N = 13;
export const LG_HALF = (LG_N - 1) / 2;

export type LightGrid = {
  tex: THREE.DataTexture;
  data: Float32Array;
  /** bản gốc (không chập chờn) để nhân hệ số đèn mỗi khung */
  base: Float32Array;
  /** uniform dùng chung cho mọi vật liệu */
  u: { uLG: { value: THREE.DataTexture }; uLGo: { value: THREE.Vector2 }; uLGf: { value: THREE.Vector3 } };
};

export function makeLightGrid(): LightGrid {
  const data = new Float32Array(LG_N * LG_N * 4);
  const tex = new THREE.DataTexture(data, LG_N, LG_N, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return { tex, data, base: new Float32Array(data.length), u: { uLG: { value: tex }, uLGo: { value: new THREE.Vector2() }, uLGf: { value: new THREE.Vector3(1, 1, 1) } } };
}

/** chế độ lấy mẫu của một vật liệu (define LG_MODE) */
export const LG = { off: 0, floor: 1, wall: 2, prop: 3, lamp: 4, water: 5 } as const;

const VERT_PARS = "varying vec3 vLgW;\nvarying vec3 vLgN;\n";
const VERT_MAIN = `
  {
    vec4 lgw = vec4( transformed, 1.0 );
    vec3 lgn = objectNormal;
    #ifdef USE_INSTANCING
      lgw = instanceMatrix * lgw;
      lgn = mat3( instanceMatrix ) * lgn;
    #endif
    vLgW = ( modelMatrix * lgw ).xyz;
    vLgN = mat3( modelMatrix ) * lgn;
  }
`;
const FRAG_PARS = `
varying vec3 vLgW;
varying vec3 vLgN;
uniform sampler2D uLG;
uniform vec2 uLGo;
uniform vec3 uLGf;
// hệ số ánh sáng nội suy (R sàn, G tường) tại xz thế giới — trọng số smoothstep, 4 texelFetch
vec2 lgSample( vec2 xz ) {
  vec2 p = clamp( xz / 4.0 - uLGo, vec2( 0.0 ), vec2( ${LG_N - 1}.0 - 0.001 ) );
  vec2 b = floor( p );
  vec2 f = p - b;
  f = f * f * ( 3.0 - 2.0 * f );
  ivec2 i = ivec2( b );
  vec2 a00 = texelFetch( uLG, i, 0 ).rg;
  vec2 a10 = texelFetch( uLG, i + ivec2( 1, 0 ), 0 ).rg;
  vec2 a01 = texelFetch( uLG, i + ivec2( 0, 1 ), 0 ).rg;
  vec2 a11 = texelFetch( uLG, i + ivec2( 1, 1 ), 0 ).rg;
  return mix( mix( a00, a10, f.x ), mix( a01, a11, f.x ), f.y );
}
// màu ánh sáng nướng theo độ sâu (khớp depthTint trong archiveLayout.ts) × màu theo tầng
vec3 lgTint() {
  float d = min( 1.0, length( vLgW.xz ) / 70.0 );
  float k = 1.0 - 0.5 * d;
  return k * vec3( 1.0 - 0.38 * d, 1.0 - 0.24 * d, 1.0 ) * uLGf;
}
vec3 lgLight() {
  #if LG_MODE == 1
    return lgSample( vLgW.xz ).r * lgTint();
  #elif LG_MODE == 2
    vec2 n = vLgN.xz;
    float ln = length( n );
    vec2 off = ln > 0.5 ? n / ln * 2.0 : vec2( 0.0 );
    return lgSample( vLgW.xz + off ).g * lgTint();
  #else
    return lgSample( vLgW.xz ).g * lgTint();
  #endif
}
// nhiễu giá trị 2D (hình vũng nước)
float lgH( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float lgN2( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( lgH( i ), lgH( i + vec2( 1.0, 0.0 ) ), f.x ), mix( lgH( i + vec2( 0.0, 1.0 ) ), lgH( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
// đèn: texel của chính ô (gồm chập chờn)
float lgLamp() {
  ivec2 c = ivec2( clamp( floor( vLgW.xz / 4.0 + 0.5 ) - uLGo, vec2( 0.0 ), vec2( ${LG_N - 1}.0 ) ) );
  return texelFetch( uLG, c, 0 ).r;
}
`;

/**
 * Vá shader của MeshStandardMaterial đã có bakedOnly / lampFlicker: thêm varying vị trí / pháp tuyến thế giới và
 * nhân lightmap (hoặc phát xạ, LG_MODE 4) với lưới ánh sáng. Gọi SAU khi đã thay lights_fragment_maps.
 */
export function patchLightGrid(sh: THREE.WebGLProgramParametersWithUniforms, g: LightGrid, mode: number) {
  if (!mode) return;
  Object.assign(sh.uniforms, g.u);
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + VERT_PARS).replace("#include <project_vertex>", "#include <project_vertex>\n" + VERT_MAIN);
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + FRAG_PARS);
  if (mode === LG.water) {
    // nước: phản chiếu môi trường tối theo ánh sáng nướng của ô (ô tối không "phát sáng" vì cubemap hành lang sáng)
    sh.fragmentShader = sh.fragmentShader.replace("#include <aomap_fragment>", "reflectedLight.indirectSpecular *= lgSample( vLgW.xz ).r * lgTint();\n#include <aomap_fragment>");
  } else if (mode === LG.lamp) {
    sh.fragmentShader = sh.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance *= lgLamp() * lgTint();");
  } else {
    sh.fragmentShader = sh.fragmentShader.replace("lightMapIrradiance *= vColor.rgb;", "lightMapIrradiance *= vColor.rgb * lgLight();");
  }
}
