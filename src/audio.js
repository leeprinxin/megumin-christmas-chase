// Sound effects are synthesized; background music streams from assets/bgm.mp3
// and Megumin voice clips play from assets/voice-pickup-*.mp3 (one-shot on
// pickup, looping continuously while caught in tug-of-war).
const PICKUP_VOICES = [
  './assets/voice-pickup-1.mp3',
  './assets/voice-pickup-2.mp3',
  './assets/voice-pickup-3.mp3',
];

export class AudioManager {
  constructor(musicSrc = './assets/bgm.mp3', pickupVoiceSrcs = PICKUP_VOICES) {
    this.enabled = true;
    this.context = null;
    this.music = null;
    this.activeVoice = null;
    this.tugVoice = null;
    this.lastPickupVoice = -1;
    try {
      this.music = new Audio(musicSrc);
      this.music.loop = true;
      this.music.preload = 'auto';
      this.music.volume = .35;
    } catch { this.music = null; }
    try {
      this.pickupVoices = pickupVoiceSrcs.map((src) => {
        const clip = new Audio(src);
        clip.preload = 'auto';
        clip.volume = .85;
        return clip;
      });
    } catch { this.pickupVoices = []; }
  }

  unlock() {
    if (!this.enabled) return;
    try {
      this.context ||= new (window.AudioContext || window.webkitAudioContext)();
      this.context.resume().catch(() => {});
    } catch { /* Effects stay silent if Web Audio is unavailable. */ }
    this.playMusic();
  }

  playMusic() {
    if (!this.enabled || !this.music || document.hidden) return;
    this.music.play().catch(() => { /* Blocked until the next user gesture. */ });
  }

  pauseMusic() {
    this.music?.pause();
    this.pauseTugVoice();
    if (this.activeVoice && this.activeVoice !== this.tugVoice) this.stopVoice();
  }

  pickVoiceClip() {
    if (!this.pickupVoices.length) return null;
    let index = Math.floor(Math.random() * this.pickupVoices.length);
    if (this.pickupVoices.length > 1 && index === this.lastPickupVoice) {
      index = (index + 1 + Math.floor(Math.random() * (this.pickupVoices.length - 1))) % this.pickupVoices.length;
    }
    this.lastPickupVoice = index;
    return this.pickupVoices[index];
  }

  stopVoice() {
    if (!this.activeVoice) return;
    this.activeVoice.loop = false;
    this.activeVoice.pause();
    this.activeVoice.currentTime = 0;
    if (this.activeVoice === this.tugVoice) this.tugVoice = null;
    this.activeVoice = null;
  }

  playPickupVoice() {
    if (!this.enabled || !this.pickupVoices.length || document.hidden) return false;
    const clip = this.pickVoiceClip();
    if (!clip) return false;
    this.stopVoice();
    clip.loop = false;
    clip.currentTime = 0;
    this.activeVoice = clip;
    clip.play().catch(() => { /* Blocked until user gesture. */ });
    return true;
  }

  startTugVoice() {
    this.stopTugVoice();
    const clip = this.pickVoiceClip();
    if (!clip) return false;
    this.stopVoice();
    clip.loop = true;
    clip.currentTime = 0;
    this.tugVoice = clip;
    this.activeVoice = clip;
    if (this.enabled && !document.hidden) {
      clip.play().catch(() => { /* Blocked until user gesture. */ });
    }
    return true;
  }

  pauseTugVoice() {
    this.tugVoice?.pause();
  }

  resumeTugVoice() {
    if (!this.enabled || !this.tugVoice || document.hidden) return;
    this.tugVoice.play().catch(() => {});
  }

  stopTugVoice() {
    if (!this.tugVoice) return;
    this.tugVoice.loop = false;
    this.tugVoice.pause();
    this.tugVoice.currentTime = 0;
    if (this.activeVoice === this.tugVoice) this.activeVoice = null;
    this.tugVoice = null;
  }

  setEnabled(on) {
    this.enabled = on;
    if (on) {
      this.unlock();
      this.resumeTugVoice();
    } else {
      this.pauseMusic();
    }
  }

  play(type) {
    if (!this.enabled) return;
    if (type === 'pickup' && this.playPickupVoice()) return;
    if (!this.context) return;
    const sequences = { throw: [380, 250], hit: [587, 784], tap: [320], capture: [523, 659, 784, 1047], miss: [220, 165], escape: [330, 247, 165], pickup: [440, 587], recover: [659, 784], return: [440], steal: [392, 330], won: [523, 659, 784, 1047, 1319], lost: [392, 330, 262, 196] };
    (sequences[type] || [440]).forEach((frequency, i) => {
      const start = this.context.currentTime + i * .085, osc = this.context.createOscillator(), gain = this.context.createGain();
      osc.type = type === 'throw' ? 'sine' : 'triangle'; osc.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0, start); gain.gain.linearRampToValueAtTime(type === 'tap' ? .035 : .065, start + .008); gain.gain.exponentialRampToValueAtTime(.001, start + .2);
      osc.connect(gain); gain.connect(this.context.destination); osc.start(start); osc.stop(start + .22);
    });
  }
}
