// 제주록스(JEJUROX) 더블(DOUBLES) 조합 케미, 상성, 교대(TAG) & 호흡 시스템
import { CAST } from './cast.js';
import { clamp } from './core.js';

export const RUNNER_IDS = ['baram', 'hyunmu', 'pado', 'oreum'];

// 각 러너의 주력 상성 구간 (교대 직전/진입 시 EXCELLENT TAG 발동 대상)
export const AFFINITY = {
  baram: {
    tags: ['RUN', 'S1', 'S5'],
    labels: ['러닝', 'S1 강풍에르그', 'S5 카약로잉'],
    runMult: 1.09,
    stationBonus: { S1: 1.14, S5: 1.10 },
    breathDrain: 1.08,
    recoverRate: 21,
  },
  hyunmu: {
    tags: ['S2', 'S3', 'S6'],
    labels: ['S2 썰매밀기', 'S3 밧줄당기기', 'S6 감귤운반'],
    runMult: 0.96,
    stationBonus: { S2: 1.16, S3: 1.15, S6: 1.14 },
    breathDrain: 0.96,
    recoverRate: 22,
  },
  pado: {
    tags: ['S4', 'S7', 'S8'],
    labels: ['S4 버피점프', 'S7 샌드백런지', 'S8 한라봉월볼'],
    runMult: 1.01,
    stationBonus: { S4: 1.16, S7: 1.12, S8: 1.15 },
    breathDrain: 0.98,
    recoverRate: 26,
  },
  oreum: {
    tags: ['RUN', 'S5', 'S7'],
    labels: ['러닝', 'S5 카약로잉', 'S7 샌드백런지'],
    runMult: 1.06,
    stationBonus: { S5: 1.12, S7: 1.14 },
    breathDrain: 0.80,
    recoverRate: 23,
  },
};

// 4명 중 2명 선택 시 6가지 조합 케미
const CHEMISTRY_TABLE = {
  'baram+hyunmu': {
    name: '폭풍 현무암 듀오',
    badge: '스피드 × 파워',
    desc: '바람이 트랙과 에르그를 찢고, 현무가 중량 종목을 밀어붙이는 정석 분업 조합',
    bonusText: '파워 종목(S2·S3·S6) 효율 +8% · 교대 후 가속 +0.3초',
    mods: { powerBonus: 1.08, tagDurationAdd: 0.3, runBonus: 1.02, drainMult: 1.0, recoverMult: 1.0, judgePad: 1.0, stunMult: 1.0 },
  },
  'baram+pado': {
    name: '해풍 도약 콤비',
    badge: '질주 × 민첩',
    desc: '폭발적인 직선 스피드와 가벼운 탄력으로 끊임없이 몰아치는 템포 조합',
    bonusText: '러닝 속도 +8% · 점프/월볼(S4·S8) 효율 +8%',
    mods: { powerBonus: 1.0, agilityBonus: 1.08, tagDurationAdd: 0, runBonus: 1.08, drainMult: 1.0, recoverMult: 1.05, judgePad: 1.05, stunMult: 1.0 },
  },
  'baram+oreum': {
    name: '한라 페이스메이커',
    badge: '스피드 × 지구력',
    desc: '지치지 않는 오름이 호흡을 지키고 바람이 결정적 구간마다 치고 나가는 페이스 조합',
    bonusText: '대기 파트너 회복 +18% · EXCELLENT TAG 지속 +0.5초',
    mods: { powerBonus: 1.0, tagDurationAdd: 0.5, runBonus: 1.05, drainMult: 0.94, recoverMult: 1.18, judgePad: 1.0, stunMult: 1.0 },
  },
  'hyunmu+pado': {
    name: '화산 크로스파워',
    badge: '파워 × 크로스핏',
    desc: '8종목 데크를 통째로 지배하는 전천후 종목 특화 듀오',
    bonusText: '8종목 전체 효율 +6% · 밧줄 스턴 시간 -25%',
    mods: { allStationBonus: 1.06, powerBonus: 1.0, tagDurationAdd: 0, runBonus: 1.0, drainMult: 1.0, recoverMult: 1.05, judgePad: 1.06, stunMult: 0.75 },
  },
  'hyunmu+oreum': {
    name: '현무암 철인 듀오',
    badge: '파워 × 지구력',
    desc: '거센 한라산 강풍에도 흔들리지 않는 단단한 호흡과 안정적 중량 처리',
    bonusText: '전 구간 호흡 소모 -12% · 썰매/운반(S2·S3·S6) +8%',
    mods: { powerBonus: 1.08, tagDurationAdd: 0, runBonus: 1.02, drainMult: 0.88, recoverMult: 1.08, judgePad: 1.0, stunMult: 0.9 },
  },
  'oreum+pado': {
    name: '백록담 리듬 듀오',
    badge: '리듬 × 회복',
    desc: '정교한 박자와 빠른 호흡 회복으로 후반 한라봉 월볼까지 완벽하게 마무리',
    bonusText: '리듬 판정 폭 +15% · 대기 회복 +20%',
    mods: { powerBonus: 1.0, tagDurationAdd: 0.2, runBonus: 1.03, drainMult: 0.95, recoverMult: 1.2, judgePad: 1.15, stunMult: 0.9 },
  },
};

export function getChemistry(idA, idB) {
  const key = [idA, idB].sort().join('+');
  return CHEMISTRY_TABLE[key] || CHEMISTRY_TABLE['baram+hyunmu'];
}

export function hasAffinity(runnerId, stageKey) {
  return AFFINITY[runnerId]?.tags.includes(stageKey) || false;
}

export function getStageMultiplier(runnerId, stageKey, chem) {
  const af = AFFINITY[runnerId];
  let m = 1.0;
  if (stageKey === 'RUN') {
    m *= (af?.runMult || 1) * (chem.mods.runBonus || 1);
  } else {
    m *= (af?.stationBonus?.[stageKey] || 1) * (chem.mods.allStationBonus || 1);
    if (['S2', 'S3', 'S6'].includes(stageKey)) m *= chem.mods.powerBonus || 1;
    if (['S4', 'S8'].includes(stageKey)) m *= chem.mods.agilityBonus || 1;
  }
  return m;
}

// 더블 경기 중 팀 상태 관리자 (호흡, 쿨타임 1.5초, EXCELLENT TAG +10% 2초)
export class DoublesState {
  constructor(idA, idB) {
    this.ids = [idA, idB];
    this.chem = getChemistry(idA, idB);
    this.activeIdx = 0; // 0 또는 1
    this.breath = [100, 100]; // 0 ~ 100
    this.cooldown = 0; // 교대 쿨타임 (1.5초)
    this.cooldownMax = 1.5;
    this.boostTimer = 0; // EXCELLENT TAG 버프 (+10% 속도, 2초)
    this.tagCount = 0;
    this.excellentCount = 0;
  }

  get activeId() {
    return this.ids[this.activeIdx];
  }
  get benchId() {
    return this.ids[1 - this.activeIdx];
  }
  get activeBreath() {
    return this.breath[this.activeIdx];
  }
  get benchBreath() {
    return this.breath[1 - this.activeIdx];
  }
  get activeInfo() {
    return CAST[this.activeId];
  }
  get benchInfo() {
    return CAST[this.benchId];
  }

  // 지금 교대하면 EXCELLENT TAG가 터지는지 판정
  // 조건: 현재 주자 호흡 30% 이하 OR 상성 직전/상성 진입 교대
  checkExcellentWindow(currentStageKey, nextStageKey, stageProgress) {
    if (this.activeBreath <= 30.01) return { ok: true, reason: '호흡 30% 이하 교대!' };
    const incoming = this.benchId;
    const outgoing = this.activeId;
    // 현재 구간에 파트너가 상성이고 아직 초반(또는 현재 주자가 비상성)인 경우
    if (hasAffinity(incoming, currentStageKey) && !hasAffinity(outgoing, currentStageKey)) {
      return { ok: true, reason: `${CAST[incoming].name} 상성 교대!` };
    }
    // 러닝 후반부(70% 이상)에서 곧 진입할 종목에 파트너가 상성인 경우 ("상성 직전 교대")
    if (
      currentStageKey === 'RUN' &&
      stageProgress >= 0.65 &&
      nextStageKey &&
      hasAffinity(incoming, nextStageKey) &&
      !hasAffinity(outgoing, nextStageKey)
    ) {
      return { ok: true, reason: `${nextStageKey} 상성 직전 교대!` };
    }
    return { ok: false, reason: '' };
  }

  canTag() {
    return this.cooldown <= 0;
  }

  tryTag(currentStageKey, nextStageKey, stageProgress) {
    if (!this.canTag()) return null;
    const exc = this.checkExcellentWindow(currentStageKey, nextStageKey, stageProgress);
    this.activeIdx = 1 - this.activeIdx;
    this.cooldown = this.cooldownMax;
    this.tagCount++;
    if (exc.ok) {
      this.excellentCount++;
      this.boostTimer = 2.0 + (this.chem.mods.tagDurationAdd || 0);
    }
    return {
      newActiveId: this.activeId,
      excellent: exc.ok,
      reason: exc.reason,
      boostSec: this.boostTimer,
    };
  }

  // 매 프레임 호흡 갱신: 뛰는 선수만 호흡 감소, 대기 파트너는 빠르게 회복
  update(dt, intensity = 1.0) {
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.boostTimer > 0) this.boostTimer = Math.max(0, this.boostTimer - dt);

    const a = this.activeIdx;
    const b = 1 - a;
    const drainBase = 4.9 * intensity * (AFFINITY[this.ids[a]].breathDrain || 1) * (this.chem.mods.drainMult || 1);
    this.breath[a] = clamp(this.breath[a] - drainBase * dt, 0, 100);

    const recBase = (AFFINITY[this.ids[b]].recoverRate || 22) * (this.chem.mods.recoverMult || 1);
    this.breath[b] = clamp(this.breath[b] + recBase * dt, 0, 100);
  }

  addActiveBreath(amount) {
    this.breath[this.activeIdx] = clamp(this.breath[this.activeIdx] + amount, 0, 100);
  }

  // 현재 주자 유효 속도 배율 (호흡 고갈 패널티 + 상성 + EXCELLENT TAG +10%)
  getEffectiveMultiplier(stageKey) {
    let m = getStageMultiplier(this.activeId, stageKey, this.chem);
    // 호흡 15% 이하부터 점진적 피로 감속 (0%면 0.64배)
    if (this.activeBreath < 18) {
      m *= 0.64 + 0.36 * (this.activeBreath / 18);
    }
    if (this.boostTimer > 0) {
      m *= 1.10; // EXCELLENT TAG +10% 속도
    }
    return m;
  }
}
