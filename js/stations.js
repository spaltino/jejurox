// 제주록스(JEJUROX) 8개 러닝(R1~R8) + 8개 종목(S1~S8) 고유 메커닉 엔진
// 각 종목은 서로 다른 조작과 15~25초 완주 템포를 제공
import { clamp, lerp } from './core.js';
import { sfx } from './audio.js';

export const COURSE_SEGMENTS = [
  { type: 'RUN', key: 'RUN', code: 'R1', title: '백록담 러닝 1', goal: 100, unit: 'm', nextKey: 'S1' },
  { type: 'STATION', key: 'S1', code: 'S1', stationIdx: 0, title: '한라 강풍 에르그', sub: 'SkiErg · 위→아래 스와이프 리듬', goal: 200, unit: 'm', hint: '위→아래 드래그 또는 ↓/S 키를 박자에 맞춰 당기세요' },
  { type: 'RUN', key: 'RUN', code: 'R2', title: '백록담 러닝 2', goal: 100, unit: 'm', nextKey: 'S2' },
  { type: 'STATION', key: 'S2', code: 'S2', stationIdx: 1, title: '현무암 썰매 밀기', sub: 'Sled Push · 스위트 스팟 출력 유지', goal: 25, unit: 'm', hint: '밀기 버튼(또는 ↑/W)을 조절해 초록 스위트 스팟을 유지하세요' },
  { type: 'RUN', key: 'RUN', code: 'R3', title: '백록담 러닝 3', goal: 100, unit: 'm', nextKey: 'S3' },
  { type: 'STATION', key: 'S3', code: 'S3', stationIdx: 2, title: '제주 밧줄 당기기', sub: 'Sled Pull · 좌/우 교대 탭 (연속 스턴)', goal: 25, unit: 'm', hint: '왼손(←/A) · 오른손(→/D) 번갈아 탭! 같은 쪽 연속은 스턴!' },
  { type: 'RUN', key: 'RUN', code: 'R4', title: '백록담 러닝 4', goal: 100, unit: 'm', nextKey: 'S4' },
  { type: 'STATION', key: 'S4', code: 'S4', stationIdx: 3, title: '화구벽 버피 점프', sub: 'Burpee Broad Jump · 착지 링 맞추기', goal: 40, unit: 'm', hint: '버튼(또는 ↓/S/Enter)을 꾹 눌렀다가 타겟 링에 맞춰 놓으세요' },
  { type: 'RUN', key: 'RUN', code: 'R5', title: '백록담 러닝 5', goal: 100, unit: 'm', nextKey: 'S5' },
  { type: 'STATION', key: 'S5', code: 'S5', stationIdx: 4, title: '백록담 카약 로잉', sub: 'Rowing · 당기기/쉬기 2박자 원 리듬', goal: 250, unit: 'm', hint: '주황 [당기기] 구간에서 누르고, 청록 [쉬기] 구간에서 손을 떼세요' },
  { type: 'RUN', key: 'RUN', code: 'R6', title: '백록담 러닝 6', goal: 100, unit: 'm', nextKey: 'S6' },
  { type: 'STATION', key: 'S6', code: 'S6', stationIdx: 5, title: '감귤 콘테이너 운반', sub: 'Farmers Carry · 돌풍 기울기 L/R 균형', goal: 60, unit: 'm', hint: '한라산 돌풍에 맞서 좌(←/A)·우(→/D)로 균형을 지키며 걸으세요' },
  { type: 'RUN', key: 'RUN', code: 'R7', title: '백록담 러닝 7', goal: 100, unit: 'm', nextKey: 'S7' },
  { type: 'STATION', key: 'S7', code: 'S7', stationIdx: 6, title: '화산송이 샌드백 런지', sub: 'Sandbag Lunges · 왼/오른발 박자 스텝', goal: 40, unit: 'm', hint: '내려오는 발자국 박자에 맞춰 왼발(←/A) · 오른발(→/D)을 밟으세요' },
  { type: 'RUN', key: 'RUN', code: 'R8', title: '백록담 러닝 8', goal: 100, unit: 'm', nextKey: 'S8' },
  { type: 'STATION', key: 'S8', code: 'S8', stationIdx: 7, title: '한라봉 월볼 30개 피니시', sub: 'Wall Balls x30 · 스쿼트 캐치 + 타겟 링 슛', goal: 30, unit: '개', hint: '공이 내려올 때 [캐치] 누르고, 타겟 링이 맞을 때 놓아 [슛]!' },
];

// 각 종목별 상태 생성기 (밸런스·로직 불변, onEvent로 VFX/SFX 연출 훅 제공)
export function createStationController(seg, chem, onFeedback, onEvent = null) {
  const pad = chem?.mods?.judgePad || 1.0;
  const stunMult = chem?.mods?.stunMult || 1.0;

  if (seg.key === 'S1') {
    // S1 한라 강풍 에르그: 위→아래 스와이프 리듬
    let beatPhase = 0.25; // 0(위) -> 1(아래)
    const beatSpeed = 0.96; // 약 1.04초/박자
    let strokeAnim = 0; // 0(팔 위로) ~ 1(당김)
    let pulledThisBeat = false;
    let combo = 0;
    return {
      progress: 0,
      goal: seg.goal,
      pose: 'skierg',
      poseParam: 0,
      poseParam2: 0,
      intensity: 1.15,
      update(dt) {
        const prev = beatPhase;
        beatPhase += dt * beatSpeed;
        if (beatPhase >= 1) {
          beatPhase -= 1;
          pulledThisBeat = false;
        }
        // 새 박자 시작 시 팔 다시 올리기
        if (prev > 0.85 && beatPhase < 0.2) pulledThisBeat = false;
        strokeAnim = Math.max(0, strokeAnim - dt * 2.4);
        this.poseParam = strokeAnim;
      },
      triggerSwipe(mult) {
        if (pulledThisBeat) return;
        // 스위트 스팟은 beatPhase 0.62 ~ 0.90
        const dist = Math.abs(beatPhase - 0.76);
        let gain = 5.5;
        let label = 'GOOD';
        if (dist <= 0.14 * pad) {
          combo++;
          gain = 10.6 * (1 + Math.min(0.22, combo * 0.03));
          label = combo >= 3 ? `강풍 PERFECT ×${combo}` : '강풍 PERFECT!';
          sfx.perfect();
        } else if (dist <= 0.26 * pad) {
          combo++;
          gain = 8.2;
          label = 'GOOD PULL';
          sfx.good();
        } else {
          combo = 0;
          gain = 5.6;
          label = 'PULL';
          sfx.step();
        }
        pulledThisBeat = true;
        strokeAnim = 1.0;
        this.progress = Math.min(this.goal, this.progress + gain * mult);
        onFeedback(label, dist <= 0.14 * pad ? 'perfect' : 'good');
      },
      handleAction(action, mult) {
        if (action === 'swipeDown' || action === 'down') this.triggerSwipe(mult);
      },
      getHudState() {
        return {
          kind: 'S1',
          beatPhase,
          sweetMin: 0.62,
          sweetMax: 0.90,
          combo,
          strokeAnim,
        };
      },
    };
  }

  if (seg.key === 'S2') {
    // S2 현무암 썰매 밀기: 스위트 스팟 출력 유지
    let power = 0.25;
    let sweetCenter = 0.64;
    const sweetHalf = 0.14 * pad;
    let holding = false;
    let overheatT = 0;
    let stallT = 0;
    let t = 0;
    return {
      progress: 0,
      goal: seg.goal,
      pose: 'sledpush',
      poseParam: 0.4,
      poseParam2: 0,
      intensity: 1.25,
      setHold(v) {
        holding = !!v;
      },
      update(dt, mult) {
        t += dt;
        sweetCenter = 0.63 + Math.sin(t * 0.9) * 0.13;
        if (stallT > 0) {
          stallT = Math.max(0, stallT - dt);
          power = Math.max(0.2, power - dt * 0.75);
          this.poseParam = 0.15;
          return;
        }
        power = clamp(power + (holding ? 0.88 : -0.66) * dt, 0, 1);
        const inSweet = Math.abs(power - sweetCenter) <= sweetHalf;
        if (power > 0.93) {
          overheatT += dt;
          if (overheatT >= 0.42) {
            overheatT = 0;
            stallT = 0.72 * stunMult;
            sfx.miss();
            onFeedback('출력 과열! 헛바퀴', 'warn');
          }
        } else {
          overheatT = Math.max(0, overheatT - dt * 1.5);
        }
        const speed = inSweet ? 1.26 : power > 0.25 ? 0.58 : 0.14;
        this.progress = Math.min(this.goal, this.progress + speed * mult * dt);
        this.poseParam = inSweet ? 1.0 : power;
        this.intensity = inSweet ? 1.22 : holding ? 1.35 : 0.85;
      },
      handleAction(action) {
        if (action === 'holdStart') holding = true;
        if (action === 'holdEnd') holding = false;
      },
      getHudState() {
        return {
          kind: 'S2',
          power,
          sweetMin: clamp(sweetCenter - sweetHalf, 0.1, 0.9),
          sweetMax: clamp(sweetCenter + sweetHalf, 0.1, 0.95),
          inSweet: Math.abs(power - sweetCenter) <= sweetHalf && stallT <= 0,
          stalled: stallT > 0,
          holding,
        };
      },
    };
  }

  if (seg.key === 'S3') {
    // S3 제주 밧줄 당기기: 좌/우 교대 탭 (연속 같은 쪽 스턴)
    let lastSide = null; // 'L' | 'R'
    let stunT = 0;
    let pullCd = 0;
    let combo = 0;
    let animSide = 0;
    return {
      progress: 0,
      goal: seg.goal,
      pose: 'sledpull',
      poseParam: 0,
      poseParam2: 0,
      intensity: 1.2,
      update(dt) {
        if (stunT > 0) stunT = Math.max(0, stunT - dt);
        if (pullCd > 0) pullCd = Math.max(0, pullCd - dt);
        animSide *= Math.exp(-dt * 6);
        this.poseParam = animSide;
      },
      handleAction(action, mult) {
        if (action !== 'left' && action !== 'right') return;
        if (stunT > 0) return;
        const side = action === 'left' ? 'L' : 'R';
        if (lastSide === side) {
          // 같은 쪽 연속 탭 -> 스턴!
          stunT = 0.85 * stunMult;
          combo = 0;
          sfx.stun();
          onFeedback('같은 쪽 연속! 스턴!', 'warn');
          return;
        }
        if (pullCd > 0) return;
        lastSide = side;
        pullCd = 0.24;
        combo++;
        animSide = side === 'L' ? -1 : 1;
        const gain = (0.42 + Math.min(0.12, combo * 0.01)) * mult;
        this.progress = Math.min(this.goal, this.progress + gain);
        onEvent?.('sledPull');
        if (combo % 5 === 0) {
          sfx.perfect();
          onFeedback(`리듬 풀링 ×${combo}!`, 'perfect');
        } else {
          sfx.good();
        }
      },
      getHudState() {
        return {
          kind: 'S3',
          nextSide: lastSide === 'L' ? 'R' : lastSide === 'R' ? 'L' : 'ANY',
          stunT,
          combo,
        };
      },
    };
  }

  if (seg.key === 'S4') {
    // S4 화구벽 버피 점프: 꾹 눌렀다 놓아 착지 링 맞추기
    let charging = false;
    let charge = 0;
    let chargeDir = 1;
    let target = 0.58;
    let jumpT = 0; // 공중 연출 0..1
    let jumpStart = 0;
    let jumpTarget = 0;
    let jumps = 0;
    const nextTarget = () => {
      target = 0.36 + ((jumps * 0.27 + 0.19) % 0.46);
    };
    return {
      progress: 0,
      goal: seg.goal,
      pose: 'burpee',
      poseParam: 0,
      poseParam2: 0,
      intensity: 1.25,
      update(dt) {
        if (jumpT > 0) {
          jumpT = Math.max(0, jumpT - dt * 1.15);
          const u = 1 - jumpT;
          this.progress = Math.min(this.goal, lerp(jumpStart, jumpTarget, u));
          this.poseParam = 0;
          this.poseParam2 = Math.sin(u * Math.PI);
          return;
        }
        this.poseParam2 = 0;
        if (charging) {
          charge += dt * 0.92 * chargeDir;
          if (charge >= 1) { charge = 1; chargeDir = -1; }
          if (charge <= 0.08) { charge = 0.08; chargeDir = 1; }
          this.poseParam = clamp(charge, 0.2, 1);
        } else {
          charge = Math.max(0, charge - dt * 3.0);
          this.poseParam = charge * 0.5;
        }
      },
      handleAction(action, mult) {
        if (action === 'holdStart' && jumpT <= 0) {
          charging = true;
          chargeDir = 1;
          sfx.step();
        } else if (action === 'holdEnd' && charging) {
          charging = false;
          const err = Math.abs(charge - target);
          let dist = 2.2;
          if (err <= 0.095 * pad) {
            dist = 4.2;
            sfx.perfect();
            onFeedback('착지 링 PERFECT! +4.2m', 'perfect');
          } else if (err <= 0.19 * pad) {
            dist = 3.2;
            sfx.good();
            onFeedback('GOOD 점프! +3.2m', 'good');
          } else {
            dist = 2.1;
            sfx.miss();
            onFeedback(charge < target ? '조금 짧았어요!' : '너무 멀리 뛰었어요!', 'warn');
          }
          jumps++;
          jumpStart = this.progress;
          jumpTarget = Math.min(this.goal, this.progress + dist * mult);
          jumpT = 1.0;
          nextTarget();
        }
      },
      getHudState() {
        return {
          kind: 'S4',
          charge,
          target,
          ringTol: 0.095 * pad,
          charging,
          inAir: jumpT > 0,
        };
      },
    };
  }

  if (seg.key === 'S5') {
    // S5 백록담 카약 로잉: 당기기/쉬기 2박자 원 리듬
    let phase = 0; // 0 ~ 1 원형 회전 (0..0.48 당기기, 0.52..0.98 쉬기)
    const speed = 0.66; // ~1.51초/회전
    let holding = false;
    let pullQuality = 0;
    let cleanRecover = true;
    let combo = 0;
    let strokeVisual = 0;
    return {
      progress: 0,
      goal: seg.goal,
      pose: 'rowing',
      poseParam: 0,
      poseParam2: 0,
      intensity: 1.05,
      update(dt, mult) {
        const prev = phase;
        phase = (phase + dt * speed) % 1;
        const inPull = phase < 0.48;
        const inRecover = phase >= 0.52;

        if (inPull) {
          if (holding) {
            pullQuality += dt;
            strokeVisual = lerp(strokeVisual, 1, clamp(dt * 9, 0, 1));
            this.progress = Math.min(this.goal, this.progress + 14.5 * mult * dt);
          } else {
            strokeVisual = lerp(strokeVisual, 0.25, clamp(dt * 4, 0, 1));
          }
        } else if (inRecover) {
          strokeVisual = lerp(strokeVisual, 0, clamp(dt * 7, 0, 1));
          if (holding) {
            cleanRecover = false;
            this.progress = Math.min(this.goal, this.progress + 1.5 * mult * dt);
          } else {
            // 쉬기 구간 글라이드 전진
            this.progress = Math.min(this.goal, this.progress + 4.8 * mult * dt);
          }
        }

        // 1바퀴 완주 시 2박자 판정
        if (prev > 0.85 && phase < 0.15) {
          if (pullQuality >= 0.28 && cleanRecover) {
            combo++;
            const bonus = (6.0 + Math.min(3.5, combo * 0.8)) * mult;
            this.progress = Math.min(this.goal, this.progress + bonus);
            sfx.perfect();
            onFeedback(combo >= 2 ? `2박자 리듬 ×${combo}!` : '완벽한 스트로크!', 'perfect');
          } else if (!cleanRecover) {
            combo = 0;
            sfx.miss();
            onFeedback('쉬기 구간엔 손을 떼세요!', 'warn');
          }
          pullQuality = 0;
          cleanRecover = true;
        }
        this.poseParam = strokeVisual;
      },
      handleAction(action) {
        if (action === 'holdStart') holding = true;
        if (action === 'holdEnd') holding = false;
      },
      getHudState() {
        return {
          kind: 'S5',
          phase,
          inPull: phase < 0.48,
          inRecover: phase >= 0.52,
          holding,
          combo,
        };
      },
    };
  }

  if (seg.key === 'S6') {
    // S6 감귤 콘테이너 운반: 돌풍 기울기 L/R 균형 잡기
    let tilt = 0; // -1(왼쪽) ~ +1(오른쪽)
    let windDir = 1;
    let windPower = 0.65;
    let gustTimer = 1.6;
    let steer = 0; // -1, 0, +1
    let stumbleCooldown = 0;
    return {
      progress: 0,
      goal: seg.goal,
      pose: 'carry',
      poseParam: 0,
      poseParam2: 0,
      intensity: 1.18,
      setSteer(v) {
        steer = clamp(v, -1, 1);
      },
      update(dt, mult) {
        gustTimer -= dt;
        if (gustTimer <= 0) {
          gustTimer = 1.25 + Math.random() * 1.15;
          windDir = Math.random() < 0.5 ? -1 : 1;
          windPower = 0.55 + Math.random() * 0.42;
          sfx.step();
          onFeedback(windDir > 0 ? '오른쪽 돌풍! ← 왼쪽 균형!' : '왼쪽 돌풍! → 오른쪽 균형!', 'info');
        }
        if (stumbleCooldown > 0) stumbleCooldown = Math.max(0, stumbleCooldown - dt);

        // 바람이 기울기를 밀고, 플레이어 조작이 반대로 보정
        const net = windDir * windPower * 0.85 + steer * 1.38 - tilt * 0.45;
        tilt = clamp(tilt + net * dt, -1, 1);

        const absT = Math.abs(tilt);
        let speed = 2.95;
        if (absT <= 0.42 * pad) {
          speed = 2.95;
        } else if (absT <= 0.78) {
          speed = 1.95;
        } else {
          speed = 0.85;
          if (stumbleCooldown <= 0) {
            stumbleCooldown = 0.9;
            sfx.miss();
            onFeedback('감귤 상자 기울어짐! 균형 잡기!', 'warn');
          }
        }
        this.progress = Math.min(this.goal, this.progress + speed * mult * dt);
        this.poseParam = tilt;
      },
      handleAction(action) {
        if (action === 'leftHold') steer = -1;
        else if (action === 'rightHold') steer = 1;
        else if (action === 'steerRelease') steer = 0;
        else if (action === 'left') tilt = clamp(tilt - 0.24, -1, 1);
        else if (action === 'right') tilt = clamp(tilt + 0.24, -1, 1);
      },
      getHudState() {
        return {
          kind: 'S6',
          tilt,
          safeHalf: 0.42 * pad,
          windDir,
          windPower,
          balanced: Math.abs(tilt) <= 0.42 * pad,
        };
      },
    };
  }

  if (seg.key === 'S7') {
    // S7 화산송이 샌드백 런지: 왼/오른발 박자 스텝
    const interval = 0.84;
    let clock = 0;
    let nextSpawn = 0.45;
    let nextFoot = 'L';
    const notes = []; // { id, foot: 'L'|'R', hitTime, done }
    let nid = 1;
    let lungeAnim = 0;
    let lungeFoot = -1;
    let combo = 0;
    // 시작 노트 미리 배치
    for (let i = 0; i < 3; i++) {
      notes.push({ id: nid++, foot: nextFoot, hitTime: nextSpawn, done: false });
      nextFoot = nextFoot === 'L' ? 'R' : 'L';
      nextSpawn += interval;
    }
    return {
      progress: 0,
      goal: seg.goal,
      pose: 'lunge',
      poseParam: 0,
      poseParam2: -1,
      intensity: 1.22,
      update(dt) {
        clock += dt;
        while (nextSpawn < clock + 2.4) {
          notes.push({ id: nid++, foot: nextFoot, hitTime: nextSpawn, done: false });
          nextFoot = nextFoot === 'L' ? 'R' : 'L';
          nextSpawn += interval;
        }
        // 놓친 노트 정리
        for (const n of notes) {
          if (!n.done && clock - n.hitTime > 0.26 * pad) {
            n.done = true;
            combo = 0;
          }
        }
        while (notes.length > 0 && (notes[0].done || clock - notes[0].hitTime > 0.4)) {
          notes.shift();
        }
        lungeAnim = Math.max(0, lungeAnim - dt * 2.5);
        this.poseParam = lungeAnim;
        this.poseParam2 = lungeFoot;
      },
      handleAction(action, mult) {
        if (action !== 'left' && action !== 'right') return;
        const foot = action === 'left' ? 'L' : 'R';
        lungeFoot = foot === 'L' ? -1 : 1;
        lungeAnim = 1.0;
        const cand = notes.find((n) => !n.done && Math.abs(n.hitTime - clock) <= 0.30 * pad);
        if (!cand) {
          this.progress = Math.min(this.goal, this.progress + 0.55 * mult);
          sfx.step();
          return;
        }
        cand.done = true;
        if (cand.foot !== foot) {
          combo = 0;
          this.progress = Math.min(this.goal, this.progress + 0.5 * mult);
          sfx.miss();
          onFeedback('발 순서가 틀렸어요!', 'warn');
          return;
        }
        const err = Math.abs(cand.hitTime - clock);
        if (err <= 0.12 * pad) {
          combo++;
          const gain = (2.35 + Math.min(0.4, combo * 0.05)) * mult;
          this.progress = Math.min(this.goal, this.progress + gain);
          sfx.perfect();
          onFeedback(combo >= 3 ? `런지 스텝 ×${combo}!` : 'PERFECT 스텝!', 'perfect');
        } else {
          combo++;
          this.progress = Math.min(this.goal, this.progress + 1.75 * mult);
          sfx.good();
          onFeedback('GOOD 스텝', 'good');
        }
      },
      getHudState() {
        return {
          kind: 'S7',
          clock,
          notes: notes.map((n) => ({
            foot: n.foot,
            y: clamp(1 - (n.hitTime - clock) / 1.75, -0.1, 1.15),
          })),
          combo,
        };
      },
    };
  }

  // S8 한라봉 월볼 30개 피니시: 스쿼트 캐치 + 타겟 링 슛
  let phase = 'drop'; // 'drop'(공 낙하->캐치 대기) | 'aim'(스쿼트 후 타겟 링 조준) | 'fly'(공 상승 타겟 명중)
  let ballH = 1.0; // 0(스쿼트 캐치 위치) ~ 1(상단 타겟 링 3m)
  let ringSize = 1.0; // 1.0 -> 0.15 축소, 스위트 링은 0.36 ~ 0.66
  let flyT = 0;
  let caughtGood = false;
  let combo = 0;
  let missPenalty = 0;
  return {
    progress: 0,
    goal: seg.goal, // 30개
    pose: 'wallball',
    poseParam: 0,
    poseParam2: 0,
    intensity: 1.32,
    getBallHeight() {
      return ballH;
    },
    update(dt, mult) {
      const tempo = clamp(0.95 + mult * 0.25 + Math.min(0.28, combo * 0.03), 1.0, 1.6);
      if (phase === 'drop') {
        ballH -= dt * 1.95 * tempo;
        this.poseParam = lerp(0.15, -0.45, clamp(1 - ballH, 0, 1));
        if (ballH <= 0.02) {
          // 캐치 타이밍 놓쳐도 부드럽게 스쿼트 캐치로 자동 전환 (약간 감속)
          ballH = 0.05;
          caughtGood = false;
          phase = 'aim';
          ringSize = 1.0;
          combo = 0;
        }
      } else if (phase === 'aim') {
        ballH = 0.05;
        this.poseParam = -0.95; // 깊은 스쿼트!
        ringSize -= dt * 1.55 * tempo;
        if (ringSize <= 0.14) {
          // 조준 초과 시 자동 약한 슛 (소프트락 방지)
          ringSize = 0.14;
          this.launchShot(mult, false);
        }
      } else if (phase === 'fly') {
        flyT += dt * 3.1 * tempo;
        ballH = Math.sin(clamp(flyT, 0, 1) * (Math.PI * 0.5));
        this.poseParam = lerp(-0.5, 1.0, clamp(flyT * 1.5, 0, 1));
        if (flyT >= 1.0) {
          ballH = 1.0;
          phase = 'drop';
        }
      }
      if (missPenalty > 0) missPenalty = Math.max(0, missPenalty - dt);
    },
    launchShot(mult, manual = true) {
      const inRing = ringSize >= 0.34 - 0.06 * pad && ringSize <= 0.68 + 0.06 * pad;
      phase = 'fly';
      flyT = 0;
      if (manual && inRing) {
        combo++;
        // 정확한 캐치+슛 콤보 유지 시 5연속마다 하이퍼 리듬(+1 추가 보너스)로 30개 텐션 극대화
        const reps = caughtGood && combo % 5 === 0 ? 2 : 1;
        this.progress = Math.min(this.goal, this.progress + reps);
        sfx.perfect();
        sfx.wallBallHit();
        onEvent?.('wallBallHit', true);
        onFeedback(
          reps === 2
            ? `한라봉 피버! +2 (${Math.round(this.progress)}/30)`
            : `타겟 명중! ${Math.round(this.progress)}/30`,
          'perfect'
        );
      } else if (manual) {
        combo = 0;
        this.progress = Math.min(this.goal, this.progress + 1);
        sfx.good();
        sfx.wallBallHit();
        onEvent?.('wallBallHit', false);
        onFeedback(`슛 성공 ${Math.round(this.progress)}/30`, 'good');
      } else {
        combo = 0;
        missPenalty = 0.35;
        sfx.noRep();
        onFeedback('NO REP! 타겟 링 놓침', 'warn');
      }
    },
    handleAction(action, mult) {
      if (action === 'catchPress' || action === 'holdStart') {
        if (phase === 'drop') {
          const good = ballH <= 0.42;
          caughtGood = good;
          phase = 'aim';
          ringSize = 1.0;
          if (good) {
            sfx.good();
            onFeedback('스쿼트 캐치! 지금 슛 조준!', 'info');
          } else {
            sfx.step();
          }
        } else if (phase === 'aim') {
          // 두 번째 탭으로도 슛 가능 (키보드/모바일 탭 사용자 편의)
          this.launchShot(mult, true);
        }
      } else if (action === 'shootRelease' || action === 'holdEnd') {
        if (phase === 'aim' && ringSize < 0.88) {
          this.launchShot(mult, true);
        }
      }
    },
    getHudState() {
      return {
        kind: 'S8',
        phase,
        ballH,
        ringSize,
        sweetMin: 0.34 - 0.06 * pad,
        sweetMax: 0.68 + 0.06 * pad,
        reps: Math.round(this.progress),
        combo,
      };
    },
  };
}
