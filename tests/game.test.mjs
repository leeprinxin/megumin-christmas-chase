import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, CONFIG } from '../src/game.js';

// Deterministic games: no feints and the longest pickup unless a test opts in.
const make = (onEvent, random = () => .99) => { const g = new Game(onEvent); g.random = random; return g; };
const advance = (game, seconds) => {
  for (let i = 0; i < Math.ceil(seconds / .01); i++) game.update(.01);
};
function until(game, predicate, seconds = 10) {
  for (let i = 0; i < seconds * 100 && !predicate(); i++) game.update(.01);
  assert.ok(predicate(), 'Expected condition within the simulated interval');
}
function hit(game) {
  until(game, () => game.behavior === 'pickup' && game.behaviorClock < .1);
  const target = game.target;
  assert.equal(game.throwAt(target.x, target.y), true);
  advance(game, CONFIG.throwDuration + .01);
  assert.equal(game.state, 'tug');
}
function capture(game) {
  hit(game);
  for (let i = 0; i < 30 && game.state === 'tug'; i++) { game.tap(); advance(game, .1); }
}

test('開始有十二個不同的地面禮物物件及歸零計時', () => {
  const g = make(); g.start();
  assert.equal(g.gifts, 12);
  assert.equal(g.giftObjects.length, 12);
  assert.equal(new Set(g.giftObjects.map(gift => gift.id)).size, 12);
  assert.ok(g.giftObjects.every(gift => gift.status === 'ground'));
  assert.equal(g.time, 0);
});
test('三次套中並連點拔河才獲勝', () => {
  const g = make(); g.start();
  for (let i = 0; i < 3; i++) {
    capture(g); assert.equal(g.captures, i + 1);
    if (i < 2) { assert.equal(g.state, 'secure'); advance(g, 1.4); }
  }
  assert.equal(g.state, 'won'); assert.equal(g.hits, 3);
});
test('套中不計捕獲且拔河中不會繼續拾取或移動', () => {
  const g = make(); g.start(); hit(g);
  const snapshot = JSON.stringify([g.x, g.y, g.behaviorClock, g.giftObjects]);
  advance(g, 1);
  assert.equal(g.captures, 0);
  assert.equal(JSON.stringify([g.x, g.y, g.behaviorClock, g.giftObjects]), snapshot);
});
test('套索依設定時間飛行，途中不會提前結算', () => {
  const g = make(); g.start();
  until(g, () => g.actorVisible);
  g.throwAt(40, 300);
  advance(g, CONFIG.throwDuration - .05); assert.equal(g.state, 'throw');
  assert.equal(g.throwAt(), false);
  advance(g, .06); assert.equal(g.state, 'roam'); assert.equal(g.hits, 0);
});
test('沒有連點會掙脫', () => {
  const g = make(); g.start(); hit(g); advance(g, 4);
  assert.equal(g.state, 'roam'); assert.equal(g.captures, 0);
});
test('暫停凍結角色、禮物、時間與套索', () => {
  const g = make(); g.start(); g.throwAt();
  g.paused = true;
  const snapshot = JSON.stringify(g);
  advance(g, 10);
  assert.equal(JSON.stringify(g), snapshot);
  assert.equal(g.throwAt(), false);
  assert.equal(g.tap(), false);
});
test('逐一拿起禮物，帶出畫面才扣除數量', () => {
  const events = [], g = make(e => events.push(e)); g.start();
  until(g, () => g.behavior === 'exit');
  const id = g.carriedGiftId;
  assert.equal(g.carriedGift.status, 'carried');
  assert.equal(g.gifts, 12);
  assert.equal(g.giftObjects.filter(gift => gift.status === 'ground').length, 11);
  until(g, () => g.behavior === 'away');
  assert.equal(g.actorVisible, false);
  assert.equal(g.gifts, 11);
  assert.equal(g.giftObjects[id].status, 'stolen');
  assert.equal(g.carriedGiftId, null);
  assert.equal(events.filter(e => e.type === 'steal').length, 1);
});
test('離場後短暫消失，再從畫面外跑回來拿另一個物件', () => {
  const g = make(); g.start();
  until(g, () => g.behavior === 'away');
  const oldGift = g.targetGiftId;
  assert.equal(g.throwAt(), false);
  advance(g, CONFIG.returnDelay / 2);
  assert.equal(g.behavior, 'away');
  until(g, () => g.behavior === 'approach');
  assert.ok(g.x <= -145 || g.x >= 595);
  assert.notEqual(g.targetGiftId, oldGift);
  until(g, () => g.actorVisible);
  assert.equal(g.gifts, 11);
});
test('十二個禮物全部被帶離畫面才輸，最後一次不再回場', () => {
  const g = make(); g.start();
  until(g, () => g.state === 'lost', 60);
  assert.equal(g.lossReason, 'gifts');
  assert.equal(g.gifts, 0);
  assert.ok(g.giftObjects.every(gift => gift.status === 'stolen'));
  assert.equal(g.actorVisible, false);
  advance(g, 10); assert.equal(g.behavior, 'away');
});
test('計時無上限，只要還有禮物就不會因時間失敗', () => {
  const g = make(); g.start(); g.time = 120;
  advance(g, .5);
  assert.equal(g.state, 'roam');
  assert.ok(g.time >= 120.5);
  assert.equal(g.lossReason, null);
});
test('捕獲可搶回手上同一個物件，不會複製禮物', () => {
  const g = make(); g.start(); until(g, () => g.behavior === 'exit');
  const gift = g.carriedGift;
  g.setState('tug'); g.power = .99;
  g.tap();
  assert.equal(gift.status, 'ground'); assert.equal(g.carriedGiftId, null);
  assert.equal(g.gifts, 12); assert.equal(g.giftObjects.length, 12);
});
test('捕獲成功後退回場景外，不原地繼續拾取，離場後再重新進場', () => {
  const g = make(); g.start();
  capture(g);
  assert.equal(g.state, 'secure');
  assert.equal(g.targetGiftId, null);
  advance(g, 1.35);
  assert.equal(g.state, 'roam');
  assert.equal(g.behavior, 'retreat');
  assert.equal(g.targetGiftId, null);
  assert.equal(g.canThrow, false);
  until(g, () => g.behavior === 'away');
  assert.equal(g.actorVisible, false);
  assert.equal(g.gifts, 12);
  until(g, () => g.behavior === 'approach');
  assert.ok(g.x <= -145 || g.x >= 595);
  until(g, () => g.actorVisible);
  assert.equal(g.canThrow, true);
});
test('套索抵達時以實際位置判定，不能命中離場角色', () => {
  const g = make(); g.start(); until(g, () => g.behavior === 'exit');
  g.x = 300; g.exitSide = 1; g.throwAt(300, 455);
  advance(g, CONFIG.throwDuration + .01);
  assert.equal(g.state, 'roam'); assert.equal(g.hits, 0);
});
test('重玩恢復十二個禮物、初始速度和所有狀態', () => {
  const g = make(); g.start(); until(g, () => g.gifts === 11);
  g.captures = 2; g.paused = true; g.start();
  assert.equal(g.gifts, 12); assert.equal(g.captures, 0);
  assert.equal(g.time, 0); assert.equal(g.paused, false);
  assert.equal(g.carriedGiftId, null);
});
test('同一瞬間的重複連點無效', () => {
  const g = make(); g.start(); hit(g);
  g.tap(); const power = g.power;
  assert.equal(g.tap(), false); assert.equal(g.power, power);
});
test('拔河時間內沒有拉滿會掙脫', () => {
  const g = make(); g.start(); hit(g);
  for (let i = 0; i < 16 && g.state === 'tug'; i++) { advance(g, .49); g.tap(); }
  advance(g, .3); assert.equal(g.state, 'roam'); assert.equal(g.captures, 0);
});
test('拿到禮物後用設定的加速速度離場', () => {
  const g = make(); g.start(); until(g, () => g.behavior === 'exit');
  const x = g.x; advance(g, .1);
  assert.ok(Math.abs(Math.abs(g.x - x) - CONFIG.exitSpeed * .1) < .01);
  assert.ok(CONFIG.exitSpeed > CONFIG.moveSpeed);
});
test('拾取時間隨機且每次捕獲後縮短，惠惠也更快', () => {
  const g = make(undefined, () => 0); g.start();
  g.rollPickup(); const shortest = g.pickupDuration;
  g.random = () => 1; g.rollPickup(); const longest = g.pickupDuration;
  assert.equal(shortest, CONFIG.pickupMin); assert.equal(longest, CONFIG.pickupMax);
  g.captures = 2; g.rollPickup();
  assert.ok(g.pickupDuration < longest && g.pickupDuration >= CONFIG.pickupFloor);
  g.random = () => .99;
  until(g, () => g.behavior === 'exit');
  const x = g.x; advance(g, .1);
  assert.ok(Math.abs(Math.abs(g.x - x) - CONFIG.exitSpeed * (1 + 2 * CONFIG.speedPerCapture) * .1) < .01);
});
test('假動作會中途停下再繼續跑向禮物', () => {
  const g = make(undefined, () => 0); g.start();
  g.x = -150; g.chooseGift();
  assert.notEqual(g.feintAt, null);
  until(g, () => g.behavior === 'feint');
  const stopX = g.x;
  assert.ok(g.giftObjects.every(gift => gift.status === 'ground'));
  advance(g, CONFIG.feintDuration + .05);
  assert.equal(g.behavior, 'approach');
  until(g, () => g.behavior === 'pickup');
  assert.notEqual(g.x, stopX);
});
test('落空後需要收繩，冷卻結束前不能再拋', () => {
  const g = make(); g.start();
  until(g, () => g.actorVisible);
  g.throwAt(40, 300);
  advance(g, CONFIG.throwDuration + .02);
  assert.equal(g.state, 'roam'); assert.equal(g.reeling, true);
  assert.equal(g.throwAt(), false);
  advance(g, CONFIG.missCooldown);
  assert.equal(g.reeling, false);
});
test('最後一次拔河拉力稍微降低，前兩次不受影響', () => {
  const g = make(); g.start();
  g.captures = 0; const first = g.tugPull;
  g.captures = 1; const second = g.tugPull;
  g.captures = 2; const final = g.tugPull;
  assert.ok(second > first);
  assert.ok(Math.abs(final - (CONFIG.pullBase + 2 * CONFIG.pullPerCapture - CONFIG.finalPullRelief)) < 1e-12);
  assert.ok(final < CONFIG.pullBase + 2 * CONFIG.pullPerCapture);
});
test('特殊大禮狀態正確追蹤 PS5、RTX 5090 與 HUAWEI Mate XT', () => {
  const g = make(); g.start();
  assert.deepEqual(g.specialGiftStatus.map(i => [i.kind, i.saved]), [
    ['ps5', true], ['rtx5090', true], ['matext', true],
  ]);
  const ps5 = g.giftObjects.find(item => item.kind === 'ps5');
  g.targetGiftId = ps5.id;
  g.facing = ps5.x >= g.x ? 1 : -1;
  g.feintAt = null;
  until(g, () => ps5.status === 'stolen', 10);
  assert.deepEqual(g.specialGiftStatus.map(i => [i.kind, i.saved]), [
    ['ps5', false], ['rtx5090', true], ['matext', true],
  ]);
});
test('開場從場景外隨機方向進場，離場後再回場方向亦隨機', () => {
  const left = make(undefined, () => .2); left.start();
  assert.equal(left.actorVisible, false);
  assert.equal(left.x, -150);
  assert.equal(left.facing, 1);
  assert.equal(left.canThrow, false);
  const right = make(undefined, () => .8); right.start();
  assert.equal(right.actorVisible, false);
  assert.equal(right.x, 600);
  assert.equal(right.facing, -1);
  // Flip random so re-entry spawns from the opposite side after leaving.
  until(right, () => right.behavior === 'away');
  right.random = () => .2;
  until(right, () => right.behavior === 'approach');
  assert.equal(right.x, -150);
  assert.equal(right.facing, 1);
});
test('禮物位置隨機分布且維持在安全範圍內', () => {
  const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const a = make(undefined, seeded(11)); a.start();
  const b = make(undefined, seeded(97)); b.start();
  assert.notDeepEqual(
    a.giftObjects.map(g => [g.x, g.y]),
    b.giftObjects.map(g => [g.x, g.y]),
  );
  for (const gift of [...a.giftObjects, ...b.giftObjects]) {
    assert.ok(gift.x >= 42 && gift.x <= 408);
    assert.ok(gift.y >= 510 && gift.y <= 590);
  }
});
test('禮物拾取順序為隨機挑選而非固定最近', () => {
  const g1 = make(undefined, () => .05); g1.start();
  const g2 = make(undefined, () => .95); g2.start();
  assert.notEqual(g1.targetGiftId, g2.targetGiftId);
});
test('成功結局依三樣寶物是否被偷對應四種 endingKey', () => {
  const g = make(); g.start();
  g.setState('won');
  assert.equal(g.endingKey, 'won');
  for (const kind of ['ps5', 'rtx5090', 'matext']) {
    g.start();
    g.giftObjects.find(item => item.kind === kind).status = 'stolen';
    g.setState('won');
    assert.equal(g.endingKey, `won-${kind}`);
  }
  g.setState('lost');
  assert.equal(g.endingKey, 'lost');
});
test('移動會產生多段 1-3 步小移與快慢速度變化，並最終抵達拾取', () => {
  let seed = 42;
  const seeded = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const g = make(undefined, seeded);
  g.start();
  // Seed 42 should plan multiple waypoints with varying speed multipliers.
  let sawMulti = false, sawVariedSpeed = false;
  for (let trial = 0; trial < 8; trial++) {
    g.start();
    if (g.waypoints.length >= 3) sawMulti = true;
    const speeds = g.waypoints.map(w => w.speedMul);
    if (Math.max(...speeds) - Math.min(...speeds) > 0.2) sawVariedSpeed = true;
    until(g, () => g.behavior === 'pickup', 12);
  }
  assert.equal(sawMulti, true);
  assert.equal(sawVariedSpeed, true);
});
