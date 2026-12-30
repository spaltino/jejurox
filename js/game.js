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
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.2, 520);
    this.camera.position.set(82, 34, 62);
    this.camera.lookAt(14, 0, 0);

    this.arena = createArena(this.scene, this.renderer);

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

    // 더블 3초 교대 연출 상태 (기존 룰/쿨타임/EXCELLENT 로직과 분리된 비주얼 보간)
    this.tagSwap = null;
    this.runnerPosePos = [new T.Vector3(), new T.Vector3()];
    this.runnerPoseYaw = [0, 0];

    // 시네마틱 3단계 오프닝 상태 (레이더샷 0~1.6s → 항공샷 1.6~3.6s → 출발선 줌인 3.6~5.0s)
    this.intro = null;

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
      this.tagSwap = null;
      this.arena.updateAtmosphere('morning', 1, true);
      this.cb.onLoading?.(false);
      this.enterSegment(0);

      // 출발선 두 러너 위치 & 기본 3인칭 레이스 카메라 목표 계산
      const startAng = this.runAngle;
      const rx = Math.cos(startAng) * TRACK_RADIUS;
      const rz = Math.sin(startAng) * TRACK_RADIUS;
      const tx = -Math.sin(startAng);
      const tz = Math.cos(startAng);
      const raceCamPos = new T.Vector3(
        rx - tx * 7.4 + Math.cos(startAng) * 1.85,
        3.55,
        rz - tz * 7.4 + Math.sin(startAng) * 1.85
      );
      const raceCamLook = new T.Vector3(rx + tx * 6.2, 1.15, rz + tz * 6.2);

      // 시네마틱 3단계 오프닝 시작 (0~1.6s 레이더샷 → 1.6~3.6s 항공샷 드론 다이브 → 3.6~5.0s 출발선 줌인)
      this.mode = 'intro';
      this.intro = {
        t: 0,
        duration: 5.0,
        lastCount: 0,
        skipping: false,
        skipT: 0,
        raceCamPos,
        raceCamLook,
        startAng,
      };
      // 항공샷 시작 고도(45° 부감)에 카메라 대기
      this.camPos.set(84, 58, 66);
      this.camLook.set(12, 0, 0);
      this.camTargetPos.copy(this.camPos);
      this.camTargetLook.copy(this.camLook);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.cb.onIntroUpdate?.({ phase: 'radar', t: 0, radarAlpha: 1, countdown: '', active: true });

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
    this.tagSwap = null;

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

    // 3초 부드러운 교대 연출 시작 (기존 룰/쿨타임/EXCELLENT 로직은 그대로 유지)
    const midX = (this.runnerPosePos[0].x + this.runnerPosePos[1].x) * 0.5;
    const midY = (this.runnerPosePos[0].y + this.runnerPosePos[1].y) * 0.5;
    const midZ = (this.runnerPosePos[0].z + this.runnerPosePos[1].z) * 0.5;
    this.tagSwap = {
      t: 0,
      duration: 3.0,
      excellent: res.excellent,
      fromPos: [this.runnerPosePos[0].clone(), this.runnerPosePos[1].clone()],
      fromYaw: [this.runnerPoseYaw[0], this.runnerPoseYaw[1]],
      vfxMidDone: false,
    };
    this.arena.triggerTagVfx(midX, midY, midZ, res.excellent);

    if (res.excellent) {
      // EXCELLENT TAG! 짧은 슬로모 + 화면 골드 플래시 연출
      this.slowMoT = 0.36;
      this.cb.onTagFlash?.(res.reason, true);
      this.cb.onFeedback?.(`EXCELLENT TAG! +10% 속도 (${res.reason})`, 'excellent');
    } else {
      this.cb.onTagFlash?.(`${this.doubles.activeInfo.name} 교대 투입`, false);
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
    } else if (this.mode === 'intro') {
      this.updateIntro(dt);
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

  // 시네마틱 오프닝 즉시 스킵 (0.25s 페이드 후 출발선 안착)
  skipIntro() {
    if (this.mode !== 'intro' || !this.intro || this.intro.skipping) return;
    this.intro.skipping = true;
    this.intro.skipT = 0;
    this.cb.onIntroSkipFade?.();
  }

  finishIntro() {
    if (!this.intro) return;
    const { raceCamPos, raceCamLook } = this.intro;
    this.camPos.copy(raceCamPos);
    this.camLook.copy(raceCamLook);
    this.camTargetPos.copy(raceCamPos);
    this.camTargetLook.copy(raceCamLook);
    this.camera.position.copy(raceCamPos);
    this.camera.lookAt(raceCamLook);
    this.intro = null;
    this.mode = 'play';
    this.cb.onIntroUpdate?.({ phase: 'done', t: 5.0, radarAlpha: 0, countdown: '', active: false });
    sfx.startWhistle();
    this.cb.onFeedback?.('GO! 백록담 레이스 출발!', 'perfect');
    this.emitHud();
  }

  updateIntro(dt) {
    const I = this.intro;
    if (!I) return;

    // 스킵 중: 0.25초 짧은 페이드 중앙(0.12s)에서 즉시 출발선으로 안착
    if (I.skipping) {
      I.skipT += dt;
      if (I.skipT >= 0.12) {
        this.finishIntro();
        return;
      }
    }

    I.t = Math.min(I.duration, I.t + dt);
    const t = I.t;

    // 출발선에 나란히 선 두 러너(선택 듀오) 배치
    const ang = I.startAng;
    const activeIdx = this.doubles.activeIdx;
    const benchIdx = 1 - activeIdx;
    const rx = Math.cos(ang) * TRACK_RADIUS;
    const rz = Math.sin(ang) * TRACK_RADIUS;
    const yaw = Math.atan2(-Math.sin(ang), Math.cos(ang));

    const bAng = ang - 0.024;
    const bR = TRACK_RADIUS + LANE_OFFSET * 0.92;
    const bx = Math.cos(bAng) * bR;
    const bz = Math.sin(bAng) * bR;
    const bYaw = Math.atan2(-Math.sin(bAng), Math.cos(bAng));

    this.runners[activeIdx]?.update({ dt, x: rx, y: 0.02, z: rz, yaw, speed: 0, state: 'idle' });
    this.runners[benchIdx]?.update({ dt, x: bx, y: 0.02, z: bz, yaw: bYaw, speed: 0, state: 'idle' });
    this.runnerPosePos[activeIdx].set(rx, 0.02, rz);
    this.runnerPoseYaw[activeIdx] = yaw;
    this.runnerPosePos[benchIdx].set(bx, 0.02, bz);
    this.runnerPoseYaw[benchIdx] = bYaw;

    // 3단계 카메라 궤적:
    // 1단계(0.0~1.6s): 레이더샷 (실사 위성 부감 + 3D 항공 뷰 대기)
    // 2단계(1.6~3.6s): 레이더 페이드아웃 + 3D 백록담 45° 항공 드론 선회·하강
    // 3단계(3.6~5.0s): 곡선 줌 인 → 출발선 두 러너 등 뒤 기본 레이스 카메라 안착
    const aerialStartPos = new T.Vector3(84, 58, 66);
    const aerialStartLook = new T.Vector3(12, 0, 0);
    const aerialEndPos = new T.Vector3(
      Math.cos(ang - 0.65) * (TRACK_RADIUS + 26),
      19.5,
      Math.sin(ang - 0.65) * (TRACK_RADIUS + 26)
    );
    const aerialEndLook = new T.Vector3(rx + 6, 1.8, rz);

    let phase = 'radar';
    let radarAlpha = 1;
    let countdown = '';

    if (t < 1.6) {
      phase = 'radar';
      radarAlpha = 1;
      this.camPos.copy(aerialStartPos);
      this.camLook.copy(aerialStartLook);
    } else if (t < 3.6) {
      phase = 'aerial';
      const u = clamp((t - 1.6) / 2.0, 0, 1);
      const e = u * u * (3 - 2 * u);
      radarAlpha = clamp(1 - (t - 1.6) / 0.85, 0, 1);

      // 트랙 위를 크게 선회하며 하강하는 드론 다이브 곡선
      const orbitAng = lerp(0.66, ang - 0.65, e);
      const orbitR = lerp(106, TRACK_RADIUS + 26, e);
      const orbitY = lerp(58, 19.5, Math.pow(e, 0.88));
      this.camPos.set(Math.cos(orbitAng) * orbitR, orbitY, Math.sin(orbitAng) * orbitR);
      this.camLook.lerpVectors(aerialStartLook, aerialEndLook, e);
    } else {
      phase = 'zoom';
      radarAlpha = 0;
      const u = clamp((t - 3.6) / 1.4, 0, 1);
      const e = u * u * (3 - 2 * u);

      // 2차 베지어 곡선으로 출발선 두 러너 등 뒤로 매끄럽게 줌 인 안착
      const ctrlPos = new T.Vector3(
        lerp(aerialEndPos.x, I.raceCamPos.x, 0.52) + Math.cos(ang) * 7.5,
        lerp(aerialEndPos.y, I.raceCamPos.y, 0.35),
        lerp(aerialEndPos.z, I.raceCamPos.z, 0.52) + Math.sin(ang) * 7.5
      );
      const inv = 1 - e;
      this.camPos.set(
        inv * inv * aerialEndPos.x + 2 * inv * e * ctrlPos.x + e * e * I.raceCamPos.x,
        inv * inv * aerialEndPos.y + 2 * inv * e * ctrlPos.y + e * e * I.raceCamPos.y,
        inv * inv * aerialEndPos.z + 2 * inv * e * ctrlPos.z + e * e * I.raceCamPos.z
      );
      this.camLook.lerpVectors(aerialEndLook, I.raceCamLook, e);

      // 안착 직전 카운트다운 (3 · 2 · 1)
      if (t >= 3.85 && t < 4.25) {
        countdown = '3';
        if (I.lastCount < 1) { I.lastCount = 1; sfx.step(); }
      } else if (t >= 4.25 && t < 4.62) {
        countdown = '2';
        if (I.lastCount < 2) { I.lastCount = 2; sfx.step(); }
      } else if (t >= 4.62) {
        countdown = '1';
        if (I.lastCount < 3) { I.lastCount = 3; sfx.step(); }
      }
    }

    this.camTargetPos.copy(this.camPos);
    this.camTargetLook.copy(this.camLook);
    this.cb.onIntroUpdate?.({ phase, t, radarAlpha, countdown, active: true });

    if (t >= I.duration) {
      this.finishIntro();
    }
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

    // 원형 트랙 중앙 레인(활성 주자) + 옆 레인 반 발짝 뒤(대기 파트너 동행)
    const activeIdx = this.doubles.activeIdx;
    const benchIdx = 1 - activeIdx;
    const sideOffset = LANE_OFFSET * 0.92; // 바깥쪽 옆 레인 (~2.07m)
    const behindAngle = -0.032;            // 반 발짝 뒤 (~1.4m)

    // 기본 슬롯 오프셋: active(0, 0), bench(+sideOffset, behindAngle)
    let actDr = 0;
    let actDa = 0;
    let benDr = sideOffset;
    let benDa = behindAngle;
    let actTouch = 0;
    let benTouch = 0;
    let camCross = 0;

    if (this.tagSwap) {
      this.tagSwap.t += dt;
      const u = clamp(this.tagSwap.t / this.tagSwap.duration, 0, 1);
      const e = u * u * (3 - 2 * u); // smoothstep

      // 두 선수가 3초 동안 앞으로 계속 달리며 레인과 앞뒤 위치를 부드럽게 크로스 교차
      const crossArc = Math.sin(Math.PI * u);
      actDr = lerp(sideOffset, 0, e) - crossArc * 0.25;
      actDa = lerp(behindAngle, 0, e) + crossArc * 0.008;
      benDr = lerp(0, sideOffset, e) + crossArc * 0.32;
      benDa = lerp(0, behindAngle, e) - crossArc * 0.01;

      // 0.10 ~ 0.48 구간(약 0.3~1.4초)에서 하이파이브 터치 팔 동작 & 중앙 스파크
      if (u >= 0.10 && u <= 0.48) {
        const touch = Math.sin(((u - 0.10) / 0.38) * Math.PI);
        actTouch = touch;
        benTouch = touch;
      }
      if (!this.tagSwap.vfxMidDone && u >= 0.26) {
        this.tagSwap.vfxMidDone = true;
        const mAng = this.runAngle + (actDa + benDa) * 0.5;
        const mR = TRACK_RADIUS + (actDr + benDr) * 0.5;
        this.arena.triggerTagVfx(Math.cos(mAng) * mR, 0.15, Math.sin(mAng) * mR, this.tagSwap.excellent);
      }
      // 카메라 포커스도 교대 초반~중반 두 선수 중간으로 부드럽게 크로스
      camCross = Math.sin(Math.PI * u);

      if (u >= 1) this.tagSwap = null;
    }

    const aAng = this.runAngle + actDa;
    const aR = TRACK_RADIUS + actDr;
    const rx = Math.cos(aAng) * aR;
    const rz = Math.sin(aAng) * aR;
    const tx = -Math.sin(aAng);
    const tz = Math.cos(aAng);
    const yaw = Math.atan2(tx, tz);

    const bAng = this.runAngle + benDa;
    const bR = TRACK_RADIUS + benDr;
    const bx = Math.cos(bAng) * bR;
    const bz = Math.sin(bAng) * bR;
    const bYaw = Math.atan2(-Math.sin(bAng), Math.cos(bAng));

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
      tagTouch: actTouch,
      tagSide: 1, // 바깥쪽에서 안쪽으로 들어오며 오른팔(안쪽) 하이파이브
    });

    // 대기 파트너: 옆 레인(반 발짝 옆·뒤)에서 함께 조깅/동행하며 호흡 회복
    this.runners[benchIdx]?.update({
      dt,
      x: bx,
      y: 0.02,
      z: bz,
      yaw: bYaw,
      speed: clamp(this.runSpeed * 0.58, 2.2, 7.6),
      state: 'run',
      turn: 0,
      tired: false,
      tagTouch: benTouch,
      tagSide: -1, // 안쪽에서 바깥으로 빠지며 왼팔(안쪽) 하이파이브
    });

    this.runnerPosePos[activeIdx].set(rx, 0.02, rz);
    this.runnerPoseYaw[activeIdx] = yaw;
    this.runnerPosePos[benchIdx].set(bx, 0.02, bz);
    this.runnerPoseYaw[benchIdx] = bYaw;

    // 트랙 뒤쪽 추적 카메라 (교대 중 두 선수 크로스 포커스 연동)
    const camBack = 7.4 + camCross * 0.9;
    const camOut = 1.85 + camCross * 1.1;
    const focusX = lerp(rx, (rx + bx) * 0.5, camCross * 0.65);
    const focusZ = lerp(rz, (rz + bz) * 0.5, camCross * 0.65);
    this.camTargetPos.set(
      focusX - tx * camBack + Math.cos(this.runAngle) * camOut,
      3.55 + camCross * 0.35,
      focusZ - tz * camBack + Math.sin(this.runAngle) * camOut
    );
    this.camTargetLook.set(focusX + tx * 6.2, 1.15, focusZ + tz * 6.2);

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

    // 활성 주자 & 대기 파트너 목표 위치 (대기 파트너는 바로 옆 응원 구역에서 지켜봄)
    const moveSpeed =
      seg.key === 'S2'
        ? ctrl.poseParam * 2.4
        : seg.key === 'S6'
        ? 3.2
        : 0;

    const benchTargetX = clamp(rx - 0.65, zone.x - 1.4, zone.x + 12.2);
    const benchTargetY = DECK_Y + 0.04;
    const benchTargetZ = zone.z - 2.35;
    const benchTargetYaw = Math.atan2(rx - benchTargetX, rz - benchTargetZ);

    let actX = rx, actY = ry, actZ = rz, actYaw = zone.yaw;
    let actSpd = moveSpeed;
    let actState = moveSpeed > 0.2 ? 'run' : 'idle';
    let actPose = ctrl.pose;
    let actTouch = 0;

    let benX = benchTargetX, benY = benchTargetY, benZ = benchTargetZ, benYaw = benchTargetYaw;
    let benSpd = 0;
    let benState = this.doubles.benchBreath < 62 ? 'rest' : 'idle';
    let benPose = this.doubles.benchBreath >= 78 ? 'cheer' : null;
    let benTouch = 0;

    let camCross = 0;

    if (this.tagSwap) {
      this.tagSwap.t += dt;
      const u = clamp(this.tagSwap.t / this.tagSwap.duration, 0, 1);
      const e = u * u * (3 - 2 * u);
      const arc = Math.sin(Math.PI * u) * 0.72;

      const aFrom = this.tagSwap.fromPos[activeIdx];
      const bFrom = this.tagSwap.fromPos[benchIdx];

      actX = lerp(aFrom.x, rx, e) + arc;
      actY = lerp(aFrom.y, ry, e);
      actZ = lerp(aFrom.z, rz, e);

      benX = lerp(bFrom.x, benchTargetX, e) - arc;
      benY = lerp(bFrom.y, benchTargetY, e);
      benZ = lerp(bFrom.z, benchTargetZ, e);

      // 이동 초반~중반(u < 0.78)에는 두 선수가 조깅하며 자연스럽게 자리 교대
      if (u < 0.78) {
        const dxA = rx - actX, dzA = rz - actZ;
        if (Math.hypot(dxA, dzA) > 0.12) actYaw = Math.atan2(dxA, dzA);
        actSpd = 3.2;
        actState = 'run';
        actPose = null;

        const dxB = benchTargetX - benX, dzB = benchTargetZ - benZ;
        if (Math.hypot(dxB, dzB) > 0.12) benYaw = Math.atan2(dxB, dzB);
        benSpd = 2.9;
        benState = 'run';
        benPose = null;
      }

      if (u >= 0.15 && u <= 0.52) {
        const touch = Math.sin(((u - 0.15) / 0.37) * Math.PI);
        actTouch = touch;
        benTouch = touch;
      }
      if (!this.tagSwap.vfxMidDone && u >= 0.30) {
        this.tagSwap.vfxMidDone = true;
        this.arena.triggerTagVfx((actX + benX) * 0.5, DECK_Y + 0.12, (actZ + benZ) * 0.5, this.tagSwap.excellent);
      }

      camCross = Math.sin(Math.PI * u);
      if (u >= 1) this.tagSwap = null;
    }

    this.runners[activeIdx]?.update({
      dt,
      x: actX,
      y: actY,
      z: actZ,
      yaw: actYaw,
      speed: actSpd,
      state: actState,
      tired: this.doubles.activeBreath < 30,
      pose: actPose,
      poseParam: ctrl.poseParam,
      poseParam2: ctrl.poseParam2,
      tagTouch: actTouch,
      tagSide: 1,
    });

    this.runners[benchIdx]?.update({
      dt,
      x: benX,
      y: benY,
      z: benZ,
      yaw: benYaw,
      speed: benSpd,
      state: benState,
      pose: benPose,
      tagTouch: benTouch,
      tagSide: -1,
    });

    this.runnerPosePos[activeIdx].set(actX, actY, actZ);
    this.runnerPoseYaw[activeIdx] = actYaw;
    this.runnerPosePos[benchIdx].set(benX, benY, benZ);
    this.runnerPoseYaw[benchIdx] = benYaw;

    // 종목별 3D 기구 애니메이션 동기화
    this.syncStationProps(seg.key, prog, ctrl, moveX, dt);

    // 카메라 데크 구역 줌인 (교대 중 두 선수 중간 지점으로 부드럽게 크로스 포커스)
    const cam = this.arena.getStationCamera(seg.stationIdx, prog);
    if (camCross > 0.01) {
      const midX = (actX + benX) * 0.5;
      const midZ = (actZ + benZ) * 0.5;
      cam.look.x = lerp(cam.look.x, midX, camCross * 0.45);
      cam.look.z = lerp(cam.look.z, midZ, camCross * 0.45);
      cam.pos.y += camCross * 0.45;
    }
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
