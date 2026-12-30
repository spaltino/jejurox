// 제주록스(JEJUROX) 엔트리 포인트 및 전역 키보드 입력 연결
import { JejuroxGame } from './game.js';
import { JejuroxUI } from './ui.js';
import { sfx } from './audio.js';

const canvas = document.getElementById('c');
const uiRoot = document.getElementById('ui');

let ui = null;

const game = new JejuroxGame(canvas, {
  onLoading: (show) => ui?.setLoading(show),
  onStageChange: (seg, idx) => ui?.onStageChange(seg, idx),
  onHud: (data) => ui?.updateHud(data),
  onFeedback: (text, tone) => ui?.showFeedback(text, tone),
  onTagFlash: (reason, excellent = true) => ui?.showTagFlash(reason, excellent),
  onIntroUpdate: (info) => ui?.updateIntroOverlay(info),
  onIntroSkipFade: () => ui?.triggerIntroSkipFade(),
  onFinish: (summary) => ui?.renderFinish(summary),
});

ui = new JejuroxUI(uiRoot, game);
game.startLoop();

// 키보드 조작 연결 (오프닝 Space/Enter 스킵, 인게임 Space/Tab = 교대, 방향키/WASD = 러닝 및 8종목)
window.addEventListener('keydown', (e) => {
  if (game.mode === 'intro') {
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      if (!e.repeat) {
        sfx.unlock();
        game.skipIntro();
      }
    }
    return;
  }
  if (game.mode !== 'play') return;

  if (e.code === 'Space' || e.code === 'Tab') {
    e.preventDefault();
    if (!e.repeat) {
      sfx.unlock();
      game.handleInput('tag');
    }
    return;
  }

  game.keys.add(e.code);
  if (e.repeat) return;

  const seg = game.currentSegment;
  if (seg.type === 'RUN') {
    if (e.code === 'ArrowUp' || e.code === 'KeyW') game.handleInput('paceSpurtStart');
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') game.handleInput('paceEasyStart');
    return;
  }

  if (seg.key === 'S1') {
    if (e.code === 'ArrowDown' || e.code === 'KeyS') game.handleInput('swipeDown');
  } else if (seg.key === 'S2' || seg.key === 'S5') {
    if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'ArrowDown' || e.code === 'KeyS') {
      game.handleInput('holdStart');
    }
  } else if (seg.key === 'S3' || seg.key === 'S7') {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') game.handleInput('left');
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') game.handleInput('right');
  } else if (seg.key === 'S4') {
    if (e.code === 'ArrowDown' || e.code === 'KeyS' || e.code === 'Enter') game.handleInput('holdStart');
  } else if (seg.key === 'S6') {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') game.handleInput('leftHold');
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') game.handleInput('rightHold');
  } else if (seg.key === 'S8') {
    if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Enter') game.handleInput('catchPress');
  }
});

window.addEventListener('keyup', (e) => {
  game.keys.delete(e.code);
  if (game.mode !== 'play') return;
  const seg = game.currentSegment;

  if (seg.type === 'RUN') {
    if (e.code === 'ArrowUp' || e.code === 'KeyW') game.handleInput('paceSpurtEnd');
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') game.handleInput('paceEasyEnd');
    return;
  }

  if (seg.key === 'S2' || seg.key === 'S5') {
    if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'ArrowDown' || e.code === 'KeyS') {
      game.handleInput('holdEnd');
    }
  } else if (seg.key === 'S4') {
    if (e.code === 'ArrowDown' || e.code === 'KeyS' || e.code === 'Enter') game.handleInput('holdEnd');
  } else if (seg.key === 'S6') {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ArrowRight' || e.code === 'KeyD') {
      game.handleInput('steerRelease');
    }
  } else if (seg.key === 'S8') {
    if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Enter') game.handleInput('shootRelease');
  }
});
