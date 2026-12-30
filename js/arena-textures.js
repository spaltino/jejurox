// 제주록스(JEJUROX) 3D 경기장 절차적 캔버스 텍스처 모듈 (외부 이미지/CDN 없음, 1회 생성 캐싱)
// 그래픽 업그레이드 시 이 모듈만 교체해도 게임 로직에 영향 없도록 분리 유지
import { T } from './core.js';

const CACHE = new Map();

function cached(key, factory) {
  if (CACHE.has(key)) return CACHE.get(key);
  const tx = factory();
  CACHE.set(key, tx);
  return tx;
}

// 결정론적 의사난수 (매 실행 동일한 자연스러운 패턴)
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return [cv, cv.getContext('2d')];
}

function finishRepeatTex(cv, rx = 1, ry = 1) {
  const tx = new T.CanvasTexture(cv);
  tx.colorSpace = T.SRGBColorSpace;
  tx.wrapS = tx.wrapT = T.RepeatWrapping;
  tx.repeat.set(rx, ry);
  tx.needsUpdate = true;
  return tx;
}

// 1. 현무암 화구벽/바위 텍스처: 현무암 층리 + 기공 + 이끼 + 햇빛 능선 변주
export function getBasaltTexture(rx = 2, ry = 2) {
  return cached(`basalt:${rx}:${ry}`, () => {
    const [cv, ctx] = makeCanvas(256, 256);
    const rng = mulberry32(1019);

    // 기본 따뜻한 다크 현무암 그라데이션
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#6a7279');
    g.addColorStop(0.35, '#4f575f');
    g.addColorStop(0.7, '#3f464e');
    g.addColorStop(1, '#31373d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    // 수평 현무암 층리(strata) & 햇빛 받는 능선 하이라이트
    for (let i = 0; i < 28; i++) {
      const y = rng() * 256;
      const h = 3 + rng() * 9;
      const bright = rng() > 0.45;
      ctx.fillStyle = bright
        ? `rgba(165, 178, 186, ${0.08 + rng() * 0.14})`
        : `rgba(22, 26, 30, ${0.14 + rng() * 0.2})`;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= 256; x += 32) {
        ctx.lineTo(x, y + Math.sin(x * 0.05 + i) * 3.5);
      }
      ctx.lineTo(256, y + h);
      ctx.lineTo(0, y + h);
      ctx.closePath();
      ctx.fill();
    }

    // 세로 주상절리 균열선
    ctx.strokeStyle = 'rgba(18, 22, 26, 0.28)';
    for (let i = 0; i < 18; i++) {
      const x = rng() * 256;
      ctx.lineWidth = 1 + rng() * 1.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + (rng() - 0.5) * 14, 128);
      ctx.lineTo(x + (rng() - 0.5) * 18, 256);
      ctx.stroke();
    }

    // 제주 고산 이끼 패치 (올리브/모스 그린)
    for (let i = 0; i < 42; i++) {
      const x = rng() * 256;
      const y = rng() * 256;
      const r = 6 + rng() * 16;
      const mg = ctx.createRadialGradient(x, y, 1, x, y, r);
      const olive = rng() > 0.4 ? '94, 124, 72' : '118, 140, 82';
      mg.addColorStop(0, `rgba(${olive}, ${0.22 + rng() * 0.22})`);
      mg.addColorStop(1, `rgba(${olive}, 0)`);
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 현무암 미세 기공 스페클
    for (let i = 0; i < 700; i++) {
      const x = rng() * 256;
      const y = rng() * 256;
      const sz = 1 + rng() * 2;
      ctx.fillStyle = rng() > 0.35 ? 'rgba(16, 20, 24, 0.32)' : 'rgba(210, 218, 224, 0.16)';
      ctx.fillRect(x, y, sz, sz);
    }

    return finishRepeatTex(cv, rx, ry);
  });
}

// 2. 우레탄 트랙 미세 질감 텍스처 (따뜻한 제주 테라코타 레드)
export function getTrackTexture() {
  return cached('track-urethane', () => {
    const [cv, ctx] = makeCanvas(256, 256);
    const rng = mulberry32(2026);
    ctx.fillStyle = '#c85434';
    ctx.fillRect(0, 0, 256, 256);

    // 우레탄 고무 칩 미세 입자
    for (let i = 0; i < 3200; i++) {
      const x = rng() * 256;
      const y = rng() * 256;
      const r = rng();
      if (r < 0.36) ctx.fillStyle = 'rgba(235, 128, 86, 0.32)';
      else if (r < 0.72) ctx.fillStyle = 'rgba(148, 48, 28, 0.28)';
      else ctx.fillStyle = 'rgba(255, 186, 145, 0.18)';
      ctx.fillRect(x, y, 1.8, 1.8);
    }
    // 은은한 결
    ctx.strokeStyle = 'rgba(255, 220, 195, 0.06)';
    ctx.lineWidth = 1;
    for (let y = 0; y < 256; y += 8) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    return finishRepeatTex(cv, 22, 4);
  });
}

// 3. 오른편 특설 데크 목재 판재 텍스처
export function getWoodDeckTexture() {
  return cached('wood-deck', () => {
    const [cv, ctx] = makeCanvas(256, 256);
    const rng = mulberry32(3081);
    ctx.fillStyle = '#a47d56';
    ctx.fillRect(0, 0, 256, 256);

    const planks = 8;
    const ph = 256 / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * ph;
      const tone = (rng() - 0.5) * 18;
      ctx.fillStyle = `rgb(${162 + tone}, ${124 + tone * 0.8}, ${86 + tone * 0.6})`;
      ctx.fillRect(0, y, 256, ph - 1.5);

      // 나뭇결 줄무늬
      for (let k = 0; k < 10; k++) {
        ctx.fillStyle = k % 2 ? 'rgba(92, 62, 36, 0.11)' : 'rgba(230, 196, 152, 0.1)';
        ctx.fillRect(0, y + rng() * (ph - 2), 256, 1 + rng() * 1.5);
      }
      // 판재 틈새
      ctx.fillStyle = 'rgba(54, 36, 22, 0.55)';
      ctx.fillRect(0, y + ph - 1.5, 256, 1.5);
    }
    return finishRepeatTex(cv, 6, 14);
  });
}

// 4. 한라산 고산 초지 바닥 텍스처
export function getAlpineGrassTexture() {
  return cached('alpine-grass', () => {
    const [cv, ctx] = makeCanvas(256, 256);
    const rng = mulberry32(4117);
    ctx.fillStyle = '#5c7f49';
    ctx.fillRect(0, 0, 256, 256);

    // 햇살 받은 초지 패치 & 흙빛 얼룩
    for (let i = 0; i < 60; i++) {
      const x = rng() * 256;
      const y = rng() * 256;
      const r = 10 + rng() * 24;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      const col = rng() > 0.35 ? '118, 152, 78' : '96, 114, 68';
      g.addColorStop(0, `rgba(${col}, 0.32)`);
      g.addColorStop(1, `rgba(${col}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 1600; i++) {
      const x = rng() * 256;
      const y = rng() * 256;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(155, 186, 98, 0.25)' : 'rgba(56, 82, 42, 0.24)';
      ctx.fillRect(x, y, 2, 3);
    }
    return finishRepeatTex(cv, 16, 16);
  });
}

// 5. 제주 억새(eulalia) / 조릿대(sasa) 알파 실루엣 텍스처 (Cross-plane InstancedMesh용)
export function getFloraTexture(kind) {
  return cached(`flora:${kind}`, () => {
    const [cv, ctx] = makeCanvas(256, 256);
    const rng = mulberry32(kind === 'eulalia' ? 5501 : 5502);
    ctx.clearRect(0, 0, 256, 256);

    if (kind === 'eulalia') {
      // 제주 억새: 아치형 가느다란 초록~황금 잎 + 상단 은빛/크림빛 억새 이삭
      for (let i = 0; i < 24; i++) {
        const bx = 92 + rng() * 72;
        const spread = (rng() - 0.5) * 190;
        const topY = 48 + rng() * 88;
        ctx.strokeStyle = i % 3 === 0 ? '#939d52' : '#6c8442';
        ctx.lineWidth = 2.4 + rng() * 2.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx, 254);
        ctx.quadraticCurveTo(bx + spread * 0.45, 155, bx + spread, topY);
        ctx.stroke();
      }
      // 은빛 억새 꽃이삭(plumes)
      for (let i = 0; i < 11; i++) {
        const bx = 104 + rng() * 48;
        const spread = (rng() - 0.5) * 145;
        const topY = 18 + rng() * 48;
        const tipX = bx + spread;
        // 줄기
        ctx.strokeStyle = '#b9ae78';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(bx, 254);
        ctx.quadraticCurveTo(bx + spread * 0.38, 132, tipX, topY + 26);
        ctx.stroke();
        // 깃털 이삭
        for (let f = 0; f < 9; f++) {
          const ang = -Math.PI * 0.5 + (f - 4) * 0.14 + spread * 0.002;
          const len = 24 + rng() * 20;
          ctx.strokeStyle = f % 2 === 0 ? '#f6efd8' : '#e6d8b4';
          ctx.lineWidth = 3.2 - Math.abs(f - 4) * 0.35;
          ctx.beginPath();
          ctx.moveTo(tipX, topY + 28);
          ctx.quadraticCurveTo(
            tipX + Math.cos(ang) * len * 0.6,
            topY + 28 + Math.sin(ang) * len * 0.6 - 6,
            tipX + Math.cos(ang) * len,
            topY + 28 + Math.sin(ang) * len
          );
          ctx.stroke();
        }
      }
    } else {
      // 제주 조릿대(Sasa quelpaertensis): 빽빽하고 생기 있는 녹색 대나무 잎 다발
      for (let i = 0; i < 36; i++) {
        const bx = 76 + rng() * 104;
        const dx = (rng() - 0.5) * 168;
        const topY = 58 + rng() * 115;
        // 줄기
        ctx.strokeStyle = '#3b6a34';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(bx, 254);
        ctx.quadraticCurveTo(bx + dx * 0.35, 175, bx + dx * 0.72, topY + 20);
        ctx.stroke();
        // 넓은 조릿대 잎
        const lx = bx + dx * 0.72;
        const ly = topY + 20;
        const ang = Math.atan2(-70, dx) + (rng() - 0.5) * 0.5;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang);
        ctx.fillStyle = i % 3 === 0 ? '#6ca847' : i % 3 === 1 ? '#4e8a38' : '#3a6f2e';
        ctx.beginPath();
        ctx.ellipse(18, 0, 26 + rng() * 14, 6.5 + rng() * 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    const tx = new T.CanvasTexture(cv);
    tx.colorSpace = T.SRGBColorSpace;
    tx.needsUpdate = true;
    return tx;
  });
}

// 6. 트랙 거리 표식 데칼 텍스처 (START, 25m, 50m, 75m, 100m 등)
export function getTrackMarkTexture(label) {
  return cached(`track-mark:${label}`, () => {
    const [cv, ctx] = makeCanvas(256, 128);
    ctx.clearRect(0, 0, 256, 128);

    // 선명한 흰색 횡단선 + 굵은 숫자/텍스트
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillRect(10, 102, 236, 10);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 56);

    const tx = new T.CanvasTexture(cv);
    tx.colorSpace = T.SRGBColorSpace;
    tx.needsUpdate = true;
    return tx;
  });
}

// 7. 깔끔한 안내판/게이트 배너 텍스처
export function getSignTexture(title, sub, bgHex, fgHex) {
  return cached(`sign:${title}:${sub}:${bgHex}:${fgHex}`, () => {
    const [cv, ctx] = makeCanvas(320, 144);
    // 배경 그라데이션
    const g = ctx.createLinearGradient(0, 0, 0, 144);
    g.addColorStop(0, bgHex);
    g.addColorStop(1, '#0d151d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 320, 144);

    // 상단 컬러 포인트 바 & 선명한 테두리
    ctx.fillStyle = fgHex;
    ctx.fillRect(0, 0, 320, 10);
    ctx.strokeStyle = fgHex;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 12, 304, 124);

    ctx.fillStyle = fgHex;
    ctx.font = '900 52px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 160, 56);

    ctx.fillStyle = '#f4f8fb';
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillText(sub, 160, 106);

    const tx = new T.CanvasTexture(cv);
    tx.colorSpace = T.SRGBColorSpace;
    tx.needsUpdate = true;
    return tx;
  });
}

// 8. 한라산 구상나무 침엽수 알파 컷아웃 텍스처 (자연스러운 가지 실루엣)
export function getFirTexture() {
  return cached('flora:fir', () => {
    const [cv, ctx] = makeCanvas(256, 320);
    const rng = mulberry32(6409);
    ctx.clearRect(0, 0, 256, 320);

    // 줄기
    const tg = ctx.createLinearGradient(118, 0, 138, 0);
    tg.addColorStop(0, '#3a291d');
    tg.addColorStop(0.5, '#5b4330');
    tg.addColorStop(1, '#2b1e15');
    ctx.fillStyle = tg;
    ctx.fillRect(118, 120, 20, 200);

    // 아래에서 위로 겹쳐지는 자연스러운 침엽수 가지 층
    for (let layer = 0; layer < 14; layer++) {
      const t = layer / 13;
      const y = 268 - t * 238;
      const halfW = (1 - t * 0.82) * 108 + 14;
      const twigs = Math.round(14 + (1 - t) * 18);

      for (let k = 0; k < twigs; k++) {
        const u = (k / Math.max(1, twigs - 1)) * 2 - 1;
        const bx = 128 + u * halfW * 0.25;
        const ex = 128 + u * halfW * (0.78 + rng() * 0.28);
        const ey = y + Math.abs(u) * (16 + (1 - t) * 14) + (rng() - 0.5) * 12;

        const shade = Math.round(rng() * 24 + t * 22);
        ctx.strokeStyle = `rgb(${32 + shade * 0.5}, ${64 + shade}, ${38 + shade * 0.45})`;
        ctx.lineWidth = 4.5 + (1 - t) * 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx, y);
        ctx.quadraticCurveTo((bx + ex) * 0.5, y + 6, ex, ey);
        ctx.stroke();

        for (let b = 0; b < 4; b++) {
          const f = 0.35 + b * 0.2;
          const px = bx + (ex - bx) * f;
          const py = y + (ey - y) * f;
          ctx.fillStyle = b % 2 === 0
            ? `rgb(${36 + shade * 0.6}, ${76 + shade}, ${42 + shade * 0.5})`
            : `rgb(${26 + shade * 0.4}, ${56 + shade * 0.8}, ${34 + shade * 0.4})`;
          ctx.beginPath();
          ctx.ellipse(px, py, 9 + rng() * 6, 4.5 + rng() * 3, u * 0.45 + (rng() - 0.5) * 0.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const tx = new T.CanvasTexture(cv);
    tx.colorSpace = T.SRGBColorSpace;
    tx.needsUpdate = true;
    return tx;
  });
}

// 9. 러너 발밑 부드러운 접지 그림자 텍스처 (1회 생성 공유, 강화된 소프트 AO)
export function getSoftShadowTexture() {
  return cached('runner-soft-shadow', () => {
    const [cv, ctx] = makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    g.addColorStop(0, 'rgba(6, 12, 18, 0.72)');
    g.addColorStop(0.38, 'rgba(6, 12, 18, 0.42)');
    g.addColorStop(0.72, 'rgba(6, 12, 18, 0.12)');
    g.addColorStop(1, 'rgba(6, 12, 18, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tx = new T.CanvasTexture(cv);
    tx.needsUpdate = true;
    return tx;
  });
}
