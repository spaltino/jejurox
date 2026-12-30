// 제주록스(JEJUROX) 실사 PBR 공통 코어 (real-running-jeju 경량 이식, Windows Intel Iris Xe TDR 안전 설계)
// 9밴드 SH 그늘빛 + Rayleigh/Mie 물리 하늘 LUT + GGX PBR + air() 원근 대기 안개 + ACESFilmic 톤매핑
import * as T from 'three';
export { T };

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const ASSET_V = '7';

const qs = new URLSearchParams(location.search);
const isPhone =
  /iPhone|iPad|Android|Mobile/i.test(navigator.userAgent) ||
  (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent)) ||
  window.innerWidth <= 760;

export const Q = {
  lo: (qs.get('q') || (isPhone ? 'lo' : 'hi')) === 'lo',
  phone: isPhone,
  arg: qs,
};

// 절차적 잡음 텍스처 1회 생성 (재사용 — 128x128 2D, 32^3 3D로 경량 유지)
function makeNoiseTextures() {
  let s = 1337;
  const rand = () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0;
    const t = Math.imul(s ^ (s >>> 13), 0x297a2d39);
    return (t ^ (t >>> 16)) >>> 0;
  };
  const fill = (n) => {
    const a = new Uint32Array(n);
    for (let i = 0; i < n; i++) a[i] = rand();
    return new Uint8Array(a.buffer);
  };
  const cfg = (tx) => {
    tx.minFilter = tx.magFilter = T.LinearFilter;
    tx.wrapS = tx.wrapT = tx.wrapR = T.RepeatWrapping;
    tx.needsUpdate = true;
    return tx;
  };
  const n2 = cfg(new T.DataTexture(fill(16384), 128, 128));
  const n3 = cfg(new T.Data3DTexture(fill(32768), 32, 32, 32));
  return [n2, n3];
}

const [N2, N3] = makeNoiseTextures();
// 대기 LUT 초기화 전 폴백 1x1 텍스처
const FALLBACK_SKY = new T.DataTexture(new Uint8Array([95, 165, 235, 255]), 1, 1);
FALLBACK_SKY.needsUpdate = true;

const v = (value) => ({ value });

export const U = {
  uT: v(0),
  uCam: v(new T.Vector3(0, 5, 10)),
  uSun: v(new T.Vector3(0.55, 0.52, -0.65).normalize()),
  uSunC: v(new T.Color(6.2, 5.8, 5.2)),
  uSH: v(Array.from({ length: 9 }, () => new T.Vector3(0.35, 0.45, 0.55))),
  uSky: v(FALLBACK_SKY),
  uSkyTop: v(new T.Color(0.18, 0.48, 0.86)),
  uSkyHor: v(new T.Color(0.76, 0.88, 0.96)),
  uGndCol: v(new T.Color(0.24, 0.28, 0.22)),
  uEx: v(0.95),
  uFog: v(new T.Vector4(0.0012, 1.35, 0, 0)), // x: 원근 안개 밀도, y: 푸른 공기 배율
  uCl: v(new T.Vector4(0.42, 0, 0, 0)),       // x: 구름량(0~1), yz: 구름 바람 이동
  uWind: v(new T.Vector4(-0.8, -0.6, 1.0, 0)),
  uN2: v(N2),
  uN3: v(N3),
};

// 모든 실사 셰이더(러너, wear.js, 백록담 하늘/호수/화구벽/식생/트랙) 공통 GLSL 헤더
export const GLSL = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
#define PI 3.14159265
uniform float uT, uEx;
uniform vec3 uCam, uSun, uSunC, uSkyTop, uSkyHor, uGndCol;
uniform vec3 uSH[9];
uniform vec4 uWind, uFog, uCl;
uniform sampler2D uN2, uSky;
uniform sampler3D uN3;

float sq(float x){ return x * x; }
float vn(vec2 p){
  vec2 i = floor(p), f = p - i;
  return textureLod(uN2, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 128.0, 0.0).r;
}
float vn3(vec3 p){
  vec3 i = floor(p), f = p - i;
  return textureLod(uN3, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 32.0, 0.0).r;
}
float fbm(vec2 p){
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) {
    s += a * vn(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3;
    a *= 0.5;
  }
  return s;
}
// real-running-jeju Rayleigh/Mie LUT 하늘 색 + 사계리 청명한 하늘 톤 보정
vec3 skyTone(vec3 c, vec3 d){
  return c * mix(vec3(1.0), mix(vec3(1.02, 0.89, 1.05), vec3(1.05, 0.96, 1.13), exp(-abs(d.y) * 7.0)), smoothstep(0.06, 0.34, uSun.y));
}
vec3 sky0(vec3 d){
  float e = asin(clamp(d.y, -1.0, 1.0)) / (0.5 * PI);
  float c = dot(normalize(d.xz + 1e-6), normalize(uSun.xz + 1e-6));
  vec2 uv = vec2(acos(clamp(c, -1.0, 1.0)) / PI * 0.98 + 0.01, 0.5 + 0.5 * sign(e) * sqrt(abs(e)) * 0.995);
  return skyTone(textureLod(uSky, uv, 0.0).rgb, d);
}
vec3 sky(vec3 d){
  return sky0(d);
}
// 9밴드 구면조화(SH) 그늘빛 (실제 물리 하늘 + 지표 반사 적분)
vec3 ambient(vec3 n){
  return max(
    uSH[0] + uSH[1] * n.y + uSH[2] * n.z + uSH[3] * n.x
    + uSH[4] * (n.x * n.y) + uSH[5] * (n.y * n.z)
    + uSH[6] * (3.0 * n.z * n.z - 1.0) + uSH[7] * (n.x * n.z)
    + uSH[8] * (n.x * n.x - n.y * n.y),
    vec3(0.02)
  );
}
// 바람 벡터장: 큰 물결 + 잔떨림 (억새/구상나무 흔들림)
vec2 windAt(vec2 p){
  vec2 d = uWind.xy;
  float a = vn((p - d * uWind.w * 2.8) * 0.055);
  float b = vn((p - d * uWind.w * 5.2) * 0.18 + 9.0);
  float g = smoothstep(0.22, 0.85, a) * 0.95 + b * 0.45;
  return d * g * uWind.z + vec2(-d.y, d.x) * (vn(p * 0.22 + uWind.w * 0.85) - 0.5) * 0.4 * uWind.z;
}
`;

export const FRAG = /* glsl */ `
// real-running-jeju GGX PBR 조명 (하늘빛 프레넬 반사 + 태양 정반사 + 부드러운 림라이트)
vec3 litLeaf(vec3 alb, vec3 N, vec3 P, float rough, float ao, float sh, float tr, float f0){
  vec3 V = normalize(uCam - P);
  vec3 L = uSun;
  vec3 H = normalize(V + L);
  float nl = dot(N, L);
  float nv = max(dot(N, V), 1e-3);
  float nh = max(dot(N, H), 0.0);
  float lh = max(dot(L, H), 0.0);
  float a = max(rough * rough, 0.004);
  float a2 = a * a;
  vec3 S = uSunC * sh;
  vec3 c = alb / PI * S * max(nl, 0.0);
  if (tr > 0.0) {
    float b = max(-nl, 0.0) * 0.65 + pow(max(dot(-V, L), 0.0), 5.0) * 0.75 * (1.0 - max(nl, 0.0));
    c += alb * vec3(1.12, 1.10, 0.58) / PI * S * b * tr * 1.5;
  }
  float D = a2 / (PI * sq(nh * nh * (a2 - 1.0) + 1.0));
  float k = a * 0.5;
  float G = 0.25 / max((nv * (1.0 - k) + k) * (max(nl, 0.0) * (1.0 - k) + k), 1e-3);
  float F = f0 + (1.0 - f0) * pow(1.0 - lh, 5.0);
  c += S * max(nl, 0.0) * min(D * G, 36.0) * F;
  c += alb * ambient(N) * ao;
  vec3 R = reflect(-V, N);
  float Fr = (f0 + (max(1.0 - rough, f0) - f0) * pow(1.0 - nv, 5.0)) * (1.0 - 0.58 * rough);
  float so = clamp(ao * ao * 1.4 - 0.2, 0.0, 1.0);
  float ro = smoothstep(0.2, 0.72, rough);
  float fk = Fr * so * step(-0.35, R.y);
  if (ro >= 1.0) c += ambient(R) * fk;
  else c += mix(sky(normalize(vec3(R.x, max(R.y, 0.03), R.z))), ambient(R), ro) * fk;
  return c;
}
vec3 lit(vec3 alb, vec3 N, vec3 P, float rough, float ao, float sh, float f0){
  return litLeaf(alb, N, P, rough, ao, sh, 0.0, f0);
}
// real-running-jeju 물리 원근 대기 안개 air(): 먼 화구벽과 지형이 하늘빛 공기에 자연스럽게 잠김
vec3 air(vec3 c, vec3 P){
  vec3 d = P - uCam;
  float l = length(d);
  d /= max(l, 1e-4);
  float hh = exp(-max(0.5 * (P.y + uCam.y), 0.0) / 700.0);
  vec3 b = (vec3(5.8, 13.5, 33.1) * 5.2e-5 * uFog.y + uFog.x) * hh;
  vec3 t = exp(-b * max(l - 14.0, 0.0));
  vec3 hSky = sky(normalize(vec3(d.x, max(d.y, 0.025), d.z)));
  return c * t + hSky * (1.0 - t);
}
vec3 fogAir(vec3 c, vec3 P){
  return air(c, P);
}
// real-running-jeju 안전 모드 ACESFilmic 톤매핑 + 정확한 sRGB 감마 (후처리 체인 없이 Intel Iris Xe TDR 완전 회피)
vec3 film(vec3 c){
  const mat3 A = mat3(
    0.59719, 0.07600, 0.02840,
    0.35458, 0.90834, 0.13383,
    0.04823, 0.01566, 0.83777
  );
  const mat3 B = mat3(
    1.60475, -0.10208, -0.00327,
    -0.53108, 1.10813, -0.07276,
    -0.07367, -0.00605, 1.07602
  );
  c = A * (c * uEx);
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  c = clamp(B * c, 0.0, 1.0);
  return mix(12.92 * c, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
`;

export function mat(o) {
  const vary = (o.vary || '').trim();
  const io = (dir) =>
    vary
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) =>
        (s.startsWith('flat') ? 'flat ' + dir + ' ' + s.slice(5) : dir + ' ' + s) + ';'
      )
      .join('\n');

  return new T.ShaderMaterial({
    name: o.name || 'jejurox-mat',
    glslVersion: T.GLSL3,
    side: o.side ?? T.FrontSide,
    uniforms: { ...U, ...(o.uniforms || {}) },
    vertexShader: `${GLSL}
out vec3 vP, vN;
${io('out')}
${o.vert || 'void vert(inout vec3 P, inout vec3 N){}'}
void main(){
  vec4 wp = vec4(position, 1.0);
  vec3 wn = normal;
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
    wn = mat3(instanceMatrix) * wn;
  #endif
  vP = (modelMatrix * wp).xyz;
  vN = normalize(mat3(modelMatrix) * wn);
  vert(vP, vN);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  ${o.post || ''}
}`,
    fragmentShader: `${GLSL}${FRAG}
in vec3 vP, vN;
${io('in')}
layout(location = 0) out vec4 oC;
${o.alpha || ''}
${o.frag}
void main(){
  ${
    o.alpha
      ? `float A = alpha();
  if (A < 0.42) discard;`
      : 'float A = 1.0;'
  }
  vec4 c = frag();
  c.rgb = max(c.rgb, vec3(0.0));
  ${o.noAir ? '' : 'c.rgb = air(c.rgb, vP);'}
  c.rgb = film(min(c.rgb, vec3(600.0)));
  oC = vec4(c.rgb, ${o.transparent ? 'c.a' : 'A'});
}`,
    transparent: !!o.transparent,
    depthWrite: o.depthWrite ?? true,
    depthTest: o.depthTest ?? true,
    toneMapped: false,
  });
}

// 중복 텍스처 로드 방지: URL 기준 단일 캐시 Map
const TEX_CACHE = new Map();

export function tex(url, opts = {}) {
  const key = `${url}|${opts.srgb ? 1 : 0}|${opts.repeat === false ? 0 : 1}`;
  if (TEX_CACHE.has(key)) return TEX_CACHE.get(key);

  const p = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Texture fetch failed (${res.status}): ${url}`);
    const blob = await res.blob();
    const img = await createImageBitmap(blob, { imageOrientation: 'flipY' });
    const t = new T.Texture(img);
    t.colorSpace = opts.srgb ? T.SRGBColorSpace : T.NoColorSpace;
    t.wrapS = t.wrapT = opts.repeat === false ? T.ClampToEdgeWrapping : T.RepeatWrapping;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.magFilter = T.LinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  })().catch((err) => {
    TEX_CACHE.delete(key);
    throw err;
  });

  TEX_CACHE.set(key, p);
  return p;
}
