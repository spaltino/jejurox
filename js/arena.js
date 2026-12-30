// 한라산 백록담 물가 둘레형 특설 원형 트랙 + 오른편 8종목 넓은 데크 (단일 맵 재활용)
// 3D 비주얼 레이어: 맑고 햇살 가득한 한라산 고산 경기장 (텍스처는 arena-textures.js로 분리)
import { T, U, clamp, lerp } from './core.js';
import {
  getBasaltTexture,
  getTrackTexture,
  getWoodDeckTexture,
  getAlpineGrassTexture,
  getFloraTexture,
  getTrackMarkTexture,
  getSignTexture,
} from './arena-textures.js';

export const TRACK_RADIUS = 44.0;
export const LANE_OFFSET = 2.25; // -1, 0, +1 레인 오프셋
export const DECK_Y = 0.24;

// 오른편 넓은 데크 위 8종목 구역 배치 (x=62~68, z=-38.5 ~ +38.5)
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

// 화구벽 바위 지오메트리: 현무암 능선 요철 + 버텍스 컬러 변주(하부 어두운 현무암 → 중부 이끼 → 상부 햇빛 능선)
function buildCraterRockGeo() {
  const geo = new T.IcosahedronGeometry(1, 2);
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const cTmp = new T.Color();
  const cBase = new T.Color(0x3a424b);
  const cMoss = new T.Color(0x5f7950);
  const cRidge = new T.Color(0x9aa4ab);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // 층리/능선 요철 변형
    const n1 = Math.sin(x * 4.3 + z * 3.1) * Math.cos(y * 5.2);
    const n2 = Math.sin(y * 9.5 + x * 2.4) * 0.08;
    const scale = 1.0 + n1 * 0.14 + n2;
    x *= scale;
    y *= 1.0 + n1 * 0.09;
    z *= scale;
    // 하단은 넓게 퍼지도록
    if (y < 0) {
      x *= 1.0 - y * 0.28;
      z *= 1.0 - y * 0.28;
    }
    pos.setXYZ(i, x, y, z);

    // 높이 & 방향 기반 버텍스 컬러 변주
    const h01 = clamp(y * 0.5 + 0.5, 0, 1);
    const mossMask = clamp(Math.sin(x * 3.7 - z * 2.9) * 0.5 + 0.5, 0, 1) * (1 - Math.abs(h01 - 0.45) * 1.6);
    cTmp.copy(cBase).lerp(cRidge, Math.pow(h01, 1.35) * 0.82);
    if (mossMask > 0) cTmp.lerp(cMoss, mossMask * 0.52);
    cols[i * 3] = cTmp.r;
    cols[i * 3 + 1] = cTmp.g;
    cols[i * 3 + 2] = cTmp.b;
  }
  geo.setAttribute('color', new T.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}

// 교차 평면(Cross-Plane) 식생 지오메트리 (억새/조릿대 군락용)
function buildCrossPlaneGeo(w = 1.4, h = 1.35) {
  const g1 = new T.PlaneGeometry(w, h);
  g1.translate(0, h * 0.5, 0);
  const g2 = g1.clone();
  g2.rotateY(Math.PI / 3);
  const g3 = g1.clone();
  g3.rotateY((Math.PI * 2) / 3);

  const geos = [g1, g2, g3];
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

export function createArena(scene) {
  const root = new T.Group();
  root.name = 'baengnokdam-arena';
  scene.add(root);

  // 먼 화구벽에 은은한 푸른 고산 안개(FogExp2) 적용
  const alpineFog = new T.FogExp2(0xc4dff5, 0.0034);
  scene.fog = alpineFog;

  // 1. 조명 (맑고 따뜻한 한라산 아침 햇살 + 부드러운 하늘/땅 반사광)
  const hemi = new T.HemisphereLight(0xd8f0ff, 0x5c6e55, 1.25);
  root.add(hemi);

  const sun = new T.DirectionalLight(0xfff5e4, 2.25);
  sun.position.set(62, 68, 42);
  root.add(sun);

  const fill = new T.DirectionalLight(0x9be2ff, 0.58);
  fill.position.set(-60, 32, -44);
  root.add(fill);

  // 2. 맑은 한라산 고산 아침 하늘 돔 (그라데이션 + 다층 옅은 흰 구름 + 태양 광륜)
  const skyUniforms = {
    uSun: U.uSun,
    uT: U.uT,
    uTop: { value: new T.Color(0x2d7bd6) },
    uMid: { value: new T.Color(0x7bc7f5) },
    uHor: { value: new T.Color(0xeef6fc) },
    uSunGlow: { value: new T.Color(0xfff1c9) },
    uCloudCol: { value: new T.Color(0xffffff) },
    uCloudAmt: { value: 0.68 },
  };
  const skyGeo = new T.SphereGeometry(340, 32, 20);
  const skyMat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uSun, uTop, uMid, uHor, uSunGlow, uCloudCol;
      uniform float uT, uCloudAmt;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float y = clamp(d.y, -0.08, 1.0);
        vec3 col = mix(uHor, uMid, smoothstep(-0.02, 0.30, y));
        col = mix(col, uTop, smoothstep(0.24, 0.85, y));

        // 따뜻한 태양 광륜 & 태양 원반
        float sd = max(dot(d, normalize(uSun)), 0.0);
        float sunGlow = pow(sd, 16.0) * 0.42 + pow(sd, 96.0) * 0.65 + pow(sd, 420.0) * 1.25;
        col += uSunGlow * sunGlow;

        // 옅고 자연스러운 한라산 고산 흰 구름 (2옥타브 부드러운 스카이 클라우드)
        vec2 p = d.xz / (max(d.y, 0.14) + 0.18);
        float c1 = sin(p.x * 1.35 + uT * 0.028) * cos(p.y * 1.18 - uT * 0.022);
        float c2 = sin((p.x * 2.4 - p.y * 1.9) + uT * 0.04) * 0.55;
        float c3 = cos((p.x * 3.8 + p.y * 3.1) - uT * 0.03) * 0.25;
        float cl = c1 + c2 + c3;
        float cloudBand = smoothstep(0.03, 0.18, y) * (1.0 - smoothstep(0.55, 0.92, y));
        float cloudMask = smoothstep(0.18, 1.05, cl) * cloudBand * uCloudAmt;
        col = mix(col, uCloudCol, clamp(cloudMask * 0.72, 0.0, 0.78));

        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  root.add(new T.Mesh(skyGeo, skyMat));

  // 은은한 고산 아침 운해 띠 (화구벽 너머로 흐르는 옅은 안개)
  const mistUniforms = {
    uT: U.uT,
    uCol: { value: new T.Color(0xf6fbff) },
    uAlpha: { value: 0.34 },
  };
  const mistGeo = new T.CylinderGeometry(92, 66, 12, 64, 3, true);
  const mistMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    fog: false,
    uniforms: mistUniforms,
    vertexShader: `
      varying vec3 vW;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uT, uAlpha;
      uniform vec3 uCol;
      varying vec3 vW;
      varying vec2 vUv;
      void main() {
        float vFade = sin(vUv.y * 3.14159265);
        vFade *= vFade;
        float w1 = 0.5 + 0.5 * sin(vW.x * 0.055 + uT * 0.25) * cos(vW.z * 0.05 - uT * 0.20);
        float w2 = 0.5 + 0.5 * sin((vW.x - vW.z) * 0.08 + uT * 0.35);
        float a = vFade * (0.25 + 0.75 * w1 * w2) * uAlpha;
        if (a < 0.01) discard;
        gl_FragColor = vec4(uCol, a);
      }`,
  });
  const mistMesh = new T.Mesh(mistGeo, mistMat);
  mistMesh.position.y = 7.8;
  root.add(mistMesh);

  // 3. 백록담 화구호 물결 셰이더 (청록~에메랄드 그라데이션 + 햇살 반짝임 + 잔잔한 다층 파문)
  const lakeUniforms = {
    uT: U.uT,
    uCam: U.uCam,
    uSun: U.uSun,
    uRefl: { value: new T.Color(0x9ed8f5) },
    uSpec: { value: new T.Color(0xfff6dc) },
  };
  const lakeGeo = new T.CircleGeometry(35.2, 72);
  lakeGeo.rotateX(-Math.PI / 2);
  const lakeMat = new T.ShaderMaterial({
    fog: false,
    uniforms: lakeUniforms,
    vertexShader: `
      varying vec3 vWorld;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uT;
      uniform vec3 uCam, uSun, uRefl, uSpec;
      varying vec3 vWorld;
      varying vec2 vUv;
      void main() {
        float dist = length(vWorld.xz);
        float rim = smoothstep(14.0, 34.8, dist);
        float edge = smoothstep(28.5, 34.8, dist);

        // 3중 잔잔한 수면 물결 파문
        float w1 = sin(vWorld.x * 0.45 + uT * 1.10) * cos(vWorld.z * 0.40 - uT * 0.85);
        float w2 = sin((vWorld.x * 0.72 - vWorld.z * 0.64) + uT * 1.55) * 0.65;
        float w3 = cos((vWorld.x * 1.45 + vWorld.z * 1.32) - uT * 2.10) * 0.35;
        float nx = (w1 + w2 + w3) * 0.042;
        float nz = (w1 - w2 + w3 * 0.7) * 0.042;
        vec3 N = normalize(vec3(nx, 1.0, nz));

        vec3 V = normalize(uCam - vWorld);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 2.6);

        // 맑은 청록(깊은 중앙) → 에메랄드 → 얕은 아쿠아 물가 그라데이션
        vec3 deepTeal = vec3(0.05, 0.42, 0.56);
        vec3 midEmerald = vec3(0.09, 0.66, 0.64);
        vec3 shallowAqua = vec3(0.24, 0.80, 0.74);
        vec3 col = mix(deepTeal, midEmerald, rim);
        col = mix(col, shallowAqua, edge * 0.75);

        // 맑은 하늘 반사
        col = mix(col, uRefl, fres * 0.55);

        // 햇살 반짝임 (넓은 반사 + 미세 스파클 글린트)
        vec3 L = normalize(uSun);
        vec3 H = normalize(V + L);
        float specBroad = pow(max(dot(N, H), 0.0), 48.0);
        float glint = pow(max(dot(N, H), 0.0), 240.0) * (0.75 + 0.5 * sin(vWorld.x * 3.1 + vWorld.z * 2.7 + uT * 4.5));
        col += uSpec * (specBroad * 0.55 + glint * 1.35);

        // 물가 잔잔한 하얀 물거품 띠
        float waveShore = sin(uT * 1.9 + atan(vWorld.z, vWorld.x) * 16.0) * 0.32;
        float foam = smoothstep(33.1, 34.6, dist + waveShore);
        col = mix(col, mix(vec3(0.90, 0.97, 0.98), uSpec, 0.18), foam * 0.62);

        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const lake = new T.Mesh(lakeGeo, lakeMat);
  lake.position.y = -0.34;
  root.add(lake);

  // 4. 바닥 지형 (현무암 물가 경사 + 한라산 고산 초지)
  const basaltTex = getBasaltTexture(3, 3);
  const basaltMat = new T.MeshStandardMaterial({
    map: basaltTex,
    color: 0xb8c0c8,
    roughness: 0.9,
    metalness: 0.04,
  });
  const alpineGrassMat = new T.MeshStandardMaterial({
    map: getAlpineGrassTexture(),
    color: 0xdce8d2,
    roughness: 0.94,
  });

  // 물가 경사면 (r=33.2 ~ 40.0)
  const shoreGeo = new T.RingGeometry(33.2, 40.0, 64, 2);
  shoreGeo.rotateX(-Math.PI / 2);
  const sPos = shoreGeo.attributes.position;
  for (let i = 0; i < sPos.count; i++) {
    const r = Math.hypot(sPos.getX(i), sPos.getZ(i));
    sPos.setY(i, r < 35.5 ? -0.45 : r < 38.2 ? -0.14 : -0.02);
  }
  shoreGeo.computeVertexNormals();
  root.add(new T.Mesh(shoreGeo, basaltMat));

  // 외곽 고산 초지 바닥
  const outerGround = new T.Mesh(new T.RingGeometry(48.0, 230, 64), alpineGrassMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.08;
  root.add(outerGround);

  // 5. 백록담 화구벽 & 식생 (현무암 층리/이끼 화구벽 + 제주 억새·조릿대 + 구상나무 군락)
  const rimGroup = new T.Group();
  const craterRockGeo = buildCraterRockGeo();
  const cliffMat = new T.MeshStandardMaterial({
    map: getBasaltTexture(2, 2),
    color: 0xd0d8de,
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.02,
  });

  const cliffCount = 48;
  const cliffInst = new T.InstancedMesh(craterRockGeo, cliffMat, cliffCount);
  const dummy = new T.Object3D();
  for (let i = 0; i < cliffCount; i++) {
    const ang = (i / cliffCount) * Math.PI * 2;
    const eastGap = Math.max(0, Math.cos(ang)); // +x 데크 방향은 낮고 트이게
    const dist = eastGap > 0.52 ? 116 + eastGap * 20 : 75 + (i % 4) * 7.5;
    const h = eastGap > 0.52 ? 7.5 + (i % 3) * 2.5 : 19 + Math.sin(ang * 3 + 1.1) * 7.5 + (i % 5) * 3.4;
    const w = 14 + (i % 4) * 4.0;
    dummy.position.set(Math.cos(ang) * dist, h * 0.42 - 2.2, Math.sin(ang) * dist);
    dummy.scale.set(w, h, w * 0.86);
    dummy.rotation.set((i % 3) * 0.16, ang + i * 0.45, (i % 2) * 0.12);
    dummy.updateMatrix();
    cliffInst.setMatrixAt(i, dummy.matrix);
  }
  cliffInst.instanceMatrix.needsUpdate = true;
  rimGroup.add(cliffInst);

  // 물가 주변 자연스러운 현무암 바위(32개)
  const shoreRocks = new T.InstancedMesh(craterRockGeo, cliffMat, 32);
  for (let i = 0; i < 32; i++) {
    const ang = (i / 32) * Math.PI * 2 + 0.11;
    const r = 35.6 + (i % 3) * 1.15;
    const s = 0.65 + (i % 4) * 0.36;
    dummy.position.set(Math.cos(ang) * r, -0.16 + s * 0.22, Math.sin(ang) * r);
    dummy.scale.set(s * 1.35, s * 0.62, s * 1.05);
    dummy.rotation.set((i % 2) * 0.1, ang * 2.1, (i % 3) * 0.08);
    dummy.updateMatrix();
    shoreRocks.setMatrixAt(i, dummy.matrix);
  }
  shoreRocks.instanceMatrix.needsUpdate = true;
  rimGroup.add(shoreRocks);

  // 한라산 구상나무(Abies koreana) 군락: 갈색 줄기 + 3단 층진 침엽수 실루엣
  const firPositions = [];
  for (let i = 0; i < 56; i++) {
    const ang = (i / 56) * Math.PI * 2 + (i % 3) * 0.03;
    if (Math.cos(ang) > 0.28 && Math.abs(Math.sin(ang)) < 0.90) continue; // 데크 자리 비움
    const r = 53.5 + (i % 5) * 4.2;
    const sc = 0.8 + (i % 4) * 0.24;
    firPositions.push({ x: Math.cos(ang) * r, z: Math.sin(ang) * r, sc, rot: i * 1.3 });
  }
  const firN = firPositions.length;
  const trunkMat = new T.MeshStandardMaterial({ color: 0x5c4330, roughness: 0.95 });
  const firMat1 = new T.MeshStandardMaterial({ color: 0x2f5e3b, roughness: 0.88, flatShading: true });
  const firMat2 = new T.MeshStandardMaterial({ color: 0x3b7247, roughness: 0.86, flatShading: true });
  const firMat3 = new T.MeshStandardMaterial({ color: 0x4b8653, roughness: 0.84, flatShading: true });

  const firTrunks = new T.InstancedMesh(new T.CylinderGeometry(0.16, 0.28, 1.8, 6), trunkMat, firN);
  const firTier1 = new T.InstancedMesh(new T.ConeGeometry(1.75, 2.3, 7), firMat1, firN);
  const firTier2 = new T.InstancedMesh(new T.ConeGeometry(1.32, 2.0, 7), firMat2, firN);
  const firTier3 = new T.InstancedMesh(new T.ConeGeometry(0.84, 1.65, 7), firMat3, firN);

  firPositions.forEach((p, idx) => {
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.set(p.sc, p.sc, p.sc);
    dummy.position.set(p.x, 0.85 * p.sc, p.z);
    dummy.updateMatrix();
    firTrunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(p.x, 2.15 * p.sc, p.z);
    dummy.updateMatrix();
    firTier1.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(p.x, 3.35 * p.sc, p.z);
    dummy.updateMatrix();
    firTier2.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(p.x, 4.35 * p.sc, p.z);
    dummy.updateMatrix();
    firTier3.setMatrixAt(idx, dummy.matrix);
  });
  for (const m of [firTrunks, firTier1, firTier2, firTier3]) {
    m.instanceMatrix.needsUpdate = true;
    rimGroup.add(m);
  }

  // 제주 억새(Eulalia) 군락 (트랙 외곽 및 물가 능선)
  const floraGeo = buildCrossPlaneGeo(1.75, 1.65);
  const eulaliaMat = new T.MeshStandardMaterial({
    map: getFloraTexture('eulalia'),
    alphaTest: 0.32,
    side: T.DoubleSide,
    roughness: 0.92,
  });
  const eulaliaSpots = [];
  for (let i = 0; i < 88; i++) {
    const ang = (i / 88) * Math.PI * 2 + (i % 5) * 0.02;
    const isInner = i % 3 === 0;
    if (!isInner && Math.cos(ang) > 0.34 && Math.abs(Math.sin(ang)) < 0.88) continue;
    const r = isInner ? 38.0 + (i % 2) * 1.1 : 49.6 + (i % 4) * 2.1;
    const sc = isInner ? 0.72 + (i % 3) * 0.14 : 0.92 + (i % 3) * 0.24;
    eulaliaSpots.push({ x: Math.cos(ang) * r, z: Math.sin(ang) * r, sc, rot: i * 0.9 });
  }
  const eulaliaInst = new T.InstancedMesh(floraGeo, eulaliaMat, eulaliaSpots.length);
  eulaliaSpots.forEach((p, idx) => {
    dummy.position.set(p.x, -0.05, p.z);
    dummy.scale.set(p.sc, p.sc, p.sc);
    dummy.rotation.set(0, p.rot, 0);
    dummy.updateMatrix();
    eulaliaInst.setMatrixAt(idx, dummy.matrix);
  });
  eulaliaInst.instanceMatrix.needsUpdate = true;
  rimGroup.add(eulaliaInst);

  // 제주 조릿대(Sasa) 군락 (구상나무 아래 & 트랙 바깥 경사)
  const sasaGeo = buildCrossPlaneGeo(1.55, 1.05);
  const sasaMat = new T.MeshStandardMaterial({
    map: getFloraTexture('sasa'),
    alphaTest: 0.32,
    side: T.DoubleSide,
    roughness: 0.9,
  });
  const sasaSpots = [];
  for (let i = 0; i < 76; i++) {
    const ang = (i / 76) * Math.PI * 2 + 0.04;
    if (Math.cos(ang) > 0.32 && Math.abs(Math.sin(ang)) < 0.88) continue;
    const r = 50.8 + (i % 5) * 2.6;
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

  // 6. 백록담 물가 둘레 특설 원형 트랙 (R = 44m, 폭 8.4m, 우레탄 미세 질감 + 선명한 레인선 + 거리 표식)
  const trackMat = new T.MeshStandardMaterial({
    map: getTrackTexture(),
    color: 0xffffff,
    roughness: 0.76,
  });
  const trackMesh = new T.Mesh(new T.RingGeometry(TRACK_RADIUS - 4.2, TRACK_RADIUS + 4.2, 112), trackMat);
  trackMesh.rotation.x = -Math.PI / 2;
  trackMesh.position.y = 0.01;
  root.add(trackMesh);

  // 선명한 레인 흰색 라인 (4개 링)
  const lineMat = new T.MeshBasicMaterial({ color: 0xf8fbfc });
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
    // 각 구간은 angle = -arcSpan → 0 으로 달리므로 0이 START/FINISH, 역방향으로 거리 표식 배치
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
    // 트랙 진행 방향(접선)에 맞게 회전
    m.rotation.y = Math.atan2(-Math.sin(ang), Math.cos(ang));
    root.add(m);
  }

  // 트랙 내외곽 현무암 경계석 + 제주 돌블록 포인트
  const curbIn = new T.Mesh(new T.TorusGeometry(TRACK_RADIUS - 4.28, 0.19, 8, 112), basaltMat);
  curbIn.rotation.x = Math.PI / 2;
  curbIn.position.y = 0.09;
  root.add(curbIn);
  const curbOut = new T.Mesh(new T.TorusGeometry(TRACK_RADIUS + 4.28, 0.19, 8, 112), basaltMat);
  curbOut.rotation.x = Math.PI / 2;
  curbOut.position.y = 0.09;
  root.add(curbOut);

  // 트랙 외곽 현무암 경계석 블록 (돌담 포인트)
  const curbBlockGeo = new T.BoxGeometry(0.45, 0.34, 1.35);
  const curbBlockCount = 48;
  const curbBlocks = new T.InstancedMesh(curbBlockGeo, basaltMat, curbBlockCount);
  let cbi = 0;
  for (let i = 0; i < curbBlockCount; i++) {
    const ang = (i / curbBlockCount) * Math.PI * 2;
    if (Math.abs(ang) < 0.22 || Math.abs(ang - Math.PI * 2) < 0.22) continue; // 데크 브리지 입구 비움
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

  // 동쪽 스타트/피니시 & 교대 아치 (깔끔한 화이트/현무암/감귤 포인트 게이트)
  const archGroup = new T.Group();
  archGroup.position.set(TRACK_RADIUS, 0, 0);
  const darkMetal = new T.MeshStandardMaterial({ color: 0x202a33, roughness: 0.42, metalness: 0.45 });
  const cleanWhite = new T.MeshStandardMaterial({ color: 0xf0f4f7, roughness: 0.48, metalness: 0.15 });
  const orangeGlow = new T.MeshStandardMaterial({ color: 0xff7a18, emissive: 0x6b2c04, roughness: 0.38 });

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

  // 7. 오른편 넓은 특설 데크 (8종목 구역 배치: x=52~88, z=-46~+46)
  const deckGroup = new T.Group();
  const woodMat = new T.MeshStandardMaterial({
    map: getWoodDeckTexture(),
    color: 0xf0e6d8,
    roughness: 0.8,
  });
  const deckSlab = new T.Mesh(new T.BoxGeometry(36, 0.48, 92), woodMat);
  deckSlab.position.set(70, DECK_Y - 0.24, 0);
  deckGroup.add(deckSlab);

  // 데크 테두리 현무암 프레임
  const deckFrame = new T.Mesh(new T.BoxGeometry(36.9, 0.36, 92.9), basaltMat);
  deckFrame.position.set(70, DECK_Y - 0.32, 0);
  deckGroup.add(deckFrame);

  // 트랙(x=48.2)과 데크(x=52) 연결 브리지
  const bridge = new T.Mesh(new T.BoxGeometry(5.0, 0.24, 14), woodMat);
  bridge.position.set(50.2, 0.12, 0);
  deckGroup.add(bridge);

  // 8종목 구역별 바닥 매트 + 4면 컬러 테두리 + 정돈된 안내판 + 인터랙티브 3D 소품
  const stationProps = {};
  const turfStripMat = new T.MeshStandardMaterial({ color: 0x264435, roughness: 0.88 });
  const matDark = new T.MeshStandardMaterial({ color: 0x222c35, roughness: 0.8 });
  const cheerZoneMat = new T.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.38,
    side: T.DoubleSide,
  });

  STATION_ZONES.forEach((zone, idx) => {
    const zg = new T.Group();
    zg.position.set(zone.x, DECK_Y, zone.z);

    // 구역 전용 터프/매트 바닥
    const pad = new T.Mesh(new T.BoxGeometry(20, 0.05, 8.2), idx % 2 === 0 ? matDark : turfStripMat);
    pad.position.set(6, 0.025, 0);
    zg.add(pad);

    // 구역 4면 컬러 테두리 프레임 (시인성 강화)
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

    // 파트너 응원 구역 마커 (구역 옆쪽 밝은 원형/라인 표시)
    const cheerPad = new T.Mesh(new T.RingGeometry(0.55, 0.72, 24), cheerZoneMat);
    cheerPad.rotation.x = -Math.PI / 2;
    cheerPad.position.set(-0.6, 0.058, -2.35);
    zg.add(cheerPad);

    // 구역 번호 안내판 파일런 (더블 기둥 + 선명한 보드)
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

    // 종목별 3D 기구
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
      const rockLoad = new T.Mesh(new T.BoxGeometry(1.1, 0.62, 0.85), basaltMat);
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
      const stone = new T.Mesh(new T.DodecahedronGeometry(0.56, 0), basaltMat);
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
      const wall = new T.Mesh(new T.BoxGeometry(0.45, 3.8, 3.6), basaltMat);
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

  // 9. 경량 풀링 3D 파티클 시스템 (단일 InstancedMesh 140슬롯, 드로우콜 1회, GC 할당 0)
  const MAX_P = 140;
  const pGeo = new T.IcosahedronGeometry(0.11, 0);
  const pMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false });
  const pMesh = new T.InstancedMesh(pGeo, pMat, MAX_P);
  pMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  pMesh.frustumCulled = false;
  const pDummy = new T.Object3D();
  const pColTmp = new T.Color();
  const particles = Array.from({ length: MAX_P }, () => ({
    life: 0,
    maxLife: 1,
    x: 0, y: -99, z: 0,
    vx: 0, vy: 0, vz: 0,
    grav: 7,
    size: 1,
    grow: 0,
    spin: 0,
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

  // 10. 시간대별 분위기 프리셋 (맑고 화사한 아침 운해 → 청명한 정오 햇살 → 황금빛 노을 골든아워)
  const TOD_PRESETS = {
    morning: {
      top: new T.Color(0x2878d4),
      mid: new T.Color(0x7ac7f6),
      hor: new T.Color(0xeef6fc),
      sunGlow: new T.Color(0xfff0c4),
      cloudCol: new T.Color(0xffffff),
      cloudAmt: 0.72,
      mistCol: new T.Color(0xf4faff),
      mistAlpha: 0.36,
      fogCol: new T.Color(0xc5e1f7),
      fogDensity: 0.0033,
      lakeRefl: new T.Color(0x9bd7f5),
      lakeSpec: new T.Color(0xfff4d6),
      sunDir: new T.Vector3(0.72, 0.48, -0.50).normalize(),
      sunLightCol: new T.Color(0xfff4e0),
      sunInt: 2.25,
      hemiSky: new T.Color(0xdcf2ff),
      hemiGnd: new T.Color(0x5e7056),
      hemiInt: 1.28,
      uSunC: new T.Color(2.75, 2.58, 2.34),
      uGnd: new T.Color(0.32, 0.38, 0.33),
    },
    midday: {
      top: new T.Color(0x1664cc),
      mid: new T.Color(0x4eb8f7),
      hor: new T.Color(0xccebfa),
      sunGlow: new T.Color(0xfffbe6),
      cloudCol: new T.Color(0xffffff),
      cloudAmt: 0.46,
      mistCol: new T.Color(0xeef7fc),
      mistAlpha: 0.12,
      fogCol: new T.Color(0xbadff6),
      fogDensity: 0.0028,
      lakeRefl: new T.Color(0x7cd0f2),
      lakeSpec: new T.Color(0xfffdf0),
      sunDir: new T.Vector3(0.36, 0.90, 0.24).normalize(),
      sunLightCol: new T.Color(0xfffcf4),
      sunInt: 2.45,
      hemiSky: new T.Color(0xe0f4ff),
      hemiGnd: new T.Color(0x5a6e54),
      hemiInt: 1.32,
      uSunC: new T.Color(2.95, 2.86, 2.68),
      uGnd: new T.Color(0.34, 0.40, 0.34),
    },
    sunset: {
      top: new T.Color(0x28436e),
      mid: new T.Color(0xe26a48),
      hor: new T.Color(0xffb45c),
      sunGlow: new T.Color(0xff963c),
      cloudCol: new T.Color(0xffd29a),
      cloudAmt: 0.64,
      mistCol: new T.Color(0xffc288),
      mistAlpha: 0.32,
      fogCol: new T.Color(0xf0b284),
      fogDensity: 0.0036,
      lakeRefl: new T.Color(0xf59258),
      lakeSpec: new T.Color(0xffc468),
      sunDir: new T.Vector3(-0.76, 0.24, 0.60).normalize(),
      sunLightCol: new T.Color(0xffac68),
      sunInt: 2.2,
      hemiSky: new T.Color(0xffc496),
      hemiGnd: new T.Color(0x4e3c36),
      hemiInt: 1.08,
      uSunC: new T.Color(3.15, 1.95, 1.24),
      uGnd: new T.Color(0.30, 0.24, 0.22),
    },
  };
  let activeTodKey = 'morning';

  function applyAtmosphere(todKey, dt, snap = false) {
    activeTodKey = todKey in TOD_PRESETS ? todKey : 'morning';
    const P = TOD_PRESETS[activeTodKey];
    const k = snap ? 1 : 1 - Math.exp(-dt * 1.6);

    skyUniforms.uTop.value.lerp(P.top, k);
    skyUniforms.uMid.value.lerp(P.mid, k);
    skyUniforms.uHor.value.lerp(P.hor, k);
    skyUniforms.uSunGlow.value.lerp(P.sunGlow, k);
    skyUniforms.uCloudCol.value.lerp(P.cloudCol, k);
    skyUniforms.uCloudAmt.value = lerp(skyUniforms.uCloudAmt.value, P.cloudAmt, k);

    mistUniforms.uCol.value.lerp(P.mistCol, k);
    mistUniforms.uAlpha.value = lerp(mistUniforms.uAlpha.value, P.mistAlpha, k);

    alpineFog.color.lerp(P.fogCol, k);
    alpineFog.density = lerp(alpineFog.density, P.fogDensity, k);

    lakeUniforms.uRefl.value.lerp(P.lakeRefl, k);
    lakeUniforms.uSpec.value.lerp(P.lakeSpec, k);

    U.uSun.value.lerp(P.sunDir, k).normalize();
    U.uSunC.value.lerp(P.uSunC, k);
    U.uSkyTop.value.lerp(P.top, k);
    U.uSkyHor.value.lerp(P.hor, k);
    U.uGndCol.value.lerp(P.uGnd, k);

    sun.position.copy(U.uSun.value).multiplyScalar(95);
    sun.color.lerp(P.sunLightCol, k);
    sun.intensity = lerp(sun.intensity, P.sunInt, k);
    hemi.color.lerp(P.hemiSky, k);
    hemi.groundColor.lerp(P.hemiGnd, k);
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
