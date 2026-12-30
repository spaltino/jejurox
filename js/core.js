// 제주록스(JEJUROX) 경량 공통 코어: 단일 텍스처 캐시, 공통 조명 유니폼, 셰이더 빌더
import * as T from 'three';
export { T };

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const ASSET_V = '3';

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

// 절차적 잡음 텍스처 1회 생성 (재사용)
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
  const n2 = cfg(new T.DataTexture(fill(16384), 128, 128)); // 128x128 경량
  const n3 = cfg(new T.Data3DTexture(fill(32768), 32, 32, 32)); // 32^3 경량
  return [n2, n3];
}

const [N2, N3] = makeNoiseTextures();
const v = (value) => ({ value });

export const U = {
  uT: v(0),
  uCam: v(new T.Vector3(0, 5, 10)),
  uSun: v(new T.Vector3(0.55, 0.72, 0.42).normalize()),
  uSunC: v(new T.Color(2.55, 2.38, 2.12)),
  uSkyTop: v(new T.Color(0.24, 0.50, 0.82)),
  uSkyHor: v(new T.Color(0.68, 0.82, 0.92)),
  uGndCol: v(new T.Color(0.22, 0.25, 0.24)),
  uWind: v(new T.Vector4(-0.8, -0.6, 0.9, 0)),
  uN2: v(N2),
  uN3: v(N3),
};

// 러너 셰이더 및 wear.js와 호환되는 경량 GLSL 공통 헤더
export const GLSL = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
#define PI 3.14159265
uniform float uT;
uniform vec3 uCam, uSun, uSunC, uSkyTop, uSkyHor, uGndCol;
uniform vec4 uWind;
uniform sampler2D uN2;
uniform sampler3D uN3;

float sq(float x){ return x * x; }
float vn(vec2 p){
  vec2 i = floor(p), f = p - i;
  return textureLod(uN2, (i + f * f * (3. - 2. * f) + .5) / 128., 0.).r;
}
float vn3(vec3 p){
  vec3 i = floor(p), f = p - i;
  return textureLod(uN3, (i + f * f * (3. - 2. * f) + .5) / 32., 0.).r;
}
vec3 sky(vec3 d){
  float h = clamp(d.y * 0.5 + 0.5, 0., 1.);
  return mix(uSkyHor, uSkyTop, pow(clamp(d.y, 0., 1.), 0.55));
}
vec3 ambient(vec3 n){
  float k = clamp(n.y * 0.5 + 0.5, 0., 1.);
  return mix(uGndCol, mix(uSkyHor, uSkyTop, 0.45), k) * 0.85;
}
`;

export const FRAG = /* glsl */ `
vec3 lit(vec3 alb, vec3 N, vec3 P, float rough, float ao, float sh, float f0){
  vec3 V = normalize(uCam - P);
  vec3 L = uSun;
  vec3 H = normalize(V + L);
  float nl = max(dot(N, L), 0.0);
  float nv = max(dot(N, V), 1e-3);
  float nh = max(dot(N, H), 0.0);
  float lh = max(dot(L, H), 0.0);
  float a = max(rough * rough, 0.015);
  float a2 = a * a;
  vec3 S = uSunC * sh;
  vec3 diff = alb / PI * S * nl;
  float D = a2 / (PI * sq(nh * nh * (a2 - 1.0) + 1.0));
  float k = a * 0.5;
  float G = 0.25 / max((nv * (1.0 - k) + k) * (nl * (1.0 - k) + k), 1e-3);
  float F = f0 + (1.0 - f0) * pow(1.0 - lh, 5.0);
  vec3 spec = S * nl * min(D * G, 20.0) * F;
  vec3 amb = alb * ambient(N) * ao;
  vec3 R = reflect(-V, N);
  float Fr = (f0 + (max(1.0 - rough, f0) - f0) * pow(1.0 - nv, 5.0)) * (1.0 - 0.65 * rough);
  amb += sky(normalize(vec3(R.x, max(R.y, 0.04), R.z))) * Fr * ao * 0.35;
  return diff + spec + amb;
}
vec3 fogAir(vec3 c, vec3 P){
  float d = length(P - uCam);
  float f = 1.0 - exp(-d * 0.0022);
  return mix(c, uSkyHor * 0.92, clamp(f, 0.0, 0.65));
}
vec3 aces(vec3 x){
  x *= 0.85;
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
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
  vP = (modelMatrix * vec4(position, 1.0)).xyz;
  vN = normalize(mat3(modelMatrix) * normal);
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
  if (A < 0.45) discard;`
      : 'float A = 1.0;'
  }
  vec4 c = frag();
  c.rgb = max(c.rgb, vec3(0.0));
  c.rgb = fogAir(c.rgb, vP);
  c.rgb = pow(aces(c.rgb), vec3(1.0 / 2.2));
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
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  })().catch((err) => {
    TEX_CACHE.delete(key);
    throw err;
  });

  TEX_CACHE.set(key, p);
  return p;
}

export function getLoadedTextureCount() {
  return TEX_CACHE.size;
}
