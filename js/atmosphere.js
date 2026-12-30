// 제주록스(JEJUROX) 물리 대기 산란 하늘 + 9밴드 SH 그늘빛 + 뭉게구름 모듈
// spaltino/real-running-jeju 의 light.js + clouds.js 물리식을 Windows Intel Iris Xe TDR 안전 설계(RGBA HalfFloat, samples:0, readPixels 없음)로 경량 이식
import { T, U, mat, smooth, clamp } from './core.js';

const RG = 6360;
const RT = 6460;
const BR = [5.802e-3, 13.558e-3, 33.1e-3];
const BM = 3.996e-3;
const BMe = 4.44e-3;
const BO = [0.650e-3, 1.881e-3, 0.085e-3];
const E0 = [13.2, 12.9, 12.4];

// 1. 물리 대기 산란 LUT 셰이더 (light.js SKYFS 경량 이식: 22-step Rayleigh + Mie + Ozone + 다중산란)
const SKY_LUT_VS = `out vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const SKY_LUT_FS = `precision highp float;
in vec2 vUv;
out vec4 o;
uniform float el, hz;
const float PI = 3.14159265, RG = 6360.0, RT = 6460.0;
const vec3 BR = vec3(5.802e-3, 13.558e-3, 33.1e-3);
const vec3 BO = vec3(0.650e-3, 1.881e-3, 0.085e-3);
const vec3 E = vec3(13.20, 12.90, 12.40);

float edge(vec3 p, vec3 d){
  float b = dot(p, d), c = dot(p, p) - RT * RT;
  return -b + sqrt(max(b * b - c, 0.0));
}
vec3 den(float h){
  return vec3(exp(-h / 8.0), exp(-h / 1.2) * hz, max(0.0, 1.0 - abs(h - 25.0) / 15.0));
}
vec3 ext(vec3 d){
  return BR * d.x + 4.44e-3 * d.y + BO * d.z;
}
vec3 trans(vec3 p, vec3 d){
  float b = dot(p, d);
  float sh = b < 0.0 ? smoothstep(-0.6, 0.6, (length(p) * length(p) - b * b) > 0.0 ? sqrt(length(p) * length(p) - b * b) - RG : -1.0) : 1.0;
  float L = edge(p, d);
  vec3 s = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 8; i++) {
    float t = float(i + 1) / 8.0;
    t = t * t * L;
    float m = (a + t) * 0.5;
    s += den(length(p + d * m) - RG) * (t - a);
    a = t;
  }
  return exp(-ext(s)) * sh;
}
void main(){
  float ph = clamp((vUv.x - 0.01) / 0.98 * PI, 0.0, PI);
  float v = (vUv.y - 0.5) * 2.0 / 0.995;
  float e = sign(v) * v * v * 0.5 * PI;
  vec3 d = vec3(cos(e) * cos(ph), sin(e), cos(e) * sin(ph));
  vec3 S = vec3(cos(el), sin(el), 0.0);
  d.y = max(d.y, 0.0012);
  d = normalize(d);
  vec3 p = vec3(0.0, RG + 0.03, 0.0);
  float L = edge(p, d), mu = dot(d, S), g = 0.80;
  float pr = 3.0 / (16.0 * PI) * (1.0 + mu * mu);
  float pm = 3.0 / (8.0 * PI) * ((1.0 - g * g) * (1.0 + mu * mu)) / ((2.0 + g * g) * pow(1.0 + g * g - 2.0 * g * mu, 1.5));
  vec3 c = vec3(0.0), od = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < 22; i++) {
    float t = float(i + 1) / 22.0;
    t = t * t * L;
    float dt = t - a, m = (a + t) * 0.5;
    vec3 q = p + d * m;
    vec3 n = den(length(q) - RG);
    vec3 tv = exp(-ext(od + n * dt * 0.5));
    vec3 ts = trans(q, S);
    vec3 msT = trans(q, normalize(S + vec3(0.0, 0.22, 0.0)));
    vec3 ms = (BR * n.x + 3.996e-3 * n.y) * msT * vec3(0.032, 0.038, 0.046) * smoothstep(-0.10, 0.25, S.y + 0.06);
    c += E * tv * ((BR * n.x * pr + 3.996e-3 * n.y * pm) * ts + ms) * dt;
    od += n * dt;
    a = t;
  }
  o = vec4(c, 1.0);
}`;

// CPU에서 동일한 물리 산란식으로 태양 직사광 & 9밴드 SH 그늘빛 계산 (GPU readPixels 스톨/TDR 완전 차단)
function cpuEdge(py, dy) {
  const b = py * dy;
  const c = py * py - RT * RT;
  return -b + Math.sqrt(Math.max(b * b - c, 0));
}

function cpuTrans(px, py, pz, dx, dy, dz, hz) {
  const p2 = px * px + py * py + pz * pz;
  const b = px * dx + py * dy + pz * dz;
  const L = -b + Math.sqrt(Math.max(b * b - (p2 - RT * RT), 0));
  let s0 = 0, s1 = 0, s2 = 0, a = 0;
  for (let i = 1; i <= 6; i++) {
    const t = (i / 6) * (i / 6) * L;
    const m = (a + t) * 0.5;
    const h = Math.hypot(px + dx * m, py + dy * m, pz + dz * m) - RG;
    const dt = t - a;
    s0 += Math.exp(-h / 8) * dt;
    s1 += Math.exp(-h / 1.2) * hz * dt;
    s2 += Math.max(0, 1 - Math.abs(h - 25) / 15) * dt;
    a = t;
  }
  return [
    Math.exp(-(BR[0] * s0 + BMe * s1 + BO[0] * s2)),
    Math.exp(-(BR[1] * s0 + BMe * s1 + BO[1] * s2)),
    Math.exp(-(BR[2] * s0 + BMe * s1 + BO[2] * s2)),
  ];
}

function cpuSkySample(dx, dy, dz, sx, sy, hz) {
  const dyy = Math.max(dy, 0.004);
  const dl = Math.hypot(dx, dyy, dz);
  dx /= dl; const dny = dyy / dl; dz /= dl;
  const py0 = RG + 0.03;
  const L = cpuEdge(py0, dny);
  const mu = dx * sx + dny * sy;
  const g = 0.80;
  const pr = (3 / (16 * Math.PI)) * (1 + mu * mu);
  const pm = (3 / (8 * Math.PI)) * (((1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5)));
  let c0 = 0, c1 = 0, c2 = 0, od0 = 0, od1 = 0, od2 = 0, a = 0;
  const msFactor = smooth(-0.1, 0.25, sy + 0.06);
  for (let i = 1; i <= 10; i++) {
    const t = (i / 10) * (i / 10) * L;
    const dt = t - a, m = (a + t) * 0.5;
    const qx = dx * m, qy = py0 + dny * m, qz = dz * m;
    const h = Math.hypot(qx, qy, qz) - RG;
    const nx = Math.exp(-h / 8), ny = Math.exp(-h / 1.2) * hz, nz = Math.max(0, 1 - Math.abs(h - 25) / 15);
    const e0 = od0 + nx * dt * 0.5, e1 = od1 + ny * dt * 0.5, e2 = od2 + nz * dt * 0.5;
    const tv0 = Math.exp(-(BR[0] * e0 + BMe * e1 + BO[0] * e2));
    const tv1 = Math.exp(-(BR[1] * e0 + BMe * e1 + BO[1] * e2));
    const tv2 = Math.exp(-(BR[2] * e0 + BMe * e1 + BO[2] * e2));
    const ts = cpuTrans(qx, qy, qz, sx, sy, 0, hz);
    const ms0 = (BR[0] * nx + BM * ny) * 0.032 * msFactor * 0.7;
    const ms1 = (BR[1] * nx + BM * ny) * 0.038 * msFactor * 0.7;
    const ms2 = (BR[2] * nx + BM * ny) * 0.046 * msFactor * 0.7;
    c0 += E0[0] * tv0 * ((BR[0] * nx * pr + BM * ny * pm) * ts[0] + ms0) * dt;
    c1 += E0[1] * tv1 * ((BR[1] * nx * pr + BM * ny * pm) * ts[1] + ms1) * dt;
    c2 += E0[2] * tv2 * ((BR[2] * nx * pr + BM * ny * pm) * ts[2] + ms2) * dt;
    od0 += nx * dt; od1 += ny * dt; od2 += nz * dt;
    a = t;
  }
  // skyTone 반영
  const kTone = smooth(0.06, 0.34, sy);
  const kHor = Math.exp(-Math.abs(dny) * 7.0);
  const rT = 1 + (1.02 + 0.03 * kHor - 1) * kTone;
  const gT = 1 + (0.89 + 0.07 * kHor - 1) * kTone;
  const bT = 1 + (1.05 + 0.08 * kHor - 1) * kTone;
  return [c0 * rT, c1 * gT, c2 * bT];
}

export class Atmosphere {
  constructor(renderer) {
    this.R = renderer;
    this.lastEl = -999;
    this.lastHz = -999;
    this.bakeCooldown = 0;

    // 안전한 HalfFloatType + samples: 0 (Windows Intel Iris Xe TDR 완전 방지)
    this.skyRT = new T.WebGLRenderTarget(192, 256, {
      type: T.HalfFloatType,
      format: T.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
      samples: 0,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
    });
    U.uSky.value = this.skyRT.texture;

    // 풀스크린 쿼드 (별도 Three.js PostProcessing 의존성 없이 경량 직구현)
    this._lutScene = new T.Scene();
    this._lutCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._lutMat = new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      uniforms: { el: { value: 0.48 }, hz: { value: 0.95 } },
      vertexShader: SKY_LUT_VS,
      fragmentShader: SKY_LUT_FS,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this._lutScene.add(new T.Mesh(new T.PlaneGeometry(2, 2), this._lutMat));

    // 사계리 스타일 뭉게구름 + 물리 산란 하늘 돔
    this.skyMesh = this._createSkyDome();
  }

  _createSkyDome() {
    const skyMat = mat({
      name: 'jejurox-phys-sky',
      side: T.BackSide,
      noAir: true,
      depthWrite: false,
      vary: 'vec3 vD;',
      vert: `void vert(inout vec3 P, inout vec3 N){
        vD = position;
        P = position * 380.0 + uCam;
      }`,
      frag: /* glsl */ `
float hg(float m, float g){
  float k = 1.0 + g * g - 2.0 * g * m;
  return (1.0 - g * g) / (12.566 * k * sqrt(max(k, 1e-4)));
}
// 뭉게구름 밀도 (밑면 평평 + 상단 뭉게 돔 + 바람 이동)
float cloudField(vec2 p, float cover){
  vec2 q = p - uCl.yz;
  float big = fbm(q * 0.00024 + vec2(0.37, 0.12));
  float med = fbm(q * 0.00072 + vec2(1.7, 3.1));
  float fine = vn(q * 0.0022 + vec2(4.2, 2.3));
  float w = big * 0.54 + med * 0.34 + fine * 0.12;
  float th = mix(0.64, 0.38, clamp(cover, 0.0, 1.0));
  return smoothstep(th, th + 0.24, w) * smoothstep(0.02, 0.14, cover);
}
vec4 frag(){
  vec3 d = normalize(vD);
  vec3 L = normalize(uSun);
  vec3 col = sky0(d);
  float mu = dot(d, L);

  // 고고도 새털구름 + 입체 뭉게구름 레이어 (Intel Iris Xe 친화적 2-레이어 산란)
  float up = max(d.y, 0.0);
  float cloudTrans = 1.0;
  if (d.y > 0.012) {
    float horizonFade = smoothstep(0.015, 0.14, d.y) * exp(-1.0 / (up * 18.0 + 1.0) * 0.35);
    float distLow = 1450.0 / (up + 0.085);
    vec2 pLow = d.xz * distLow;
    float c0 = cloudField(pLow, uCl.x);
    // 태양 방향으로 살짝 밀어 자체 그림자(광학 깊이) 근사 → 뭉게구름 입체 볼륨감!
    vec2 sunStep = L.xz / max(L.y, 0.18) * 340.0;
    float cSun1 = cloudField(pLow + sunStep * 0.55, uCl.x);
    float cSun2 = cloudField(pLow + sunStep * 1.35, uCl.x);
    float od = (cSun1 * 0.65 + cSun2 * 0.55) * 2.1;

    float phase = mix(hg(mu, 0.72), hg(mu, -0.15), 0.42) * 1.35 + 0.28;
    float silver = pow(max(mu, 0.0), 8.0) * 0.95 * exp(-od * 0.6);
    vec3 am = ambient(vec3(0.0, 0.85, 0.0));
    vec3 sunLit = uSunC * vec3(1.02, 1.0, 0.97) * (exp(-od * 1.15) * phase + 0.45 * exp(-od * 0.35) + silver) * 0.32;
    vec3 shadowBase = mix(am * 1.18, vec3(dot(am, vec3(0.3, 0.55, 0.15))) * vec3(0.86, 0.92, 1.04), 0.45);
    // 구름 윗부분은 밝고 밑면은 부드러운 푸른 그늘
    vec3 cloudCol = shadowBase + sunLit * mix(0.65, 1.25, smoothstep(0.0, 0.75, c0));

    // 원거리 수평선 구름은 공기 원근에 자연스럽게 섞임
    float airFade = exp(-distLow * 4.8e-5);
    float alphaC = clamp(c0 * horizonFade * airFade * 0.92, 0.0, 0.92);
    col = mix(col, cloudCol, alphaC);
    cloudTrans = 1.0 - alphaC * 0.85;

    // 고고도 새털구름 (8.5km)
    vec2 pHi = d.xz * (8200.0 / (up + 0.14)) - uCl.yz * 1.6;
    float ci = smoothstep(0.56, 0.86, fbm(pHi * vec2(0.00018, 0.00052))) * smoothstep(0.06, 0.28, d.y) * 0.28 * uCl.x;
    col += (uSunC * 0.06 * (0.5 + pow(max(mu, 0.0), 5.0)) + am * 0.45) * ci * cloudTrans;
  }

  // 물리 태양 원반 & 대기 광륜 (구름에 가리면 부드럽게 약해짐)
  float an = acos(clamp(mu, -1.0, 1.0)) * 57.2958;
  float sunDisc = smoothstep(0.42, 0.28, an) * 42.0 * cloudTrans * cloudTrans;
  float sunHalo = (1.15 * exp(-an * an * 0.45) + 0.14 * exp(-an * 0.34)) * mix(0.18, 1.0, cloudTrans);
  col += uSunC * (sunDisc + sunHalo);

  return vec4(col, 1.0);
}`,
    });
    const mesh = new T.Mesh(new T.SphereGeometry(1, 32, 20), skyMat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;
    return mesh;
  }

  update(azDeg, elDeg, haze, cloudCover, dt, force = false) {
    // 구름 바람 이동
    U.uCl.value.x = cloudCover;
    U.uCl.value.y += U.uWind.value.x * 16.0 * dt;
    U.uCl.value.z += U.uWind.value.y * 16.0 * dt;

    const a = (azDeg * Math.PI) / 180;
    const e = (elDeg * Math.PI) / 180;
    const sx = Math.sin(a) * Math.cos(e);
    const sy = Math.sin(e);
    const sz = -Math.cos(a) * Math.cos(e);
    U.uSun.value.set(sx, sy, sz).normalize();

    this.bakeCooldown = Math.max(0, this.bakeCooldown - dt);
    const needBake =
      force ||
      (this.bakeCooldown <= 0 &&
        (Math.abs(elDeg - this.lastEl) > 0.35 || Math.abs(haze - this.lastHz) > 0.03));
    if (!needBake) return;

    this.lastEl = elDeg;
    this.lastHz = haze;
    this.bakeCooldown = 0.06;

    // 1) 태양 직사광 감쇠 (대기 투과)
    const py0 = RG + 0.03;
    const L = cpuEdge(py0, sy);
    let o0 = 0, o1 = 0, o2 = 0, p = 0;
    for (let i = 1; i <= 32; i++) {
      const t = (i / 32) * (i / 32) * L;
      const m = (p + t) * 0.5;
      const h = Math.hypot(m * Math.cos(e), py0 + m * Math.sin(e)) - RG;
      const dd = t - p;
      o0 += Math.exp(-h / 8) * dd;
      o1 += Math.exp(-h / 1.2) * haze * dd;
      o2 += Math.max(0, 1 - Math.abs(h - 25) / 15) * dd;
      p = t;
    }
    const horizonVis = smooth(-1.2, 1.5, elDeg);
    const tr0 = E0[0] * Math.exp(-(BR[0] * o0 + BMe * o1 + BO[0] * o2)) * horizonVis;
    const tr1 = E0[1] * Math.exp(-(BR[1] * o0 + BMe * o1 + BO[1] * o2)) * horizonVis;
    const tr2 = E0[2] * Math.exp(-(BR[2] * o0 + BMe * o1 + BO[2] * o2)) * horizonVis;
    U.uSunC.value.setRGB(tr0, tr1, tr2);

    // 2) GPU 물리 대기 LUT (192x256 HalfFloat, samples:0) 갱신
    const prevRT = this.R.getRenderTarget();
    this._lutMat.uniforms.el.value = e;
    this._lutMat.uniforms.hz.value = haze;
    this.R.setRenderTarget(this.skyRT);
    this.R.render(this._lutScene, this._lutCam);
    this.R.setRenderTarget(prevRT);

    // 3) 9밴드 SH 그늘빛 CPU 적분 (light.js sh() 동일 기저 계수, readPixels 스톨 0)
    const hs = Math.hypot(sx, sz) || 1e-6;
    const cx = sx / hs, cz = sz / hs;
    const S = Array.from({ length: 9 }, () => [0, 0, 0]);
    const K = [0.0795775, 0.159155, 0.159155, 0.159155, 0.298416, 0.298416, 0.024868, 0.298416, 0.0746038];
    const up = [0, 0, 0];
    const NE = 8, NP = 10;
    const samples = [];

    for (let j = 0; j < NE; j++) {
      const ee = ((j + 0.5) / NE) * (Math.PI * 0.5);
      const w = Math.cos(ee) * ((Math.PI * 0.5) / NE) * (Math.PI / NP);
      for (let i = 0; i < NP; i++) {
        const ph = ((i + 0.5) / NP) * Math.PI;
        const l = cpuSkySample(Math.cos(ee) * Math.cos(ph), Math.sin(ee), Math.cos(ee) * Math.sin(ph), Math.cos(e), Math.sin(e), haze);
        for (const sg of [1, -1]) {
          const ca = Math.cos(ph), sb = Math.sin(ph) * sg;
          const dx = Math.cos(ee) * (ca * cx - sb * cz);
          const dy = Math.sin(ee);
          const dz = Math.cos(ee) * (ca * cz + sb * cx);
          up[0] += l[0] * dy * w;
          up[1] += l[1] * dy * w;
          up[2] += l[2] * dy * w;
          samples.push([dx, dy, dz, l, w]);
        }
      }
    }

    // 아래 반구: 햇빛을 되쏘는 한라산 초지/현무암 반사광
    const gnd = [
      (0.11 * (tr0 * Math.max(sy, 0) * 0.8 + up[0])) / Math.PI,
      (0.125 * (tr1 * Math.max(sy, 0) * 0.8 + up[1])) / Math.PI,
      (0.075 * (tr2 * Math.max(sy, 0) * 0.8 + up[2])) / Math.PI,
    ];
    for (const [x, y, z, l, w] of samples) {
      // 상반구(하늘)
      const P1 = [1, y, z, x, x * y, y * z, 3 * z * z - 1, x * z, x * x - y * y];
      for (let n = 0; n < 9; n++) {
        S[n][0] += l[0] * P1[n] * w;
        S[n][1] += l[1] * P1[n] * w;
        S[n][2] += l[2] * P1[n] * w;
      }
      // 하반구(땅 반사, y -> -y)
      const ny = -y;
      const P2 = [1, ny, z, x, x * ny, ny * z, 3 * z * z - 1, x * z, x * x - ny * ny];
      for (let n = 0; n < 9; n++) {
        S[n][0] += gnd[0] * P2[n] * w;
        S[n][1] += gnd[1] * P2[n] * w;
        S[n][2] += gnd[2] * P2[n] * w;
      }
    }

    const H = U.uSH.value;
    for (let n = 0; n < 9; n++) {
      H[n].set(S[n][0] * K[n] * 1.15, S[n][1] * K[n] * 1.15, S[n][2] * K[n] * 1.15);
    }

    // 사계리 안전 모드 자동 노출 보정: 아침/정오/노을 모두 밝고 선명한 실사 톤 유지
    const skyLum = 0.25 * up[0] + 0.65 * up[1] + 0.10 * up[2];
    U.uEx.value = clamp(0.84 / Math.max(skyLum, 0.22), 0.52, 1.85);
  }
}
