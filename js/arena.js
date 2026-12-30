// 한라산 백록담 물가 둘레형 특설 원형 트랙 + 오른편 8종목 넓은 데크 (단일 맵 재활용)
// real-running-jeju 사계리 수준 실사 톤 경량 이식: 물리 대기 + 9밴드 SH + GGX PBR + air() + 백록담 호수 + 트라이플래너 현무암 + 바람 식생
import { T, U, mat, clamp, lerp } from './core.js';
import { Atmosphere } from './atmosphere.js';
import {
  getBasaltTexture,
  getTrackTexture,
  getWoodDeckTexture,
  getFloraTexture,
  getFirTexture,
  getTrackMarkTexture,
  getSignTexture,
} from './arena-textures.js';

export const TRACK_RADIUS = 44.0;
export const LANE_OFFSET = 2.25;
export const DECK_Y = 0.24;

export const STATION_ZONES = [
  { id: 'S1', name: '한라 강풍 에르그', z: -38.5, x: 66, accent: 0x38d9f5, yaw: -Math.PI / 2 },
  { id: 'S2', name: '현무암 썰매 밀기', z: -27.5, x: 62, accent: 0xb6ff1a, yaw: Math.PI / 2 },
  { id: 'S3', name: '제주 밧줄 당기기', z: -16.5, x: 63, accent: 0xff9f2e, yaw: Math.PI / 2 },
  { id: 'S4', name: '화구벽 버피 점프', z: -5.5, x: 62, accent: 0xff5ea8, yaw: Math.PI / 2 },
  { id: 'S5', name: '백록담 카약 로잉', z: 5.5, x: 66, accent: 0x19d3b8, yaw: -Math.PI / 2 },
  { id: 'S6', name: '감귤 콘테이너 운반', z: 16.5, x: 62, accent: 0xff7a18, yaw: Math.PI / 2 },
  { id: 'S7', name: '화산송이 샌드백 런지', z: 27.5, x: 62, accent: 0xe65c3a, yaw: Math.PI / 2 },
  { id: 'S8', name: '한라봉 월볼 30개 피니시', z: 38.5, x: 68, accent: 0xffb422, yaw: Math.PI / 2 },
];

// 연속적인 한라산 백록담 분화구 능선 지형 (각진 로우폴리 덩어리 대신 160x20 고밀도 자연 능선 곡선)
function buildCraterRimGeo() {
  const segA = 160;
  const segR = 20;
  const rInner = 52.0;
  const rOuter = 235.0;
  const vertCount = (segA + 1) * (segR + 1);
  const pos = new Float32Array(vertCount * 3);
  const uv = new Float32Array(vertCount * 2);
  const idx = [];

  for (let j = 0; j <= segR; j++) {
    const v = j / segR; // 0(트랙 바깥) ~ 1(외곽 정상 너머)
    // 가까운 쪽은 촘촘하고 멀어질수록 넓어지는 비선형 반지름
    const r = rInner + Math.pow(v, 1.38) * (rOuter - rInner);
    for (let i = 0; i <= segA; i++) {
      const u = i / segA;
      const ang = u * Math.PI * 2;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);

      // 동쪽 데크(+x) 방향은 트이고 평탄하게, 서/북/남쪽은 웅장한 백록담 화구벽 능선
      const eastMask = Math.pow(Math.max(0, ca), 2.2);
      const deckFlat = ca > 0.25 && Math.abs(sa) < 0.86 ? 1 - Math.min(1, Math.max(0, (r - 92) / 36)) : 0;

      // 자연스러운 한라산 분화구 봉우리 프로필 (r=66~135m에서 능선 최고점, 이후 외곽 하강)
      const ridgeProfile = Math.sin(clamp((r - 56) / 118, 0, 1) * Math.PI);
      const peakShape = Math.pow(Math.max(0, ridgeProfile), 1.35);

      // 다중 주파수 능선 굴곡 + 계곡 주름
      const ridgeNoise =
        1.0 +
        0.28 * Math.sin(ang * 3.0 + 0.8) +
        0.18 * Math.cos(ang * 5.0 - 1.2) +
        0.11 * Math.sin(ang * 9.0 + 2.3) +
        0.07 * Math.cos(ang * 15.0 + v * 6.0);
      const crag = Math.sin(ang * 23.0 + r * 0.08) * Math.cos(r * 0.055 - ang * 7.0) * 2.6;

      let h = -0.14;
      if (r > 56) {
        const maxH = lerp(42.0, 10.5, eastMask);
        h = -0.14 + peakShape * maxH * ridgeNoise + peakShape * crag;
        if (deckFlat > 0) h = lerp(h, -0.14, deckFlat);
      }

      const k = j * (segA + 1) + i;
      pos[k * 3] = ca * r;
      pos[k * 3 + 1] = h;
      pos[k * 3 + 2] = sa * r;
      uv[k * 2] = u * 16;
      uv[k * 2 + 1] = v * 6;
    }
  }

  for (let j = 0; j < segR; j++) {
    for (let i = 0; i < segA; i++) {
      const a = j * (segA + 1) + i;
      const b = a + (segA + 1);
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// 자연스러운 물가 현무암 바위 지오메트리 (부드러운 곡면 + 미세 굴곡)
function buildShoreRockGeo() {
  const geo = new T.IcosahedronGeometry(1, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = Math.sin(x * 3.8 + z * 2.7) * Math.cos(y * 4.2) * 0.14 + Math.sin(y * 8.0 + x * 3.0) * 0.05;
    x *= 1 + n;
    y *= 1 + n * 0.6;
    z *= 1 + n;
    if (y < 0) { x *= 1 - y * 0.25; z *= 1 - y * 0.25; }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

// 교차 평면 식생 지오메트리 (억새/조릿대/구상나무 알파 컷아웃)
function buildCrossPlaneGeo(w = 1.6, h = 1.5, planes = 3) {
  const geos = [];
  for (let p = 0; p < planes; p++) {
    const g = new T.PlaneGeometry(w, h, 1, 2);
    g.translate(0, h * 0.5, 0);
    g.rotateY((p / planes) * Math.PI);
    geos.push(g);
  }
  const vertCount = geos.reduce((acc, g) => acc + g.attributes.position.count, 0);
  const pos = new Float32Array(vertCount * 3);
  const norm = new Float32Array(vertCount * 3);
  const uv = new Float32Array(vertCount * 2);
  const idx = [];
  let vOff = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, vOff * 3);
    norm.set(g.attributes.normal.array, vOff * 3);
    uv.set(g.attributes.uv.array, vOff * 2);
    const gi = g.index.array;
    for (let k = 0; k < gi.length; k++) idx.push(gi[k] + vOff);
    vOff += g.attributes.position.count;
    g.dispose();
  }
  const merged = new T.BufferGeometry();
  merged.setAttribute('position', new T.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new T.BufferAttribute(norm, 3));
  merged.setAttribute('uv', new T.BufferAttribute(uv, 2));
  merged.setIndex(idx);
  return merged;
}

export function createArena(scene, renderer = null) {
  const root = new T.Group();
  root.name = 'baengnokdam-arena';
  scene.add(root);

  // 1. 물리 대기 산란 하늘 + 9밴드 SH 그늘빛 + 뭉게구름 (real-running-jeju 경량 이식)
  const atmo = renderer ? new Atmosphere(renderer) : null;
  if (atmo) root.add(atmo.skyMesh);

  // 기구 소품(MeshStandardMaterial)용 보조 광원 — 물리 대기(uSun, uSunC, uSH)와 자동 동기화
  const hemi = new T.HemisphereLight(0xcbe8ff, 0x4b5c46, 1.05);
  root.add(hemi);
  const sun = new T.DirectionalLight(0xfff4e0, 2.0);
  sun.position.set(55, 68, 42);
  root.add(sun);

  // 2. 백록담 호수 (sea.js 원리 경량 이식: 노멀맵 기반 잔물결 + 깊이별 에메랄드~딥블루 + 하늘 프레넬 반사 + 햇살 반짝임 + 물가 흰 거품)
  const lakeGeo = new T.CircleGeometry(35.3, 96);
  lakeGeo.rotateX(-Math.PI / 2);
  const lakeMat = mat({
    name: 'jejurox-lake',
    transparent: false,
    frag: /* glsl */ `
vec2 waveGrad(vec2 q, float t){
  // 3중 다중 주파수 노멀맵 기울기 (uN2 텍스처 기반 초고속 파문)
  vec2 w = uWind.xy;
  vec2 p1 = q * 0.11 - w * t * 0.28;
  vec2 p2 = vec2(q.x * 0.8 + q.y * 0.6, q.y * 0.8 - q.x * 0.6) * 0.29 - w * t * 0.45;
  vec2 p3 = q * 0.68 + vec2(t * 0.36, -t * 0.28);
  float e = 0.08;
  float h1 = vn(p1), h1x = vn(p1 + vec2(e, 0.0)), h1z = vn(p1 + vec2(0.0, e));
  float h2 = vn(p2), h2x = vn(p2 + vec2(e, 0.0)), h2z = vn(p2 + vec2(0.0, e));
  float h3 = vn(p3), h3x = vn(p3 + vec2(e, 0.0)), h3z = vn(p3 + vec2(0.0, e));
  vec2 g1 = vec2(h1x - h1, h1z - h1) / e * 0.16;
  vec2 g2 = vec2(h2x - h2, h2z - h2) / e * 0.11;
  vec2 g3 = vec2(h3x - h3, h3z - h3) / e * 0.06;
  return g1 + g2 + g3;
}
vec4 frag(){
  vec3 V = uCam - vP;
  float D = length(V);
  V /= max(D, 1e-4);
  vec2 q = vP.xz;
  float dist = length(q);
  float shoreDist = max(34.9 - dist, 0.0); // 물가=0, 중앙=34.9m
  float dep = 0.18 + smoothstep(0.0, 22.0, shoreDist) * 14.0;

  // 바람결 얼룩 (넓은 수면에 자연스러운 잔물결 밀도 변화)
  float gust = clamp(0.65 + (fbm(q * 0.035 + uT * 0.015) - 0.5) * 1.1, 0.35, 1.45);
  float calmEdge = smoothstep(0.0, 3.2, shoreDist);
  vec2 sl = waveGrad(q, uT) * mix(0.35, 1.0, calmEdge) * gust;
  vec3 N = normalize(vec3(-sl.x, 1.0, -sl.y));

  // 슈릭 프레넬 (낮은 러닝 시점에서도 백록담 에메랄드~딥블루 수색이 살아나도록 상한 조율)
  float cv = max(dot(N, V), 0.0);
  float F = clamp(0.02 + 0.56 * pow(1.0 - cv, 4.0), 0.02, 0.52);
  vec3 Rf = reflect(-V, N);
  Rf.y = abs(Rf.y) + 0.04;
  Rf = normalize(Rf);
  vec3 reflCol = sky(Rf) * 0.78;

  // 해가 비쳐 반짝이는 물비늘 (sea.js glint 원리)
  vec3 L = normalize(uSun);
  vec3 H = normalize(V + L);
  float var = 0.005 + 0.004 * gust;
  vec2 dh = -H.xz / max(H.y, 0.06) - sl;
  float gl = exp(-0.5 * dot(dh, dh) / var) / (6.2832 * var) / (4.0 * pow(max(H.y, 0.2), 4.0) * max(V.y + 0.12, 0.16));
  float Fh = 0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
  vec3 glint = uSunC * Fh * min(gl, 55.0) * 0.42;

  // 깊이에 따른 Beer-Lambert 빛 흡수: 물가 에메랄드~청록 바닥 비침 → 깊은 중앙 딥블루
  vec3 am = ambient(vec3(0.0, 1.0, 0.0));
  vec3 E = uSunC * max(L.y, 0.0) * 0.95 + am * PI * 0.95;
  float iv = 1.0 / sqrt(1.0 - (1.0 - V.y * V.y) / 1.78);
  float il = 1.0 / sqrt(1.0 - (1.0 - L.y * L.y) / 1.78);
  vec3 Tw = exp(-vec3(0.42, 0.092, 0.058) * dep * (iv + il) * 0.42);
  vec3 bedCol = mix(vec3(0.06, 0.11, 0.09), vec3(0.18, 0.28, 0.23), fbm(q * 0.25));
  vec3 waterTint = mix(vec3(0.014, 0.165, 0.185), vec3(0.006, 0.068, 0.145), smoothstep(1.8, 11.5, dep));
  vec3 body = E / PI * (waterTint * (1.0 - Tw) * mix(0.88, 1.16, gust * 0.7) + bedCol * Tw * 0.88);

  // 물가 얇은 흰 레이스 거품 테두리
  float waveRim = sin(uT * 2.1 + atan(q.y, q.x) * 18.0) * 0.22 + (fbm(q * 0.55 + uT * 0.06) - 0.5) * 0.65;
  float foamMask = smoothstep(1.35, 0.08, shoreDist + waveRim);
  float lace = smoothstep(0.32, 0.72, fbm(q * 1.85 - uT * 0.04));
  float foam = clamp(foamMask * (0.45 + 0.75 * lace), 0.0, 0.92);
  vec3 foamCol = vec3(0.76, 0.80, 0.82) * (uSunC * max(L.y, 0.05) / PI * 0.85 + am * 1.05);

  vec3 col = mix(body * (1.0 - F) + reflCol * F, foamCol, foam) + glint * (1.0 - foam);
  return vec4(col, 1.0);
}`,
  });
  const lake = new T.Mesh(lakeGeo, lakeMat);
  lake.position.y = -0.34;
  root.add(lake);

  // 3. 트라이플래너/FBM 현무암 + 이끼 + 바위 아랫단 습기(wet band) 실사 PBR 셰이더
  const rockMat = mat({
    name: 'jejurox-basalt-cliff',
    frag: /* glsl */ `
vec4 frag(){
  vec3 N = normalize(vN);
  vec3 P = vP;

  // 트라이플래너 블렌드 가중치
  vec3 bw = abs(N);
  bw = pow(bw, vec3(3.0));
  bw /= max(bw.x + bw.y + bw.z, 1e-4);

  // 수평 현무암 층리(strata) + FBM 암석 주름 + 미세 기공(pores)
  float strata = fbm(vec2(P.x * 0.09 + P.z * 0.09, P.y * 0.52));
  float strataLine = sin(P.y * 2.8 + strata * 6.5) * 0.5 + 0.5;
  float fXY = fbm(P.xy * 0.24);
  float fZY = fbm(P.zy * 0.24);
  float fXZ = fbm(P.xz * 0.20);
  float rockTex = fZY * bw.x + fXZ * bw.y + fXY * bw.z;
  float pores = vn3(P * 2.6);
  float fine = vn3(P * 7.5);

  // 노멀 섭동으로 실제 바위 굴곡 음영 강화
  vec3 bump = vec3(
    vn3(P * 1.15 + vec3(0.4, 0.0, 0.0)) - 0.5,
    (strataLine - 0.5) * 0.65,
    vn3(P * 1.15 + vec3(0.0, 0.0, 0.4)) - 0.5
  );
  N = normalize(N + bump * 0.34);

  // 현무암 기본 색 (따뜻한 제주 화산석 회흑~갈회색 + 층리 하이라이트 + 기공 암부)
  vec3 basaltDark = vec3(0.055, 0.060, 0.066);
  vec3 basaltMid  = vec3(0.115, 0.122, 0.128);
  vec3 basaltSun  = vec3(0.195, 0.192, 0.184);
  vec3 alb = mix(basaltDark, basaltMid, smoothstep(0.24, 0.76, rockTex));
  alb = mix(alb, basaltSun, strataLine * 0.36 * smoothstep(2.0, 22.0, P.y));
  alb *= 0.80 + 0.36 * smoothstep(0.22, 0.78, pores) * (0.9 + 0.2 * fine);

  // 바위 상단/완만한 사면의 제주 고산 이끼 & 고산 초지
  float dist = length(P.xz);
  float slopeUp = smoothstep(0.44, 0.82, N.y);
  float mossNoise = fbm(P.xz * 0.16 + 3.1);
  float mossAmt = slopeUp * smoothstep(0.28, 0.72, mossNoise) * smoothstep(0.6, 3.2, P.y);
  vec3 mossCol = mix(vec3(0.085, 0.145, 0.060), vec3(0.145, 0.195, 0.078), fbm(P.xz * 0.35));
  alb = mix(alb, mossCol, mossAmt * 0.86);

  // 트랙 외곽 평지(P.y < 1.2 && dist > 47.5)는 자연스럽게 한라산 고산 초지로 전환
  float meadowMask = smoothstep(47.2, 54.0, dist) * smoothstep(2.8, 0.3, P.y);
  vec3 grassCol = mix(vec3(0.095, 0.165, 0.068), vec3(0.175, 0.215, 0.085), fbm(P.xz * 0.14));
  alb = mix(alb, grassCol, meadowMask * 0.92);

  // 바위 아랫단 습기(wet band): 호수 수면 근처(P.y < 1.25 && dist < 41.0)는 어둡고 촉촉하게 젖어 반사광 맺힘
  float wet = smoothstep(1.25, -0.25, P.y) * smoothstep(41.5, 36.5, dist);
  alb *= mix(1.0, 0.44, wet);
  float rough = mix(mix(0.86, 0.94, mossAmt), 0.18, wet);
  float ao = clamp(0.62 + 0.38 * smoothstep(-0.3, 6.0, P.y) * (0.7 + 0.3 * rockTex), 0.45, 1.0);

  vec3 col = lit(alb, N, P, rough, ao, 1.0, mix(0.04, 0.06, wet));
  return vec4(col, 1.0);
}`,
  });

  // 4. 바닥 지형 (물가 현무암 경사 + 연속 분화구 능선 지형)
  const shoreGeo = new T.RingGeometry(33.2, 40.0, 96, 4);
  shoreGeo.rotateX(-Math.PI / 2);
  const sPos = shoreGeo.attributes.position;
  for (let i = 0; i < sPos.count; i++) {
    const x = sPos.getX(i), z = sPos.getZ(i);
    const r = Math.hypot(x, z);
    const wave = Math.sin(Math.atan2(z, x) * 11.0) * 0.06;
    sPos.setY(i, r < 35.4 ? -0.46 : r < 38.2 ? -0.15 + wave : -0.02);
  }
  shoreGeo.computeVertexNormals();
  root.add(new T.Mesh(shoreGeo, rockMat));

  // 트랙 바깥 고산 초지 연결 링(r=48~54) + 연속 분화구 능선(r=52~235)
  const vergeGeo = new T.RingGeometry(48.0, 54.5, 96);
  vergeGeo.rotateX(-Math.PI / 2);
  const vergeMesh = new T.Mesh(vergeGeo, rockMat);
  vergeMesh.position.y = -0.07;
  root.add(vergeMesh);

  const craterRimMesh = new T.Mesh(buildCraterRimGeo(), rockMat);
  root.add(craterRimMesh);

  // 물가 주변 자연스러운 현무암 바위 (wet band 셰이더 공유)
  const rimGroup = new T.Group();
  const shoreRockGeo = buildShoreRockGeo();
  const dummy = new T.Object3D();
  const shoreRocks = new T.InstancedMesh(shoreRockGeo, rockMat, 36);
  for (let i = 0; i < 36; i++) {
    const ang = (i / 36) * Math.PI * 2 + 0.09;
    const r = 35.3 + (i % 3) * 1.15;
    const s = 0.62 + (i % 4) * 0.34;
    dummy.position.set(Math.cos(ang) * r, -0.22 + s * 0.22, Math.sin(ang) * r);
    dummy.scale.set(s * 1.45, s * 0.58, s * 1.1);
    dummy.rotation.set((i % 2) * 0.08, ang * 2.1, (i % 3) * 0.06);
    dummy.updateMatrix();
    shoreRocks.setMatrixAt(i, dummy.matrix);
  }
  shoreRocks.instanceMatrix.needsUpdate = true;
  rimGroup.add(shoreRocks);

  // 5. 바람(uWind)에 살랑이는 제주 식생 알파 컷아웃 (억새 군락 · 조릿대 · 구상나무)
  function makeWindFloraMat(name, mapTex, swayAmt = 0.22, trAmt = 0.55) {
    return mat({
      name,
      side: T.DoubleSide,
      uniforms: { uMap: { value: mapTex }, uSway: { value: swayAmt }, uTr: { value: trAmt } },
      vary: 'vec2 vUv;',
      vert: `uniform float uSway;
void vert(inout vec3 P, inout vec3 N){
  vUv = uv;
  float tip = uv.y * uv.y;
  vec2 w = windAt(P.xz);
  P.xz += w * tip * uSway;
  P.y -= length(w) * tip * uSway * 0.14;
  N = normalize(vec3(0.0, 0.82, 0.0) + N * 0.35);
}`,
      alpha: `uniform sampler2D uMap;
float alpha(){ return texture(uMap, vUv).a; }`,
      frag: `uniform float uTr;
vec4 frag(){
  vec3 texCol = texture(uMap, vUv).rgb;
  // sRGB → Linear 변환 (침엽수/억새 실루엣이 너무 어둡게 죽지 않도록 보정)
  vec3 alb = pow(max(texCol, vec3(0.001)), vec3(1.85)) * 1.45;
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  float ao = mix(0.55, 1.0, vUv.y);
  vec3 col = litLeaf(alb, N, vP, 0.78, ao, 1.0, uTr, 0.03);
  return vec4(col, 1.0);
}`,
    });
  }

  // 한라산 구상나무 알파 컷아웃 군락 (단순 원뿔 대신 침엽수 가지 실루엣)
  const firGeo = buildCrossPlaneGeo(4.4, 5.6, 3);
  const firMat = makeWindFloraMat('jejurox-fir', getFirTexture(), 0.12, 0.32);
  const firSpots = [];
  for (let i = 0; i < 64; i++) {
    const ang = (i / 64) * Math.PI * 2 + (i % 3) * 0.025;
    if (Math.cos(ang) > 0.28 && Math.abs(Math.sin(ang)) < 0.90) continue;
    const r = 53.5 + (i % 5) * 4.4;
    const sc = 0.82 + (i % 4) * 0.22;
    firSpots.push({ x: Math.cos(ang) * r, z: Math.sin(ang) * r, sc, rot: i * 1.3 });
  }
  const firInst = new T.InstancedMesh(firGeo, firMat, firSpots.length);
  firSpots.forEach((p, idx) => {
    dummy.position.set(p.x, -0.1, p.z);
    dummy.scale.set(p.sc, p.sc, p.sc);
    dummy.rotation.set(0, p.rot, 0);
    dummy.updateMatrix();
    firInst.setMatrixAt(idx, dummy.matrix);
  });
  firInst.instanceMatrix.needsUpdate = true;
  rimGroup.add(firInst);

  // 제주 억새 군락 (바람에 살랑이는 은빛 이삭)
  const eulaliaGeo = buildCrossPlaneGeo(1.85, 1.75, 3);
  const eulaliaMat = makeWindFloraMat('jejurox-eulalia', getFloraTexture('eulalia'), 0.28, 0.65);
  const eulaliaSpots = [];
  for (let i = 0; i < 104; i++) {
    const ang = (i / 104) * Math.PI * 2 + (i % 5) * 0.018;
    const isInner = i % 3 === 0;
    if (!isInner && Math.cos(ang) > 0.34 && Math.abs(Math.sin(ang)) < 0.88) continue;
    const r = isInner ? 37.9 + (i % 2) * 1.15 : 49.4 + (i % 4) * 2.2;
    const sc = isInner ? 0.72 + (i % 3) * 0.14 : 0.92 + (i % 3) * 0.24;
    eulaliaSpots.push({ x: Math.cos(ang) * r, z: Math.sin(ang) * r, sc, rot: i * 0.9 });
  }
  const eulaliaInst = new T.InstancedMesh(eulaliaGeo, eulaliaMat, eulaliaSpots.length);
  eulaliaSpots.forEach((p, idx) => {
    dummy.position.set(p.x, -0.06, p.z);
    dummy.scale.set(p.sc, p.sc, p.sc);
    dummy.rotation.set(0, p.rot, 0);
    dummy.updateMatrix();
    eulaliaInst.setMatrixAt(idx, dummy.matrix);
  });
  eulaliaInst.instanceMatrix.needsUpdate = true;
  rimGroup.add(eulaliaInst);

  // 제주 조릿대 군락
  const sasaGeo = buildCrossPlaneGeo(1.6, 1.05, 3);
  const sasaMat = makeWindFloraMat('jejurox-sasa', getFloraTexture('sasa'), 0.16, 0.50);
  const sasaSpots = [];
  for (let i = 0; i < 80; i++) {
    const ang = (i / 80) * Math.PI * 2 + 0.04;
    if (Math.cos(ang) > 0.32 && Math.abs(Math.sin(ang)) < 0.88) continue;
    const r = 50.6 + (i % 5) * 2.6;
    const sc = 0.85 + (i % 3) * 0.22;
    sasaSpots.push({ x: Math.cos(ang) * r, z: Math.sin(ang) * r, sc, rot: i * 1.4 });
  }
  const sasaInst = new T.InstancedMesh(sasaGeo, sasaMat, sasaSpots.length);
  sasaSpots.forEach((p, idx) => {
    dummy.position.set(p.x, -0.06, p.z);
    dummy.scale.set(p.sc, p.sc, p.sc);
    dummy.rotation.set(0, p.rot, 0);
    dummy.updateMatrix();
    sasaInst.setMatrixAt(idx, dummy.matrix);
  });
  sasaInst.instanceMatrix.needsUpdate = true;
  rimGroup.add(sasaInst);
  root.add(rimGroup);

  // 6. 우레탄 원형 트랙 (미세 고무 입자 + 살짝 젖은 듯한 태양 반사광 GGX PBR + 선명한 레인선 + 거리 표식)
  const trackTex = getTrackTexture();
  const trackMat = mat({
    name: 'jejurox-urethane-track',
    uniforms: { uTrack: { value: trackTex } },
    vary: 'vec2 vUv;',
    vert: `void vert(inout vec3 P, inout vec3 N){ vUv = uv; }`,
    frag: /* glsl */ `
uniform sampler2D uTrack;
vec4 frag(){
  vec2 q = vP.xz;
  // 미세 우레탄 입자 + 살짝 촉촉한 아침 이슬 반사 얼룩
  vec3 tCol = pow(max(texture(uTrack, q * 0.22).rgb, vec3(0.001)), vec3(2.2));
  float grain = vn(q * 6.5);
  float dew = smoothstep(0.38, 0.76, fbm(q * 0.14 + 1.2));
  vec3 alb = tCol * mix(0.88, 1.08, grain) * mix(1.0, 0.84, dew * 0.35);

  // 미세 입자 노멀 섭동 + 태양 반사광
  vec3 N = normalize(vec3((vn(q * 8.0) - 0.5) * 0.12, 1.0, (vn(q * 8.0 + 4.1) - 0.5) * 0.12));
  float rough = mix(0.68, 0.34, dew);
  vec3 col = lit(alb, N, vP, rough, 1.0, 1.0, mix(0.04, 0.065, dew));
  return vec4(col, 1.0);
}`,
  });
  const trackMesh = new T.Mesh(new T.RingGeometry(TRACK_RADIUS - 4.2, TRACK_RADIUS + 4.2, 112), trackMat);
  trackMesh.rotation.x = -Math.PI / 2;
  trackMesh.position.y = 0.01;
  root.add(trackMesh);

  // 선명한 레인 흰색 라인 (PBR 통일)
  const lineMat = mat({
    name: 'jejurox-track-line',
    frag: `vec4 frag(){
      vec3 col = lit(vec3(0.82, 0.85, 0.86), vec3(0.0, 1.0, 0.0), vP, 0.52, 1.0, 1.0, 0.04);
      return vec4(col, 1.0);
    }`,
  });
  for (const dr of [-3.65, -1.18, 1.18, 3.65]) {
    const r = TRACK_RADIUS + dr;
    const l = new T.Mesh(new T.RingGeometry(r - 0.075, r + 0.075, 112), lineMat);
    l.rotation.x = -Math.PI / 2;
    l.position.y = 0.022;
    root.add(l);
  }

  // 트랙 거리 표식 데칼 (START, 50m, 100m, 150m, 200m, 250m)
  const trackMarks = [
    { dist: 0, label: 'START' },
    { dist: 50, label: '50m' },
    { dist: 100, label: '100m' },
    { dist: 150, label: '150m' },
    { dist: 200, label: '200m' },
    { dist: 250, label: '250m' },
  ];
  const markGeo = new T.PlaneGeometry(5.2, 2.5);
  markGeo.rotateX(-Math.PI / 2);
  for (const mk of trackMarks) {
    const ang = -mk.dist / TRACK_RADIUS;
    const m = new T.Mesh(
      markGeo,
      new T.MeshBasicMaterial({
        map: getTrackMarkTexture(mk.label),
        transparent: true,
        depthWrite: false,
      })
    );
    m.position.set(Math.cos(ang) * TRACK_RADIUS, 0.028, Math.sin(ang) * TRACK_RADIUS);
    m.rotation.y = Math.atan2(-Math.sin(ang), Math.cos(ang));
    root.add(m);
  }

  // 트랙 내외곽 현무암 경계석 + 제주 돌블록 포인트 (실사 현무암 PBR 공유)
  const curbIn = new T.Mesh(new T.TorusGeometry(TRACK_RADIUS - 4.28, 0.19, 8, 112), rockMat);
  curbIn.rotation.x = Math.PI / 2;
  curbIn.position.y = 0.09;
  root.add(curbIn);
  const curbOut = new T.Mesh(new T.TorusGeometry(TRACK_RADIUS + 4.28, 0.19, 8, 112), rockMat);
  curbOut.rotation.x = Math.PI / 2;
  curbOut.position.y = 0.09;
  root.add(curbOut);

  const curbBlockGeo = new T.BoxGeometry(0.45, 0.34, 1.35);
  const curbBlockCount = 48;
  const curbBlocks = new T.InstancedMesh(curbBlockGeo, rockMat, curbBlockCount);
  let cbi = 0;
  for (let i = 0; i < curbBlockCount; i++) {
    const ang = (i / curbBlockCount) * Math.PI * 2;
    if (Math.abs(ang) < 0.22 || Math.abs(ang - Math.PI * 2) < 0.22) continue;
    const r = TRACK_RADIUS + 4.55;
    dummy.position.set(Math.cos(ang) * r, 0.15, Math.sin(ang) * r);
    dummy.scale.set(1, 0.9 + (i % 3) * 0.15, 1);
    dummy.rotation.set(0, -ang, 0);
    dummy.updateMatrix();
    curbBlocks.setMatrixAt(cbi++, dummy.matrix);
  }
  curbBlocks.count = cbi;
  curbBlocks.instanceMatrix.needsUpdate = true;
  root.add(curbBlocks);

  // 동쪽 스타트/피니시 & 교대 아치
  const archGroup = new T.Group();
  archGroup.position.set(TRACK_RADIUS, 0, 0);
  const darkMetal = new T.MeshStandardMaterial({ color: 0x202a33, roughness: 0.42, metalness: 0.45 });
  const cleanWhite = new T.MeshStandardMaterial({ color: 0xf0f4f7, roughness: 0.48, metalness: 0.15 });
  const orangeGlow = new T.MeshStandardMaterial({ color: 0xff7a18, emissive: 0x6b2c04, roughness: 0.38 });
  const basaltPropMat = new T.MeshStandardMaterial({ map: getBasaltTexture(2, 2), color: 0xb0b8c0, roughness: 0.9 });

  const pillarGeo = new T.BoxGeometry(0.62, 5.4, 0.62);
  const pLeft = new T.Mesh(pillarGeo, cleanWhite);
  pLeft.position.set(-4.4, 2.7, 0);
  const pRight = new T.Mesh(pillarGeo, cleanWhite);
  pRight.position.set(4.4, 2.7, 0);
  const baseGeo = new T.BoxGeometry(1.0, 0.55, 1.0);
  const bLeft = new T.Mesh(baseGeo, darkMetal);
  bLeft.position.set(-4.4, 0.28, 0);
  const bRight = new T.Mesh(baseGeo, darkMetal);
  bRight.position.set(4.4, 0.28, 0);
  const accentStripeGeo = new T.BoxGeometry(0.68, 0.42, 0.68);
  const aLeft = new T.Mesh(accentStripeGeo, orangeGlow);
  aLeft.position.set(-4.4, 3.85, 0);
  const aRight = new T.Mesh(accentStripeGeo, orangeGlow);
  aRight.position.set(4.4, 3.85, 0);

  const bannerTex = getSignTexture('JEJUROX', 'HALLASAN DOUBLES', '#15202b', '#ff8c24');
  const banner = new T.Mesh(
    new T.BoxGeometry(9.6, 1.45, 0.52),
    new T.MeshStandardMaterial({ map: bannerTex, roughness: 0.38 })
  );
  banner.position.set(0, 5.25, 0);
  const topCap = new T.Mesh(new T.BoxGeometry(9.9, 0.16, 0.66), orangeGlow);
  topCap.position.set(0, 6.02, 0);
  archGroup.add(pLeft, pRight, bLeft, bRight, aLeft, aRight, banner, topCap);
  root.add(archGroup);

  // 7. 오른편 넓은 특설 데크 (목재 판재 GGX PBR + 8종목 구역)
  const deckGroup = new T.Group();
  const woodMat = mat({
    name: 'jejurox-wood-deck',
    uniforms: { uWood: { value: getWoodDeckTexture() } },
    frag: `uniform sampler2D uWood;
vec4 frag(){
  vec3 t = pow(max(texture(uWood, vP.xz * 0.14).rgb, vec3(0.001)), vec3(2.2));
  vec3 N = normalize(vN);
  vec3 col = lit(t * 0.92, N, vP, 0.72, 1.0, 1.0, 0.04);
  return vec4(col, 1.0);
}`,
  });
  const deckSlab = new T.Mesh(new T.BoxGeometry(36, 0.48, 92), woodMat);
  deckSlab.position.set(70, DECK_Y - 0.24, 0);
  deckGroup.add(deckSlab);

  const deckFrame = new T.Mesh(new T.BoxGeometry(36.9, 0.36, 92.9), rockMat);
  deckFrame.position.set(70, DECK_Y - 0.32, 0);
  deckGroup.add(deckFrame);

  const bridge = new T.Mesh(new T.BoxGeometry(5.0, 0.24, 14), woodMat);
  bridge.position.set(50.2, 0.12, 0);
  deckGroup.add(bridge);

  const stationProps = {};
  const turfStripMat = mat({
    name: 'jejurox-station-turf',
    frag: `vec4 frag(){
      float g = vn(vP.xz * 5.0);
      vec3 alb = vec3(0.045, 0.115, 0.072) * (0.85 + 0.3 * g);
      return vec4(lit(alb, normalize(vN), vP, 0.88, 1.0, 1.0, 0.03), 1.0);
    }`,
  });
  const matDark = mat({
    name: 'jejurox-station-mat',
    frag: `vec4 frag(){
      float g = vn(vP.xz * 7.0);
      vec3 alb = vec3(0.038, 0.052, 0.068) * (0.88 + 0.24 * g);
      return vec4(lit(alb, normalize(vN), vP, 0.66, 1.0, 1.0, 0.045), 1.0);
    }`,
  });
  const cheerZoneMat = new T.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.42,
    side: T.DoubleSide,
  });

  STATION_ZONES.forEach((zone, idx) => {
    const zg = new T.Group();
    zg.position.set(zone.x, DECK_Y, zone.z);

    const pad = new T.Mesh(new T.BoxGeometry(20, 0.05, 8.2), idx % 2 === 0 ? matDark : turfStripMat);
    pad.position.set(6, 0.025, 0);
    zg.add(pad);

    const accentMat = new T.MeshStandardMaterial({
      color: zone.accent,
      emissive: zone.accent,
      emissiveIntensity: 0.28,
      roughness: 0.35,
    });
    const stripFront = new T.Mesh(new T.BoxGeometry(20.2, 0.065, 0.22), accentMat);
    stripFront.position.set(6, 0.04, -4.1);
    const stripBack = new T.Mesh(new T.BoxGeometry(20.2, 0.065, 0.22), accentMat);
    stripBack.position.set(6, 0.04, 4.1);
    const stripLeft = new T.Mesh(new T.BoxGeometry(0.22, 0.065, 8.2), accentMat);
    stripLeft.position.set(-4.0, 0.04, 0);
    const stripRight = new T.Mesh(new T.BoxGeometry(0.22, 0.065, 8.2), accentMat);
    stripRight.position.set(16.0, 0.04, 0);
    zg.add(stripFront, stripBack, stripLeft, stripRight);

    const cheerPad = new T.Mesh(new T.RingGeometry(0.55, 0.72, 24), cheerZoneMat);
    cheerPad.rotation.x = -Math.PI / 2;
    cheerPad.position.set(-0.6, 0.058, -2.35);
    zg.add(cheerPad);

    const signTex = getSignTexture(zone.id, zone.name.slice(0, 8), '#16222e', '#' + zone.accent.toString(16).padStart(6, '0'));
    const pylon = new T.Mesh(new T.BoxGeometry(0.24, 2.75, 0.24), cleanWhite);
    pylon.position.set(-4.6, 1.38, -3.55);
    const pylonBase = new T.Mesh(new T.BoxGeometry(0.55, 0.18, 0.55), darkMetal);
    pylonBase.position.set(-4.6, 0.09, -3.55);
    const signBoard = new T.Mesh(
      new T.BoxGeometry(2.55, 1.18, 0.14),
      new T.MeshStandardMaterial({ map: signTex, roughness: 0.36 })
    );
    signBoard.position.set(-4.6, 2.48, -3.55);
    signBoard.rotation.y = -Math.PI / 5;
    zg.add(pylon, pylonBase, signBoard);

    if (zone.id === 'S1') {
      const frame = new T.Group();
      frame.position.set(-1.35, 0, 0);
      const col = new T.Mesh(new T.BoxGeometry(0.32, 2.35, 0.65), darkMetal);
      col.position.set(0, 1.18, 0);
      const wheel = new T.Mesh(
        new T.CylinderGeometry(0.42, 0.42, 0.22, 16),
        new T.MeshStandardMaterial({ color: 0x38d9f5, roughness: 0.35, metalness: 0.4 })
      );
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(0.22, 0.72, 0);
      const handleBar = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 0.72, 8), orangeGlow);
      handleBar.rotation.x = Math.PI / 2;
      handleBar.position.set(0.62, 1.85, 0);
      frame.add(col, wheel, handleBar);
      zg.add(frame);
      stationProps.S1 = { wheel, handleBar };
    } else if (zone.id === 'S2') {
      const sled = new T.Group();
      const base = new T.Mesh(new T.BoxGeometry(1.5, 0.18, 1.15), darkMetal);
      base.position.y = 0.1;
      const rockLoad = new T.Mesh(new T.BoxGeometry(1.1, 0.62, 0.85), basaltPropMat);
      rockLoad.position.set(0.08, 0.48, 0);
      const poleL = new T.Mesh(new T.CylinderGeometry(0.04, 0.04, 1.35, 8), orangeGlow);
      poleL.position.set(-0.62, 0.72, -0.4);
      const poleR = poleL.clone();
      poleR.position.z = 0.4;
      sled.add(base, rockLoad, poleL, poleR);
      sled.position.set(1.2, 0.04, 0);
      zg.add(sled);
      stationProps.S2 = { sled };
    } else if (zone.id === 'S3') {
      const pullSled = new T.Group();
      const base = new T.Mesh(new T.BoxGeometry(1.4, 0.22, 1.1), darkMetal);
      base.position.y = 0.12;
      const stone = new T.Mesh(new T.DodecahedronGeometry(0.56, 0), basaltPropMat);
      stone.position.set(0, 0.56, 0);
      pullSled.add(base, stone);
      pullSled.position.set(13.5, 0.04, 0);
      const rope = new T.Mesh(
        new T.CylinderGeometry(0.04, 0.04, 1, 8),
        new T.MeshStandardMaterial({ color: 0xd9b372, roughness: 0.9 })
      );
      rope.rotation.z = Math.PI / 2;
      rope.position.set(7.0, 0.75, 0);
      rope.scale.set(1, 13.0, 1);
      zg.add(pullSled, rope);
      stationProps.S3 = { pullSled, rope };
    } else if (zone.id === 'S4') {
      const ringGeo = new T.RingGeometry(0.55, 0.85, 28);
      ringGeo.rotateX(-Math.PI / 2);
      const targetRing = new T.Mesh(
        ringGeo,
        new T.MeshBasicMaterial({ color: 0xff5ea8, side: T.DoubleSide })
      );
      targetRing.position.set(2.8, 0.09, 0);
      zg.add(targetRing);
      stationProps.S4 = { targetRing };
    } else if (zone.id === 'S5') {
      const erg = new T.Group();
      const hull = new T.Mesh(
        new T.BoxGeometry(2.6, 0.34, 0.72),
        new T.MeshStandardMaterial({ color: 0x168d80, roughness: 0.45 })
      );
      hull.position.set(-0.3, 0.22, 0);
      const wheel = new T.Mesh(new T.CylinderGeometry(0.35, 0.35, 0.2, 16), darkMetal);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(-1.35, 0.56, 0);
      const oar = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.9, 8), orangeGlow);
      oar.rotation.x = Math.PI / 2;
      oar.position.set(-0.5, 0.92, 0);
      erg.add(hull, wheel, oar);
      zg.add(erg);
      stationProps.S5 = { wheel, oar };
    } else if (zone.id === 'S6') {
      const crateGeo = new T.BoxGeometry(0.42, 0.36, 0.32);
      const crateMat = new T.MeshStandardMaterial({ color: 0xff7a18, roughness: 0.55 });
      const crateL = new T.Mesh(crateGeo, crateMat);
      const crateR = new T.Mesh(crateGeo, crateMat);
      const fruitGeo = new T.SphereGeometry(0.065, 8, 8);
      const fruitMat = new T.MeshStandardMaterial({ color: 0xffae1a, roughness: 0.4 });
      for (const c of [crateL, crateR]) {
        for (let k = -1; k <= 1; k++) {
          const f = new T.Mesh(fruitGeo, fruitMat);
          f.position.set(k * 0.11, 0.18, 0);
          c.add(f);
        }
        c.position.set(0.3, 0.2, c === crateL ? -0.6 : 0.6);
        zg.add(c);
      }
      stationProps.S6 = { crateL, crateR };
    } else if (zone.id === 'S7') {
      const bag = new T.Mesh(
        new T.CapsuleGeometry(0.18, 0.72, 6, 12),
        new T.MeshStandardMaterial({ color: 0x9b3b24, roughness: 0.88 })
      );
      bag.rotation.x = Math.PI / 2;
      bag.position.set(0.4, 0.25, 0);
      zg.add(bag);
      stationProps.S7 = { bag };
    } else if (zone.id === 'S8') {
      const wall = new T.Mesh(new T.BoxGeometry(0.45, 3.8, 3.6), basaltPropMat);
      wall.position.set(2.4, 1.9, 0);
      const ring = new T.Mesh(
        new T.TorusGeometry(0.46, 0.06, 10, 28),
        new T.MeshStandardMaterial({
          color: 0xffb422,
          emissive: 0xff8c00,
          emissiveIntensity: 0.85,
        })
      );
      ring.rotation.y = Math.PI / 2;
      ring.position.set(2.14, 2.95, 0);
      const bullseye = new T.Mesh(
        new T.CircleGeometry(0.42, 24),
        new T.MeshBasicMaterial({ color: 0x241910, side: T.DoubleSide })
      );
      bullseye.rotation.y = -Math.PI / 2;
      bullseye.position.set(2.15, 2.95, 0);

      const ball = new T.Group();
      const body = new T.Mesh(
        new T.SphereGeometry(0.22, 16, 14),
        new T.MeshStandardMaterial({ color: 0xff8a14, roughness: 0.48 })
      );
      const bump = new T.Mesh(
        new T.SphereGeometry(0.08, 10, 8),
        new T.MeshStandardMaterial({ color: 0xff8a14, roughness: 0.48 })
      );
      bump.position.y = 0.21;
      const leaf = new T.Mesh(
        new T.ConeGeometry(0.06, 0.16, 5),
        new T.MeshStandardMaterial({ color: 0x4ca62a, roughness: 0.6 })
      );
      leaf.position.set(0.06, 0.25, 0);
      leaf.rotation.z = -0.8;
      ball.add(body, bump, leaf);
      ball.position.set(0.55, 1.05, 0);

      zg.add(wall, ring, bullseye, ball);
      stationProps.S8 = { ball, ring };
    }

    deckGroup.add(zg);
  });

  root.add(deckGroup);

  // 8. 교대 / EXCELLENT TAG 바닥 광원 링 VFX
  const tagRing = new T.Mesh(
    new T.RingGeometry(0.65, 1.32, 32),
    new T.MeshBasicMaterial({ color: 0xffcc29, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false })
  );
  tagRing.rotation.x = -Math.PI / 2;
  tagRing.position.y = 0.08;
  root.add(tagRing);
  let tagVfxT = 0;

  // 9. 경량 풀링 3D 파티클 시스템 (단일 InstancedMesh 140슬롯)
  const MAX_P = 140;
  const pGeo = new T.IcosahedronGeometry(0.11, 0);
  const pMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false });
  const pMesh = new T.InstancedMesh(pGeo, pMat, MAX_P);
  pMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  pMesh.frustumCulled = false;
  const pDummy = new T.Object3D();
  const pColTmp = new T.Color();
  const particles = Array.from({ length: MAX_P }, () => ({
    life: 0, maxLife: 1, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, grav: 7, size: 1, grow: 0, spin: 0,
  }));
  pDummy.scale.set(0, 0, 0);
  pDummy.updateMatrix();
  for (let i = 0; i < MAX_P; i++) {
    pMesh.setMatrixAt(i, pDummy.matrix);
    pMesh.setColorAt(i, pColTmp.setHex(0xffffff));
  }
  pMesh.instanceMatrix.needsUpdate = true;
  if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
  root.add(pMesh);
  let pCursor = 0;

  function spawnParticle(x, y, z, vx, vy, vz, life, size, hexColor, grav = 7.5, grow = 0) {
    const idx = pCursor;
    const p = particles[idx];
    pCursor = (pCursor + 1) % MAX_P;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = life; p.maxLife = life;
    p.size = size; p.grav = grav; p.grow = grow;
    p.spin = (Math.random() - 0.5) * 9;
    pMesh.setColorAt(idx, pColTmp.setHex(hexColor));
    if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
  }

  // 10. 시간대별 물리 대기 프리셋 (R1~3 아침 운해 → R4~6 정오 햇살 → R7~8·월볼 골든아워)
  const TOD_PRESETS = {
    morning: { az: 118, el: 27, haze: 0.90, cloud: 0.44, fogDens: 0.00055, fogBlue: 1.35, sunInt: 2.1, hemiInt: 1.15 },
    midday:  { az: 162, el: 56, haze: 0.70, cloud: 0.34, fogDens: 0.00040, fogBlue: 1.20, sunInt: 2.4, hemiInt: 1.22 },
    sunset:  { az: 252, el: 9.5, haze: 1.35, cloud: 0.54, fogDens: 0.00095, fogBlue: 1.05, sunInt: 2.0, hemiInt: 0.95 },
  };
  let activeTodKey = 'morning';
  const curAtmo = { ...TOD_PRESETS.morning };

  function applyAtmosphere(todKey, dt, snap = false) {
    activeTodKey = todKey in TOD_PRESETS ? todKey : 'morning';
    const P = TOD_PRESETS[activeTodKey];
    const k = snap ? 1 : 1 - Math.exp(-dt * 1.4);

    curAtmo.az = lerp(curAtmo.az, P.az, k);
    curAtmo.el = lerp(curAtmo.el, P.el, k);
    curAtmo.haze = lerp(curAtmo.haze, P.haze, k);
    curAtmo.cloud = lerp(curAtmo.cloud, P.cloud, k);
    curAtmo.fogDens = lerp(curAtmo.fogDens, P.fogDens, k);
    curAtmo.fogBlue = lerp(curAtmo.fogBlue, P.fogBlue, k);

    U.uFog.value.set(curAtmo.fogDens, curAtmo.fogBlue, 0, 0);
    atmo?.update(curAtmo.az, curAtmo.el, curAtmo.haze, curAtmo.cloud, dt, snap);

    // 소품용 StandardMaterial 광원을 물리 태양/하늘빛과 동기화
    sun.position.copy(U.uSun.value).multiplyScalar(95);
    const sc = U.uSunC.value;
    const maxS = Math.max(sc.r, sc.g, sc.b, 1e-3);
    sun.color.setRGB(sc.r / maxS, sc.g / maxS, sc.b / maxS);
    sun.intensity = lerp(sun.intensity, P.sunInt, k);
    const sh0 = U.uSH.value[0];
    const maxH = Math.max(sh0.x, sh0.y, sh0.z, 1e-3);
    hemi.color.setRGB(sh0.x / maxH, sh0.y / maxH, sh0.z / maxH);
    hemi.intensity = lerp(hemi.intensity, P.hemiInt, k);
  }
  applyAtmosphere('morning', 1, true);

  return {
    root,
    stationProps,
    getTimeOfDay() {
      return activeTodKey;
    },
    updateAtmosphere(todKey, dt, snap = false) {
      applyAtmosphere(todKey, dt, snap);
    },
    emitSledDust(x, y, z, count = 4) {
      const cols = [0x8b7d6b, 0x676058, 0xa89b89];
      for (let i = 0; i < count; i++) {
        spawnParticle(
          x + (Math.random() - 0.5) * 0.9,
          y + 0.1 + Math.random() * 0.2,
          z + (Math.random() - 0.5) * 0.9,
          (Math.random() - 0.5) * 1.4 - 0.9,
          0.6 + Math.random() * 1.1,
          (Math.random() - 0.5) * 1.3,
          0.55 + Math.random() * 0.35,
          1.2 + Math.random() * 1.2,
          cols[i % cols.length],
          1.6,
          1.5
        );
      }
    },
    emitWaterSplash(x, y, z, count = 6) {
      const cols = [0x88f7f2, 0xe8fdff, 0x25c9be];
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        spawnParticle(
          x + (Math.random() - 0.5) * 0.6,
          y + 0.28,
          z + side * (0.45 + Math.random() * 0.3),
          (Math.random() - 0.5) * 1.6,
          2.0 + Math.random() * 2.1,
          side * (1.2 + Math.random() * 1.8),
          0.5 + Math.random() * 0.3,
          0.75 + Math.random() * 0.65,
          cols[i % cols.length],
          9.2,
          -0.2
        );
      }
    },
    emitWallBallBurst(x, y, z, count = 14) {
      const cols = [0xff8a14, 0xffb822, 0xff6b9d, 0xfff078, 0x3ce0b0];
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + Math.random() * 0.4;
        const spd = 1.6 + Math.random() * 2.6;
        spawnParticle(
          x + (Math.random() - 0.5) * 0.3,
          y + (Math.random() - 0.5) * 0.3,
          z + (Math.random() - 0.5) * 0.3,
          -Math.abs(Math.cos(ang)) * spd * 0.8 - 0.6,
          1.4 + Math.random() * 2.4,
          Math.sin(ang) * spd,
          0.75 + Math.random() * 0.45,
          0.8 + Math.random() * 0.7,
          cols[i % cols.length],
          5.8,
          0.1
        );
      }
    },
    triggerTagVfx(x, y, z, excellent) {
      tagRing.position.set(x, y + 0.08, z);
      tagRing.material.color.setHex(excellent ? 0xffc824 : 0x38e2d0);
      tagVfxT = excellent ? 0.95 : 0.72;
      const count = excellent ? 20 : 12;
      const cols = excellent ? [0xffd02b, 0xff8a14, 0x3ce8d0] : [0x38e2d0, 0xbefcf5, 0xffffff];
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const r = 1.5 + Math.random() * 1.9;
        spawnParticle(
          x + Math.cos(a) * 0.4,
          y + 0.45 + Math.random() * 0.8,
          z + Math.sin(a) * 0.4,
          Math.cos(a) * r,
          2.2 + Math.random() * 2.0,
          Math.sin(a) * r,
          0.6 + Math.random() * 0.35,
          excellent ? 1.1 : 0.78,
          cols[i % cols.length],
          4.5,
          0.2
        );
      }
    },
    updateVfx(dt) {
      if (tagVfxT > 0) {
        tagVfxT = Math.max(0, tagVfxT - dt);
        const k = 1 - tagVfxT / 0.95;
        tagRing.scale.setScalar(0.8 + k * 3.3);
        tagRing.material.opacity = Math.max(0, (1 - k) * 0.92);
      } else {
        tagRing.material.opacity = 0;
      }

      let anyUpdated = false;
      for (let i = 0; i < MAX_P; i++) {
        const p = particles[i];
        if (p.life <= 0) continue;
        anyUpdated = true;
        p.life -= dt;
        if (p.life <= 0) {
          pDummy.position.set(0, -99, 0);
          pDummy.scale.set(0, 0, 0);
          pDummy.updateMatrix();
          pMesh.setMatrixAt(i, pDummy.matrix);
          continue;
        }
        p.vy -= p.grav * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const ratio = p.life / p.maxLife;
        const sc = Math.max(0.05, p.size * (p.grow > 0 ? (1 + (1 - ratio) * p.grow) * ratio : ratio));
        pDummy.position.set(p.x, p.y, p.z);
        pDummy.rotation.set(p.life * p.spin, p.life * p.spin * 0.7, 0);
        pDummy.scale.setScalar(sc);
        pDummy.updateMatrix();
        pMesh.setMatrixAt(i, pDummy.matrix);
      }
      if (anyUpdated) pMesh.instanceMatrix.needsUpdate = true;
    },
    getStationCamera(stationIdx, progress = 0) {
      const zone = STATION_ZONES[clamp(stationIdx, 0, 7)];
      const moveX =
        zone.id === 'S2' || zone.id === 'S4' || zone.id === 'S6' || zone.id === 'S7'
          ? progress * 12.5
          : 0;
      const rx = zone.x + moveX;
      if (zone.id === 'S1' || zone.id === 'S5') {
        return {
          pos: new T.Vector3(rx + 4.4, DECK_Y + 2.55, zone.z + 3.6),
          look: new T.Vector3(rx - 1.2, DECK_Y + 1.15, zone.z),
        };
      }
      if (zone.id === 'S6') {
        return {
          pos: new T.Vector3(rx - 4.8, DECK_Y + 2.45, zone.z),
          look: new T.Vector3(rx + 3.4, DECK_Y + 1.15, zone.z),
        };
      }
      if (zone.id === 'S8') {
        return {
          pos: new T.Vector3(rx - 2.6, DECK_Y + 2.25, zone.z + 5.2),
          look: new T.Vector3(rx + 1.2, DECK_Y + 1.85, zone.z),
        };
      }
      return {
        pos: new T.Vector3(rx - 2.4, DECK_Y + 2.95, zone.z + 5.4),
        look: new T.Vector3(rx + 2.1, DECK_Y + 1.05, zone.z),
      };
    },
  };
}
