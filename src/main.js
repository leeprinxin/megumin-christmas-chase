import { Game, CONFIG } from './game.js';
import { Renderer } from './renderer.js';
import { AudioManager } from './audio.js';
import { loadLive2D } from './live2d.js';

const $ = (id) => document.getElementById(id);
const audio = new AudioManager();
let renderer, live2d, feedbackTime = 0, modalMode = '', previousFocus, modalGuard;
// Matches the result card's CSS entrance (1.1 s delay + .55 s slide).
const RESULT_INPUT_DELAY = 1300;
let lastState = 'intro';
let lastGiftCount = CONFIG.gifts;
const game = new Game(onEvent);
function feedback(text, duration = 1.5) {
  $('feedback').textContent = text;
  $('feedback').classList.remove('pop');
  void $('feedback').offsetWidth;
  $('feedback').classList.add('pop');
  feedbackTime = duration;
}

function vibrate(pattern) {
  if (audio.enabled && navigator.vibrate) navigator.vibrate(pattern);
}

function onEvent(event) {
  if (event.type === 'state') {
    if (event.state === 'tug') audio.startTugVoice();
    else audio.stopTugVoice();
    syncState();
    if (event.state === 'won' || event.state === 'lost') showResult(event.state === 'won');
    return;
  }
  if (event.type === 'behavior') { syncState(); return; }
  audio.play(event.type);
  switch (event.type) {
    case 'hit':
      feedback('套中了！快連點拉住她！');
      $('speech').textContent = '欸欸欸！放開我的禮物！';
      renderer.burst(game.x, game.y - 100);
      vibrate([35, 30, 35]);
      break;
    case 'tap':
      renderer.impulse = 1;
      if (game.taps % 3 === 0) renderer.burst(game.x - 15, game.y - 100, '#fff0bd', 4);
      vibrate(8);
      break;
    case 'capture':
      feedback(`成功捕獲 ${event.captures} / 3！`, 1.3);
      $('speech').textContent = ['嗚…只是讓你一次！', '怎麼又被抓到了啦！', '好嘛，禮物都還給你…'][event.captures - 1];
      renderer.burst(game.x, game.y - 140, '#e8b954', 30);
      vibrate([50, 40, 70]);
      break;
    case 'miss':
      feedback('落空了！收繩中，看準再出手');
      $('speech').textContent = '嘿嘿，套不到我～';
      break;
    case 'escape':
      feedback('被她掙脫了！再套一次！');
      $('speech').textContent = '禮物我就帶走囉 ♡';
      break;
    case 'steal':
      renderer.burst(game.exitSide > 0 ? 435 : 15, 480, '#c37959', 8);
      feedback(event.gift?.label ? `${event.gift.label} 被帶走了！還有 ${game.gifts} 份禮物` : `帶走 1 份！還有 ${game.gifts} 份禮物`, 1.2);
      break;
    case 'pickup':
      renderer.burst(event.gift.x, event.gift.y - 20, '#efce79', 9);
      if (event.gift?.kind === 'rtx5090') {
        feedback('她抱走 RTX 5090 了！快攔住她！', 1.2);
        $('speech').textContent = 'RTX 5090 我帶走囉 ♡';
      } else if (event.gift?.kind === 'ps5') {
        feedback('她叼走 PS5 了！快攔住她！', 1.2);
        $('speech').textContent = 'PS5 歸我啦，溜走囉！';
      } else if (event.gift?.kind === 'matext') {
        feedback('她抱走 HUAWEI Mate XT 了！快攔住她！', 1.2);
        $('speech').textContent = '三折疊手機歸我囉 ♡';
      } else {
        feedback('她拿到禮物了！快攔住她！', 1);
        $('speech').textContent = '拿到了，溜走囉！';
      }
      break;
    case 'return':
      $('speech').textContent = '我又來了～還有禮物嗎？';
      break;
    case 'recover':
      renderer.burst(event.gift.x, event.gift.y - 20, '#90b681', 12);
      break;
  }
}

function syncState() {
  const state = game.state;
  const intro = state === 'intro';
  const tug = state === 'tug';
  const away = game.behavior === 'away';
  const retreat = game.behavior === 'retreat';
  $('game').dataset.state = state;
  $('game').dataset.behavior = game.behavior;
  $('speech').hidden = !intro && !game.actorVisible;
  $('intro-title').hidden = !intro;
  $('intro-controls').hidden = !intro;
  $('play-banner').hidden = intro;
  $('play-controls').hidden = intro;
  $('pause').disabled = !game.active;
  $('playfield').disabled = !(game.canThrow || tug);
  $('action').disabled = !(game.canThrow || tug);
  $('aim-info').hidden = tug;
  $('tug-info').hidden = !tug;
  $('phase-tag').textContent = `ROUND ${String(Math.min(3, game.captures + 1)).padStart(2, '0')}`;
  $('phase-title').textContent = tug ? '用力拉！禮物不能給她！' : state === 'secure' ? '抓住了！準備下一次' : retreat ? '她退回場外了，準備下一次！' : away ? '她溜走了，準備攔截下一次！' : ['pickup', 'feint'].includes(game.behavior) ? '她停下來了，趁現在向上拋索！' : game.behavior === 'exit' ? '別讓她帶著禮物跑掉！' : '按住向上滑動，把套索拋向惠惠！';
  $('action-text').textContent = tug ? '瘋狂連點！用力拉！' : state === 'throw' ? '套索飛出中…' : state === 'secure' ? '成功！下一回合…' : retreat ? '惠惠退回場外中…' : away ? '惠惠馬上回來…' : game.reeling ? '收回繩索中…' : '按住向上滑動拋索';
  $('action-key').textContent = tug ? 'TAP!' : 'SWIPE';
  $('play-tip').textContent = tug ? '一下一下快速點擊，力氣條滿了就成功！' : `向上滑動拋索（飛行 ${CONFIG.throwDuration} 秒），小心她的假動作！`;
  if (state === 'roam' && lastState === 'secure') $('speech').textContent = '這次才不會被你抓住！';
  lastState = state;
  syncHud();
}

function syncSpeechPosition() {
  const el = $('speech');
  if (game.state === 'intro') {
    el.style.left = '';
    el.style.top = '';
    el.style.removeProperty('--tail-x');
    return;
  }
  // Follow the character 1:1 without clamping so the bubble enters and exits off-screen with her.
  const headX = game.x + 28 * game.facing;
  const headY = game.y - 252;
  el.style.left = `${(headX / 450 * 100).toFixed(2)}%`;
  el.style.top = `${(headY / 800 * 100).toFixed(2)}%`;
  el.style.setProperty('--tail-x', game.facing > 0 ? '44%' : '56%');
}

function syncHud() {
  $('speech').hidden = game.state !== 'intro' && !game.actorVisible;
  syncSpeechPosition();
  $('playfield').disabled = !(game.canThrow || game.state === 'tug');
  $('action').disabled = !(game.canThrow || game.state === 'tug');
  if (game.state === 'roam' && game.actorVisible) $('action-text').textContent = game.behavior === 'retreat' ? '惠惠退回場外中…' : game.reeling ? '收回繩索中…' : '按住向上滑動拋索';
  $('gifts').textContent = game.gifts;
  $('gift-fill').style.width = `${game.gifts / CONFIG.gifts * 100}%`;
  $('captures').textContent = `${game.captures} / 3`;
  [...$('stamps').children].forEach((stamp, i) => {
    stamp.classList.toggle('filled', i < game.captures);
    stamp.textContent = i < game.captures ? '✓' : i + 1;
  });
  $('timer').textContent = Math.floor(game.time);
  $('timer').parentElement.classList.remove('urgent');
  if (game.state === 'tug') {
    const pct = Math.round(game.power * 100);
    $('power-fill').style.width = `${pct}%`;
    $('power-knot').style.left = `${pct}%`;
    $('power-meter').setAttribute('aria-valuenow', pct);
    $('tap-count').textContent = `${game.taps} 連點`;
    $('tug-time').textContent = `${Math.max(0, CONFIG.tugDuration - game.phaseClock).toFixed(1)} 秒`;
  }
  lastGiftCount = game.gifts;
}

function setResultPeek(peek) {
  const active = modalMode === 'result' && peek;
  $('modal').dataset.peek = active ? 'true' : 'false';
  $('modal-show').hidden = !active;
}

function openModal(mode, { eyebrow, emblem, title, copy, main, secondary }) {
  previousFocus = document.activeElement;
  modalMode = mode;
  $('modal').dataset.mode = mode;
  $('modal').dataset.peek = 'false';
  $('modal-hide').hidden = mode !== 'result';
  $('modal-show').hidden = true;
  $('modal-eyebrow').textContent = eyebrow;
  $('modal-emblem').textContent = emblem;
  $('modal-title').textContent = title;
  $('modal-copy').textContent = copy;
  $('modal-main').textContent = main;
  $('modal-secondary').textContent = secondary;
  $('modal-secondary').hidden = !secondary;
  $('result-stats').hidden = mode !== 'result';
  $('result-treasures').hidden = true;
  $('modal-guide').hidden = mode !== 'help';
  $('modal-guide').classList.remove('zoomed');
  $('modal-guide').scrollTop = 0;
  $('modal').hidden = false;
  clearTimeout(modalGuard);
  if (mode === 'result') {
    // The result card slides in over the action button. Ignore input until it
    // has arrived, so the tap that ended the game can't press "play again".
    $('modal').inert = true;
    modalGuard = setTimeout(() => {
      $('modal').inert = false;
      $('modal-main').focus();
    }, RESULT_INPUT_DELAY);
  } else {
    $('modal').inert = false;
    $('modal-main').focus();
  }
}

function closeModal() {
  clearTimeout(modalGuard);
  $('modal').inert = false;
  $('modal').hidden = true;
  $('modal').dataset.peek = 'false';
  $('modal-hide').hidden = true;
  $('modal-show').hidden = true;
  modalMode = '';
  if (previousFocus && !previousFocus.disabled) previousFocus.focus();
}

function showResult(won) {
  audio.play(won ? 'won' : 'lost');
  let record = false;
  if (won) {
    try {
      const best = JSON.parse(localStorage.getItem('huihui-best-v2') || 'null');
      record = !best || game.gifts > best.gifts || (game.gifts === best.gifts && game.time < best.time);
      if (record) localStorage.setItem('huihui-best-v2', JSON.stringify({ gifts: game.gifts, time: game.time }));
    } catch { /* Storage can be unavailable in private browsing. */ }
    for (let i = 0; i < 5; i++) renderer.burst(60 + i * 85, 250, ['#e3b762', '#ab5544', '#7f9a6d'][i % 3], 18);
  }
  const treasures = game.specialGiftStatus;
  const stolenTreasures = treasures.filter(item => !item.saved);
  const stolenCopyMap = {
    ps5: 'PS5',
    rtx5090: 'RTX5090',
    matext: 'HUAWEI Mate XT',
  };
  const wonCopy = stolenTreasures.length === 0
    ? '恭喜你抓取麋鹿惠惠，還保住三樣寶物'
    : `恭喜你抓取麋鹿惠惠，但你的其中重要的${stolenTreasures.map(item => stolenCopyMap[item.kind] || item.label).join('、')}被惠惠拿走了`;
  openModal('result', {
    eyebrow: won ? (record ? 'A NEW CHRISTMAS RECORD' : 'A LITTLE CHRISTMAS MIRACLE') : 'ONE MORE LITTLE CHASE',
    emblem: won ? '✦' : '…',
    title: won ? '聖誕禮物保住了！' : '惠惠把禮物偷光了！',
    copy: won
      ? wonCopy
      : '「謝謝招待，我明年還會來喔 ♡」\n趁她拿禮物時拋索，套住後快速連點！',
    main: '再挑戰一次 →', secondary: '回到首頁',
  });
  $('result-stats').replaceChildren();
  for (const [value, label] of [[game.gifts, '守住禮物'], [game.captures + '/3', '成功捕獲'], [game.time.toFixed(1) + 's', '挑戰時間']]) {
    const div = document.createElement('div'), b = document.createElement('b'), span = document.createElement('span');
    b.textContent = value; span.textContent = label; div.append(b, span); $('result-stats').append(div);
  }
  const treasureBox = $('result-treasures');
  treasureBox.replaceChildren();
  treasureBox.hidden = !won;
  if (won) {
    for (const item of treasures) {
      const card = document.createElement('div');
      card.className = `treasure-chip ${item.saved ? 'saved' : 'stolen'}`;
      card.dataset.kind = item.kind;
      card.dataset.saved = String(item.saved);
      const img = document.createElement('img');
      img.src = `./assets/gift-${item.kind}.png`;
      img.alt = item.label;
      img.draggable = false;
      const name = document.createElement('span');
      name.className = 'treasure-name';
      name.textContent = item.label;
      const badge = document.createElement('b');
      badge.className = 'treasure-badge';
      badge.textContent = item.saved ? '✓ 保住' : '✕ 被偷';
      card.append(img, name, badge);
      treasureBox.append(card);
    }
  }
}

function start() {
  closeModal();
  audio.unlock();
  renderer.particles = [];
  feedbackTime = 0;
  $('feedback').textContent = '';
  $('speech').textContent = '這些禮物看起來很好吃…？';
  game.start();
}

function home() {
  closeModal();
  game.reset();
  game.setState('intro');
  $('speech').textContent = '禮物？我就借一下嘛 ♡';
  $('feedback').textContent = '';
  renderer.particles = [];
  renderer.render(game, 0);
}

function pause() {
  if (!game.active || game.paused) return;
  game.paused = true;
  audio.pauseTugVoice();
  openModal('pause', { eyebrow: 'TAKE A LITTLE BREATH', emblem: 'Ⅱ', title: '聖誕夜，稍息一下', copy: '惠惠也暫停偷禮物了。\n準備好了，就繼續把禮物守住吧！', main: '繼續守護 →', secondary: '重新開始' });
}

function act() {
  if (modalMode) return;
  audio.unlock();
  if (game.state === 'tug') game.tap();
  else game.throwAt();
}

const SWIPE_MIN_DIST = 28;
const SWIPE_MIN_UP = 18;
let swipe = null;

function beginSwipe(target, event) {
  if (modalMode) return;
  event.preventDefault();
  audio.unlock();
  if (game.state === 'tug') { game.tap(); return; }
  if (!game.canThrow || swipe !== null) return;
  const p = position(event);
  swipe = { pointerId: event.pointerId, startX: p.x, startY: p.y, x: p.x, y: p.y, ready: false };
  target.setPointerCapture?.(event.pointerId);
  game.drag = { ...swipe };
}

function moveSwipe(event) {
  if (!swipe || event.pointerId !== swipe.pointerId) return;
  if (!game.canThrow) { swipe = null; game.drag = null; return; }
  const p = position(event);
  const dx = p.x - swipe.startX;
  const dy = p.y - swipe.startY;
  const dist = Math.hypot(dx, dy);
  swipe.x = p.x;
  swipe.y = p.y;
  swipe.ready = dist >= SWIPE_MIN_DIST && dy <= -SWIPE_MIN_UP;
  if (dy < 0) {
    // Project slightly ahead along the swipe vector so flicking feels like throwing.
    game.setAim(p.x + dx * 0.25, p.y + dy * 0.25);
  }
  game.drag = { ...swipe };
}

function endSwipe(event) {
  if (!swipe || event.pointerId !== swipe.pointerId) return;
  const { startX, startY, ready } = swipe;
  swipe = null;
  game.drag = null;
  if (game.state !== 'roam') return;
  if (ready) {
    game.throwAt(game.aim.x, game.aim.y, { x: startX, y: Math.max(620, Math.min(710, startY)) });
  } else if (game.canThrow) {
    feedback('按住向上滑動，把套索拋出去！', 1.1);
  }
}

function cancelSwipe(event) {
  if (swipe && (!event || event.pointerId === swipe.pointerId)) {
    swipe = null;
    game.drag = null;
  }
}

$('start').addEventListener('click', start);
$('action').addEventListener('pointerdown', (event) => beginSwipe($('action'), event));
$('action').addEventListener('pointermove', moveSwipe);
$('action').addEventListener('pointerup', endSwipe);
$('action').addEventListener('pointercancel', cancelSwipe);
$('action').addEventListener('click', (event) => { if (event.detail === 0) act(); });
$('sound').addEventListener('click', () => {
  audio.setEnabled(!audio.enabled);
  syncSoundButton();
  audio.play('hit');
});
$('pause').addEventListener('click', pause);
$('help').addEventListener('click', () => {
  if (modalMode) return;
  if (game.active) { game.paused = true; audio.pauseTugVoice(); }
  openModal('help', { eyebrow: 'HOW TO SAVE CHRISTMAS', emblem: '⌖', title: '惠惠，禮物留下！', copy: `① 場景共有 ${CONFIG.gifts} 份禮物，惠惠會隨機逐一拿走。\n② 按住並向上滑動把套索拋向惠惠，飛行需要 ${CONFIG.throwDuration} 秒，落空要收繩 ${CONFIG.missCooldown} 秒。\n③ 套住後連點拔河，累積捕獲三次獲勝。\n\n她帶禮物離場後，會快速從場外回來偷下一份。\n離場前抓住她，就能搶回手上的禮物。\n她會假裝停下來騙你出手，每抓到一次也會更快。\n電腦也能用方向鍵與空白鍵操作。`, main: '知道了，準備出手 →', secondary: '' });
});
// Tap the guide to toggle a 2x view that can be scrolled around.
$('modal-guide').addEventListener('click', (event) => {
  const guide = $('modal-guide'), zoomed = !guide.classList.contains('zoomed');
  const box = guide.getBoundingClientRect();
  const fx = (event.clientX - box.left + guide.scrollLeft) / guide.scrollWidth;
  const fy = (event.clientY - box.top + guide.scrollTop) / guide.scrollHeight;
  guide.classList.toggle('zoomed', zoomed);
  guide.querySelector('.guide-hint').textContent = zoomed ? '再點一下縮小' : '點圖片可放大';
  if (zoomed) {
    guide.scrollLeft = fx * guide.scrollWidth - box.width / 2;
    guide.scrollTop = fy * guide.scrollHeight - box.height / 2;
  }
});
$('modal-hide').addEventListener('click', () => setResultPeek(true));
$('modal-show').addEventListener('click', () => setResultPeek(false));
$('modal').addEventListener('click', (event) => {
  if (modalMode !== 'result' || event.target !== $('modal')) return;
  setResultPeek($('modal').dataset.peek !== 'true');
});
$('modal-main').addEventListener('click', () => {
  if (modalMode === 'result') start();
  else { closeModal(); game.paused = false; if (game.state === 'tug') audio.resumeTugVoice(); }
});
$('modal-secondary').addEventListener('click', () => { if (modalMode === 'pause') start(); else home(); });

function position(event) {
  const rect = $('game').getBoundingClientRect();
  return { x: (event.clientX - rect.left) / rect.width * 450, y: (event.clientY - rect.top) / rect.height * 800 };
}
$('playfield').addEventListener('pointerdown', (event) => beginSwipe($('playfield'), event));
$('game').addEventListener('pointermove', (event) => {
  if (game.state === 'intro') {
    const p = position(event);
    game.setAim(p.x, p.y);
  }
});
$('playfield').addEventListener('pointermove', (event) => {
  if (swipe && event.pointerId === swipe.pointerId) { moveSwipe(event); return; }
  if (game.state !== 'roam' || event.pointerType !== 'mouse') return;
  const p = position(event); game.setAim(p.x, p.y);
});
$('playfield').addEventListener('pointerup', endSwipe);
$('playfield').addEventListener('pointercancel', cancelSwipe);
document.addEventListener('keydown', (event) => {
  if (modalMode) {
    if (event.key === 'Tab') {
      const buttons = [...$('modal').querySelectorAll('button')].filter(b => !b.hidden);
      const index = buttons.indexOf(document.activeElement);
      buttons[(index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
      event.preventDefault();
    }
    if (event.key === 'Escape' && modalMode !== 'result') { closeModal(); game.paused = false; if (game.state === 'tug') audio.resumeTugVoice(); }
    return;
  }
  if (event.code === 'Space' && game.active) { event.preventDefault(); if (!event.repeat) act(); }
  if (event.key === 'Escape') pause();
  if (event.key.startsWith('Arrow') && game.state === 'roam') {
    event.preventDefault();
    const dx = event.key === 'ArrowRight' ? 12 : event.key === 'ArrowLeft' ? -12 : 0;
    const dy = event.key === 'ArrowDown' ? 12 : event.key === 'ArrowUp' ? -12 : 0;
    game.setAim(game.aim.x + dx, game.aim.y + dy);
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { pause(); audio.pauseMusic(); }
  else { audio.playMusic(); if (!game.paused && game.state === 'tug') audio.resumeTugVoice(); }
});
// Music and effects are on by default; start them on the first interaction.
function syncSoundButton() {
  $('sound').classList.toggle('muted', !audio.enabled);
  $('sound').setAttribute('aria-pressed', audio.enabled);
  $('sound').setAttribute('aria-label', audio.enabled ? '關閉音樂、音效與震動' : '開啟音樂、音效與震動');
}
syncSoundButton();
for (const type of ['pointerdown', 'keydown']) {
  document.addEventListener(type, (event) => {
    if (event.target.closest?.('#sound')) return;
    audio.unlock();
  }, { capture: true });
}
window.addEventListener('blur', pause);
window.addEventListener('resize', () => renderer?.resize());
window.addEventListener('contextmenu', (event) => { if ($('game').contains(event.target)) event.preventDefault(); });

async function boot() {
  const image = new Image();
  const blinkImage = new Image();
  const caughtImage = new Image();
  const caughtBlinkImage = new Image();
  const coverImage = new Image();
  const coverBlinkImage = new Image();
  const rtxImage = new Image();
  const ps5Image = new Image();
  const matextImage = new Image();
  image.src = './assets/huihui-empty.png';
  blinkImage.src = './assets/huihui-empty-blink.png';
  caughtImage.src = './assets/huihui-caught.png';
  caughtBlinkImage.src = './assets/huihui-caught-blink.png';
  coverImage.src = './assets/cover-huihui.png';
  coverBlinkImage.src = './assets/cover-huihui-blink.png';
  rtxImage.src = './assets/gift-rtx5090.png';
  ps5Image.src = './assets/gift-ps5.png';
  matextImage.src = './assets/gift-matext.png';
  await Promise.all([image.decode(), blinkImage.decode(), caughtImage.decode(), caughtBlinkImage.decode(), coverImage.decode(), coverBlinkImage.decode(), rtxImage.decode(), ps5Image.decode(), matextImage.decode()]);
  // Ending paintings load in the background; the result card still works without them.
  const endingImages = {};
  for (const key of ['won']) {
    const sprite = new Image(), backdrop = new Image();
    sprite.src = `./assets/ending-${key}-huihui.webp`;
    backdrop.src = `./assets/ending-${key}-bg.webp`;
    endingImages[key] = { sprite, backdrop };
  }
  renderer = new Renderer($('scene'), image, blinkImage, $('scene-bg'), caughtImage, caughtBlinkImage, coverImage, coverBlinkImage);
  renderer.addGiftSprite('rtx5090', rtxImage);
  renderer.addGiftSprite('ps5', ps5Image);
  renderer.addGiftSprite('matext', matextImage);
  for (const [key, { sprite, backdrop }] of Object.entries(endingImages)) {
    Promise.all([sprite.decode(), backdrop.decode()])
      .then(() => renderer.addEnding(key, sprite, backdrop))
      .catch((error) => console.warn(`結局插圖 ${key} 載入失敗`, error));
  }
  const stolenBg = new Image();
  stolenBg.src = './assets/ending-won-stolen-bg.webp';
  const stolenBgReady = stolenBg.decode();
  for (const kind of ['ps5', 'rtx5090', 'matext']) {
    const sprite = new Image();
    sprite.src = `./assets/ending-won-${kind}-huihui.webp`;
    Promise.all([sprite.decode(), stolenBgReady])
      .then(() => renderer.addEnding(`won-${kind}`, sprite, stolenBg))
      .catch((error) => console.warn(`結局插圖 won-${kind} 載入失敗`, error));
  }
  // Loss ending: the crawling sprite still holding the stolen gift, animated by
  // the in-game rig. Feet sit just above the result card (logical y ~400).
  const lostSide = new Image(), lostBlink = new Image(), lostBackdrop = new Image();
  lostSide.src = './assets/huihui-side.png';
  lostBlink.src = './assets/huihui-blink.png';
  lostBackdrop.src = './assets/ending-lost-bg.webp';
  Promise.all([lostSide.decode(), lostBlink.decode(), lostBackdrop.decode()])
    .then(() => renderer.addSideEnding('lost', lostSide, lostBlink, lostBackdrop, { x: 215, y: 392, width: 320 }))
    .catch((error) => console.warn('失敗結局角色載入失敗', error));
  $('loading').hidden = true;
  syncState();
  let previous = performance.now(), hudClock = 0;
  function frame(now) {
    const dt = Math.min((now - previous) / 1000, .05);
    previous = now;
    game.update(dt);
    live2d?.update(game, dt);
    renderer.render(game, dt);
    if (game.state !== 'intro' && game.actorVisible) syncSpeechPosition();
    hudClock += dt;
    if (hudClock > .05 || game.gifts !== lastGiftCount) { syncHud(); hudClock = 0; }
    if (!game.paused && feedbackTime > 0) {
      feedbackTime -= dt;
      if (feedbackTime <= 0) $('feedback').textContent = '';
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  try {
    live2d = await loadLive2D($('live2d'));
    if (live2d) renderer.hideCharacter = true;
  } catch (error) {
    console.warn('Live2D 載入失敗，已使用骨骼動畫角色。', error);
    feedback('Live2D 載入失敗，已切換骨骼動畫', 4);
  }
}

boot().catch((error) => {
  console.error(error);
  $('loading').querySelector('p').textContent = '角色素材載入失敗，請重新整理頁面。';
});
