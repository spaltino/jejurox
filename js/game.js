// 제주록스(JEJUROX) 메인 게임 엔진: 3D 씬, 카메라 디렉터, 더블 러너, 16구간 진행
import { T, U, Q, clamp, lerp } from './core.js';
import { createArena, TRACK_RADIUS, LANE_OFFSET, DECK_Y, STATION_ZONES } from './arena.js';
import { createRunner, flushStage2Loads } from './runner.js';
import { DoublesState, hasAffinity } from './doubles.js';
import { COURSE_SEGMENTS, createStationController } from './stations.js';
import { sfx } from './audio.js';

export function calcRank(totalSec) {
  if (totalSec <= 255) return { grade: 'S', label: '백록담 레전드', color: '#ffb422' };
  if (totalSec <= 310) return { grade: 'A', label: '한라 엘리트', color: '#19d3b8' };
  if (totalSec <= 380) return { grade: 'B', label: '제주 챌린저', color: '#4cc3ff' };
  return { grade: 'C', label: '완주 피니셔', color: '#d0dce4' };
}

export class JejuroxGame {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.cb = callbacks; // { onHud, onStageChange, onFeedback, onFinish, onLoading }

    // WebGL2 경량 렌더러
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: !Q.lo,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.lo ? 1.5 : 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = T.SRGBColorSpace;

    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.2, 520);
    this.camera.position.set(82, 34, 62);
    this.camera.lookAt(14, 0, 0);

    this.arena = createArena(this.scene);

    // 카메라 부드러운 보간 상태
    this.camPos = this.camera.position.clone();
    this.camLook = new T.Vector3(14, 0, 0);
    this.camTargetPos = this.camPos.clone();
    this.camTargetLook = this.camLook.clone();

    // 게임 모드 상태: 'title' | 'pick' | 'loading' | 'play' | 'finish'
    this.mode = 'title';
    this.elapsed = 0;

    // 더블 팀 및 3D 러너 인스턴스 (2명, 캐시된 모델 재사용)
    this.teamIds = ['baram', 'hyunmu'];
    this.runners = [null, null];
    this.doubles = null;

    // 코스 진행 상태 (0..15: R1, S1, R2, S2, ..., R8, S8)
    this.segIdx = 0;
    this.raceTime = 0;
    this.segStartTime = 0;
    this.splits = [];
    this.stationCtrl = null;

    // 러닝 구간(R1~R8) 페이스 조절(체력 안배) 전용 상태
    this.runDist = 0;
    this.runAngle = 0;
    this.runPace = 0.56;       // 0.0(편안) ~ 1.0(풀 스퍼트), 그린 존: 0.42~0.72
    this.runPaceTarget = 0.56;
    this.runSpurtHeld = false;
    this.runEasyHeld = false;
    this.runSpeed = 9.6;
    this.runZone = 'green';    // 'easy' | 'green' | 'over'

    // 키보드/입력 상태 & Phase 2 연출 타이머
    this.keys = new Set();
    this.slowMoT = 0;
    this.vfxAccum = 0;
    this.finishBurstT = 0;
    this.lastFrame = performance.now();
    this.hudAccum = 0;
    this.rafId = 0;

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);

    // 테스트 및 디버깅용 상태 조회 훅
    window.__JEJUROX__ = this;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  startLoop() {
    const tick = (now) => {
      this.rafId = requestAnimationFrame(tick);
      const dt = clamp((now - this.lastFrame) / 1000, 0.001, 0.05);
      this.lastFrame = now;
      this.update(dt);
      this.renderer.render(this.scene, this.camera);
    };
    this.lastFrame = performance.now();
    this.rafId = requestAnimationFrame(tick);
  }

  setMode(mode) {
    this.mode = mode;
    this.runSpurtHeld = false;
    this.runEasyHeld = false;
  }

  // 2명 선택 후 레이스 시작 (또는 같은 조합으로 재도전)
  async startRace(idA, idB) {
    this.teamIds = [idA, idB];
    this.mode = 'loading';
    this.cb.onLoading?.(true);

    try {
      // 기존 러너와 동일하면 재생성 없이 즉시 재사용, 다르면 교체 (텍스처/모델은 RUNNER_CACHE로 중복 로드 0)
      for (let i = 0; i < 2; i++) {
        const want = this.teamIds[i];
        if (!this.runners[i] || this.runners[i].who !== want) {
          if (this.runners[i]) this.runners[i].dispose();
          this.runners[i] = await createRunner(want);
          this.scene.add(this.runners[i].group);
        }
        this.runners[i].group.visible = true;
      }

      this.doubles = new DoublesState(idA, idB);
      this.segIdx = 0;
      this.raceTime = 0;
      this.splits = [];
      this.slowMoT = 0;
      this.runAngle = -0.35;
      this.mode = 'play';
      this.arena.updateAtmosphere('morning', 1, true);
      this.cb.onLoading?.(false);
      sfx.startWhistle();
      this.enterSegment(0);
      // 레이스 시작 즉시 3인칭 러너 추적 시점으로 스냅
      const rx = Math.cos(this.runAngle) * TRACK_RADIUS;
      const rz = Math.sin(this.runAngle) * TRACK_RADIUS;
      const tx = -Math.sin(this.runAngle);
      const tz = Math.cos(this.runAngle);
      this.camPos.set(
        rx - tx * 7.4 + Math.cos(this.runAngle) * 1.6,
        3.55,
        rz - tz * 7.4 + Math.sin(this.runAngle) * 1.6
      );
      this.camLook.set(rx + tx * 6.5, 1.15, rz + tz * 6.5);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      // 1단계 로딩 완료 후 2단계 옷 주름 자산(runner2.bin) 지연 로딩 시작
      flushStage2Loads();
    } catch (err) {
      this.cb.onLoading?.(false);
      console.error('Failed to start race:', err);
      throw err;
    }
  }

  // 구간별 하늘 시간대 결정: R1~3 아침 운해 → R4~6 정오 햇살 → R7~8·월볼 골든아워
  getTimeOfDayKey() {
    if (this.mode === 'title' || this.mode === 'pick') return 'morning';
    if (this.mode === 'finish') return 'sunset';
    if (this.segIdx <= 5) return 'morning';
    if (this.segIdx <= 11) return 'midday';
    return 'sunset';
  }

  get currentSegment() {
    return COURSE_SEGMENTS[this.segIdx] || COURSE_SEGMENTS[COURSE_SEGMENTS.length - 1];
  }

  enterSegment(idx) {
    this.segIdx = idx;
    const seg = COURSE_SEGMENTS[idx];
    this.segStartTime = this.raceTime;
    this.stationCtrl = null;
    this.vfxAccum = 0;

    if (seg.type === 'RUN') {
      this.runDist = 0;
      this.runPace = 0.56;
      this.runPaceTarget = 0.56;
      this.runSpurtHeld = false;
      this.runEasyHeld = false;
      this.runZone = 'green';
      // 각 러닝 구간이 끝날 때 동쪽 데크 입구(angle ~ 0) 근처에 도달하도록 배치
      const arcSpan = seg.goal / TRACK_RADIUS;
      this.runAngle = -arcSpan;
      // 3D 데크 소품 원위치 복구
      this.resetStationProps();
    } else {
      this.runSpurtHeld = false;
      this.runEasyHeld = false;
      const zone = STATION_ZONES[seg.stationIdx];
      this.stationCtrl = createStationController(
        seg,
        this.doubles.chem,
        (text, tone) => this.cb.onFeedback?.(text, tone),
        (ev, extra) => {
          if (ev === 'sledPull' && this.arena.stationProps.S3) {
            const sx = zone.x + this.arena.stationProps.S3.pullSled.position.x;
            this.arena.emitSledDust(sx, DECK_Y + 0.08, zone.z, 5);
          } else if (ev === 'waterSplash') {
            this.arena.emitWaterSplash(zone.x - 0.8, DECK_Y + 0.2, zone.z, 9);
          } else if (ev === 'wallBallHit') {
            this.arena.emitWallBallBurst(zone.x + 2.1, DECK_Y + 2.95, zone.z, extra ? 16 : 9);
          }
        }
      );
    }

    this.cb.onStageChange?.(seg, idx);
    this.emitHud();
  }

  resetStationProps() {
    const p = this.arena.stationProps;
    if (p.S2) p.S2.sled.position.set(1.2, 0.04, 0);
    if (p.S3) {
      p.S3.pullSled.position.set(13.5, 0.04, 0);
      p.S3.rope.position.set(7.0, 0.75, 0);
      p.S3.rope.scale.set(1, 13.0, 1);
    }
    if (p.S6) {
      p.S6.crateL.position.set(0.3, 0.2, -0.6);
      p.S6.crateR.position.set(0.3, 0.2, 0.6);
      p.S6.crateL.rotation.set(0, 0, 0);
      p.S6.crateR.rotation.set(0, 0, 0);
    }
    if (p.S7) p.S7.bag.position.set(0.4, 0.25, 0);
    if (p.S8) p.S8.ball.position.set(0.55, 1.05, 0);
  }

  completeCurrentSegment() {
    const seg = this.currentSegment;
    const splitSec = Math.max(0.1, this.raceTime - this.segStartTime);
    this.splits.push({
      code: seg.code,
      type: seg.type,
      title: seg.title,
      sec: splitSec,
    });

    if (this.segIdx + 1 < COURSE_SEGMENTS.length) {
      sfx.stationClear();
      this.cb.onFeedback?.(`${seg.code} 클리어!`, 'clear');
      this.enterSegment(this.segIdx + 1);
    } else {
      // S8 한라봉 월볼 30개 피니시 완료!
      this.mode = 'finish';
      this.finishBurstT = 0;
      const z8 = STATION_ZONES[7];
      this.arena.emitWallBallBurst(z8.x + 1.5, DECK_Y + 2.4, z8.z, 28);
      sfx.finish();
      const totalRun = this.splits.filter((s) => s.type === 'RUN').reduce((a, b) => a + b.sec, 0);
      const totalStation = this.splits.filter((s) => s.type === 'STATION').reduce((a, b) => a + b.sec, 0);
      const rank = calcRank(this.raceTime);
      this.cb.onFinish?.({
        totalSec: this.raceTime,
        totalRun,
        totalStation,
        rank,
        splits: this.splits,
        teamIds: [...this.teamIds],
        chem: this.doubles.chem,
        tagCount: this.doubles.tagCount,
        excellentCount: this.doubles.excellentCount,
      });
    }
  }

  // 교대(TAG) 실행 (Space / Tab / 교대 버튼)
  triggerTag() {
    if (this.mode !== 'play' || !this.doubles) return false;
    const seg = this.currentSegment;
    const prog = this.getSegmentProgress();
    const res = this.doubles.tryTag(seg.key, seg.nextKey || null, prog);
    if (!res) {
      sfx.step();
      return false;
    }
    sfx.tag(res.excellent);
    const activeRunner = this.runners[this.doubles.activeIdx];
    if (activeRunner) {
      const p = activeRunner.group.position;
      this.arena.triggerTagVfx(p.x, p.y, p.z, res.excellent);
    }
    if (res.excellent) {
      // EXCELLENT TAG! 짧은 슬로모 + 화면 골드 플래시 연출
      this.slowMoT = 0.36;
      this.cb.onTagFlash?.(res.reason);
      this.cb.onFeedback?.(`EXCELLENT TAG! +10% 속도 (${res.reason})`, 'excellent');
    } else {
      this.cb.onFeedback?.(`${this.doubles.activeInfo.name} 교대 투입!`, 'info');
    }
    this.emitHud();
    return true;
  }

  getSegmentProgress() {
    const seg = this.currentSegment;
    if (seg.type === 'RUN') return clamp(this.runDist / seg.goal, 0, 1);
    if (this.stationCtrl) return clamp(this.stationCtrl.progress / seg.goal, 0, 1);
    return 0;
  }

  // 러닝 및 종목 통합 입력 핸들러
  handleInput(action) {
    if (this.mode !== 'play' || !this.doubles) return;
    sfx.unlock();
    const seg = this.currentSegment;
    const mult = this.doubles.getEffectiveMultiplier(seg.key);

    if (action === 'tag') {
      this.triggerTag();
      return;
    }

    if (seg.type === 'RUN') {
      if (action === 'paceEasyStart') {
        this.runEasyHeld = true;
        this.runSpurtHeld = false;
        this.runPaceTarget = 0.22;
        sfx.step();
      } else if (action === 'paceEasyEnd') {
        this.runEasyHeld = false;
        if (!this.runSpurtHeld) this.runPaceTarget = 0.56;
      } else if (action === 'paceSpurtStart' || action === 'boost' || action === 'up') {
        this.runSpurtHeld = true;
        this.runEasyHeld = false;
        this.runPaceTarget = 0.96;
        this.runPace = Math.min(1.0, this.runPace + 0.14);
        sfx.good();
      } else if (action === 'paceSpurtEnd') {
        this.runSpurtHeld = false;
        if (!this.runEasyHeld) this.runPaceTarget = 0.56;
      } else if (action === 'paceGreen') {
        this.runSpurtHeld = false;
        this.runEasyHeld = false;
        this.runPaceTarget = 0.56;
        sfx.click();
      }
      return;
    }

    if (this.stationCtrl) {
      this.stationCtrl.handleAction(action, mult);
      if (this.stationCtrl.progress >= this.stationCtrl.goal) {
        this.completeCurrentSegment();
      }
    }
  }

  update(dt) {
    this.elapsed += dt;
    U.uT.value = this.elapsed;
    U.uWind.value.w += dt;
    this.arena.updateAtmosphere(this.getTimeOfDayKey(), dt);
    this.arena.updateVfx(dt);

    // EXCELLENT TAG 짧은 슬로모(0.36초) — 시간 기록 손해 없이 시뮬레이션 속도만 드라마틱 감속
    let simDt = dt;
    if (this.slowMoT > 0) {
      this.slowMoT = Math.max(0, this.slowMoT - dt);
      const scale = this.slowMoT > 0.14 ? 0.32 : lerp(1.0, 0.32, this.slowMoT / 0.14);
      simDt = dt * scale;
    }

    if (this.mode === 'title') {
      const a = this.elapsed * 0.14;
      this.camTargetPos.set(Math.cos(a) * 76 + 14, 28 + Math.sin(a * 1.5) * 3, Math.sin(a) * 76);
      this.camTargetLook.set(14, 0, 0);
    } else if (this.mode === 'pick') {
      this.camTargetPos.set(78, 22, 46);
      this.camTargetLook.set(42, 1, 0);
    } else if (this.mode === 'play') {
      this.raceTime += simDt;
      const seg = this.currentSegment;
      if (seg.type === 'RUN') {
        this.updateRun(simDt, seg);
      } else {
        this.updateStation(simDt, seg);
      }
      this.hudAccum += dt;
      if (this.hudAccum >= 0.045) {
        this.hudAccum = 0;
        this.emitHud();
      }
    } else if (this.mode === 'finish') {
      // S8 피니시 구역에서 두 파트너 세리머니 + 골든아워 꽃가루/귤 파티클 축포
      const z8 = STATION_ZONES[7];
      const basePos = { x: z8.x + 1.5, y: DECK_Y, z: z8.z };
      this.finishBurstT += dt;
      if (this.finishBurstT >= 0.85) {
        this.finishBurstT = 0;
        this.arena.emitWallBallBurst(basePos.x, basePos.y + 2.3, basePos.z, 12);
      }
      if (this.runners[0]) {
        this.runners[0].update({
          dt,
          x: basePos.x - 0.7,
          y: basePos.y,
          z: basePos.z - 0.6,
          yaw: Math.PI * 0.15,
          pose: 'cheer',
        });
      }
      if (this.runners[1]) {
        this.runners[1].update({
          dt,
          x: basePos.x - 0.7,
          y: basePos.y,
          z: basePos.z + 0.6,
          yaw: -Math.PI * 0.15,
          pose: 'cheer',
        });
      }
      const a = this.elapsed * 0.38;
      this.camTargetPos.set(basePos.x + Math.sin(a) * 5.2, basePos.y + 2.4, basePos.z + Math.cos(a) * 5.2);
      this.camTargetLook.set(basePos.x - 0.5, basePos.y + 1.25, basePos.z);
    }

    // 부드러운 카메라 줌인 / 추적 보간
    const kCam = 1 - Math.exp(-dt * (this.mode === 'play' ? 5.5 : 2.5));
    this.camPos.lerp(this.camTargetPos, kCam);
    this.camLook.lerp(this.camTargetLook, kCam);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    U.uCam.value.copy(this.camera.position);
  }

  updateRun(dt, seg) {
    const mult = this.doubles.getEffectiveMultiplier('RUN');

    // 키보드 홀드 연동 (↑/W = 스퍼트, ↓/S = 편안한 페이스)
    const keySpurt = this.keys.has('ArrowUp') || this.keys.has('KeyW');
    const keyEasy = this.keys.has('ArrowDown') || this.keys.has('KeyS');
    const spurtOn = this.runSpurtHeld || keySpurt;
    const easyOn = !spurtOn && (this.runEasyHeld || keyEasy);

    const target = spurtOn ? 0.98 : easyOn ? 0.20 : this.runPaceTarget;
    const rate = spurtOn ? 1.45 : easyOn ? 1.65 : 1.05;
    this.runPace = lerp(this.runPace, target, clamp(dt * rate, 0, 1));

    // 페이스 존 판정: 편안(<0.42) / 적정 그린존(0.42~0.72) / 오버페이스(>0.72)
    let speedBase, breathIntensity;
    if (this.runPace < 0.42) {
      this.runZone = 'easy';
      speedBase = lerp(6.8, 8.6, this.runPace / 0.42);
      breathIntensity = 0.24; // 체력 절약!
    } else if (this.runPace <= 0.72) {
      this.runZone = 'green';
      const u = (this.runPace - 0.42) / 0.30;
      speedBase = lerp(9.0, 10.6, u);
      breathIntensity = 0.68; // 효율적 적정 페이스
    } else {
      this.runZone = 'over';
      const u = (this.runPace - 0.72) / 0.28;
      speedBase = lerp(11.0, 13.5, u);
      breathIntensity = lerp(1.65, 2.75, u); // 오버페이스: 빠르지만 호흡 급격히 소모
    }

    this.runSpeed = speedBase * mult;
    const dDist = this.runSpeed * dt;
    this.runDist = Math.min(seg.goal, this.runDist + dDist);
    this.runAngle += dDist / TRACK_RADIUS;

    // 호흡 갱신 (뛰는 선수만 페이스 강도에 비례해 감소, 대기 파트너는 빠르게 회복)
    this.doubles.update(dt, breathIntensity);

    // 원형 트랙 중앙 레인(장애물 없는 깔끔한 트랙) 위 주자 위치/방향 계산
    const r = TRACK_RADIUS;
    const rx = Math.cos(this.runAngle) * r;
    const rz = Math.sin(this.runAngle) * r;
    const tx = -Math.sin(this.runAngle);
    const tz = Math.cos(this.runAngle);
    const yaw = Math.atan2(tx, tz);

    const activeIdx = this.doubles.activeIdx;
    const benchIdx = 1 - activeIdx;

    this.runners[activeIdx]?.update({
      dt,
      x: rx,
      y: 0.02,
      z: rz,
      yaw,
      speed: clamp(this.runSpeed * 0.62, 2.4, 8.4),
      state: 'run',
      turn: 0,
      tired: this.doubles.activeBreath < 30,
    });

    // 대기 파트너는 동쪽 교대 구역(아치 옆 데크 입구)에서 호흡 회복하며 응원 대기
    this.runners[benchIdx]?.update({
      dt,
      x: TRACK_RADIUS + 4.8,
      y: 0.14,
      z: -1.6,
      yaw: -Math.PI * 0.5,
      speed: 0,
      state: this.doubles.benchBreath < 75 ? 'rest' : 'idle',
      tired: false,
    });

    // 트랙 뒤쪽 추적 카메라 (백록담 호수가 오른편에 시원하게 펼쳐짐)
    const camBack = 7.4;
    const camOut = 1.6;
    this.camTargetPos.set(
      rx - tx * camBack + Math.cos(this.runAngle) * camOut,
      3.55,
      rz - tz * camBack + Math.sin(this.runAngle) * camOut
    );
    this.camTargetLook.set(rx + tx * 6.5, 1.15, rz + tz * 6.5);

    if (this.runDist >= seg.goal) {
      this.completeCurrentSegment();
    }
  }

  updateStation(dt, seg) {
    const ctrl = this.stationCtrl;
    if (!ctrl) return;
    const mult = this.doubles.getEffectiveMultiplier(seg.key);

    // 키보드 지속 홀드 처리 (S2, S5, S6 등)
    if (seg.key === 'S2' || seg.key === 'S5') {
      const heldKey = this.keys.has('ArrowUp') || this.keys.has('KeyW') || this.keys.has('ArrowDown') || this.keys.has('KeyS');
      if (heldKey) ctrl.handleAction('holdStart', mult);
    } else if (seg.key === 'S6') {
      const l = this.keys.has('ArrowLeft') || this.keys.has('KeyA');
      const r = this.keys.has('ArrowRight') || this.keys.has('KeyD');
      if (l && !r) ctrl.setSteer(-1);
      else if (r && !l) ctrl.setSteer(1);
    }

    ctrl.update(dt, mult);
    this.doubles.update(dt, ctrl.intensity || 1.1);

    const prog = clamp(ctrl.progress / ctrl.goal, 0, 1);
    const zone = STATION_ZONES[seg.stationIdx];
    const moveX =
      seg.key === 'S2' || seg.key === 'S4' || seg.key === 'S6' || seg.key === 'S7'
        ? prog * 12.5
        : 0;
    const jumpArcY = seg.key === 'S4' ? ctrl.poseParam2 * 0.95 : 0;

    const rx = zone.x + moveX;
    const ry = DECK_Y + 0.04 + jumpArcY;
    const rz = zone.z;

    // 종목별 연속 3D 파티클 이펙트 (S2 슬레드 흙먼지, S5 로잉 물보라)
    this.vfxAccum += dt;
    if (seg.key === 'S2' && ctrl.poseParam > 0.35 && this.vfxAccum >= 0.14) {
      this.vfxAccum = 0;
      this.arena.emitSledDust(rx + 0.9, DECK_Y + 0.06, rz, 3);
    } else if (seg.key === 'S5') {
      const sh = ctrl.getHudState();
      if (sh.inPull && sh.holding && this.vfxAccum >= 0.16) {
        this.vfxAccum = 0;
        this.arena.emitWaterSplash(zone.x - 0.7, DECK_Y + 0.18, rz, 4);
      }
    }

    const activeIdx = this.doubles.activeIdx;
    const benchIdx = 1 - activeIdx;

    // 활성 주자 종목별 자세 연출
    const moveSpeed =
      seg.key === 'S2'
        ? ctrl.poseParam * 2.4
        : seg.key === 'S6'
        ? 3.2
        : 0;

    this.runners[activeIdx]?.update({
      dt,
      x: rx,
      y: ry,
      z: rz,
      yaw: zone.yaw,
      speed: moveSpeed,
      state: moveSpeed > 0.2 ? 'run' : 'idle',
      tired: this.doubles.activeBreath < 30,
      pose: ctrl.pose,
      poseParam: ctrl.poseParam,
      poseParam2: ctrl.poseParam2,
    });

    // 대기 파트너: 같은 종목 구역 옆 데크 가장자리에서 회복 대기
    this.runners[benchIdx]?.update({
      dt,
      x: zone.x - 2.6,
      y: DECK_Y + 0.04,
      z: zone.z - 2.8,
      yaw: Math.PI * 0.25,
      speed: 0,
      state: this.doubles.benchBreath < 70 ? 'rest' : 'idle',
      pose: this.doubles.benchBreath >= 88 ? 'cheer' : null,
    });

    // 종목별 3D 기구 애니메이션 동기화
    this.syncStationProps(seg.key, prog, ctrl, moveX, dt);

    // 카메라 데크 구역 줌인
    const cam = this.arena.getStationCamera(seg.stationIdx, prog);
    this.camTargetPos.copy(cam.pos);
    this.camTargetLook.copy(cam.look);

    if (ctrl.progress >= ctrl.goal) {
      this.completeCurrentSegment();
    }
  }

  syncStationProps(key, prog, ctrl, moveX, dt) {
    const p = this.arena.stationProps;
    if (key === 'S1' && p.S1) {
      p.S1.handleBar.position.y = lerp(1.92, 0.72, ctrl.poseParam);
      p.S1.wheel.rotation.x += dt * (4 + ctrl.poseParam * 22);
    } else if (key === 'S2' && p.S2) {
      p.S2.sled.position.x = moveX + 1.25;
    } else if (key === 'S3' && p.S3) {
      const sledX = lerp(13.5, 1.5, prog);
      p.S3.pullSled.position.x = sledX;
      const len = Math.max(1.2, sledX - 0.4);
      p.S3.rope.scale.set(1, len, 1);
      p.S3.rope.position.x = 0.4 + len * 0.5;
      p.S3.rope.position.y = 0.78 + Math.sin(this.elapsed * 18) * Math.abs(ctrl.poseParam) * 0.06;
    } else if (key === 'S4' && p.S4) {
      const hud = ctrl.getHudState();
      p.S4.targetRing.position.x = moveX + 1.4 + hud.target * 2.4;
      const sc = 0.92 + Math.sin(this.elapsed * 6) * 0.08;
      p.S4.targetRing.scale.setScalar(sc);
    } else if (key === 'S5' && p.S5) {
      p.S5.oar.position.x = lerp(-0.85, -0.05, ctrl.poseParam);
      p.S5.wheel.rotation.z += dt * (3 + ctrl.poseParam * 18);
    } else if (key === 'S6' && p.S6) {
      // 화면 기준 좌(-Z)/우(+Z) 기울기 일치: 오른쪽(+tilt) 기울면 오른손 상자(+Z)가 내려가고 왼손 상자(-Z)가 올라감
      const tilt = ctrl.poseParam;
      p.S6.crateL.position.set(moveX, 0.68 + tilt * 0.16, -0.52);
      p.S6.crateR.position.set(moveX, 0.68 - tilt * 0.16, 0.52);
      p.S6.crateL.rotation.x = tilt * 0.45;
      p.S6.crateR.rotation.x = tilt * 0.45;
    } else if (key === 'S7' && p.S7) {
      p.S7.bag.position.set(moveX - 0.06, 1.42 - ctrl.poseParam * 0.28, 0);
    } else if (key === 'S8' && p.S8) {
      const h = ctrl.getBallHeight();
      p.S8.ball.position.set(lerp(0.45, 2.02, h), lerp(0.88, 2.95, h), 0);
      p.S8.ball.rotation.z -= dt * 5;
      const hud = ctrl.getHudState();
      const s = hud.phase === 'aim' ? clamp(hud.ringSize * 1.45, 0.4, 1.6) : 1.0;
      p.S8.ring.scale.setScalar(s);
    }
  }

  emitHud() {
    if (!this.doubles) return;
    const seg = this.currentSegment;
    const prog = this.getSegmentProgress();
    const exc = this.doubles.checkExcellentWindow(seg.key, seg.nextKey || null, prog);
    this.cb.onHud?.({
      raceTime: this.raceTime,
      timeOfDay: this.getTimeOfDayKey(),
      segIdx: this.segIdx,
      seg,
      progress: prog,
      currentVal: seg.type === 'RUN' ? this.runDist : this.stationCtrl?.progress || 0,
      goalVal: seg.goal,
      activeId: this.doubles.activeId,
      benchId: this.doubles.benchId,
      activeBreath: this.doubles.activeBreath,
      benchBreath: this.doubles.benchBreath,
      activeAffinity: hasAffinity(this.doubles.activeId, seg.key),
      benchAffinity: hasAffinity(this.doubles.benchId, seg.key) || (seg.nextKey ? hasAffinity(this.doubles.benchId, seg.nextKey) : false),
      cooldown: this.doubles.cooldown,
      cooldownMax: this.doubles.cooldownMax,
      boostTimer: this.doubles.boostTimer,
      excellentReady: exc.ok,
      excellentReason: exc.reason,
      runPace: this.runPace,
      runSpeed: this.runSpeed,
      runZone: this.runZone,
      stationHud: this.stationCtrl ? this.stationCtrl.getHudState() : null,
    });
  }
}
