import FILES from './files.json';
import { SOUNDS, type Layer, type Sound as Entry } from './sounds';

const BASE = 'assets/sound/',
  /** At most this many at once */ VOICES = 32,
  /** dB and share of the pitch that no two are the same by */ UNEVEN = 2,
  DETUNE = 0.06,
  /** The mix never gets louder than this: -1 dB */ TOP = 0.89,
  /** s in which everything stops */ FADE = 0.03,
  /** Slower than this it would only be a rumble */ SLOWEST = 0.25;

/** Where something is heard. */
export interface Spot {
  /** -1 left .. 1 right */ side?: number;
  /** 0..1, from how far away */ near?: number;
  /** Behind a wall */ dull?: boolean;
  /** 0..1 how hard */ power?: number;
  /** s from now that it should be loudest. 0: starts now */ until?: number;
}
interface Voice {
  name: string;
  /** All layers of one hit have the same */ turn: number;
  src: AudioBufferSourceNode;
  gain: GainNode;
  loud: number;
  from: number;
  end: number;
}
/** What was played, for the checks and for whoever wonders. */
export interface Played {
  name: string;
  file: string;
  at: number;
  loudest: number;
  side: number;
  loud: number;
}
const dB = (x: number) => 10 ** (x / 20);

/** Plays what sounds.ts lists. It knows nothing about the game, and the game nothing about it. */
export class Mixer {
  readonly log: Played[] = [];
  gore = 2;
  /** The game runs this much slower */ speed = 1;
  private bank = new Map<string, { data: AudioBuffer; file: string; peak: number }[]>();
  private voices: Voice[] = [];
  private last = new Map<string, number>(); // which version was played last
  private when = new Map<string, number>(); // and when
  private turn = 0;
  private seed = 4711; // its own, so that the game is the same with sound and without
  private out!: GainNode;
  private groups!: Record<Entry['group'], GainNode>;
  private level = 1;

  /** ctx: where it plays. Browsers only allow one after a click or a key, so in the game it comes later. */
  constructor(private ctx?: BaseAudioContext) {
    if (ctx) this.wire(ctx);
  }
  get running() {
    return this.ctx?.state === 'running';
  }
  /** Call it from inside a click or a key. */
  start() {
    if (!this.ctx) this.wire((this.ctx = new AudioContext({ latencyHint: 'interactive' })));
    if (!this.running) void (this.ctx as AudioContext).resume();
  }
  /** groups > limiter > ceiling > volume. The limiter also makes everything about 4 dB louder; sounds.ts counts on that. */
  private wire(c: BaseAudioContext) {
    const limit = new DynamicsCompressorNode(c, { threshold: -9, knee: 6, ratio: 12, attack: 0.002, release: 0.12 }),
      top = new WaveShaperNode(c, { curve: ceiling() });
    this.out = new GainNode(c, { gain: this.level });
    limit.connect(top).connect(this.out).connect(c.destination);
    const group = () => {
      const g = new GainNode(c);
      g.connect(limit);
      return g;
    };
    this.groups = { blows: group(), bodies: group(), place: group() };
  }
  /** 0..1 */
  set volume(v: number) {
    this.level = v * v; // half of the slider sounds half as loud
    if (!v) this.hush();
    if (this.ctx) this.out.gain.setTargetAtTime(this.level, this.ctx.currentTime, 0.02);
  }
  /** Fetches and unpacks everything, blows first. Works before anything may be played. */
  async load(base = BASE, files: Record<string, { file: string; peak: number }[]> = FILES) {
    const c = new OfflineAudioContext(1, 1, 48000);
    await Promise.all(
      Object.entries(files).map(async ([of, list]) => {
        const all = await Promise.all(
          list.map(async ({ file, peak }) => {
            try {
              const r = await fetch(base + file);
              if (!r.ok) throw new Error(String(r.status));
              return { data: await c.decodeAudioData(await r.arrayBuffer()), file, peak };
            } catch (e) {
              console.warn(`No sound from ${file}: ${(e as Error).message}`);
            }
          }),
        );
        this.bank.set(
          of,
          all.filter(x => !!x),
        );
      }),
    );
  }
  private r() {
    return (this.seed = (this.seed * 48271) % 2147483647) / 2147483647;
  }
  private uneven(a: number) {
    return (this.r() * 2 - 1) * a;
  }
  /** now: only for a mix that is not played but written to a file */
  play(name: string, at: Spot = {}, now = this.ctx?.currentTime ?? 0) {
    const s = SOUNDS[name];
    if (!s || !this.ctx || !this.level) return;
    this.voices = this.voices.filter(v => v.end > now);
    if (s.ends) for (const v of this.voices) if (s.ends.includes(v.name)) this.stop(v, now);
    if (!s.layers.length || now - (this.when.get(name) ?? -9) < s.gap) return;
    if (new Set(this.voices.filter(v => v.name === name).map(v => v.turn)).size >= s.most) return;
    this.when.set(name, now);
    this.turn++;
    const even = this.uneven(UNEVEN),
      pitch = 1 + this.uneven(DETUNE);
    for (const l of s.layers)
      if ((l.gore ?? 0) <= this.gore && (l.often === undefined || this.r() < l.often)) this.layer(name, s, l, at, now, even, pitch);
    if (s.duck) {
      const g = this.groups.place.gain;
      g.setTargetAtTime(dB(-s.duck), now, 0.01);
      g.setTargetAtTime(1, now + 0.2, 0.15);
    }
  }
  private layer(name: string, s: Entry, l: Layer, at: Spot, now: number, even: number, detune: number) {
    const all = this.bank.get(l.of);
    if (!all?.length) return;
    // never the same one twice in a row
    const was = this.last.get(l.of) ?? -1,
      i = was < 0 || all.length < 2 ? Math.floor(this.r() * all.length) : (was + 1 + Math.floor(this.r() * (all.length - 1))) % all.length,
      { data, file, peak } = all[i],
      loud = dB(l.loud + even - 8 * (1 - (at.power ?? 1))) * (at.near ?? 1);
    this.last.set(l.of, i);
    if (loud < 0.002) return;
    if (this.voices.length >= VOICES) {
      const quiet = this.voices.reduce((a, b) => (b.loud < a.loud ? b : a));
      if (quiet.loud > loud) return;
      this.stop(quiet, now);
    }
    const c = this.ctx!,
      rate = (l.pitch ?? 1) * detune * Math.max(SLOWEST, this.speed),
      // so that it is loudest in time; if it is too late for that, the beginning is left out
      wait = (at.until ?? 0) / this.speed - (at.until ? peak / rate : 0),
      from = now + Math.max(0, wait),
      skip = Math.max(0, -wait) * rate,
      src = new AudioBufferSourceNode(c, { buffer: data, playbackRate: rate }),
      gain = new GainNode(c, { gain: loud }),
      side = at.side ?? 0;
    let end: AudioNode = src;
    if (at.dull) end = end.connect(new BiquadFilterNode(c, { type: 'lowpass', frequency: 700 }));
    end
      .connect(gain)
      .connect(new StereoPannerNode(c, { pan: side }))
      .connect(this.groups[s.group]);
    src.start(from, skip);
    this.voices.push({ name, turn: this.turn, src, gain, loud, from, end: from + (data.duration - skip) / rate });
    this.log.push({ name, file, at: from, loudest: from + Math.max(0, peak - skip) / rate, side, loud });
    if (this.log.length > 400) this.log.splice(0, 200);
  }
  private stop(v: Voice, now: number) {
    v.gain.gain.setTargetAtTime(0, now, FADE / 5);
    v.src.stop(v.from > now ? now : now + FADE);
    this.voices.splice(this.voices.indexOf(v), 1);
  }
  /** Silence, now: pause, another mode, a hidden tab. */
  hush() {
    if (this.voices.length) for (const v of [...this.voices]) this.stop(v, this.ctx!.currentTime);
  }
  /** How many are playing. */
  get busy() {
    const now = this.ctx?.currentTime ?? 0;
    return this.voices.filter(v => v.end > now).length;
  }
}
/** Straight up to .7, then bent so that it never gets over the top. */
function ceiling() {
  const a = new Float32Array(2049),
    k = 0.7;
  for (let i = 0; i < a.length; i++) {
    const x = i / 1024 - 1,
      y = Math.abs(x);
    a[i] = Math.sign(x) * (y < k ? y : k + (TOP - k) * Math.tanh((y - k) / (TOP - k)));
  }
  return a;
}
