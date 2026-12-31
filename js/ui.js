// 제주록스(JEJUROX) 3단계 화면 UI: 타이틀 → 2명 픽(조합 케미) → 인게임 & 피니시 기록 카드
import { ASSET_V } from './core.js';
import { CAST, BARS } from './cast.js';
import { RUNNER_IDS, AFFINITY, getChemistry } from './doubles.js';
import { COURSE_SEGMENTS } from './stations.js';
import { sfx } from './audio.js';

const castImg = (id) => `./assets/cast/${id}.webp?v=${ASSET_V}`;

export function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const d = Math.floor((sec * 10) % 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
}

export class JejuroxUI {
  constructor(root, game) {
    this.root = root;
    this.game = game;
    this.selected = ['baram', 'hyunmu'];
    this.feedbackTimer = 0;
    this.currentStationKind = null;
    this.hudRefs = null;
    this.portraitAllowed = false;
    this.mountRotateGuide();
    this.renderTitle();
  }

  // 지원 브라우저(Android Chrome/PWA 등)에서 자동 가로 모드 잠금 시도 (iOS Safari는 에러 없이 무시)
  tryLandscapeLock() {
    try {
      const isTouch = /iPhone|iPad|Android|Mobile/i.test(navigator.userAgent) || window.innerWidth <= 920;
      if (!isTouch) return;
      const el = document.documentElement;
      if (!document.fullscreenElement && el.requestFullscreen) {
        Promise.resolve(el.requestFullscreen()).catch(() => {});
      }
      if (screen.orientation && screen.orientation.lock) {
        Promise.resolve(screen.orientation.lock('landscape')).catch(() => {});
      }
    } catch {}
  }

  // iOS Safari 등 강제 회전이 막힌 모바일 세로 진입 시 가로 회전 유도 오버레이
  mountRotateGuide() {
    if (document.getElementById('rotate-guide')) return;
    const guide = document.createElement('div');
    guide.id = 'rotate-guide';
    guide.className = 'rotate-guide';
    guide.innerHTML = `
      <div class="rg-card">
        <div class="rg-phone" aria-hidden="true">
          <div class="rg-phone-body">
            <div class="rg-notch"></div>
          </div>
          <span class="rg-arrow">↻</span>
        </div>
        <div class="rg-kicker">LANDSCAPE RECOMMENDED</div>
        <h2 class="rg-title">화면을 가로로 돌려주세요</h2>
        <p class="rg-desc">
          아이폰을 가로로 돌리면 한라산 백록담 3D와<br/>
          8종목 조작 화면이 겹침 없이 시원하게 펼쳐집니다.
        </p>
        <button class="rg-dismiss" id="btn-allow-portrait" type="button">세로 모드로 계속하기</button>
      </div>
    `;
    document.body.appendChild(guide);
    guide.querySelector('#btn-allow-portrait').addEventListener('click', () => {
      this.portraitAllowed = true;
      guide.classList.add('dismissed');
      sfx.unlock();
      sfx.click();
    });
  }

  // ---- 화면 1: 타이틀 (제주록스) ----
  renderTitle() {
    this.game.setMode('title');
    this.root.innerHTML = `
      <section class="screen screen-title" id="screen-title">
        <div class="title-card">
          <div class="brand-kicker">HALLASAN BAENGNOKDAM · DOUBLES RACE</div>
          <h1 class="brand-title">제주록스</h1>
          <div class="brand-sub">JEJUROX</div>
          <p class="brand-desc">
            한라산 백록담 물가 특설 트랙과 8종목 데크를<br/>
            <strong>2인 더블(DOUBLES) 교대</strong>로 완주하는 제주 하이브리드 레이스
          </p>
          <div class="title-meta">
            <span>8 RUN + 8 STATIONS</span>
            <span>DOUBLES TAG SYSTEM</span>
            <span>30 WALL BALL FINISH</span>
          </div>
          <button class="btn-primary btn-lg" id="btn-go-pick">더블 출전하기</button>
        </div>
      </section>
    `;
    this.root.querySelector('#btn-go-pick').addEventListener('click', () => {
      sfx.unlock();
      sfx.click();
      this.tryLandscapeLock();
      this.renderPick();
    });
  }

  // ---- 화면 2: 2명 픽 (조합 케미 표시) ----
  renderPick() {
    this.game.setMode('pick');
    this.root.innerHTML = `
      <section class="screen screen-pick" id="screen-pick">
        <header class="pick-header">
          <button class="btn-ghost" id="btn-back-title">← 타이틀</button>
          <div>
            <h2>더블(DOUBLES) 팀 선택</h2>
            <p class="pick-sub">4명의 제주 러너 중 <strong>2명</strong>을 선택하세요. 상성과 조합 케미가 경기 중 발동합니다.</p>
          </div>
          <div class="pick-counter" id="pick-counter">2 / 2 선택</div>
        </header>

        <div class="pick-grid" id="pick-grid"></div>

        <div class="chem-bar" id="chem-bar"></div>
      </section>
    `;
    this.root.querySelector('#btn-back-title').addEventListener('click', () => {
      sfx.click();
      this.renderTitle();
    });
    this.updatePickView();
  }

  toggleRunner(id) {
    sfx.unlock();
    sfx.click();
    const idx = this.selected.indexOf(id);
    if (idx >= 0) {
      this.selected.splice(idx, 1);
    } else if (this.selected.length < 2) {
      this.selected.push(id);
    } else {
      // 이미 2명이 선택돼 있으면 가장 먼저 고른 1명을 빼고 새로 선택
      this.selected.shift();
      this.selected.push(id);
    }
    this.updatePickView();
  }

  updatePickView() {
    const grid = this.root.querySelector('#pick-grid');
    const chemBar = this.root.querySelector('#chem-bar');
    const counter = this.root.querySelector('#pick-counter');
    if (!grid || !chemBar) return;

    counter.textContent = `${this.selected.length} / 2 선택`;

    grid.innerHTML = RUNNER_IDS.map((id) => {
      const c = CAST[id];
      const af = AFFINITY[id];
      const isSelected = this.selected.includes(id);
      return `
        <button class="runner-card ${isSelected ? 'selected' : ''}" data-id="${id}" style="--accent:${c.tint}">
          <div class="rc-top">
            <img class="rc-portrait" src="${castImg(id)}" alt="${c.name}" />
            <div class="rc-head">
              <div class="rc-name-row">
                <span class="rc-name">${c.name}</span>
                <span class="rc-type">${c.type}</span>
              </div>
              <p class="rc-intro">${c.intro}</p>
              <div class="rc-affinity">
                ${af.labels.map((l) => `<span class="aff-chip">${l}</span>`).join('')}
              </div>
            </div>
            ${isSelected ? `<span class="role-badge">✓ 선택됨</span>` : ''}
          </div>
          <div class="rc-bars">
            ${BARS.map(
              (label, bi) => `
              <div class="stat-row">
                <span>${label}</span>
                <div class="stat-track"><i style="width:${Math.round(c.bars[bi] * 100)}%"></i></div>
              </div>`
            ).join('')}
          </div>
        </button>
      `;
    }).join('');

    grid.querySelectorAll('.runner-card').forEach((btn) => {
      btn.addEventListener('click', () => this.toggleRunner(btn.dataset.id));
    });

    const ready = this.selected.length === 2;
    if (ready) {
      const [a, b] = this.selected;
      const chem = getChemistry(a, b);
      chemBar.innerHTML = `
        <div class="chem-duo">
          <div class="chem-avatars">
            <img src="${castImg(a)}" alt="${CAST[a].name}" />
            <span class="chem-x">×</span>
            <img src="${castImg(b)}" alt="${CAST[b].name}" />
          </div>
          <div class="chem-info">
            <div class="chem-title-row">
              <span class="chem-tag">${chem.badge}</span>
              <strong>${chem.name}</strong>
              <span class="chem-names">${CAST[a].name} · ${CAST[b].name}</span>
            </div>
            <p class="chem-desc">${chem.desc}</p>
            <div class="chem-bonus">케미 효과: ${chem.bonusText}</div>
          </div>
        </div>
        <button class="btn-primary btn-start" id="btn-start-race">레이스 시작!</button>
      `;
      chemBar.querySelector('#btn-start-race').addEventListener('click', () => {
        sfx.unlock();
        sfx.perfect();
        this.tryLandscapeLock();
        this.launchRace(a, b);
      });
    } else {
      chemBar.innerHTML = `
        <div class="chem-empty">파트너 1명을 더 선택하면 조합 케미가 표시됩니다.</div>
        <button class="btn-primary btn-start" disabled>2명 선택 필요</button>
      `;
    }
  }

  async launchRace(idA, idB) {
    this.renderHudShell(idA, idB);
    await this.game.startRace(idA, idB);
  }

  setLoading(show) {
    const el = this.root.querySelector('#loading-overlay');
    if (el) el.style.display = show ? 'flex' : 'none';
  }

  // ---- 화면 3-A: 인게임 HUD ----
  renderHudShell(idA, idB) {
    this.currentStationKind = null;
    this.root.innerHTML = `
      <div class="hud is-intro" id="screen-hud">
        <div class="intro-overlay" id="intro-overlay">
          <div class="intro-radar-bg" id="intro-radar-bg" style="background-image:url('./assets/title/baengnokdam_radar.webp?v=${ASSET_V}')"></div>
          <div class="intro-radar-hud" id="intro-radar-hud">
            <div class="radar-ring-wrap">
              <div class="radar-ring outer"></div>
              <div class="radar-ring inner"></div>
              <div class="radar-sweep"></div>
              <div class="radar-cross-h"></div>
              <div class="radar-cross-v"></div>
              <div class="radar-dot"></div>
            </div>
            <div class="radar-telemetry">
              <div class="radar-line main">1,950m · HALLASAN BAENGNOKDAM</div>
              <div class="radar-line sub">33°21'42"N 126°31'45"E · RADAR LOCK</div>
            </div>
          </div>
          <div class="intro-aerial-caption" id="intro-aerial-caption">
            <span class="iac-kicker">JEJUROX · DOUBLES ARENA</span>
            <strong>한라산 백록담 특설 트랙 · 8 RUN + 8 STATIONS</strong>
          </div>
          <div class="intro-countdown" id="intro-countdown"></div>
          <div class="intro-skip-hint">화면을 탭하거나 Space / Enter로 스킵</div>
        </div>
        <div class="intro-skip-fade" id="intro-skip-fade"></div>

        <div class="tag-flash" id="tag-flash" aria-hidden="true">
          <div class="tag-flash-banner">
            <span class="tf-kicker">DOUBLES SYNERGY</span>
            <strong class="tf-title">EXCELLENT TAG!</strong>
            <span class="tf-reason" id="tf-reason">+10% SPEED · 2.0s</span>
          </div>
        </div>

        <div class="loading-overlay" id="loading-overlay">
          <div class="loading-box">
            <div class="loading-spinner"></div>
            <div>한라산 백록담 트랙 & 러너 준비 중...</div>
          </div>
        </div>

        <header class="hud-top">
          <div class="hud-stage">
            <span class="stage-code" id="hud-code">R1</span>
            <div>
              <div class="stage-title-row">
                <span class="stage-title" id="hud-title">백록담 러닝 1</span>
                <span class="tod-badge tod-morning" id="hud-tod">아침 운해</span>
              </div>
              <div class="stage-sub" id="hud-sub">페이스 조절(편안 ↔ 스퍼트) · 체력 안배</div>
            </div>
          </div>
          <div class="hud-timer-box">
            <div class="hud-timer" id="hud-timer">00:00.0</div>
            <div class="hud-progress-text" id="hud-goal">0 / 100m</div>
          </div>
          <div class="hud-tools">
            <button class="btn-icon ${sfx.muted ? 'is-muted' : ''}" id="btn-mute" title="음소거 토글" aria-label="음소거 토글">${sfx.muted ? '🔇' : '🔊'}</button>
            <button class="btn-icon" id="btn-exit" title="팀 선택으로" aria-label="팀 선택으로">✕</button>
          </div>
        </header>

        <div class="course-rail" id="course-rail">
          ${COURSE_SEGMENTS.map((s, i) => `<div class="rail-seg ${s.type === 'STATION' ? 'is-st' : ''}" data-i="${i}" title="${s.code} ${s.title}">${s.code}</div>`).join('')}
        </div>

        <div class="stage-progress-bar">
          <div class="stage-progress-fill" id="stage-progress-fill"></div>
        </div>

        <div class="feedback-toast" id="feedback-toast"></div>

        <div class="station-widget-wrap" id="station-widget-wrap"></div>

        <footer class="hud-bottom">
          <div class="doubles-panel">
            <div class="partner-box is-active" id="box-active">
              <img id="img-active" src="${castImg(idA)}" alt="active" />
              <div class="pb-info">
                <div class="pb-head">
                  <strong id="name-active">${CAST[idA].name}</strong>
                  <span class="pb-role">주행 중</span>
                  <span class="pb-aff" id="aff-active" style="display:none">상성 UP</span>
                </div>
                <div class="breath-bar"><i id="bar-active" style="width:100%"></i></div>
                <div class="breath-num" id="num-active">호흡 100%</div>
              </div>
            </div>

            <div class="partner-box is-bench" id="box-bench">
              <img id="img-bench" src="${castImg(idB)}" alt="bench" />
              <div class="pb-info">
                <div class="pb-head">
                  <strong id="name-bench">${CAST[idB].name}</strong>
                  <span class="pb-role">대기 회복</span>
                  <span class="pb-aff" id="aff-bench" style="display:none">상성 추천</span>
                </div>
                <div class="breath-bar bench"><i id="bar-bench" style="width:100%"></i></div>
                <div class="breath-num" id="num-bench">호흡 100%</div>
              </div>
            </div>
          </div>

          <div class="tag-panel">
            <div class="boost-badge" id="boost-badge" style="display:none">EXCELLENT +10% · 2.0s</div>
            <button class="btn-tag" id="btn-tag" aria-label="파트너 교대">
              <span class="tag-top-row">
                <span class="tag-main">교대</span>
                <span class="tag-key">Space / Tab</span>
              </span>
              <span class="tag-sub" id="tag-sub">준비 완료</span>
              <span class="tag-cd-bar" id="tag-cd-bar"></span>
            </button>
          </div>
        </footer>
      </div>
    `;

    this.hudRefs = {
      screen: this.root.querySelector('#screen-hud'),
      introOverlay: this.root.querySelector('#intro-overlay'),
      introRadarBg: this.root.querySelector('#intro-radar-bg'),
      introRadarHud: this.root.querySelector('#intro-radar-hud'),
      introAerialCaption: this.root.querySelector('#intro-aerial-caption'),
      introCountdown: this.root.querySelector('#intro-countdown'),
      introSkipFade: this.root.querySelector('#intro-skip-fade'),
      code: this.root.querySelector('#hud-code'),
      title: this.root.querySelector('#hud-title'),
      tod: this.root.querySelector('#hud-tod'),
      sub: this.root.querySelector('#hud-sub'),
      timer: this.root.querySelector('#hud-timer'),
      goal: this.root.querySelector('#hud-goal'),
      fill: this.root.querySelector('#stage-progress-fill'),
      rail: Array.from(this.root.querySelectorAll('.rail-seg')),
      toast: this.root.querySelector('#feedback-toast'),
      tagFlash: this.root.querySelector('#tag-flash'),
      tfReason: this.root.querySelector('#tf-reason'),
      widget: this.root.querySelector('#station-widget-wrap'),
      boxActive: this.root.querySelector('#box-active'),
      boxBench: this.root.querySelector('#box-bench'),
      imgActive: this.root.querySelector('#img-active'),
      nameActive: this.root.querySelector('#name-active'),
      affActive: this.root.querySelector('#aff-active'),
      barActive: this.root.querySelector('#bar-active'),
      numActive: this.root.querySelector('#num-active'),
      imgBench: this.root.querySelector('#img-bench'),
      nameBench: this.root.querySelector('#name-bench'),
      affBench: this.root.querySelector('#aff-bench'),
      barBench: this.root.querySelector('#bar-bench'),
      numBench: this.root.querySelector('#num-bench'),
      btnTag: this.root.querySelector('#btn-tag'),
      tagSub: this.root.querySelector('#tag-sub'),
      tagCdBar: this.root.querySelector('#tag-cd-bar'),
      boostBadge: this.root.querySelector('#boost-badge'),
    };

    this.hudRefs.introOverlay?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sfx.unlock();
      this.game.skipIntro();
    });

    this.hudRefs.btnTag.addEventListener('click', () => {
      sfx.unlock();
      this.game.triggerTag();
    });

    const muteBtn = this.root.querySelector('#btn-mute');
    muteBtn.addEventListener('click', () => {
      const m = sfx.toggleMute();
      muteBtn.textContent = m ? '🔇' : '🔊';
      muteBtn.classList.toggle('is-muted', m);
      if (!m) {
        sfx.unlock();
        sfx.click();
      }
    });

    this.root.querySelector('#btn-exit').addEventListener('click', () => {
      sfx.click();
      this.renderPick();
    });
  }

  updateIntroOverlay({ phase, t, radarAlpha, countdown, active }) {
    const H = this.hudRefs;
    if (!H?.introOverlay) return;
    H.screen?.classList.toggle('is-intro', !!active);
    H.introOverlay.style.display = active ? 'flex' : 'none';
    if (!active) return;

    const scale = 1.0 + Math.min(t, 2.5) * 0.055;
    if (H.introRadarBg) {
      H.introRadarBg.style.opacity = String(radarAlpha);
      H.introRadarBg.style.transform = `scale(${scale.toFixed(4)})`;
    }
    if (H.introRadarHud) {
      H.introRadarHud.style.opacity = String(radarAlpha);
    }
    if (H.introAerialCaption) {
      H.introAerialCaption.classList.toggle('show', phase === 'aerial' && radarAlpha < 0.55);
    }
    if (H.introCountdown) {
      if (countdown) {
        if (H.introCountdown.textContent !== countdown) {
          H.introCountdown.textContent = countdown;
          H.introCountdown.classList.remove('pop');
          void H.introCountdown.offsetWidth;
          H.introCountdown.classList.add('pop');
        }
        H.introCountdown.style.opacity = '1';
      } else {
        H.introCountdown.style.opacity = '0';
      }
    }
  }

  triggerIntroSkipFade() {
    const el = this.hudRefs?.introSkipFade;
    if (!el) return;
    el.classList.remove('active');
    void el.offsetWidth;
    el.classList.add('active');
    clearTimeout(this.skipFadeTimer);
    this.skipFadeTimer = setTimeout(() => el.classList.remove('active'), 270);
  }

  showTagFlash(reason = '', excellent = true) {
    const el = this.hudRefs?.tagFlash;
    if (!el) return;
    const titleEl = el.querySelector('.tf-title');
    const kickerEl = el.querySelector('.tf-kicker');
    if (kickerEl) kickerEl.textContent = excellent ? 'DOUBLES SYNERGY' : 'DOUBLES SWAP';
    if (titleEl) titleEl.textContent = excellent ? 'EXCELLENT TAG!' : 'TAG!';
    if (this.hudRefs.tfReason) {
      this.hudRefs.tfReason.textContent = excellent
        ? (reason ? `${reason} · +10% SPEED` : '+10% SPEED · 2.0s')
        : (reason || '파트너 교대!');
    }
    el.classList.toggle('is-normal', !excellent);
    el.classList.remove('active');
    void el.offsetWidth; // 리플로우로 애니메이션 재시작
    el.classList.add('active');
    clearTimeout(this.tagFlashTimer);
    this.tagFlashTimer = setTimeout(() => {
      el.classList.remove('active');
    }, excellent ? 640 : 480);
  }

  showFeedback(text, tone = 'info') {
    const el = this.hudRefs?.toast;
    if (!el) return;
    el.textContent = text;
    el.className = `feedback-toast show tone-${tone}`;
    clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => {
      el.classList.remove('show');
    }, 1150);
  }

  onStageChange(seg, idx) {
    if (!this.hudRefs) return;
    this.hudRefs.code.textContent = seg.code;
    this.hudRefs.title.textContent = seg.title;
    this.hudRefs.sub.textContent = seg.type === 'RUN' ? '페이스 조절(편안 ↔ 스퍼트) · 체력 안배' : seg.sub;
    this.hudRefs.rail.forEach((r, i) => {
      r.classList.toggle('done', i < idx);
      r.classList.toggle('active', i === idx);
    });
    this.mountStationWidget(seg);
  }

  // 구간별 전용 인터랙티브 컨트롤 위젯 마운트
  mountStationWidget(seg) {
    const wrap = this.hudRefs?.widget;
    if (!wrap) return;
    this.currentStationKind = seg.type === 'RUN' ? 'RUN' : seg.key;

    if (seg.type === 'RUN') {
      wrap.innerHTML = `
        <div class="widget widget-run">
          <div class="run-telemetry">
            <div class="rt-item">
              <span class="rt-label">현재 속도</span>
              <strong class="rt-val" id="run-speed-val">9.6 m/s</strong>
            </div>
            <span class="run-zone-pill zone-green" id="run-zone-pill">적정 페이스 (그린 존)</span>
            <div class="rt-item rt-right">
              <span class="rt-label">호흡 상태</span>
              <strong class="rt-val breath-ok" id="run-breath-state">여유 100%</strong>
            </div>
          </div>
          <div class="pace-bar-wrap">
            <div class="pace-labels">
              <span class="pl-easy">편안</span>
              <span class="pl-green">그린 존</span>
              <span class="pl-over">오버페이스</span>
            </div>
            <div class="pace-bar">
              <div class="pace-easy"></div>
              <div class="pace-green"></div>
              <div class="pace-over"></div>
              <div class="pace-needle" id="pace-needle" style="left:56%"></div>
            </div>
          </div>
          <div class="run-pace-controls">
            <button class="ctrl-btn pace-btn-easy" id="run-easy">🌿 편안한 페이스 (↓/S)</button>
            <button class="ctrl-btn ctrl-accent pace-btn-spurt" id="run-spurt">⚡ 스퍼트 (↑/W)</button>
          </div>
        </div>
      `;
      const easyBtn = wrap.querySelector('#run-easy');
      const spurtBtn = wrap.querySelector('#run-spurt');
      const easyUp = () => this.game.handleInput('paceEasyEnd');
      const spurtUp = () => this.game.handleInput('paceSpurtEnd');
      easyBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.game.handleInput('paceEasyStart'); });
      easyBtn.addEventListener('pointerup', easyUp);
      easyBtn.addEventListener('pointercancel', easyUp);
      easyBtn.addEventListener('pointerleave', easyUp);
      spurtBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.game.handleInput('paceSpurtStart'); });
      spurtBtn.addEventListener('pointerup', spurtUp);
      spurtBtn.addEventListener('pointercancel', spurtUp);
      spurtBtn.addEventListener('pointerleave', spurtUp);
      return;
    }

    if (seg.key === 'S1') {
      wrap.innerHTML = `
        <div class="widget widget-s1">
          <div class="w-hint">${seg.hint}</div>
          <div class="s1-body">
            <div class="s1-track" id="s1-swipe-pad">
              <div class="s1-sweet">SWEET ZONE</div>
              <div class="s1-marker" id="s1-marker">⬇</div>
              <div class="s1-label">위 → 아래 스와이프!</div>
            </div>
            <button class="ctrl-btn ctrl-accent" id="s1-pull-btn">⬇ 리듬 당기기 (↓/S)</button>
          </div>
        </div>
      `;
      const pad = wrap.querySelector('#s1-swipe-pad');
      let startY = null;
      pad.addEventListener('pointerdown', (e) => { startY = e.clientY; pad.setPointerCapture(e.pointerId); });
      pad.addEventListener('pointermove', (e) => {
        if (startY !== null && e.clientY - startY >= 34) {
          startY = null;
          this.game.handleInput('swipeDown');
        }
      });
      pad.addEventListener('pointerup', () => { startY = null; });
      wrap.querySelector('#s1-pull-btn').addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.game.handleInput('swipeDown');
      });
      return;
    }

    if (seg.key === 'S2') {
      wrap.innerHTML = `
        <div class="widget widget-s2">
          <div class="w-hint">${seg.hint}</div>
          <div class="s2-bar">
            <div class="s2-sweet" id="s2-sweet"></div>
            <div class="s2-overheat">과열</div>
            <div class="s2-needle" id="s2-needle"></div>
          </div>
          <button class="ctrl-btn ctrl-accent ctrl-wide" id="s2-hold">꾹 눌러서 밀기 유지 (↑/W)</button>
        </div>
      `;
      const btn = wrap.querySelector('#s2-hold');
      const down = (e) => { e.preventDefault(); this.game.handleInput('holdStart'); };
      const up = () => this.game.handleInput('holdEnd');
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', up);
      return;
    }

    if (seg.key === 'S3') {
      wrap.innerHTML = `
        <div class="widget widget-s3">
          <div class="w-hint">${seg.hint}</div>
          <div class="s3-status" id="s3-status">좌 / 우 번갈아 당기세요!</div>
          <div class="s3-pads">
            <button class="ctrl-btn s3-pad" id="s3-l">✊ 왼손 당기기 (←/A)</button>
            <button class="ctrl-btn s3-pad" id="s3-r">오른손 당기기 (→/D) ✊</button>
          </div>
        </div>
      `;
      wrap.querySelector('#s3-l').addEventListener('pointerdown', (e) => { e.preventDefault(); this.game.handleInput('left'); });
      wrap.querySelector('#s3-r').addEventListener('pointerdown', (e) => { e.preventDefault(); this.game.handleInput('right'); });
      return;
    }

    if (seg.key === 'S4') {
      wrap.innerHTML = `
        <div class="widget widget-s4">
          <div class="w-hint">${seg.hint}</div>
          <div class="s4-bar">
            <div class="s4-ring" id="s4-ring">착지 링</div>
            <div class="s4-fill" id="s4-fill"></div>
          </div>
          <button class="ctrl-btn ctrl-accent ctrl-wide" id="s4-btn">꾹 눌러 버피 웅크리기 → 놓아서 점프! (↓/S/Enter)</button>
        </div>
      `;
      const btn = wrap.querySelector('#s4-btn');
      btn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.game.handleInput('holdStart'); });
      btn.addEventListener('pointerup', () => this.game.handleInput('holdEnd'));
      btn.addEventListener('pointercancel', () => this.game.handleInput('holdEnd'));
      return;
    }

    if (seg.key === 'S5') {
      wrap.innerHTML = `
        <div class="widget widget-s5">
          <div class="w-hint">${seg.hint}</div>
          <div class="s5-wrap">
            <svg class="s5-dial" viewBox="0 0 120 120" width="116" height="116">
              <circle cx="60" cy="60" r="48" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="12" />
              <path d="M 60 12 A 48 48 0 0 1 60 108" fill="none" stroke="#ff8c24" stroke-width="12" stroke-linecap="round" />
              <path d="M 60 108 A 48 48 0 0 1 60 12" fill="none" stroke="#19d3b8" stroke-width="12" stroke-linecap="round" opacity="0.65" />
              <line id="s5-hand" x1="60" y1="60" x2="60" y2="14" stroke="#ffffff" stroke-width="4" stroke-linecap="round" />
              <circle cx="60" cy="60" r="7" fill="#ffffff" />
            </svg>
            <div class="s5-right">
              <div class="s5-phase" id="s5-phase">당기기! (누르기)</div>
              <button class="ctrl-btn ctrl-accent" id="s5-btn">🚣 당기기 홀드 (↑/W)</button>
            </div>
          </div>
        </div>
      `;
      const btn = wrap.querySelector('#s5-btn');
      btn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.game.handleInput('holdStart'); });
      btn.addEventListener('pointerup', () => this.game.handleInput('holdEnd'));
      btn.addEventListener('pointercancel', () => this.game.handleInput('holdEnd'));
      btn.addEventListener('pointerleave', () => this.game.handleInput('holdEnd'));
      return;
    }

    if (seg.key === 'S6') {
      wrap.innerHTML = `
        <div class="widget widget-s6">
          <div class="w-hint">${seg.hint}</div>
          <div class="s6-wind" id="s6-wind">한라산 돌풍 →</div>
          <div class="s6-bar">
            <div class="s6-safe">안전 균형</div>
            <div class="s6-marker" id="s6-marker">🍊</div>
          </div>
          <div class="s6-btns">
            <button class="ctrl-btn" id="s6-l">◀ 왼쪽 균형 (←/A)</button>
            <button class="ctrl-btn" id="s6-r">오른쪽 균형 (→/D) ▶</button>
          </div>
        </div>
      `;
      const lBtn = wrap.querySelector('#s6-l');
      const rBtn = wrap.querySelector('#s6-r');
      const rel = () => this.game.handleInput('steerRelease');
      lBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.game.handleInput('leftHold'); });
      lBtn.addEventListener('pointerup', rel); lBtn.addEventListener('pointerleave', rel);
      rBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.game.handleInput('rightHold'); });
      rBtn.addEventListener('pointerup', rel); rBtn.addEventListener('pointerleave', rel);
      return;
    }

    if (seg.key === 'S7') {
      wrap.innerHTML = `
        <div class="widget widget-s7">
          <div class="w-hint">${seg.hint}</div>
          <div class="s7-lanes">
            <div class="s7-lane" id="s7-lane-l"><div class="s7-hitline"></div></div>
            <div class="s7-lane" id="s7-lane-r"><div class="s7-hitline"></div></div>
          </div>
          <div class="s7-btns">
            <button class="ctrl-btn" id="s7-l">🦶 왼발 스텝 (←/A)</button>
            <button class="ctrl-btn" id="s7-r">오른발 스텝 (→/D) 🦶</button>
          </div>
        </div>
      `;
      wrap.querySelector('#s7-l').addEventListener('pointerdown', (e) => { e.preventDefault(); this.game.handleInput('left'); });
      wrap.querySelector('#s7-r').addEventListener('pointerdown', (e) => { e.preventDefault(); this.game.handleInput('right'); });
      return;
    }

    if (seg.key === 'S8') {
      wrap.innerHTML = `
        <div class="widget widget-s8">
          <div class="w-hint">${seg.hint}</div>
          <div class="s8-body">
            <div class="s8-ring-box">
              <div class="s8-sweet-ring"></div>
              <div class="s8-aim-ring" id="s8-aim-ring"></div>
              <div class="s8-ball-dot" id="s8-ball-dot">🍊</div>
              <div class="s8-reps" id="s8-reps">0 / 30</div>
            </div>
            <div class="s8-right">
              <div class="s8-phase" id="s8-phase">공이 내려옵니다!</div>
              <button class="ctrl-btn ctrl-accent" id="s8-btn">캐치 누르기 → 타겟 링 슛! (↑/W)</button>
            </div>
          </div>
        </div>
      `;
      const btn = wrap.querySelector('#s8-btn');
      btn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.game.handleInput('catchPress'); });
      btn.addEventListener('pointerup', () => this.game.handleInput('shootRelease'));
      btn.addEventListener('pointercancel', () => this.game.handleInput('shootRelease'));
    }
  }

  updateHud(d) {
    const r = this.hudRefs;
    if (!r) return;

    r.timer.textContent = formatTime(d.raceTime);
    const valStr = Math.round(d.currentVal);
    r.goal.textContent = `${valStr} / ${d.goalVal}${d.seg.unit}`;
    r.fill.style.width = `${Math.round(d.progress * 100)}%`;

    if (r.tod && d.timeOfDay) {
      const todLabel =
        d.timeOfDay === 'morning' ? '아침 운해' : d.timeOfDay === 'midday' ? '정오 햇살' : '골든아워 노을';
      if (r.tod.textContent !== todLabel) {
        r.tod.textContent = todLabel;
        r.tod.className = `tod-badge tod-${d.timeOfDay}`;
      }
    }

    // 더블 주자 / 파트너 상태
    const aInfo = CAST[d.activeId], bInfo = CAST[d.benchId];
    if (r.nameActive.textContent !== aInfo.name) {
      r.nameActive.textContent = aInfo.name;
      r.imgActive.src = `${castImg(d.activeId)}`;
    }
    if (r.nameBench.textContent !== bInfo.name) {
      r.nameBench.textContent = bInfo.name;
      r.imgBench.src = `${castImg(d.benchId)}`;
    }
    r.affActive.style.display = d.activeAffinity ? 'inline-block' : 'none';
    r.affBench.style.display = d.benchAffinity ? 'inline-block' : 'none';

    const aPct = Math.round(d.activeBreath);
    const bPct = Math.round(d.benchBreath);
    r.barActive.style.width = `${aPct}%`;
    r.barActive.classList.toggle('low', aPct <= 30);
    r.numActive.textContent = `호흡 ${aPct}%`;
    r.barBench.style.width = `${bPct}%`;
    r.numBench.textContent = `회복 ${bPct}%`;

    // 교대 버튼 & 상성 추천/호흡 30%↓ 반짝임 예고
    const onCd = d.cooldown > 0;
    const sparkle = !onCd && d.excellentReady;
    r.btnTag.disabled = onCd;
    r.btnTag.classList.toggle('is-excellent', sparkle);
    r.boxBench?.classList.toggle('recommend-tag', sparkle);
    r.boxActive?.classList.toggle('breath-low', aPct <= 30);
    r.tagCdBar.style.width = onCd ? `${Math.round((d.cooldown / d.cooldownMax) * 100)}%` : '0%';
    r.tagSub.textContent = onCd
      ? `쿨타임 ${d.cooldown.toFixed(1)}s`
      : sparkle
      ? `★ 지금 교대! (${d.excellentReason})`
      : '교대 가능';

    if (d.boostTimer > 0) {
      r.boostBadge.style.display = 'block';
      r.boostBadge.textContent = `EXCELLENT TAG +10% · ${d.boostTimer.toFixed(1)}s`;
    } else {
      r.boostBadge.style.display = 'none';
    }

    // 러닝 구간(R1~R8) 페이스 조절 HUD 업데이트
    if (d.seg.type === 'RUN') {
      const spEl = this.root.querySelector('#run-speed-val');
      const zpEl = this.root.querySelector('#run-zone-pill');
      const brEl = this.root.querySelector('#run-breath-state');
      const ndEl = this.root.querySelector('#pace-needle');
      if (spEl) spEl.textContent = `${(d.runSpeed || 0).toFixed(1)} m/s`;
      if (zpEl) {
        const zText =
          d.runZone === 'easy'
            ? '편안한 페이스 (체력 절약)'
            : d.runZone === 'over'
            ? '오버페이스! 호흡 급소모'
            : '적정 페이스 (그린 존)';
        zpEl.textContent = zText;
        zpEl.className = `run-zone-pill zone-${d.runZone || 'green'}`;
      }
      if (brEl) {
        const bCls = aPct <= 30 ? 'breath-danger' : aPct <= 55 ? 'breath-warn' : 'breath-ok';
        const bLbl = aPct <= 30 ? '위험' : aPct <= 55 ? '주의' : '그린';
        brEl.textContent = `${bLbl} ${aPct}%`;
        brEl.className = `rt-val ${bCls}`;
      }
      if (ndEl) {
        ndEl.style.left = `${Math.round((d.runPace ?? 0.56) * 100)}%`;
        ndEl.className = `pace-needle zone-${d.runZone || 'green'}`;
      }
      return;
    }

    // 종목별 HUD 위젯 실시간 업데이트
    const sh = d.stationHud;
    if (!sh) return;

    if (sh.kind === 'S1') {
      const m = this.root.querySelector('#s1-marker');
      if (m) {
        m.style.top = `${Math.round(sh.beatPhase * 84)}%`;
        m.classList.toggle('in-sweet', sh.beatPhase >= sh.sweetMin && sh.beatPhase <= sh.sweetMax);
      }
    } else if (sh.kind === 'S2') {
      const sw = this.root.querySelector('#s2-sweet');
      const nd = this.root.querySelector('#s2-needle');
      if (sw) {
        sw.style.left = `${Math.round(sh.sweetMin * 100)}%`;
        sw.style.width = `${Math.round((sh.sweetMax - sh.sweetMin) * 100)}%`;
      }
      if (nd) {
        nd.style.left = `${Math.round(sh.power * 100)}%`;
        nd.classList.toggle('good', sh.inSweet);
        nd.classList.toggle('warn', sh.stalled);
      }
    } else if (sh.kind === 'S3') {
      const st = this.root.querySelector('#s3-status');
      const l = this.root.querySelector('#s3-l');
      const rt = this.root.querySelector('#s3-r');
      if (st) {
        st.textContent =
          sh.stunT > 0
            ? `⚡ 엇박자 스턴! (${sh.stunT.toFixed(1)}s)`
            : sh.nextSide === 'L'
            ? '다음: 왼손 (←/A)!'
            : sh.nextSide === 'R'
            ? '다음: 오른손 (→/D)!'
            : '좌 / 우 번갈아 탭!';
        st.classList.toggle('stun', sh.stunT > 0);
      }
      if (l) l.classList.toggle('next-hit', sh.stunT <= 0 && (sh.nextSide === 'L' || sh.nextSide === 'ANY'));
      if (rt) rt.classList.toggle('next-hit', sh.stunT <= 0 && (sh.nextSide === 'R' || sh.nextSide === 'ANY'));
    } else if (sh.kind === 'S4') {
      const rg = this.root.querySelector('#s4-ring');
      const fl = this.root.querySelector('#s4-fill');
      if (rg) {
        rg.style.left = `${Math.round((sh.target - sh.ringTol) * 100)}%`;
        rg.style.width = `${Math.round(sh.ringTol * 200)}%`;
      }
      if (fl) fl.style.width = `${Math.round(sh.charge * 100)}%`;
    } else if (sh.kind === 'S5') {
      const hand = this.root.querySelector('#s5-hand');
      const ph = this.root.querySelector('#s5-phase');
      if (hand) {
        const ang = sh.phase * Math.PI * 2 - Math.PI / 2;
        hand.setAttribute('x2', (60 + Math.cos(ang) * 46).toFixed(1));
        hand.setAttribute('y2', (60 + Math.sin(ang) * 46).toFixed(1));
      }
      if (ph) {
        ph.textContent = sh.inPull ? '🔥 당기기 구간! (누르세요)' : '🌊 쉬기 구간! (손을 떼세요)';
        ph.className = `s5-phase ${sh.inPull ? 'pull' : 'rec'}`;
      }
    } else if (sh.kind === 'S6') {
      const wd = this.root.querySelector('#s6-wind');
      const mk = this.root.querySelector('#s6-marker');
      if (wd) wd.textContent = sh.windDir > 0 ? '💨 오른쪽 강풍! ← 왼쪽으로 버티세요' : '💨 왼쪽 강풍! → 오른쪽으로 버티세요';
      if (mk) {
        mk.style.left = `${Math.round((sh.tilt * 0.5 + 0.5) * 100)}%`;
        mk.classList.toggle('danger', !sh.balanced);
      }
    } else if (sh.kind === 'S7') {
      const laneL = this.root.querySelector('#s7-lane-l');
      const laneR = this.root.querySelector('#s7-lane-r');
      if (laneL && laneR) {
        const renderLane = (foot) =>
          `<div class="s7-hitline"></div>` +
          sh.notes
            .filter((n) => n.foot === foot)
            .map((n) => `<div class="s7-note" style="top:${Math.round(n.y * 82)}%">${foot === 'L' ? '왼발' : '오른발'}</div>`)
            .join('');
        laneL.innerHTML = renderLane('L');
        laneR.innerHTML = renderLane('R');
      }
    } else if (sh.kind === 'S8') {
      const aim = this.root.querySelector('#s8-aim-ring');
      const dot = this.root.querySelector('#s8-ball-dot');
      const reps = this.root.querySelector('#s8-reps');
      const ph = this.root.querySelector('#s8-phase');
      if (aim) {
        const px = Math.round(sh.ringSize * 86);
        aim.style.width = `${px}px`;
        aim.style.height = `${px}px`;
        const inSweet = sh.ringSize >= sh.sweetMin && sh.ringSize <= sh.sweetMax;
        aim.classList.toggle('sweet', sh.phase === 'aim' && inSweet);
      }
      if (dot) dot.style.bottom = `${Math.round(sh.ballH * 72 + 8)}%`;
      if (reps) reps.textContent = `${sh.reps} / 30`;
      if (ph) {
        ph.textContent =
          sh.phase === 'drop'
            ? '⬇ 스쿼트 캐치 준비! (누르기)'
            : sh.phase === 'aim'
            ? '🎯 타겟 링 맞을 때 슛! (놓기/탭)'
            : '🍊 한라봉 발사!';
      }
    }
  }

  // ---- 화면 3-B: 피니시 기록 카드 ----
  renderFinish(summary) {
    const [a, b] = summary.teamIds;
    const stationSplits = summary.splits.filter((s) => s.type === 'STATION');

    this.root.innerHTML = `
      <section class="screen screen-finish" id="screen-finish">
        <div class="finish-card">
          <div class="finish-head">
            <div>
              <div class="finish-kicker">JEJUROX DOUBLES FINISHER</div>
              <h2>완주 기록 카드</h2>
            </div>
            <div class="rank-badge" style="--rank-col:${summary.rank.color}">
              <span class="rank-letter">${summary.rank.grade}</span>
              <span class="rank-label">${summary.rank.label}</span>
            </div>
          </div>

          <div class="finish-hero">
            <div class="finish-time">${formatTime(summary.totalSec)}</div>
            <div class="finish-team">
              <img src="${castImg(a)}" alt="${CAST[a].name}" />
              <img src="${castImg(b)}" alt="${CAST[b].name}" />
              <div>
                <strong>${CAST[a].name} × ${CAST[b].name}</strong>
                <span>${summary.chem.name} (${summary.chem.badge})</span>
              </div>
            </div>
          </div>

          <div class="finish-stats">
            <div class="f-stat">
              <span>총 러닝 (R1~R8)</span>
              <strong>${formatTime(summary.totalRun)}</strong>
            </div>
            <div class="f-stat">
              <span>총 8종목 (S1~S8)</span>
              <strong>${formatTime(summary.totalStation)}</strong>
            </div>
            <div class="f-stat">
              <span>교대 / EXCELLENT</span>
              <strong>${summary.tagCount}회 / ${summary.excellentCount}회</strong>
            </div>
          </div>

          <div class="splits-grid">
            ${stationSplits
              .map(
                (s) => `
              <div class="split-item">
                <span>${s.code} ${s.title.slice(0, 7)}</span>
                <strong>${s.sec.toFixed(1)}s</strong>
              </div>`
              )
              .join('')}
          </div>

          <div class="finish-actions">
            <button class="btn-primary" id="btn-retry">다시 도전</button>
            <button class="btn-secondary" id="btn-change-team">조합 바꾸기</button>
          </div>
        </div>
      </section>
    `;

    this.root.querySelector('#btn-retry').addEventListener('click', () => {
      sfx.click();
      this.launchRace(a, b);
    });
    this.root.querySelector('#btn-change-team').addEventListener('click', () => {
      sfx.click();
      this.renderPick();
    });
  }
}
