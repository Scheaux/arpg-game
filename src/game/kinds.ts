import { HERS, Style, THEIRS } from './stride';

/** One way of striking: s, and the clip it is made from. */
export interface Strike {
  clip: string;
  /** Until then he turns with her */ aim: number;
  hit: number;
  end: number;
  /** One long step into it: from, to, m */ lunge: number[];
  /** [s, s of the clip] */ keys: number[][];
  /** How far it gets, m, how wide, degrees to either side, and what it takes out of her 100 */ reach: number;
  arc: number;
  damage: number;
  /** m/s she is thrown back, on top of what every hit does */ push?: number;
  /** Heard s before it hits, as `swipe` */ warn?: number;
}
/** A bearing: what he looks like while he stands, and while he walks. */
export interface Stance {
  idle: string;
  /** This arm stays as it is while he walks */ keeps?: 'l' | 'r';
}
/** What somebody is. Everything he does by himself is in the file of his mind. */
export interface Kind {
  id: string;
  /** Above his health */ name: string;
  hp: number;
  walk: string;
  /** Faster than a walk */ run?: string;
  style: Style;
  stances: Record<string, Stance>;
  strikes: Strike[];
  /** Every other one of them limps on the other leg */ limps?: boolean;
  /** How different from each other they are, 0..1 */ own: number;
  /** He is alive: he does not go on without an arm or a leg, and does not come back */ mortal?: boolean;
  /** and has blood she can live on */ person?: boolean;
  /** m/s of knock it takes to stop him in the middle of a strike */ steady?: number;
  /** Which sounds his events make, instead of a thrall's */ voice?: Record<string, string>;
}

export const THRALL: Kind = {
  id: 'thrall',
  name: 'Crypt Thrall',
  hp: 300,
  walk: 'Zombie_Walk_Fwd_Loop',
  style: THEIRS,
  stances: { '': { idle: 'Zombie_Idle_Loop' } },
  strikes: [
    {
      clip: 'Zombie_Scratch',
      aim: 0.36,
      hit: 0.6,
      end: 1.5,
      lunge: [0.44, 0.64, 0.38],
      keys: [
        [0, 0.12],
        [0.5, 0.5],
        [0.62, 0.62],
        [0.72, 0.72],
        [0.9, 0.95],
        [1.5, 1.72],
      ],
      reach: 1.2,
      arc: 40,
      damage: 14,
    },
  ],
  limps: true,
  own: 1,
};

/** Somebody with two good legs. The clip decides how long his steps are. */
const SOUND: Style = {
  ...HERS,
  steps: 0,
  at: 1.4,
  stand: 0.2,
  bounce: 0.8,
  lift: 0.9,
  back: 0,
  brake: 9,
  halt: [0.26, 0.3, 0.06],
  dip: 0.03,
};
const LIVE = { mortal: true, person: true, own: 0.35, style: SOUND, walk: 'Walk_Loop', run: 'Jog_Fwd_Loop' },
  /** He says what there is to say (story/lines.ts): noticing her makes no noise */ MAN = {
    notice: '',
    claw: 'huff',
    grunt: 'ugh',
    die: 'yell',
    swipe: 'sword',
  };

export const GUARD: Kind = {
  ...LIVE,
  id: 'guard',
  name: 'Guard of the Vigil',
  hp: 240,
  stances: {
    '': { idle: 'Idle_FoldArms_Loop' },
    torch: { idle: 'Idle_Torch_Loop', keeps: 'l' },
    low: { idle: 'Idle_Loop' },
    ready: { idle: 'Sword_Idle', keeps: 'r' },
  },
  strikes: [
    // by the collar: it hardly hurts
    {
      clip: 'Punch_Jab',
      aim: 0.2,
      hit: 0.46,
      end: 1.15,
      lunge: [0.1, 0.44, 0.5],
      keys: [
        [0, 0],
        [0.14, 0.07],
        [0.46, 0.23],
        [0.8, 0.4],
        [1.15, 0.8],
      ],
      reach: 1.25,
      arc: 45,
      damage: 4,
      warn: 0.1,
    },
    // from below his right side up across her
    {
      clip: 'Cut_A',
      aim: 0.4,
      hit: 0.6,
      end: 1.45,
      lunge: [0.3, 0.62, 0.75],
      keys: [
        [0, 0],
        [0.44, 0.17],
        [0.6, 0.245],
        [0.7, 0.36],
        [0.86, 0.52],
        [1.45, 1.3],
      ],
      reach: 1.75,
      arc: 50,
      damage: 16,
    },
    // back the other way
    {
      clip: 'Cut_B',
      aim: 0.44,
      hit: 0.66,
      end: 1.55,
      lunge: [0.34, 0.66, 0.75],
      keys: [
        [0, 0],
        [0.48, 0.16],
        [0.66, 0.27],
        [0.78, 0.4],
        [0.95, 0.62],
        [1.55, 1.45],
      ],
      reach: 1.75,
      arc: 55,
      damage: 18,
    },
  ],
  voice: MAN,
};
