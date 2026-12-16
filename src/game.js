export const CONFIG = Object.freeze({
  gifts: 12,
  captures: 3,
  // Lasso flight time. A slower rope means the player has to lead the target.
  throwDuration: 0.95,
  // Hit ellipse around Huihui's body (logical px).
  hitRadiusX: 58,
  hitRadiusY: 78,
  // Tug of war: starting rope power, power per tap, her pull per second.
  tugDuration: 6,
  tugStartPower: 0.4,
  tapPower: 0.062,
  pullBase: 0.22,
  pullPerCapture: 0.05,
  // The last tug is eased slightly so the finale is tense but winnable.
  finalPullRelief: 0.035,
  moveSpeed: 330,
  moveSpeedMin: 0.85,
  moveSpeedMax: 1.65,
  firstEntrySpeed: 0.55,
  exitSpeed: 600,
  // Each capture makes her this much faster (0.2 = +20% per capture).
  speedPerCapture: 0.2,
  // Each pickup lasts a random time in [min, max]; the range shrinks per capture.
  pickupMin: 0.9,
  pickupMax: 1.5,
  pickupPerCapture: 0.1,
  pickupFloor: 0.8,
  // Feint & micro-steps: she may pause, shuffle 1-3 small steps at varying speeds, then dash on.
  feintChance: 0.5,
  feintPerCapture: 0.12,
  feintDuration: 0.45,
  shuffleChance: 0.65,
  shuffleMinSteps: 1,
  shuffleMaxSteps: 3,
  shufflePauseMin: 0.14,
  shufflePauseMax: 0.34,
  returnDelay: 0.3,
  // After a miss the rope has to be reeled in before the next throw.
  missCooldown: 1.5,
});

const GIFT_POSITIONS = [
  [50, 525], [115, 525], [180, 525], [245, 525], [310, 525], [380, 525],
  [55, 578], [123, 578], [191, 578], [259, 578], [327, 578], [395, 578],
];
const GIFT_COLORS = ['#b95643', '#658d79', '#cc9d50', '#5c8590', '#b67477'];
export const SPECIAL_GIFT_ORDER = ['ps5', 'rtx5090', 'matext'];
const SPECIAL_GIFTS = {
  1: { kind: 'rtx5090', label: 'RTX 5090' },
  3: { kind: 'ps5', label: 'PS5' },
  4: { kind: 'matext', label: 'HUAWEI Mate XT' },
};

export class Game {
  constructor(onEvent = () => {}) {
    this.onEvent = onEvent;
    this.state = 'intro';
    this.reset();
  }

  reset() {
    this.time = 0;
    const slots = GIFT_POSITIONS.map(([x, y]) => [x, y]);
    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.min(i, Math.floor(this.random() * (i + 1)));
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    this.giftObjects = slots.map(([bx, by], id) => {
      const isFront = by >= 560;
      const x = Math.max(42, Math.min(408, Math.round(bx + (this.random() * 2 - 1) * 12)));
      const y = Math.round(by + (this.random() * 2 - 1) * (isFront ? 10 : 12));
      return {
        id, x, y, color: GIFT_COLORS[id % GIFT_COLORS.length], status: 'ground', ...(SPECIAL_GIFTS[id] || {}),
      };
    });
    this.captures = 0;
    this.power = 0.5;
    this.taps = 0;
    this.totalTaps = 0;
    this.throws = 0;
    this.hits = 0;
    this.phaseClock = 0;
    this.behavior = 'approach';
    this.behaviorClock = 0;
    this.targetGiftId = null;
    this.carriedGiftId = null;
    this.exitSide = 1;
    this.facing = 1;
    this.x = 225;
    this.y = 555;
    this.aim = { x: 225, y: 440 };
    this.drag = null;
    this.shot = null;
    this.lastTap = -1;
    this.paused = false;
    this.lossReason = null;
    this.currentPickup = CONFIG.pickupMax;
    this.feintAt = null;
    this.waypoints = [];
    this.moveMul = 1;
    this.firstEntry = true;
    this.pauseDuration = CONFIG.feintDuration;
    this.cooldownUntil = 0;
  }

  get gifts() {
    return this.giftObjects.filter(gift => gift.status !== 'stolen').length;
  }

  get specialGiftStatus() {
    return SPECIAL_GIFT_ORDER.map((kind) => {
      const gift = this.giftObjects.find(item => item.kind === kind);
      return { kind, label: gift?.label || kind, saved: Boolean(gift && gift.status !== 'stolen') };
    });
  }

  get endingKey() {
    if (this.state === 'lost') return 'lost';
    if (this.state !== 'won') return null;
    const stolen = this.specialGiftStatus.find(item => !item.saved);
    return stolen ? `won-${stolen.kind}` : 'won';
  }

  get carriedGift() {
    return this.giftObjects.find(gift => gift.id === this.carriedGiftId) || null;
  }

  get actorVisible() {
    return this.behavior !== 'away' && this.x > -145 && this.x < 595;
  }

  get reeling() {
    return this.time < this.cooldownUntil;
  }

  get canThrow() {
    return !this.paused && this.state === 'roam' && this.actorVisible && !this.reeling && this.behavior !== 'retreat';
  }

  spawnOffscreen() {
    this.x = this.random() < 0.5 ? -150 : 600;
    this.y = 555;
  }

  start() {
    this.reset();
    this.spawnOffscreen();
    this.chooseGift();
    this.setState('roam');
  }

  setState(state) {
    this.state = state;
    this.phaseClock = 0;
    if (state !== 'roam') this.drag = null;
    this.onEvent({ type: 'state', state });
  }

  setBehavior(behavior) {
    this.behavior = behavior;
    this.behaviorClock = 0;
    this.onEvent({ type: 'behavior', behavior });
  }

  rollMoveSpeed() {
    return CONFIG.moveSpeedMin + (CONFIG.moveSpeedMax - CONFIG.moveSpeedMin) * this.random();
  }

  chooseGift() {
    const available = this.giftObjects.filter(gift => gift.status === 'ground');
    const target = available.length
      ? available[Math.min(available.length - 1, Math.floor(this.random() * available.length))]
      : null;
    this.targetGiftId = target?.id ?? null;
    this.waypoints = [];
    this.feintAt = null;
    if (target) {
      const dir = target.x >= this.x ? 1 : -1;
      this.facing = dir;
      const destination = this.destinationFor(target);
      const room = Math.abs(destination - this.x);
      const chance = Math.min(.8, CONFIG.feintChance + this.captures * CONFIG.feintPerCapture);
      const doFeint = room > 140 && this.random() < chance;
      const doShuffle = room > 90 && this.random() < CONFIG.shuffleChance;
      let cursor = this.x;
      if (doFeint) {
        let stopX = Math.max(65, Math.min(385, destination - dir * (80 + this.random() * 50)));
        if (Math.abs(stopX - destination) < 40) {
          stopX = Math.max(65, Math.min(385, destination + dir * (55 + this.random() * 40)));
        }
        this.feintAt = stopX;
        this.waypoints.push({ x: stopX, speedMul: this.rollMoveSpeed(), pause: CONFIG.feintDuration });
        cursor = stopX;
      }
      if (doFeint || doShuffle) {
        if (!doFeint) {
          const anchor = Math.max(65, Math.min(385, destination - dir * (55 + this.random() * 45)));
          const pause = CONFIG.shufflePauseMin + (CONFIG.shufflePauseMax - CONFIG.shufflePauseMin) * this.random();
          this.waypoints.push({ x: anchor, speedMul: this.rollMoveSpeed(), pause });
          cursor = anchor;
        }
        const span = CONFIG.shuffleMaxSteps - CONFIG.shuffleMinSteps + 1;
        const steps = CONFIG.shuffleMinSteps + Math.min(span - 1, Math.floor(this.random() * span));
        for (let i = 0; i < steps; i++) {
          // Small 1-3 step shuffles: may step back slightly or creep forward at varied paces.
          const stepDir = this.random() < 0.42 ? -dir : dir;
          const stepDist = 55 + this.random() * 65;
          const nextX = Math.max(65, Math.min(385, cursor + stepDir * stepDist));
          if (Math.abs(nextX - cursor) < 10) continue;
          const pause = CONFIG.shufflePauseMin + (CONFIG.shufflePauseMax - CONFIG.shufflePauseMin) * this.random();
          this.waypoints.push({ x: nextX, speedMul: this.rollMoveSpeed(), pause });
          cursor = nextX;
        }
      }
      this.waypoints.push({ x: destination, speedMul: this.rollMoveSpeed(), pause: 0 });
      if (this.firstEntry) {
        this.waypoints[0].speedMul = CONFIG.firstEntrySpeed;
        this.firstEntry = false;
      }
      this.moveMul = this.waypoints[0].speedMul;
      this.facing = this.waypoints[0].x >= this.x ? 1 : -1;
      this.setBehavior('approach');
    }
  }

  random() {
    return Math.random();
  }

  destinationFor(gift) {
    return Math.max(65, Math.min(385, gift.x - this.facing * 60));
  }

  get tugPull() {
    const final = this.captures === CONFIG.captures - 1;
    return CONFIG.pullBase + this.captures * CONFIG.pullPerCapture - (final ? CONFIG.finalPullRelief : 0);
  }

  get pickupDuration() {
    return this.currentPickup;
  }

  rollPickup() {
    const shrink = this.captures * CONFIG.pickupPerCapture;
    const min = Math.max(CONFIG.pickupFloor, CONFIG.pickupMin - shrink);
    const max = Math.max(min, CONFIG.pickupMax - shrink);
    this.currentPickup = min + (max - min) * this.random();
  }

  get active() {
    return ['roam', 'throw', 'tug', 'secure'].includes(this.state);
  }

  get target() {
    return { x: this.x + 4 * this.facing, y: this.y - 100, rx: CONFIG.hitRadiusX, ry: CONFIG.hitRadiusY };
  }

  setAim(x, y) {
    this.aim.x = Math.max(35, Math.min(415, x));
    this.aim.y = Math.max(290, Math.min(580, y));
  }

  throwAt(x = this.aim.x, y = this.aim.y, from = null) {
    if (!this.canThrow) return false;
    this.setAim(x, y);
    this.drag = null;
    const fx = from ? Math.max(70, Math.min(380, from.x)) : 225;
    const fy = from ? Math.max(610, Math.min(715, from.y)) : 690;
    this.shot = { from: { x: fx, y: fy }, to: { ...this.aim } };
    this.throws++;
    this.setState('throw');
    this.onEvent({ type: 'throw' });
    return true;
  }

  tap() {
    if (this.paused || this.state !== 'tug' || this.time - this.lastTap < 0.045) return false;
    this.lastTap = this.time;
    this.taps++;
    this.totalTaps++;
    this.power = Math.min(1, this.power + CONFIG.tapPower);
    this.onEvent({ type: 'tap', power: this.power });
    if (this.power >= 1) {
      // Parcels remain recoverable until she carries them off screen.
      if (this.carriedGift) {
        const gift = this.carriedGift;
        gift.status = 'ground';
        this.carriedGiftId = null;
        this.onEvent({ type: 'recover', gift });
      }
      this.targetGiftId = null;
      this.feintAt = null;
      this.waypoints = [];
      this.captures++;
      this.onEvent({ type: 'capture', captures: this.captures });
      this.setState(this.captures >= CONFIG.captures ? 'won' : 'secure');
    }
    return true;
  }

  updateActor(dt) {
    this.behaviorClock += dt;
    const speed = 1 + this.captures * CONFIG.speedPerCapture;
    if (this.behavior === 'approach') {
      const gift = this.giftObjects.find(item => item.id === this.targetGiftId);
      if (!gift || gift.status !== 'ground') { this.chooseGift(); return; }
      const wp = this.waypoints[0] || { x: this.destinationFor(gift), speedMul: 1, pause: 0 };
      const delta = wp.x - this.x;
      if (Math.abs(delta) > 0.1) this.facing = delta >= 0 ? 1 : -1;
      this.moveMul = wp.speedMul;
      const pacePulse = 0.92 + 0.2 * Math.sin(this.behaviorClock * 6.5);
      const step = CONFIG.moveSpeed * speed * wp.speedMul * pacePulse * dt;
      this.x += Math.sign(delta) * Math.min(Math.abs(delta), step);
      this.y = 555 + Math.sin(this.time * (10 + 6 * wp.speedMul)) * 4;
      if (Math.abs(wp.x - this.x) < 0.1) {
        this.x = wp.x;
        this.y = 555;
        this.waypoints.shift();
        if (this.waypoints.length === 0) {
          this.facing = gift.x >= this.x ? 1 : -1;
          this.rollPickup();
          this.setBehavior('pickup');
        } else if (wp.pause > 0) {
          this.pauseDuration = wp.pause;
          this.setBehavior('feint');
        }
      }
    } else if (this.behavior === 'feint') {
      if (this.behaviorClock >= this.pauseDuration) {
        const next = this.waypoints[0];
        if (next) {
          this.moveMul = next.speedMul;
          this.facing = next.x >= this.x ? 1 : -1;
        }
        this.setBehavior('approach');
      }
    } else if (this.behavior === 'pickup') {
      if (this.behaviorClock >= this.pickupDuration) {
        const gift = this.giftObjects.find(item => item.id === this.targetGiftId);
        if (!gift || gift.status !== 'ground') { this.chooseGift(); return; }
        gift.status = 'carried';
        this.carriedGiftId = gift.id;
        this.exitSide = this.facing;
        this.setBehavior('exit');
        this.onEvent({ type: 'pickup', gift });
      }
    } else if (this.behavior === 'exit') {
      this.x += this.exitSide * CONFIG.exitSpeed * speed * dt;
      this.y = 555 + Math.sin(this.time * 19) * 5;
      if ((this.exitSide > 0 && this.x >= 600) || (this.exitSide < 0 && this.x <= -150)) {
        this.x = this.exitSide > 0 ? 600 : -150;
        const gift = this.carriedGift;
        if (gift) {
          gift.status = 'stolen';
          this.carriedGiftId = null;
          this.onEvent({ type: 'steal', gift, gifts: this.gifts });
        }
        this.setBehavior('away');
      }
    } else if (this.behavior === 'retreat') {
      this.x += this.exitSide * CONFIG.exitSpeed * speed * dt;
      this.y = 555 + Math.sin(this.time * 19) * 5;
      if ((this.exitSide > 0 && this.x >= 600) || (this.exitSide < 0 && this.x <= -150)) {
        this.x = this.exitSide > 0 ? 600 : -150;
        this.setBehavior('away');
      }
    } else if (this.behavior === 'away' && this.behaviorClock >= CONFIG.returnDelay) {
      this.spawnOffscreen();
      this.chooseGift();
      this.onEvent({ type: 'return' });
    }
  }

  update(dt) {
    if (this.paused || !this.active) return;
    dt = Math.max(0, Math.min(dt, 0.1));
    this.time += dt;
    this.phaseClock += dt;
    if (this.state === 'roam' || this.state === 'throw') this.updateActor(dt);
    if (this.gifts <= 0) {
      this.lossReason = 'gifts';
      this.setState('lost');
      return;
    }
    if (this.state === 'throw' && this.phaseClock >= CONFIG.throwDuration) {
      const t = this.target;
      const distance = ((this.shot.to.x - t.x) / t.rx) ** 2 + ((this.shot.to.y - t.y) / t.ry) ** 2;
      if (this.actorVisible && distance <= 1) {
        this.hits++;
        this.power = CONFIG.tugStartPower;
        this.taps = 0;
        this.setState('tug');
        this.onEvent({ type: 'hit' });
      } else {
        this.cooldownUntil = this.time + CONFIG.missCooldown;
        this.setState('roam');
        this.onEvent({ type: 'miss' });
      }
    } else if (this.state === 'tug') {
      this.power = Math.max(0, this.power - dt * this.tugPull);
      if (this.power <= 0 || this.phaseClock >= CONFIG.tugDuration) {
        this.setState('roam');
        this.onEvent({ type: 'escape' });
      }
    } else if (this.state === 'secure' && this.phaseClock > 1.3) {
      this.targetGiftId = null;
      this.feintAt = null;
      this.waypoints = [];
      this.exitSide = this.x >= 225 ? 1 : -1;
      this.facing = this.exitSide;
      this.setBehavior('retreat');
      this.setState('roam');
    }
  }
}
