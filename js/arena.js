// 한라산 백록담 물가 둘레형 특설 원형 트랙 + 오른편 8종목 넓은 데크 (단일 맵 재활용)
import { T, U, clamp, lerp } from './core.js';

export const TRACK_RADIUS = 44.0;
export const LANE_OFFSET = 2.25; // -1, 0, +1 레인 오프셋
export const DECK_Y = 0.24;

// 오른편 넓은 데크 위 8종목 구역 배치 (x=66~78, z=-38.5 ~ +38.5)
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

// 단일 절차적 캔버스 텍스처로 데크 번호판/배너 생성 (외부 이미지 불필요, 중복 없음)
function makeSignTexture(title, sub, bgHex, fgHex) {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = fgHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 240, 112);
  ctx.fillStyle = fgHex;
  ctx.font = 'bold 46px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 128, 48);
  ctx.fillStyle = '#f2f6f8';
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillText(sub, 128, 92);
  const tx = new T.CanvasTexture(cv);
  tx.colorSpace = T.SRGBColorSpace;
  tx.needsUpdate = true;
  return tx;
}

export function createArena(scene) {
  const root = new T.Group();
  root.name = 'baengnokdam-arena';
  scene.add(root);

  // 1. 조명 (부드러운 제주 한라산 고지대 자연광)
  const hemi = new T.HemisphereLight(0xbbe0ff, 0x3b423c, 1.05);
  root.add(hemi);

  const sun = new T.DirectionalLight(0xfff1dc, 1.85);
  sun.position.set(55, 72, 42);
  root.add(sun);

  const fill = new T.DirectionalLight(0x7fd4e8, 0.45);
  fill.position.set(-60, 28, -40);
  root.add(fill);

  // 2. 하늘 돔 (절차적 그라데이션 셰이더)
  const skyGeo = new T.SphereGeometry(320, 28, 16);
  const skyMat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      uSun: U.uSun,
      uT: U.uT,
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uSun;
      uniform float uT;
      varying vec3 vDir;
      void main() {
        float y = clamp(vDir.y, -0.1, 1.0);
        vec3 hor = vec3(0.76, 0.87, 0.94);
        vec3 mid = vec3(0.36, 0.64, 0.89);
        vec3 top = vec3(0.14, 0.34, 0.68);
        vec3 col = mix(hor, mid, smoothstep(0.0, 0.35, y));
        col = mix(col, top, smoothstep(0.32, 0.92, y));
        float sunGlow = pow(max(dot(normalize(vDir), normalize(uSun)), 0.0), 42.0);
        col += vec3(1.0, 0.93, 0.78) * sunGlow * 0.75;
        // 부드러운 한라산 능선 위 구름 띠
        float cl = sin(vDir.x * 5.0 + uT * 0.04) * cos(vDir.z * 4.2 - uT * 0.03);
        float cloudBand = smoothstep(0.04, 0.24, y) * (1.0 - smoothstep(0.28, 0.55, y));
        col = mix(col, vec3(0.97, 0.98, 1.0), smoothstep(0.25, 0.8, cl) * cloudBand * 0.38);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  root.add(new T.Mesh(skyGeo, skyMat));

  // 3. 백록담 화구호 물 (중앙 원형 호수, r = 34.5m)
  const lakeGeo = new T.CircleGeometry(35.0, 64);
  lakeGeo.rotateX(-Math.PI / 2);
  const lakeMat = new T.ShaderMaterial({
    uniforms: {
      uT: U.uT,
      uCam: U.uCam,
      uSun: U.uSun,
    },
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
      uniform vec3 uCam, uSun;
      varying vec3 vWorld;
      varying vec2 vUv;
      void main() {
        float dist = length(vWorld.xz);
        float rim = smoothstep(23.0, 34.5, dist);
        // 잔잔한 백록담 수면 물결
        float w1 = sin(vWorld.x * 0.42 + uT * 1.15) * cos(vWorld.z * 0.38 - uT * 0.9);
        float w2 = sin((vWorld.x - vWorld.z) * 0.72 + uT * 1.6);
        vec3 N = normalize(vec3((w1 + w2) * 0.035, 1.0, (w1 - w2) * 0.035));
        vec3 V = normalize(uCam - vWorld);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        vec3 deepCol = vec3(0.05, 0.29, 0.36);
        vec3 shallowCol = vec3(0.11, 0.56, 0.54);
        vec3 col = mix(deepCol, shallowCol, rim * 0.85);
        col = mix(col, vec3(0.68, 0.84, 0.93), fres * 0.55);
        vec3 H = normalize(V + normalize(uSun));
        float spec = pow(max(dot(N, H), 0.0), 80.0);
        col += vec3(1.0, 0.95, 0.86) * spec * 0.75;
        // 물가 하얀 거품 띠
        float foam = smoothstep(32.8, 34.3, dist + sin(uT * 2.0 + atan(vWorld.z, vWorld.x) * 14.0) * 0.35);
        col = mix(col, vec3(0.84, 0.92, 0.93), foam * 0.55);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const lake = new T.Mesh(lakeGeo, lakeMat);
  lake.position.y = -0.35;
  root.add(lake);

  // 4. 바닥 지형 (현무암 물가 경사 + 바깥 한라산 초지/화산석 대지)
  const basaltMat = new T.MeshStandardMaterial({ color: 0x343a40, roughness: 0.92, metalness: 0.05 });
  const turfMat = new T.MeshStandardMaterial({ color: 0x3d5e3a, roughness: 0.95 });
  const alpineGrassMat = new T.MeshStandardMaterial({ color: 0x4b6c41, roughness: 0.93 });

  // 물가 경사면 (r=33.5 ~ 39.8)
  const shoreGeo = new T.RingGeometry(33.2, 40.0, 64, 2);
  shoreGeo.rotateX(-Math.PI / 2);
  const sPos = shoreGeo.attributes.position;
  for (let i = 0; i < sPos.count; i++) {
    const r = Math.hypot(sPos.getX(i), sPos.getZ(i));
    sPos.setY(i, r < 35.5 ? -0.45 : r < 38.2 ? -0.14 : -0.02);
  }
  shoreGeo.computeVertexNormals();
  root.add(new T.Mesh(shoreGeo, basaltMat));

  // 외곽 고지대 바닥
  const outerGround = new T.Mesh(new T.RingGeometry(48.0, 220, 64), alpineGrassMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.08;
  root.add(outerGround);

  // 5. 백록담 화구벽 (서/북/남쪽을 감싸는 웅장한 한라산 분화구 능선)
  const rimGroup = new T.Group();
  const rockGeo = new T.DodecahedronGeometry(1, 1);
  const cliffMat = new T.MeshStandardMaterial({ color: 0x3b4148, roughness: 0.94, flatShading: true });
  const mossCliffMat = new T.MeshStandardMaterial({ color: 0x4c5d47, roughness: 0.95, flatShading: true });

  const cliffCount = 46;
  const cliffInst = new T.InstancedMesh(rockGeo, cliffMat, cliffCount);
  const dummy = new T.Object3D();
  for (let i = 0; i < cliffCount; i++) {
    // 오른편 데크(+x, angle ~ 0)는 시야를 트이게 낮추고 서/북/남쪽에 웅장한 화구벽 배치
    const ang = (i / cliffCount) * Math.PI * 2;
    const eastGap = Math.max(0, Math.cos(ang)); // +x 방향
    const dist = eastGap > 0.55 ? 112 + eastGap * 18 : 74 + (i % 4) * 7;
    const h = eastGap > 0.55 ? 7 + (i % 3) * 2.5 : 18 + Math.sin(ang * 3 + 1) * 7 + (i % 5) * 3.2;
    const w = 13 + (i % 4) * 3.8;
    dummy.position.set(Math.cos(ang) * dist, h * 0.42 - 2, Math.sin(ang) * dist);
    dummy.scale.set(w, h, w * 0.85);
    dummy.rotation.set((i % 3) * 0.2, ang + i * 0.4, (i % 2) * 0.15);
    dummy.updateMatrix();
    cliffInst.setMatrixAt(i, dummy.matrix);
  }
  cliffInst.instanceMatrix.needsUpdate = true;
  rimGroup.add(cliffInst);

  // 물가 주변 현무암 바위(돌무더기) 28개 인스턴싱
  const shoreRocks = new T.InstancedMesh(rockGeo, mossCliffMat, 28);
  for (let i = 0; i < 28; i++) {
    const ang = (i / 28) * Math.PI * 2 + 0.12;
    const r = 35.8 + (i % 3) * 1.1;
    const s = 0.7 + (i % 4) * 0.42;
    dummy.position.set(Math.cos(ang) * r, -0.15 + s * 0.25, Math.sin(ang) * r);
    dummy.scale.set(s * 1.3, s * 0.75, s);
    dummy.rotation.set(0, ang * 2, 0);
    dummy.updateMatrix();
    shoreRocks.setMatrixAt(i, dummy.matrix);
  }
  shoreRocks.instanceMatrix.needsUpdate = true;
  rimGroup.add(shoreRocks);

  // 한라산 구상나무(소나무) 32그루 인스턴싱
  const treeCone = new T.ConeGeometry(1.5, 4.2, 6);
  const treeMat = new T.MeshStandardMaterial({ color: 0x264830, roughness: 0.9, flatShading: true });
  const trees = new T.InstancedMesh(treeCone, treeMat, 32);
  let ti = 0;
  for (let i = 0; i < 42 && ti < 32; i++) {
    const ang = (i / 42) * Math.PI * 2;
    if (Math.cos(ang) > 0.32 && Math.abs(Math.sin(ang)) < 0.88) continue; // 데크 자리 비움
    const r = 54 + (i % 4) * 4.5;
    const sc = 0.85 + (i % 3) * 0.32;
    dummy.position.set(Math.cos(ang) * r, 2.0 * sc, Math.sin(ang) * r);
    dummy.scale.set(sc, sc * 1.1, sc);
    dummy.rotation.set(0, i, 0);
    dummy.updateMatrix();
    trees.setMatrixAt(ti++, dummy.matrix);
  }
  trees.count = ti;
  trees.instanceMatrix.needsUpdate = true;
  rimGroup.add(trees);
  root.add(rimGroup);

  // 6. 백록담 물가 둘레 특설 원형 트랙 (R = 44m, 폭 8.4m, 3레인)
  const trackMat = new T.MeshStandardMaterial({ color: 0xc24c2d, roughness: 0.78 });
  const trackMesh = new T.Mesh(new T.RingGeometry(TRACK_RADIUS - 4.2, TRACK_RADIUS + 4.2, 96), trackMat);
  trackMesh.rotation.x = -Math.PI / 2;
  trackMesh.position.y = 0.01;
  root.add(trackMesh);

  // 레인 흰색 라인 (4개 링)
  const lineMat = new T.MeshBasicMaterial({ color: 0xf4f7f8 });
  for (const dr of [-3.6, -1.12, 1.12, 3.6]) {
    const r = TRACK_RADIUS + dr;
    const l = new T.Mesh(new T.RingGeometry(r - 0.06, r + 0.06, 96), lineMat);
    l.rotation.x = -Math.PI / 2;
    l.position.y = 0.02;
    root.add(l);
  }

  // 트랙 내외곽 현무암 경계석
  const curbIn = new T.Mesh(new T.TorusGeometry(TRACK_RADIUS - 4.25, 0.16, 8, 96), basaltMat);
  curbIn.rotation.x = Math.PI / 2;
  curbIn.position.y = 0.08;
  root.add(curbIn);
  const curbOut = new T.Mesh(new T.TorusGeometry(TRACK_RADIUS + 4.25, 0.16, 8, 96), basaltMat);
  curbOut.rotation.x = Math.PI / 2;
  curbOut.position.y = 0.08;
  root.add(curbOut);

  // 동쪽 스타트/피니시 & 교대 아치 (angle = 0, x = +44, z = 0)
  const archGroup = new T.Group();
  archGroup.position.set(TRACK_RADIUS, 0, 0);
  const pillarGeo = new T.BoxGeometry(0.65, 5.2, 0.65);
  const darkMetal = new T.MeshStandardMaterial({ color: 0x1a2128, roughness: 0.45, metalness: 0.5 });
  const orangeGlow = new T.MeshStandardMaterial({ color: 0xff7a18, emissive: 0x7a3204, roughness: 0.4 });
  const pLeft = new T.Mesh(pillarGeo, darkMetal);
  pLeft.position.set(-4.3, 2.6, 0);
  const pRight = new T.Mesh(pillarGeo, darkMetal);
  pRight.position.set(4.3, 2.6, 0);
  const bannerTex = makeSignTexture('JEJUROX', 'HALLASAN DOUBLES', '#121920', '#ff8c24');
  const banner = new T.Mesh(
    new T.BoxGeometry(9.4, 1.35, 0.55),
    new T.MeshStandardMaterial({ map: bannerTex, roughness: 0.4 })
  );
  banner.position.set(0, 5.1, 0);
  archGroup.add(pLeft, pRight, banner);
  root.add(archGroup);

  // 7. 오른편 넓은 특설 데크 (8종목 구역 배치: x=52~86, z=-45~+45)
  const deckGroup = new T.Group();
  const woodMat = new T.MeshStandardMaterial({ color: 0x8b6748, roughness: 0.84 });
  const deckSlab = new T.Mesh(new T.BoxGeometry(36, 0.48, 92), woodMat);
  deckSlab.position.set(70, DECK_Y - 0.24, 0);
  deckGroup.add(deckSlab);

  // 데크 테두리 현무암 프레임
  const deckFrame = new T.Mesh(new T.BoxGeometry(36.8, 0.34, 92.8), basaltMat);
  deckFrame.position.set(70, DECK_Y - 0.32, 0);
  deckGroup.add(deckFrame);

  // 트랙(x=48.2)과 데크(x=52) 연결 브리지
  const bridge = new T.Mesh(new T.BoxGeometry(5.0, 0.24, 14), woodMat);
  bridge.position.set(50.2, 0.12, 0);
  deckGroup.add(bridge);

  // 8종목 구역별 바닥 매트 + 기둥 사인 + 인터랙티브 3D 소품
  const stationProps = {};
  const turfStripMat = new T.MeshStandardMaterial({ color: 0x20352a, roughness: 0.9 });
  const matDark = new T.MeshStandardMaterial({ color: 0x1b232a, roughness: 0.82 });

  STATION_ZONES.forEach((zone, idx) => {
    const zg = new T.Group();
    zg.position.set(zone.x, DECK_Y, zone.z);

    // 구역 전용 터프/매트 바닥
    const pad = new T.Mesh(new T.BoxGeometry(20, 0.05, 8.2), idx % 2 === 0 ? matDark : turfStripMat);
    pad.position.set(6, 0.025, 0);
    zg.add(pad);

    // 구역 컬러 악센트 바
    const accentMat = new T.MeshStandardMaterial({
      color: zone.accent,
      emissive: zone.accent,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });
    const strip = new T.Mesh(new T.BoxGeometry(20, 0.06, 0.22), accentMat);
    strip.position.set(6, 0.04, -4.05);
    zg.add(strip);

    // 구역 번호 표지판 파일런
    const signTex = makeSignTexture(zone.id, zone.name.slice(0, 8), '#141c24', '#' + zone.accent.toString(16).padStart(6, '0'));
    const pylon = new T.Mesh(new T.BoxGeometry(0.28, 2.5, 0.28), darkMetal);
    pylon.position.set(-4.6, 1.25, -3.5);
    const signBoard = new T.Mesh(
      new T.BoxGeometry(2.3, 1.15, 0.16),
      new T.MeshStandardMaterial({ map: signTex, roughness: 0.4 })
    );
    signBoard.position.set(-4.6, 2.35, -3.5);
    signBoard.rotation.y = -Math.PI / 5;
    zg.add(pylon, signBoard);

    // 종목별 3D 기구
    if (zone.id === 'S1') {
      // 한라 강풍 에르그 (SkiErg 타워 + 플라이휠 + 움직이는 손잡이 바)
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
      // 현무암 썰매 밀기 (움직이는 현무암 적재 썰매)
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
      // 제주 밧줄 당기기 (현무암 썰매 + 팽팽한 밧줄)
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
      // 화구벽 버피 점프 (빛나는 타겟 착지 링)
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
      // 백록담 카약 로잉 (화구호를 바라보는 카약 에르그)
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
      // 감귤 콘테이너 운반 (러너 양손에 들릴 주황 감귤 콘테이너 2개)
      const crateGeo = new T.BoxGeometry(0.42, 0.36, 0.32);
      const crateMat = new T.MeshStandardMaterial({ color: 0xff7a18, roughness: 0.55 });
      const crateL = new T.Mesh(crateGeo, crateMat);
      const crateR = new T.Mesh(crateGeo, crateMat);
      // 감귤 몇 알 장식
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
      // 화산송이 샌드백 런지 (어깨에 얹는 화산송이 샌드백)
      const bag = new T.Mesh(
        new T.CapsuleGeometry(0.18, 0.72, 6, 12),
        new T.MeshStandardMaterial({ color: 0x9b3b24, roughness: 0.88 })
      );
      bag.rotation.x = Math.PI / 2;
      bag.position.set(0.4, 0.25, 0);
      zg.add(bag);
      stationProps.S7 = { bag };
    } else if (zone.id === 'S8') {
      // 한라봉 월볼 30개 피니시: 3.4m 타겟 벽 + 빛나는 링 + 날아가는 한라봉 메디신볼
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

      // 한라봉 메디신볼 (주황 구 + 위 볼록 꼭지 + 초록 잎)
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

  // 8. 러닝 구간 장애물 & 감귤 부스트 풀 (객체 재사용, 할당 0)
  const obsPool = [];
  const obsRockGeo = new T.DodecahedronGeometry(0.55, 0);
  const obsConeGeo = new T.ConeGeometry(0.4, 0.95, 8);
  const obsOrbGeo = new T.SphereGeometry(0.32, 12, 10);
  const obsRockMat = new T.MeshStandardMaterial({ color: 0x2d3238, roughness: 0.92, flatShading: true });
  const obsConeMat = new T.MeshStandardMaterial({ color: 0xff5a2c, emissive: 0x441205, roughness: 0.45 });
  const obsOrbMat = new T.MeshStandardMaterial({ color: 0xffaa18, emissive: 0x995200, roughness: 0.35 });

  for (let i = 0; i < 16; i++) {
    const rock = new T.Mesh(obsRockGeo, obsRockMat);
    const cone = new T.Mesh(obsConeGeo, obsConeMat);
    const orb = new T.Mesh(obsOrbGeo, obsOrbMat);
    rock.visible = cone.visible = orb.visible = false;
    root.add(rock, cone, orb);
    obsPool.push({ rock, cone, orb, active: false, type: 'rock', angle: 0, lane: 0, hit: false });
  }

  // 9. 교대 / EXCELLENT TAG 바닥 광원 링 VFX
  const tagRing = new T.Mesh(
    new T.RingGeometry(0.65, 1.25, 32),
    new T.MeshBasicMaterial({ color: 0xffcc29, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false })
  );
  tagRing.rotation.x = -Math.PI / 2;
  tagRing.position.y = 0.08;
  root.add(tagRing);
  let tagVfxT = 0;

  return {
    root,
    stationProps,
    obsPool,
    triggerTagVfx(x, y, z, excellent) {
      tagRing.position.set(x, y + 0.08, z);
      tagRing.material.color.setHex(excellent ? 0xffc824 : 0x38e2d0);
      tagVfxT = 0.65;
    },
    updateVfx(dt) {
      if (tagVfxT > 0) {
        tagVfxT = Math.max(0, tagVfxT - dt);
        const k = 1 - tagVfxT / 0.65;
        tagRing.scale.setScalar(0.8 + k * 2.6);
        tagRing.material.opacity = (1 - k) * 0.85;
      } else {
        tagRing.material.opacity = 0;
      }
    },
    // 러닝 구간 장애물 배치 (현재 트랙 각도 기준 전방 배치)
    spawnRunItems(startAngle, arcSpan, seed) {
      let s = (seed * 9301 + 49297) % 233280;
      const rnd = () => {
        s = (s * 9301 + 49297) % 233280;
        return s / 233280;
      };
      const count = 11;
      for (let i = 0; i < obsPool.length; i++) {
        const it = obsPool[i];
        it.rock.visible = it.cone.visible = it.orb.visible = false;
        it.active = false;
        it.hit = false;
        if (i >= count) continue;
        const frac = (i + 1.1) / (count + 1.2);
        const ang = startAngle + arcSpan * frac;
        const lane = Math.floor(rnd() * 3) - 1; // -1, 0, +1
        const r = TRACK_RADIUS + lane * LANE_OFFSET;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        const isOrb = i % 3 === 1;
        it.active = true;
        it.angle = ang;
        it.lane = lane;
        it.type = isOrb ? 'orb' : i % 2 === 0 ? 'rock' : 'cone';
        const mesh = isOrb ? it.orb : it.type === 'rock' ? it.rock : it.cone;
        mesh.position.set(x, isOrb ? 0.85 : it.type === 'cone' ? 0.48 : 0.36, z);
        mesh.visible = true;
      }
    },
    clearRunItems() {
      for (const it of obsPool) {
        it.active = false;
        it.rock.visible = it.cone.visible = it.orb.visible = false;
      }
    },
    // 구역별 카메라 목표 위치 계산 (맵 1개에서 트랙 ↔ 오른편 8종목 데크 부드럽게 줌인)
    getStationCamera(stationIdx, progress = 0) {
      const zone = STATION_ZONES[clamp(stationIdx, 0, 7)];
      const moveX =
        zone.id === 'S2' || zone.id === 'S4' || zone.id === 'S6' || zone.id === 'S7'
          ? progress * 12.5
          : 0;
      const rx = zone.x + moveX;
      if (zone.id === 'S1' || zone.id === 'S5') {
        // 에르그 / 카약 로잉: 러너 측전방에서 백록담 화구호가 배경으로 보이게
        return {
          pos: new T.Vector3(rx + 4.4, DECK_Y + 2.55, zone.z + 3.6),
          look: new T.Vector3(rx - 1.2, DECK_Y + 1.15, zone.z),
        };
      }
      if (zone.id === 'S8') {
        // 한라봉 월볼: 타겟 링(높이 3m)과 러너 스쿼트가 한 화면에 들어오는 로우-미드 앵글
        return {
          pos: new T.Vector3(rx - 2.6, DECK_Y + 2.25, zone.z + 5.2),
          look: new T.Vector3(rx + 1.2, DECK_Y + 1.85, zone.z),
        };
      }
      // S2, S3, S4, S6, S7 레인 이동형 종목: 전방 측면 추적 줌인
      return {
        pos: new T.Vector3(rx - 2.4, DECK_Y + 2.95, zone.z + 5.4),
        look: new T.Vector3(rx + 2.1, DECK_Y + 1.05, zone.z),
      };
    },
  };
}
