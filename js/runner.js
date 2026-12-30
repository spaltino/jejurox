// 제주록스(JEJUROX) 3D 러너 로더 & 종목별 자세 애니메이터
// assets/runner/* + js/cast.js + js/wear.js 재사용, 중복 로드 완전 차단(캐시)
import { T, Q, ASSET_V, mat, tex, clamp, lerp, smooth } from './core.js';
import { CAST, WHO, whoOf } from './cast.js';
import { wearOf } from './wear.js';
import { unpackRunner, unpackRunner2 } from './unpack-runner.js';
import { getSoftShadowTexture } from './arena-textures.js';

const ROOT = new URL('../assets/runner/', import.meta.url).href;
const VQ = `?v=${ASSET_V}`;
const G2 = Math.PI / 180;
const XLA = 31, XLF = 32, XRA = 33, XRF = 34, XT = 35, NT = 4, NB = XT + NT;

// 사원수/벡터 유틸
const qmul = (o, i, a, j, b, k) => {
  const ax = a[j], ay = a[j + 1], az = a[j + 2], aw = a[j + 3];
  const bx = b[k], by = b[k + 1], bz = b[k + 2], bw = b[k + 3];
  o[i] = aw * bx + ax * bw + ay * bz - az * by;
  o[i + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[i + 2] = aw * bz + ax * by - ay * bx + az * bw;
  o[i + 3] = aw * bw - ax * bx - ay * by - az * bz;
};
const qrot = (o, i, q, j, x, y, z) => {
  const a = q[j], b = q[j + 1], c = q[j + 2], w = q[j + 3];
  const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  o[i] = x + w * tx + b * tz - c * ty;
  o[i + 1] = y + w * ty + c * tx - a * tz;
  o[i + 2] = z + w * tz + a * ty - b * tx;
};
const axis = (o, x, y, z, a) => {
  const s = Math.sin(a * 0.5);
  o[0] = x * s; o[1] = y * s; o[2] = z * s; o[3] = Math.cos(a * 0.5);
  return o;
};
const fromTo = (o, ax, ay, az, bx, by, bz) => {
  const la = Math.hypot(ax, ay, az) || 1, lb = Math.hypot(bx, by, bz) || 1;
  ax /= la; ay /= la; az /= la; bx /= lb; by /= lb; bz /= lb;
  const w = 1 + ax * bx + ay * by + az * bz;
  const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
  const l = Math.hypot(x, y, z, w) || 1;
  o[0] = x / l; o[1] = y / l; o[2] = z / l; o[3] = w / l;
  return o;
};
const T0 = new Float32Array(4), T1 = new Float32Array(4), V0 = new Float32Array(3), V1 = new Float32Array(3);

const cadence = (v) =>
  v < 2.2
    ? 0.88 * Math.sqrt(Math.max(0.05, v / 1.17))
    : lerp(0.88 * Math.sqrt(v / 1.17), 1.36 + (v - 3.3) * 0.079 + Math.max(0, v - 6.5) * 0.09, smooth(2.2, 3.2, v));

const warp = (p, c, c1) => {
  p -= Math.floor(p);
  let o = 0;
  if (p >= 0.5) { p -= 0.5; o = 0.5; }
  const s0 = c1 / c, s1 = (0.5 - c1) / (0.5 - c), m = (2 * s0 * s1) / (s0 + s1);
  const H = (t, h, a, b) => {
    const t2 = t * t, t3 = t2 * t;
    return (-2 * t3 + 3 * t2) * b + (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * h * m + (t3 - t2) * h * m;
  };
  return o + (p < c ? H(p / c, c, 0, c1) : H((p - c) / (0.5 - c), 0.5 - c, c1, 0.5));
};

// 러너 자산 단일 캐시 (중복 fetch / 중복 텍스처 / 중복 언팩 방지)
const RUNNER_CACHE = new Map();

async function fetchBin(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Runner binary load failed (${res.status}): ${url}`);
  return res.arrayBuffer();
}

// 2단계 지연 로딩 큐: 레이스 시작 직후(1단계 2명 로드 완료 후) 일괄 실행
const PENDING_STAGE2 = [];
export function flushStage2Loads() {
  if (!PENDING_STAGE2.length) return;
  const tasks = PENDING_STAGE2.splice(0, PENDING_STAGE2.length);
  const run = () => tasks.forEach((fn) => fn());
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(() => setTimeout(run, 350), { timeout: 1200 });
  } else {
    setTimeout(run, 450);
  }
}

export function loadRunnerData(id) {
  id = whoOf(id);
  if (RUNNER_CACHE.has(id)) return RUNNER_CACHE.get(id);

  const p = (async () => {
    const dir = ROOT + id + '/';
    // 1단계 로딩: 모바일 / ?q=lo 는 축소 텍스처(_s), PC는 고해상도 텍스처 분기
    const suffix = Q.lo ? '_s' : '';
    const [binBuf, skin, headTex] = await Promise.all([
      fetchBin(dir + 'runner.bin' + VQ),
      tex(dir + `skin${suffix}.webp` + VQ, { srgb: true }),
      tex(dir + `head${suffix}.webp` + VQ, { srgb: true }),
    ]);

    const { J, F, geo: L, clips: rawClips, rows, D } = await unpackRunner(binBuf, { id });
    const hair = L.hair ? await tex(dir + 'hair.webp' + VQ, { repeat: false }) : null;

    const geo = {};
    for (const k in L) {
      const g = L[k];
      const at = (a, n, nm = false) => new T.BufferAttribute(a, n, nm);
      const att = {
        position: at(g.position, 3),
        normal: at(g.normal, 4, true),
        uv: at(g.uv, 2),
        bi: at(g.bi, 4),
        bw: at(g.bw, 4, true),
        ac: at(g.ac, 4, true),
        ae: at(g.ae, 4),
      };
      geo[k] = {};
      for (const lv of ['hi', 'lo']) {
        if (!g[lv]) continue;
        const bg = new T.BufferGeometry();
        for (const name in att) bg.setAttribute(name, att[name]);
        bg.setIndex(at(g[lv], 1));
        bg.boundingSphere = new T.Sphere(new T.Vector3(0, 0.95, 0), 1.7);
        geo[k][lv] = bg;
      }
    }

    const clips = {};
    J.clips.forEach((c, i) => {
      clips[c.n] = { ...c, ...rawClips[i] };
    });

    const vat = new T.DataTexture(D, 1024, rows * J.vat.nf, T.RGBAIntegerFormat, T.UnsignedShortType);
    vat.internalFormat = 'RGBA16UI';
    vat.minFilter = vat.magFilter = T.NearestFilter;
    vat.generateMipmaps = false;
    vat.unpackAlignment = 4;
    vat.needsUpdate = true;

    // 2단계 지연 로딩 등록: 1단계 2명 로드 완료 후 flushStage2Loads()에서 백그라운드 로드
    PENDING_STAGE2.push(() => {
      fetchBin(dir + 'runner2.bin' + VQ)
        .then((b2) => unpackRunner2(b2, { id }))
        .then((m) => {
          if (m && m.D) {
            vat.image.data = m.D;
            vat.needsUpdate = true;
          }
        })
        .catch(() => {});
    });

    const g = [F[0], F[1], F[2]];
    return {
      J,
      geo,
      clips,
      vat,
      rows,
      skin,
      hair,
      HD: {
        hue: [F[7], F[8], F[9]],
        body: g.map((x) => F[3] / x),
        tone: [F[3], F[3], F[3]],
        tex: headTex,
      },
    };
  })().catch((err) => {
    RUNNER_CACHE.delete(id);
    throw err;
  });

  RUNNER_CACHE.set(id, p);
  return p;
}

// ---- 경량 듀얼 쿼터니언 스키닝 셰이더 ----
const SK = /* glsl */ `
in vec4 bi, bw, ac, ae;
uniform vec4 uB[${NB * 2}];
vec3 qr(vec4 q, vec3 v){ vec3 t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
vec3 dt3(vec4 r, vec4 d){ return 2.0 * (r.w * d.xyz - d.w * r.xyz + cross(r.xyz, d.xyz)); }
void skin(inout vec3 p, inout vec3 n){
  vec4 R = vec4(0.0), D = vec4(0.0), f = uB[int(bi.x + 0.5) * 2];
  vec3 lp = vec3(0.0), ln = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float w = bw[i];
    if (w <= 0.0) continue;
    int k = int(bi[i] + 0.5) * 2;
    vec4 r = uB[k], d = uB[k + 1];
    lp += (qr(r, p) + dt3(r, d)) * w;
    ln += qr(r, n) * w;
    if (dot(f, r) < 0.0) w = -w;
    R += r * w;
    D += d * w;
  }
  float l = 1.0 / max(length(R), 1e-5);
  R *= l; D *= l;
  p = mix(lp, qr(R, p) + dt3(R, D), 0.65);
  n = normalize(mix(normalize(ln), qr(R, n), 0.65));
}
void put(vec3 p, vec3 n, out vec3 P, out vec3 N){
  P = (modelMatrix * vec4(p, 1.0)).xyz;
  N = normalize(mat3(modelMatrix) * n);
}
`;

const FR = /* glsl */ `
float fade(float w, float px){ return 1.0 - smoothstep(0.25, 0.7, px / max(w, 1e-4)); }
vec3 rimLight(vec3 N, vec3 P, float ao, float k){
  vec3 V = normalize(uCam - P);
  float f = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
  return k * f * (ambient(N) * ao * 0.6 + uSunC * 0.14);
}
`;

const MATS = {
  cloth: (d) => ({
    name: 'jejurox-cloth',
    side: T.DoubleSide,
    uniforms: {
      ...d.un,
      ...d.wear.un,
      uVT: { value: d.D.vat },
      uVF: d.vf,
      uVW: d.vw,
      uRow: { value: d.D.rows },
    },
    vary: 'vec3 vR; vec4 vC; vec2 vS; float vA;',
    vert: `${SK}
uniform vec4 uY;
precision highp usampler2D;
uniform usampler2D uVT;
uniform vec4 uVF[4];
uniform float uVW[4];
uniform int uRow;
void grab(int i, float f, float w, inout vec3 o, inout vec3 n, inout float a){
  uvec4 t = texelFetch(uVT, ivec2(i & 1023, int(f + 0.5) * uRow + (i >> 10)), 0);
  o += w * (vec3(t.xyz & 4095u) - 2048.0) * 0.00025;
  a += w * float((t.x >> 12) | ((t.y >> 12) << 4)) / 255.0;
  vec2 e = vec2(float(t.w & 255u), float(t.w >> 8)) / 127.5 - 1.0;
  vec3 m = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  float q = max(-m.z, 0.0);
  m.xy += mix(vec2(q), vec2(-q), greaterThanEqual(m.xy, vec2(0.0)));
  n += w * normalize(m);
}
void vert(inout vec3 P, inout vec3 N){
  int i = int(uv.x + 0.5);
  vec3 o = vec3(0.0), n = vec3(0.0);
  float a = 0.0;
  for (int k = 0; k < 4; k++) {
    float w = uVW[k];
    if (w <= 0.003) continue;
    grab(i, uVF[k].x, w * (1.0 - uVF[k].z), o, n, a);
    if (uVF[k].z > 0.003) grab(i, uVF[k].y, w * uVF[k].z, o, n, a);
  }
  n = normalize(n);
  vec3 p = position + o - n * uv.y;
  if (uv.y > 0.0022) n = -n;
  vR = position;
  vC = vec4(ac.rgb, ae.x);
  vS = (ae.zw / 255.0 - 0.5) * 0.06;
  vA = uv.y > 0.0022 ? a * 0.75 : a;
  skin(p, n);
  put(p, n, P, N);
}`,
    frag: `${FR}
uniform vec4 uY;
${d.wear.glsl}
vec4 frag(){
  vec3 N = normalize(vN);
  bool bk = !gl_FrontFacing;
  if (bk) N = -N;
  float px = length(fwidth(vR)) * 1000.0;
  float sho = step(0.5, vC.z), hem = vC.x * 0.06, nk = vC.y * 0.06;
  vec3 alb = dye(vR, sho, step(0.0, vS.x), hem, nk, px);
  alb *= 0.96 + 0.05 * vn3(vR * 22.0);
  float ao = mix(0.65, 1.0, vA * (bk ? 0.65 : 1.0));
  vec3 c = lit(alb, N, vP, 0.72, ao, 1.0, 0.035);
  c += rimLight(N, vP, ao, 0.06) * (0.3 + alb);
  return vec4(c, 1.0);
}`,
  }),
  skin: (d) => ({
    name: 'jejurox-skin',
    uniforms: {
      ...d.un,
      uTx: { value: d.D.skin },
      uTone: { value: new T.Vector3(...d.D.HD.body) },
    },
    vary: 'vec3 vR; vec4 vC; float vA; vec2 vU;',
    vert: `${SK}
void vert(inout vec3 P, inout vec3 N){
  vec3 p = position, n = normal;
  vR = p; vC = ac; vA = ae.y / 255.0; vU = uv;
  skin(p, n);
  put(p, n, P, N);
}`,
    frag: `${FR}
uniform sampler2D uTx;
uniform vec3 uTone;
vec4 frag(){
  vec3 N = normalize(vN);
  vec3 t = texture(uTx, vU).rgb * uTone;
  vec3 alb = mix(vec3(dot(t, vec3(0.33))), t, 0.88) * vec3(0.95, 0.88, 0.81);
  float sc = smoothstep(0.25, 0.9, vC.x);
  alb = mix(alb, vec3(0.014, 0.012, 0.011), sc * 0.96);
  float ao = mix(0.6, 1.0, vA);
  vec3 c = lit(alb, N, vP, 0.72, ao, 1.0, 0.025);
  c += rimLight(N, vP, ao, 0.05) * vec3(1.0, 0.9, 0.82);
  return vec4(c, 1.0);
}`,
  }),
  head: (d) => ({
    name: 'jejurox-head',
    side: T.DoubleSide,
    uniforms: {
      ...d.un,
      uTx: { value: d.D.HD.tex },
      uTone: { value: new T.Vector3(...d.D.HD.tone) },
      uHue: { value: new T.Vector3(...d.D.HD.hue) },
      uBody: { value: new T.Vector3(...d.D.HD.body) },
    },
    vary: 'vec3 vR; vec4 vC; float vA; vec2 vU; float vF;',
    vert: `${SK}
void vert(inout vec3 P, inout vec3 N){
  vec3 p = position, n = normal;
  vR = p; vC = ac; vA = ae.y / 255.0; vU = uv; vF = ae.z / 255.0;
  skin(p, n);
  put(p, n, P, N);
}`,
    frag: `${FR}
uniform sampler2D uTx;
uniform vec3 uTone, uBody, uHue;
vec4 frag(){
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 t = texture(uTx, vU).rgb;
  float l = dot(t, vec3(0.333)), m = 0.40;
  t = mix(t, l * uHue, smoothstep(0.24, 0.42, l) * 0.85 * vF);
  t *= l > m ? (m + (l - m) * 0.15) / l : 1.0;
  t *= mix(vec3(1.0), uTone, smoothstep(0.03, 0.12, dot(t, vec3(0.333))));
  t = mix(t, pow(vC.rgb, vec3(2.2)) * uBody, vC.a);
  vec3 alb = mix(vec3(dot(t, vec3(0.33))), t, 0.88) * vec3(0.95, 0.88, 0.81);
  float ao = mix(0.65, 1.0, vA);
  vec3 c = lit(alb, N, vP, 0.72, ao, 1.0, 0.025);
  c += rimLight(N, vP, ao, 0.05);
  return vec4(c, 1.0);
}`,
  }),
  gear: (d) => ({
    name: 'jejurox-gear',
    side: T.DoubleSide,
    uniforms: d.un,
    vary: 'vec4 vC; vec4 vE;',
    vert: `${SK}
void vert(inout vec3 P, inout vec3 N){
  vec3 p = position, n = normal;
  vC = ac; vE = vec4(ae.x, ae.yzw / 255.0);
  skin(p, n);
  put(p, n, P, N);
}`,
    frag: `${FR}
vec3 lin(vec3 c){ return c * c * (c * 0.305 + 0.682) + c * 0.0125; }
vec4 frag(){
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 alb = lin(vC.rgb);
  float ro = clamp(vC.a, 0.3, 0.95);
  float ao = mix(0.6, 1.0, vE.y);
  vec3 c = lit(alb, N, vP, ro, ao, 1.0, 0.04);
  return vec4(c, 1.0);
}`,
  }),
  hair: (d) => ({
    name: 'jejurox-hair',
    side: T.DoubleSide,
    uniforms: {
      ...d.un,
      uHr: { value: d.D.hair },
      uHair: { value: new T.Vector4(...d.D.J.hair, d.D.J.cards ? 0.13 : 0.42) },
      uBrow: { value: new T.Vector4(...d.D.J.brow) },
    },
    vary: 'vec4 vE; vec2 vU;',
    vert: `${SK}
void vert(inout vec3 P, inout vec3 N){
  vec3 p = position, n = normal;
  vE = vec4(ae.x, ae.yzw / 255.0); vU = uv;
  if (ae.x > 7.5) {
    float s = vE.w * vE.w;
    p += vec3(sin(uT * 6.0 + vE.z * 50.0), 0.4 * sin(uT * 8.0 + vE.z * 80.0), 0.0) * 0.004 * s;
  }
  skin(p, n);
  put(p, n, P, N);
}`,
    alpha: `
uniform sampler2D uHr;
uniform vec4 uBrow;
float alpha(){
  vec4 t = texture(uHr, vU);
  int k = int(vE.x + 0.5);
  if (k == 2) return t.a * uBrow.w;
  if (k == 3) return t.a * ${d.D.J.brow[4].toFixed(3)};
  if (k == 9) return t.a * 1.4;
  return t.a * 1.15;
}`,
    frag: `${FR}
uniform vec4 uHair, uBrow;
vec4 frag(){
  vec3 N = normalize(vN);
  int ty = int(vE.x + 0.5);
  if (!gl_FrontFacing && ty < 8) N = -N;
  vec4 t = texture(uHr, vU);
  float v = ty == 5 ? 0.3 : t.r;
  vec3 alb = uHair.rgb * 0.45 * (0.45 + 1.15 * v);
  if (ty == 2 || ty == 3) alb = ty == 3 ? uBrow.rgb * 0.2 : uBrow.rgb;
  float ao = mix(0.6, 1.0, vE.y);
  vec3 c = lit(alb, N, vP, 0.72, ao, 1.0, 0.03);
  return vec4(c, 1.0);
}`,
  }),
};

export async function createRunner(whoId) {
  const who = whoOf(whoId || WHO);
  const D = await loadRunnerData(who);
  const mv_ = CAST[who].move || {};
  const C = D.clips;
  const BN = D.J.bones;
  const nb = 31;
  const idOf = (n) => BN.findIndex((b) => b[0] === n);
  const PA = BN.map((b) => b[1]);
  const H = BN.map((b) => [b[2], b[3], b[4]]);
  const TL = BN.map((b) => [b[5], b[6], b[7]]);

  const b = {};
  for (const n of ['Hips', 'LowerBack', 'Spine', 'Spine1', 'Neck', 'Neck1', 'Head']) b[n] = idOf(n);
  const LG = ['Left', 'Right'].map((s) => ({
    up: idOf(s + 'UpLeg'),
    lo: idOf(s + 'Leg'),
    ft: idOf(s + 'Foot'),
    to: idOf(s + 'ToeBase'),
    sh: idOf(s + 'Shoulder'),
    ar: idOf(s + 'Arm'),
    fa: idOf(s + 'ForeArm'),
    ha: idOf(s + 'Hand'),
  }));
  const kids = PA.map((_, i) => {
    const r = [i];
    for (let j = i + 1; j < nb; j++) if (r.includes(PA[j])) r.push(j);
    return r;
  });

  const group = new T.Group();
  group.name = `runner-${who}`;
  const uB = { value: Array.from({ length: NB * 2 }, () => new T.Vector4(0, 0, 0, 1)) };
  const vf = { value: Array.from({ length: 4 }, () => new T.Vector4()) };
  const vw = { value: [1, 0, 0, 0] };
  const d = {
    D,
    un: { uB, uY: { value: new T.Vector4(...D.J.y) } },
    vf,
    vw,
    wear: wearOf(CAST[who].wear, D),
  };

  const lv = Q.lo ? 'lo' : 'hi';
  const meshes = [];
  for (const k of ['skin', 'cloth', 'gear', 'head', 'hair']) {
    const GE = D.geo[k];
    if (!GE || (k === 'hair' && !D.hair)) continue;
    const spec = MATS[k](d);
    const geom = GE[k === 'cloth' ? 'hi' : lv] || GE.hi || GE.lo;
    const m = new T.Mesh(geom, mat(spec));
    m.name = spec.name;
    m.frustumCulled = false;
    group.add(m);
    meshes.push(m);
  }

  // 러너 발밑 접지 그림자 (부드러운 방사형 그라데이션 텍스처 공유)
  const shGeo = new T.PlaneGeometry(1.18, 1.18);
  shGeo.rotateX(-Math.PI / 2);
  const shMat = new T.MeshBasicMaterial({
    map: getSoftShadowTexture(),
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const blobShadow = new T.Mesh(shGeo, shMat);
  blobShadow.position.y = 0.024;
  group.add(blobShadow);

  // 손/어깨에 붙이는 종목별 소품 (감귤 콘테이너, 화산송이 샌드백 등)
  const propsGroup = new T.Group();
  group.add(propsGroup);

  const R = new Float32Array(NB * 4);
  const P = new Float32Array(NB * 3);
  const root = new Float32Array(3);
  let phase = 0.1, vel = 0, time = 0, tired = 0;

  const addClip = (c, ph, w) => {
    if (!c || w <= 0.002) return;
    const lp = c.n[0] !== 'j' || c.n === 'jog';
    const n = c.nf;
    let a = 0, e = 0, f = 0;
    if (n > 4) {
      if (lp) {
        ph -= Math.floor(ph);
        f = ph * n;
        a = f | 0;
        f -= a;
        a %= n;
        e = (a + 1) % n;
      } else {
        f = clamp(ph, 0, 1) * (n - 1);
        a = Math.min(f | 0, n - 2);
        e = a + 1;
        f -= a;
      }
    }
    const q = c.q, i0 = a * 124, i1 = e * 124;
    const wa = (w * (1 - f)) / 32767, wb = (w * f) / 32767;
    for (let i = 0; i < 124; i += 4) {
      const x = q[i0 + i], y = q[i0 + i + 1], z = q[i0 + i + 2], u = q[i0 + i + 3];
      const x1 = q[i1 + i], y1 = q[i1 + i + 1], z1 = q[i1 + i + 2], u1 = q[i1 + i + 3];
      const s = x * R[i] + y * R[i + 1] + z * R[i + 2] + u * R[i + 3] < 0 ? -1 : 1;
      const s1 = (x * x1 + y * y1 + z * z1 + u * u1 < 0 ? -1 : 1) * s;
      R[i] += x * wa * s + x1 * wb * s1;
      R[i + 1] += y * wa * s + y1 * wb * s1;
      R[i + 2] += z * wa * s + z1 * wb * s1;
      R[i + 3] += u * wa * s + u1 * wb * s1;
    }
    for (let k = 0; k < 3; k++) root[k] += w * (c.r[a * 3 + k] * (1 - f) + c.r[e * 3 + k] * f);
  };

  const norm4 = () => {
    for (let i = 0; i < 124; i += 4) {
      const l = 1 / (Math.hypot(R[i], R[i + 1], R[i + 2], R[i + 3]) || 1);
      R[i] *= l; R[i + 1] *= l; R[i + 2] *= l; R[i + 3] *= l;
    }
  };
  const rotB = (k, q) => {
    if (k < 0) return;
    for (const j of kids[k]) qmul(R, j * 4, q, 0, R, j * 4);
  };
  const bend = (k, x, y, z, a) => {
    if (a && k >= 0) rotB(k, axis(T0, x, y, z, a));
  };
  const fk = () => {
    for (let i = 0; i < nb; i++) {
      const q = PA[i];
      if (q < 0) {
        P[i * 3] = root[0]; P[i * 3 + 1] = root[1]; P[i * 3 + 2] = root[2];
      } else {
        qrot(V0, 0, R, q * 4, H[i][0] - H[q][0], H[i][1] - H[q][1], H[i][2] - H[q][2]);
        for (let k = 0; k < 3; k++) P[i * 3 + k] = P[q * 3 + k] + V0[k];
      }
    }
  };

  const conj = (o, q, i) => { o[0] = -q[i]; o[1] = -q[i + 1]; o[2] = -q[i + 2]; o[3] = q[i + 3]; };
  const twist = (q, a) => {
    const e = q[0] * a[0] + q[1] * a[1] + q[2] * a[2], w = q[3], l = Math.hypot(e, w) || 1;
    return 2 * Math.atan2(e / l, w / l);
  };
  const nax = (B) => {
    const x = TL[B][0] - H[B][0], y = TL[B][1] - H[B][1], z = TL[B][2] - H[B][2];
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  };
  const AX = LG.map((L) => ({ a: nax(L.ar), f: nax(L.fa) }));
  const wrap = (a) => {
    a %= 2 * Math.PI;
    return a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a;
  };
  const HH = [...H, H[LG[0].ar], H[LG[0].fa], H[LG[1].ar], H[LG[1].fa]];
  const TJ = D.J.tail && D.J.tail.length ? D.J.tail : null;
  for (let i = 0; i < NT; i++) HH[XT + i] = TJ ? TJ[i] : H[b.Head];

  // 간단한 묶은 머리 따라가기
  const tp = new Float32Array(15);
  const updateTail = (sp) => {
    const hd = b.Head * 4;
    if (!TJ) {
      for (let i = 0; i < NT; i++) {
        for (let k = 0; k < 4; k++) R[(XT + i) * 4 + k] = R[hd + k];
        for (let k = 0; k < 3; k++) P[(XT + i) * 3 + k] = P[b.Head * 3 + k];
      }
      return;
    }
    qrot(V0, 0, R, hd, TJ[0][0] - H[b.Head][0], TJ[0][1] - H[b.Head][1], TJ[0][2] - H[b.Head][2]);
    const bx = P[b.Head * 3] + V0[0], by = P[b.Head * 3 + 1] + V0[1], bz = P[b.Head * 3 + 2] + V0[2];
    for (let i = 0; i < 5; i++) {
      qrot(V1, 0, R, hd, TJ[i][0] - TJ[0][0], TJ[i][1] - TJ[0][1], TJ[i][2] - TJ[0][2]);
      const sway = Math.sin(time * 7 + i * 0.7) * 0.015 * i * (0.3 + Math.min(1, sp * 0.15));
      tp[i * 3] = bx + V1[0] + sway;
      tp[i * 3 + 1] = by + V1[1] - 0.01 * i;
      tp[i * 3 + 2] = bz + V1[2] - Math.min(0.06, sp * 0.008) * i;
    }
    for (let i = 0; i < NT; i++) {
      const k = i * 3;
      qrot(V0, 0, R, hd, TJ[i + 1][0] - TJ[i][0], TJ[i + 1][1] - TJ[i][1], TJ[i + 1][2] - TJ[i][2]);
      fromTo(T1, V0[0], V0[1], V0[2], tp[k + 3] - tp[k], tp[k + 4] - tp[k + 1], tp[k + 5] - tp[k + 2]);
      qmul(R, (XT + i) * 4, T1, 0, R, hd);
      for (let j = 0; j < 3; j++) P[(XT + i) * 3 + j] = tp[k + j];
    }
  };

  const sendBones = () => {
    for (let k = 0; k < 2; k++) {
      const L = LG[k], xa = k ? XRA : XLA, xf = k ? XRF : XLF;
      conj(T0, R, L.sh * 4); qmul(T0, 0, T0, 0, R, L.ar * 4);
      let a = wrap(twist(T0, AX[k].a));
      axis(T1, ...AX[k].a, -a * 0.65); qmul(R, xa * 4, R, L.ar * 4, T1, 0);
      conj(T0, R, L.fa * 4); qmul(T0, 0, T0, 0, R, L.ha * 4);
      a = wrap(twist(T0, AX[k].f));
      axis(T1, ...AX[k].f, a * 0.62); qmul(R, xf * 4, R, L.fa * 4, T1, 0);
      for (let j = 0; j < 3; j++) {
        P[xa * 3 + j] = P[L.ar * 3 + j];
        P[xf * 3 + j] = P[L.fa * 3 + j];
      }
    }
    const U_ = uB.value;
    for (let i = 0; i < NB; i++) {
      const h = HH[i];
      qrot(V0, 0, R, i * 4, h[0], h[1], h[2]);
      const x = P[i * 3] - V0[0], y = P[i * 3 + 1] - V0[1], z = P[i * 3 + 2] - V0[2];
      const q0 = R[i * 4], q1 = R[i * 4 + 1], q2 = R[i * 4 + 2], q3 = R[i * 4 + 3];
      U_[i * 2].set(q0, q1, q2, q3);
      U_[i * 2 + 1].set(
        0.5 * (x * q3 + y * q2 - z * q1),
        0.5 * (y * q3 - x * q2 + z * q0),
        0.5 * (z * q3 + x * q1 - y * q0),
        0.5 * (-x * q0 - y * q1 - z * q2)
      );
    }
  };

  const VC = D.J.vat.clips;
  const setClothVAT = (clipName, ph) => {
    const entry = VC[clipName] || VC.idle;
    const [at, n] = entry;
    let a = 0, e = 0, f = 0;
    if (n > 1) {
      f = (ph - Math.floor(ph)) * n;
      a = f | 0;
      f -= a;
      a %= n;
      e = (a + 1) % n;
    }
    vw.value[0] = 1; vw.value[1] = 0; vw.value[2] = 0; vw.value[3] = 0;
    vf.value[0].set(at + a, at + e, f, 0);
  };

  const applyStationPose = (pose, param = 0, param2 = 0) => {
    const L = LG[0], R_ = LG[1];
    if (pose === 'skierg') {
      // param: 0(팔 위로) ~ 1(아래로 강하게 당김)
      const p = clamp(param, 0, 1);
      bend(b.LowerBack, 1, 0, 0, lerp(-8, 36, p) * G2);
      bend(b.Spine, 1, 0, 0, lerp(-6, 20, p) * G2);
      for (let k = 0; k < 2; k++) {
        const A = LG[k];
        bend(A.ar, 1, 0, 0, lerp(-145, 22, p) * G2);
        bend(A.fa, 1, 0, 0, lerp(-28, -55, p) * G2);
        bend(A.up, 1, 0, 0, lerp(-6, -30, p) * G2);
        bend(A.lo, 1, 0, 0, lerp(10, 52, p) * G2);
      }
      root[1] -= p * 0.14;
    } else if (pose === 'sledpush') {
      // 썰매 밀기: 깊은 전경 + 양팔 앞으로 뻗어 밀기
      const push = clamp(param, 0, 1);
      bend(b.LowerBack, 1, 0, 0, (24 + push * 18) * G2);
      bend(b.Spine, 1, 0, 0, (12 + push * 8) * G2);
      bend(b.Head, 1, 0, 0, -20 * G2);
      for (let k = 0; k < 2; k++) {
        const A = LG[k];
        bend(A.ar, 1, 0, 0, -78 * G2);
        bend(A.fa, 1, 0, 0, -18 * G2);
      }
    } else if (pose === 'sledpull') {
      // 밧줄 교대 당기기: param = -1(왼손) ~ +1(오른손)
      const side = clamp(param, -1, 1);
      bend(b.LowerBack, 1, 0, 0, -10 * G2);
      bend(b.Spine1, 0, 1, 0, side * 24 * G2);
      bend(L.up, 1, 0, 0, -24 * G2); bend(L.lo, 1, 0, 0, 38 * G2);
      bend(R_.up, 1, 0, 0, -14 * G2); bend(R_.lo, 1, 0, 0, 26 * G2);
      // 왼팔/오른팔 교대 당기기
      const lp = clamp(-side, 0, 1), rp = clamp(side, 0, 1);
      bend(L.ar, 1, 0, 0, lerp(-82, -18, lp) * G2);
      bend(L.fa, 1, 0, 0, lerp(-18, -95, lp) * G2);
      bend(R_.ar, 1, 0, 0, lerp(-82, -18, rp) * G2);
      bend(R_.fa, 1, 0, 0, lerp(-18, -95, rp) * G2);
      root[1] -= 0.12;
    } else if (pose === 'burpee') {
      // param: 0(준비/서기), 0~1(웅크리기 차지), param2: 0~1(공중 도약)
      const c = clamp(param, 0, 1);
      const air = clamp(param2, 0, 1);
      if (air > 0.05) {
        bend(b.LowerBack, 1, 0, 0, 14 * G2);
        for (let k = 0; k < 2; k++) {
          bend(LG[k].ar, 1, 0, 0, -120 * G2);
          bend(LG[k].up, 1, 0, 0, -35 * air * G2);
          bend(LG[k].lo, 1, 0, 0, 58 * air * G2);
        }
      } else {
        bend(b.LowerBack, 1, 0, 0, c * 52 * G2);
        bend(b.Spine, 1, 0, 0, c * 22 * G2);
        for (let k = 0; k < 2; k++) {
          bend(LG[k].up, 1, 0, 0, -c * 72 * G2);
          bend(LG[k].lo, 1, 0, 0, c * 112 * G2);
          bend(LG[k].ar, 1, 0, 0, -c * 65 * G2);
        }
        root[1] -= c * 0.42;
      }
    } else if (pose === 'rowing') {
      // 카약 로잉: 앉아서 앞→뒤 스트로크 (param: 0 앞 뻗기 ~ 1 뒤로 당기기)
      const p = clamp(param, 0, 1);
      bend(b.LowerBack, 1, 0, 0, lerp(30, -18, p) * G2);
      bend(b.Spine, 1, 0, 0, lerp(15, -10, p) * G2);
      for (let k = 0; k < 2; k++) {
        const A = LG[k];
        bend(A.up, 1, 0, 0, lerp(-88, -68, p) * G2);
        bend(A.lo, 1, 0, 0, lerp(92, 30, p) * G2);
        bend(A.ar, 1, 0, 0, lerp(-78, 12, p) * G2);
        bend(A.fa, 1, 0, 0, lerp(-14, -95, p) * G2);
      }
      root[1] -= 0.44;
    } else if (pose === 'carry') {
      // 감귤 콘테이너 운반: 팔 옆으로 내려 쥐고, 돌풍 기울기(param: -1~1) 반영
      const tilt = clamp(param, -1, 1);
      bend(b.LowerBack, 0, 0, 1, tilt * 22 * G2);
      bend(b.Spine, 0, 0, 1, tilt * 12 * G2);
      bend(L.ar, 0, 0, 1, 18 * G2); bend(L.fa, 1, 0, 0, -10 * G2);
      bend(R_.ar, 0, 0, 1, -18 * G2); bend(R_.fa, 1, 0, 0, -10 * G2);
    } else if (pose === 'lunge') {
      // 샌드백 런지: 양손으로 어깨 위 샌드백 잡기 + 교대 깊은 무릎 런지
      // param: 0~1 깊이, param2: -1 왼발 앞 / +1 오른발 앞
      const depth = clamp(param, 0, 1);
      const front = param2 >= 0 ? R_ : L;
      const back = param2 >= 0 ? L : R_;
      bend(front.up, 1, 0, 0, -depth * 62 * G2);
      bend(front.lo, 1, 0, 0, depth * 78 * G2);
      bend(back.up, 1, 0, 0, depth * 28 * G2);
      bend(back.lo, 1, 0, 0, depth * 82 * G2);
      for (let k = 0; k < 2; k++) {
        const s = k ? -1 : 1;
        bend(LG[k].ar, 0, 0, 1, s * 58 * G2);
        bend(LG[k].ar, 1, 0, 0, -25 * G2);
        bend(LG[k].fa, 1, 0, 0, -105 * G2);
      }
      root[1] -= depth * 0.30;
    } else if (pose === 'wallball') {
      // 한라봉 월볼: param = -1(깊은 스쿼트 캐치) ~ +1(만세 슛!)
      const p = clamp(param, -1, 1);
      const squat = clamp(-p, 0, 1);
      const shoot = clamp(p, 0, 1);
      bend(b.LowerBack, 1, 0, 0, (squat * 28 - shoot * 8) * G2);
      for (let k = 0; k < 2; k++) {
        const A = LG[k];
        bend(A.up, 1, 0, 0, -squat * 78 * G2);
        bend(A.lo, 1, 0, 0, squat * 110 * G2);
        bend(A.ar, 1, 0, 0, lerp(-58, -158, shoot) * G2);
        bend(A.fa, 1, 0, 0, lerp(-88, -14, shoot) * G2);
      }
      root[1] -= squat * 0.36;
      root[1] += shoot * 0.08;
    } else if (pose === 'cheer') {
      // 피니시 세리머니 / 대기 응원
      const w = Math.sin(time * 5.2);
      bend(b.Spine, 1, 0, 0, -6 * G2);
      bend(L.ar, 1, 0, 0, (-135 + w * 18) * G2);
      bend(R_.ar, 1, 0, 0, (-135 - w * 18) * G2);
      bend(L.ar, 0, 0, 1, 22 * G2);
      bend(R_.ar, 0, 0, 1, -22 * G2);
    }
  };

  const api = {
    who,
    group,
    propsGroup,
    update({
      dt = 1 / 60,
      x = 0,
      y = 0,
      z = 0,
      yaw = 0,
      speed = 0,
      state = 'idle',
      turn = 0,
      tired: isTired = false,
      pose = null,
      poseParam = 0,
      poseParam2 = 0,
      tagTouch = 0,
      tagSide = 1,
    }) {
      group.position.set(x, y, z);
      group.rotation.y = yaw;
      time += dt;

      // 점프/공중 동작 시 접지 그림자 크기·투명도 보정
      const airLift = pose === 'burpee' ? clamp(poseParam2, 0, 1) : 0;
      blobShadow.position.y = 0.024 - airLift * 0.85;
      blobShadow.scale.setScalar(1.0 - airLift * 0.28);
      shMat.opacity = 0.86 - airLift * 0.35;

      const kSmooth = 1 - Math.exp(-dt * 8);
      vel += ((state === 'run' || pose === 'sledpush' || pose === 'carry' ? speed : 0) - vel) * kSmooth;
      tired += ((isTired ? 1 : 0) - tired) * (1 - Math.exp(-dt * 3));

      const vv = Math.max(vel, 0.35);
      const cad = cadence(vv) * D.J.cad;
      const still = 1 - smooth(0.15, 0.75, vel);
      if (dt > 0 && vel > 0.12) {
        phase += dt * cad;
        if (phase >= 1) phase -= Math.floor(phase);
      }

      R.fill(0);
      root.fill(0);

      if (state === 'rest') {
        addClip(C.rest || C.idle, 0, 1);
        setClothVAT('rest', 0);
      } else if (pose && pose !== 'sledpush' && pose !== 'carry') {
        addClip(C.idle, 0, 1);
        setClothVAT('idle', 0);
      } else {
        const W = [
          ['walk', 1.45],
          ['jog', 2.3],
          ['run', 4.8],
          ['fast', 7.6],
        ];
        let i = 0;
        while (i < 2 && vel > W[i + 1][1]) i++;
        const m = smooth(W[i][1], W[i + 1][1], vel);
        const mv = 1 - still;
        const c0 = C[W[i][0]], c1 = C[W[i + 1][0]];
        const c = clamp((lerp(c0.lc, c1.lc, m) / vv) * cad, 0.12, 0.62);
        const cs = vel < 1.6 ? Math.min(c, 0.6) : c;
        const a0 = warp(phase, cs, c0.c1);
        const a1 = warp(phase, cs, c1.c1);
        addClip(c0, a0, mv * (1 - m));
        addClip(c1, a1, mv * m);
        addClip(C.idle, 0, still);
        const vatClip = vel < 0.4 ? 'idle' : vel < 2.0 ? 'walk' : vel < 6.0 ? 'run' : 'fast';
        setClothVAT(vatClip, a0);
      }

      norm4();

      // 호흡 움직임 + 캐릭터 버릇
      const breathSin = Math.sin(time * (2.6 + tired * 2.2));
      bend(b.Spine1, 1, 0, 0, -breathSin * (0.9 + tired * 1.6) * G2);
      if (state === 'run' && vel > 0.5) {
        const a = Math.cos(2 * Math.PI * (phase - 0.17));
        if (mv_.sway) bend(b.Hips, 0, 0, 1, mv_.sway * a * G2);
        if (mv_.twist) bend(b.Spine1, 0, 1, 0, mv_.twist * a * G2);
        if (mv_.lean) bend(b.LowerBack, 1, 0, 0, mv_.lean * G2);
        if (turn) {
          bend(b.LowerBack, 0, 0, 1, turn * 6 * G2);
          bend(b.Spine1, 0, 1, 0, -turn * 6 * G2);
        }
        if (tired > 0.05) {
          bend(b.Spine, 1, 0, 0, tired * 6 * G2);
          bend(b.Neck, 1, 0, 0, tired * 5 * G2);
        }
      }

      if (pose) applyStationPose(pose, poseParam, poseParam2);

      // 3초 교대 연출 중 파트너 하이파이브/터치 팔 뻗기 오버레이
      if (tagTouch > 0.02) {
        const tAmt = clamp(tagTouch, 0, 1);
        const A = tagSide >= 0 ? LG[1] : LG[0];
        bend(A.ar, 1, 0, 0, -118 * tAmt * G2);
        bend(A.ar, 0, 0, 1, -tagSide * 26 * tAmt * G2);
        bend(A.fa, 1, 0, 0, -24 * tAmt * G2);
        bend(b.Spine1, 0, 1, 0, -tagSide * 14 * tAmt * G2);
      }

      // 접지 높이 보정 (최저 y >= 0)
      fk();
      if (pose !== 'burpee' || poseParam2 <= 0.05) {
        const minFoot = Math.min(P[LG[0].ft * 3 + 1], P[LG[1].ft * 3 + 1]);
        if (minFoot < 0.08 && pose !== 'rowing') {
          root[1] += 0.08 - minFoot;
          fk();
        }
      }
      updateTail(vel);
      sendBones();
    },
    dispose() {
      group.removeFromParent();
      for (const m of meshes) m.material.dispose();
      shGeo.dispose();
      shMat.dispose();
    },
  };

  return api;
}
