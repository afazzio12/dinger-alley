import cheer from './sounds/cheer.mp3?inline';
import cheerSmall from './sounds/cheer-small.mp3?inline';
import claps from './sounds/claps.mp3?inline';
import crack from './sounds/crack.wav?inline';
import excited from './sounds/excited.mp3?inline';
import gasp from './sounds/gasp.mp3?inline';
import groan from './sounds/groan.mp3?inline';
import murmurFar from './sounds/murmur-far.mp3?inline';
import murmurNear from './sounds/murmur-near.mp3?inline';
import roar from './sounds/roar.mp3?inline';

export interface Volumes {
  machine: number;
  crowd: number;
}

/** Each crowd recording and the average loudness it is set to. */
const RECORDINGS = {
  murmurNear: [murmurNear, 0.07],
  murmurFar: [murmurFar, 0.1],
  excited: [excited, 0.15],
  cheer: [cheer, 0.2],
  cheerSmall: [cheerSmall, 0.18],
  roar: [roar, 0.27],
  claps: [claps, 0.13],
  gasp: [gasp, 0.13],
  groan: [groan, 0.19],
} as const;
type Clip = keyof typeof RECORDINGS;

/** The balance between the two groups, before the player's volume sliders. */
const MIX = { machine: 1.8, crowd: 0.7 };

const RATE = 44100;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Every sound in the game. The bat and the crowd are real recordings (see
 * sounds/SOURCES.md), built into the page so they work offline. The machine is
 * made from scratch with Web Audio.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private machine!: GainNode;
  private crowd!: GainNode;
  /** The finished sound, exactly as sent to the speakers. */
  output!: AudioNode;
  private noise: AudioBuffer;
  private rollGain!: GainNode;
  private rollTone!: BiquadFilterNode;
  private murmurGain: GainNode | null = null;
  private excitedGain: GainNode | null = null;
  /** Sounds sent here come back as an echo off the far stands. */
  private echo!: ConvolverNode;
  private crackClip: AudioBuffer | null = null;
  /** When the next round of rhythmic clapping starts, in audio time. */
  private nextClap = 0;
  private excitement = 0;
  private clips: Partial<Record<Clip, AudioBuffer>> = {};
  private ready: Promise<void>;
  private volumes: Volumes = { machine: 0.8, crowd: 0.7 };

  constructor() {
    this.noise = new AudioBuffer({ numberOfChannels: 1, length: RATE * 2, sampleRate: RATE });
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    // Unpacking takes a moment, so it starts while the menu is showing.
    this.ready = this.load();
  }

  /** Browsers only allow sound after a key press or click, so call this from one. */
  start() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
    const limiter = ctx.createDynamicsCompressor();
    // Slow enough to let the first snap of the bat through untouched.
    limiter.threshold.value = -5;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.006;
    // Rounds off any peak the limiter is too slow to catch, instead of letting it crackle.
    const room = 4;
    const scale = ctx.createGain();
    scale.gain.value = 1 / room;
    const soft = ctx.createWaveShaper();
    soft.curve = Float32Array.from({ length: 4097 }, (_, i) => {
      const x = (i / 2048 - 1) * room;
      const over = Math.abs(x) - 0.7;
      return over <= 0 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh(over / 0.28));
    });
    limiter.connect(scale).connect(soft).connect(ctx.destination);
    this.output = soft;
    this.machine = ctx.createGain();
    this.crowd = ctx.createGain();
    this.machine.connect(limiter);
    this.crowd.connect(limiter);
    this.echo = ctx.createConvolver();
    this.echo.buffer = this.makeEcho(ctx);
    this.echo.connect(this.crowd);
    this.applyVolumes();

    // Rolling ball: a constant rumble whose loudness and pitch follow the ball.
    const roll = ctx.createBufferSource();
    roll.buffer = this.noise;
    roll.loop = true;
    this.rollTone = ctx.createBiquadFilter();
    this.rollTone.type = 'bandpass';
    this.rollTone.Q.value = 0.9;
    this.rollGain = ctx.createGain();
    this.rollGain.gain.value = 0;
    roll.connect(this.rollTone).connect(this.rollGain).connect(this.machine);
    roll.start();

    void this.ready.then(() => this.startMurmur());
  }

  /** Volumes from 0 to 1. */
  setVolumes(v: Volumes) {
    this.volumes = v;
    if (this.ctx) this.applyVolumes();
  }

  private applyVolumes() {
    // Squared, so the slider feels even to the ear.
    this.machine.gain.setTargetAtTime(MIX.machine * this.volumes.machine ** 2, this.ctx!.currentTime, 0.02);
    this.crowd.gain.setTargetAtTime(MIX.crowd * this.volumes.crowd ** 2, this.ctx!.currentTime, 0.02);
  }

  pause() {
    void this.ctx?.suspend();
  }

  // Building blocks

  private envelope(at: number, peak: number, decay: number, attack = 0.001) {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    g.connect(this.machine);
    return g;
  }

  private tone(freq: number, peak: number, decay: number, delay = 0, type: OscillatorType = 'sine', slideTo = freq) {
    const ctx = this.ctx!;
    const at = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (slideTo !== freq) o.frequency.exponentialRampToValueAtTime(slideTo, at + decay);
    o.connect(this.envelope(at, peak, decay));
    o.start(at);
    o.stop(at + decay + 0.05);
  }

  private hiss(freq: number, q: number, peak: number, decay: number, delay = 0) {
    const ctx = this.ctx!;
    const at = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    s.connect(f).connect(this.envelope(at, peak, decay));
    s.start(at, Math.random());
    s.stop(at + decay + 0.05);
  }

  // Machine sounds

  /** Coil thump and the plunger hitting its stop. */
  solenoid() {
    if (!this.ctx) return;
    // Kept low and dull, so it never covers the crack of the bat.
    this.tone(130, 0.4, 0.07, 0, 'sine', 55);
    this.hiss(650, 1.4, 0.22, 0.035);
    this.tone(90, 0.16, 0.06, 0.13, 'triangle', 60);
  }

  /** The crack of the bat. `speed` is how fast the ball came off it. */
  crack(speed: number) {
    if (!this.ctx || !this.crackClip) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.crackClip;
    s.playbackRate.value = rand(0.93, 1.06);
    const g = this.ctx.createGain();
    // Already the loudest machine sound, so it only gets a little of the machine boost.
    g.gain.value = (1.15 / MIX.machine) * (0.5 + 0.9 * Math.min(1, speed / 26));
    s.connect(g).connect(this.machine);
    s.start();
  }

  /** Adds the slap of the crack coming back off the stands, each echo duller than the hit itself. */
  private withSlap(dry: AudioBuffer) {
    const rate = dry.sampleRate;
    const from = dry.getChannelData(0);
    const out = new AudioBuffer({ numberOfChannels: 2, length: Math.ceil(0.7 * rate), sampleRate: rate });
    for (let ch = 0; ch < 2; ch++) {
      const d = out.getChannelData(ch);
      d.set(from);
      for (const [delay, level] of [[0.083 + ch * 0.011, 0.3], [0.171 - ch * 0.014, 0.2], [0.297 + ch * 0.019, 0.1], [0.46, 0.05]]) {
        let low = 0;
        const start = Math.floor(delay * rate);
        for (let i = 0; i < from.length; i++) {
          low += 0.22 * (from[i] - low);
          d[start + i] += low * level;
        }
      }
    }
    return out;
  }

  /** Ball against a rail or the ramp. */
  bump(speed: number) {
    if (!this.ctx) return;
    const v = Math.min(1, speed / 22);
    this.tone(180, 0.55 * v, 0.08, 0, 'sine', 90);
    this.hiss(1400, 1, 0.4 * v, 0.03);
  }

  /** Steel plate knocked back, then clacking shut. */
  flap(speed: number) {
    if (!this.ctx) return;
    const v = 0.5 + Math.min(0.5, speed / 30);
    for (const [f, p] of [[410, 0.4], [1130, 0.3], [1890, 0.2], [2870, 0.12]]) this.tone(f, p * v, 0.16);
    this.hiss(1700, 0.8, 0.8 * v, 0.045);
    this.hiss(1300, 1, 0.3 * v, 0.03, 0.17);
    this.tone(390, 0.12 * v, 0.08, 0.17);
  }

  /** Struck chime; the overtones of a real bell don't line up neatly. */
  private bell(freq: number, delay: number, peak = 0.3) {
    for (const [ratio, level, decay] of [[1, 1, 1.5], [2.76, 0.5, 0.8], [5.4, 0.26, 0.4], [8.93, 0.12, 0.2]])
      this.tone(freq * ratio, peak * level, decay, delay);
    this.hiss(5200, 1.5, peak * 0.5, 0.012, delay);
  }

  /** One chime per base. */
  chimes(bases: number) {
    if (!this.ctx) return;
    const notes = [659, 784, 988, 1319];
    for (let i = 0; i < bases; i++) this.bell(notes[i], 0.09 + i * 0.16);
  }

  homeRunBells(grand: boolean) {
    if (!this.ctx) return;
    const tune = [659, 784, 988, 1319, 988, 1319, 1568, 1319, 1568, 1976];
    tune.forEach((n, i) => this.bell(n, 0.1 + i * 0.13, 0.26));
    if (grand) tune.forEach((n, i) => this.bell(n, 1.6 + i * 0.11, 0.26));
  }

  /** Relay and stepper, for strikes and outs. */
  relay(steps: number) {
    if (!this.ctx) return;
    for (let i = 0; i < steps; i++) {
      this.hiss(2300, 2, 0.35, 0.018, i * 0.075);
      this.tone(240, 0.2, 0.035, i * 0.075, 'square', 150);
    }
  }

  outBuzz() {
    if (!this.ctx) return;
    this.tone(118, 0.16, 0.34, 0.08, 'sawtooth', 104);
    this.tone(121, 0.13, 0.34, 0.08, 'square', 107);
  }

  reelClick() {
    if (!this.ctx) return;
    this.hiss(1500, 2, 0.5, 0.022);
    this.tone(320, 0.22, 0.04, 0, 'triangle', 190);
    this.hiss(900, 2, 0.25, 0.03, 0.05);
  }

  /** Call every frame with the speed of a ball that is rolling, or 0. */
  roll(speed: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.rollGain.gain.setTargetAtTime(Math.min(0.55, 0.035 * speed ** 0.9), t, 0.02);
    this.rollTone.frequency.setTargetAtTime(170 + speed * 26, t, 0.03);
    this.keepClapping(t);
  }

  // Crowd

  /** How worked up the crowd is, 0 to 1. The chatter swells, then turns into cheering. */
  setExcitement(level: number) {
    this.excitement = level;
    if (!this.ctx || !this.murmurGain || !this.excitedGain) return;
    const t = this.ctx.currentTime;
    this.murmurGain.gain.setTargetAtTime(0.9 + 0.4 * level, t, 0.6);
    this.excitedGain.gain.setTargetAtTime(1.2 * level ** 1.3, t, 0.6);
  }

  /** With two or more runners on, the crowd claps along now and then. */
  private keepClapping(t: number) {
    if (this.excitement < 0.5) {
      this.nextClap = t + 1.2;
      return;
    }
    if (t < this.nextClap) return;
    this.nextClap = t + 7;
    this.playClip('claps', 0.7 + 0.5 * this.excitement, 0);
  }

  /** `size` from 0 to 1. */
  cheer(size: number) {
    if (size > 0.85) {
      this.playClip('roar', 1, 0.05, 0.15);
      this.playClip('cheer', 0.6, 1.8, 0.15); // a second wave
    } else this.playClip(size < 0.4 ? 'cheerSmall' : 'cheer', 0.6 + 0.5 * size, 0.05, 0.15);
  }

  groan(level = 1) {
    this.playClip('groan', level, 0.08, 0.6);
  }

  /** The "ohh" as a ball leaves the bat, before anyone knows where it's going. */
  gasp() {
    this.playClip('gasp', 0.6, 0.04, 0.6);
  }

  /** A short ballpark organ run between innings. */
  organ() {
    if (!this.ctx) return;
    const tune: [number, number, number][] = [[262, 0, 0.16], [330, 0.18, 0.16], [392, 0.36, 0.16], [330, 0.54, 0.16], [440, 0.72, 0.16], [392, 0.9, 0.16], [523, 1.08, 0.7]];
    for (const [f, delay, length] of tune)
      for (const [ratio, level] of [[1, 0.1], [2, 0.07], [3, 0.035], [4, 0.03], [1.25, length > 0.5 ? 0.06 : 0]]) {
        if (!level) continue;
        const at = this.ctx.currentTime + 0.5 + delay;
        const o = this.ctx.createOscillator();
        o.frequency.value = f * ratio;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(level, at + 0.012);
        g.gain.setValueAtTime(level, at + length);
        g.gain.linearRampToValueAtTime(0, at + length + 0.05);
        o.connect(g).connect(this.crowd);
        o.start(at);
        o.stop(at + length + 0.1);
      }
  }

  /** `echo` is how much of the clip also comes back off the stands. */
  private playClip(name: Clip, level: number, delay: number, echo = 0) {
    const buffer = this.clips[name];
    if (!this.ctx || !buffer) return;
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = rand(0.95, 1.05); // never quite the same twice
    const g = this.ctx.createGain();
    g.gain.value = level;
    s.connect(g).connect(this.crowd);
    if (echo) {
      const send = this.ctx.createGain();
      send.gain.value = echo;
      g.connect(send).connect(this.echo);
    }
    s.start(this.ctx.currentTime + delay);
  }

  private async load() {
    const ctx = new OfflineAudioContext(2, 1, RATE);
    // Unpacked by hand rather than fetched, so it also works from a double-clicked file.
    const decode = (dataUrl: string) => ctx.decodeAudioData(Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer);
    const names = Object.keys(RECORDINGS) as Clip[];
    await Promise.all([
      decode(crack).then((b) => (this.crackClip = this.withSlap(b))),
      ...names.map(async (n) => {
        const [data, loudness] = RECORDINGS[n];
        this.clips[n] = this.level(await decode(data), loudness);
      }),
    ]);
  }

  private startMurmur() {
    const ctx = this.ctx!;
    const play = (...names: Clip[]) => {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.crowd);
      for (const n of names) {
        const s = ctx.createBufferSource();
        s.buffer = this.seamless(this.clips[n]!, 1);
        s.loop = true;
        s.connect(g);
        s.start();
      }
      return g;
    };
    // Two loops of different lengths, so the pattern takes over a minute to repeat.
    this.murmurGain = play('murmurNear', 'murmurFar');
    this.excitedGain = play('excited');
    this.setExcitement(this.excitement);
  }

  /** Blends the end of a recording into its start, so it loops without a seam. */
  private seamless(b: AudioBuffer, seconds: number) {
    const n = Math.floor(seconds * b.sampleRate);
    const trim = Math.floor(0.06 * b.sampleRate); // MP3s can start and end with a little silence
    const length = b.length - 2 * trim - n;
    const out = new AudioBuffer({ numberOfChannels: b.numberOfChannels, length, sampleRate: b.sampleRate });
    for (let ch = 0; ch < b.numberOfChannels; ch++) {
      const from = b.getChannelData(ch).subarray(trim, b.length - trim);
      const to = out.getChannelData(ch);
      to.set(from.subarray(0, length));
      for (let i = 0; i < n; i++) to[i] = from[i] * Math.sqrt(i / n) + from[length + i] * Math.sqrt(1 - i / n);
    }
    return out;
  }

  /** Sets a clip's average loudness and catches stray peaks. */
  private level(b: AudioBuffer, rms: number) {
    let sum = 0;
    for (let ch = 0; ch < 2; ch++) for (const v of b.getChannelData(ch)) sum += v * v;
    const k = rms / Math.sqrt(sum / (2 * b.length) || 1);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * k);
    }
    return b;
  }

  /** Echo of a big open ballpark. */
  private makeEcho(ctx: AudioContext) {
    const length = 2.2;
    const b = ctx.createBuffer(2, length * ctx.sampleRate, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / ctx.sampleRate;
        // The longer it lasts the duller it gets, as air soaks up the highs.
        low += (0.1 + 0.4 * Math.exp(-t * 3)) * (rand(-1, 1) - low);
        d[i] = t < 0.02 ? 0 : low * Math.exp(-t / 0.5);
      }
    }
    return b;
  }
}
