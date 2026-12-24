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
  /** His feet stay on the ground, whatever the clip does */ stays?: boolean;
  /** It jumps: so high, m, for as long as `lunge` lasts */ leap?: number;
  /** What his legs do meanwhile, if it is not the same clip */ legs?: { clip: string; keys: number[][] };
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
  /** How little a blow moves him: 1 as anybody, less for somebody heavy */ heft?: number;
  /** With nothing left he goes down on his knees, and what then becomes of him is up to her */ yields?: boolean;
  /** How much stouter his arms and legs are than anybody's */ thick?: number;
  /** Degrees his back is bent, and how far his head is raised again */ hunch?: number[];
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

/** Two good hands, one of them for the lantern as long as there is one. His mind is in keeper.ts, and so is which strike is which. */
export const KEEPER: Kind = {
  ...LIVE,
  id: 'keeper',
  name: 'The Gravekeeper',
  hp: 1500,
  steady: 99,
  heft: 0.3,
  yields: true,
  own: 0,
  stances: {
    '': { idle: 'Sword_Idle', keeps: 'r' },
  },
  strikes: [
    // wide, from his right side across, and she flies
    {
      clip: 'Cut_B',
      aim: 0.42,
      hit: 0.72,
      end: 1.5,
      lunge: [0.45, 0.74, 0.7],
      keys: [
        [0, 0],
        [0.52, 0.15],
        [0.72, 0.27],
        [0.86, 0.42],
        [1.5, 1.4],
      ],
      reach: 2.35,
      arc: 105,
      damage: 20,
      push: 13,
      warn: 0.2,
    },
    // from overhead, slow, and then the spade is stuck
    {
      clip: 'Sword_Regular_C',
      stays: true,
      aim: 0.6,
      hit: 0.95,
      end: 2.55,
      lunge: [0.6, 0.95, 0.55],
      keys: [
        [0, 0.4],
        [0.55, 0.56],
        [0.78, 0.61],
        [0.95, 0.71],
        [2.0, 0.73],
        [2.55, 1.7],
      ],
      reach: 2.2,
      arc: 24,
      damage: 35,
      warn: 0.3,
    },
    // oil out of the lantern
    {
      clip: 'OverhandThrow_L',
      aim: 0.5,
      hit: 0.62,
      end: 1.35,
      lunge: [0, 1, 0],
      keys: [
        [0, 0],
        [0.62, 0.5],
        [1.35, 1.2],
      ],
      reach: 0,
      arc: 0,
      damage: 0,
      warn: 0.15,
    },
  ],
  voice: { ...MAN, notice: '' },
};

/** What the Chalice leaves of somebody. It does not come back, but there is nothing in it that she could drink. Its mind is in beasts.ts. */
export const BEAST: Kind = {
  id: 'beast',
  name: 'Beast',
  hp: 420,
  mortal: true,
  own: 0.6,
  steady: 1.4,
  style: { ...SOUND, bounce: 1, lift: 1.1 },
  walk: 'Crouch_Fwd_Loop',
  run: 'Jog_Fwd_Loop',
  stances: { '': { idle: 'Crouch_Idle_Loop' } },
  hunch: [34, 46],
  thick: 1.5,
  strikes: [
    {
      clip: 'Zombie_Scratch',
      aim: 0.26,
      hit: 0.42,
      end: 0.92,
      lunge: [0.28, 0.44, 0.6],
      keys: [
        [0, 0.2],
        [0.32, 0.5],
        [0.42, 0.62],
        [0.52, 0.76],
        [0.92, 1.3],
      ],
      reach: 1.5,
      arc: 50,
      damage: 12,
      warn: 0.12,
    },
    {
      clip: 'Zombie_Scratch_L',
      aim: 0.2,
      hit: 0.36,
      end: 1.0,
      lunge: [0.2, 0.38, 0.7],
      keys: [
        [0, 0.24],
        [0.26, 0.5],
        [0.36, 0.62],
        [0.46, 0.76],
        [1.0, 1.45],
      ],
      reach: 1.5,
      arc: 50,
      damage: 12,
      warn: 0.12,
    },
    // it crouches, and is upon her
    {
      clip: 'Zombie_Scratch',
      legs: {
        clip: 'Leap',
        keys: [
          [0, 0],
          [0.42, 0.24],
          [0.9, 0.62],
          [1.45, 1.1],
        ],
      },
      leap: 0.4,
      aim: 0.44,
      hit: 0.86,
      end: 1.5,
      lunge: [0.44, 0.88, 4.4],
      keys: [
        [0, 0.12],
        [0.42, 0.4],
        [0.74, 0.52],
        [0.86, 0.64],
        [1.0, 0.8],
        [1.5, 1.6],
      ],
      reach: 1.45,
      arc: 60,
      damage: 22,
      warn: 0.3,
    },
  ],
  voice: { notice: 'howl', claw: 'snarl', grunt: 'bark', die: 'howl' },
};

/** Those who do not fight. Their mind is in folk.ts. */
const folk = (id: string, name: string, she = false): Kind => ({
  ...LIVE,
  id,
  name,
  hp: 160,
  own: 0.2,
  stances: { '': { idle: 'Idle_Loop' }, arms: { idle: 'Idle_FoldArms_Loop' }, lamp: { idle: 'Idle_Loop' } },
  strikes: [],
  voice: she ? { ...MAN, grunt: 'gasp', die: 'gasp' } : MAN,
});
export const FOLK = {
  hangman: folk('hangman', 'The Hangman'),
  oldwoman: folk('oldwoman', 'The Old Woman', true),
  clerk: folk('clerk', 'The Clerk'),
  locksmith: folk('locksmith', 'The Locksmith', true),
  lookout: folk('lookout', 'The Lookout'),
  buried: folk('buried', 'The Gravekeeper'),
  reader: folk('reader', 'Inquisitor of the Vigil'),
  farmer: folk('farmer', 'Farmer'),
  // there is nothing left in them, and they do not make a sound
  hanged: { ...folk('hanged', 'Hanged'), person: false, voice: { grunt: '', die: '', notice: '' } },
  hanged2: { ...folk('hanged2', 'Hanged'), person: false, voice: { grunt: '', die: '', notice: '' } },
  pilgrim: folk('pilgrim', 'Pilgrim'),
  widow: folk('widow', 'Widow', true),
};

/** A sword in his right hand and one shot in his left. His mind is in inquisitor.ts, and so is which strike is which. */
export const INQUISITOR: Kind = {
  ...GUARD,
  id: 'inquisitor',
  name: 'Inquisitor of the Vigil',
  hp: 900,
  steady: 3.2,
  heft: 0.6,
  yields: true,
  own: 0,
  stances: { '': { idle: 'Idle_Loop' }, ready: { idle: 'Sword_Idle', keeps: 'r' } },
  strikes: [
    {
      ...GUARD.strikes[1],
      keys: [
        [0, 0],
        [0.44, 0.17],
        [0.6, 0.242],
        [0.7, 0.29],
        [0.84, 0.43],
        [0.98, 0.6],
        [1.45, 1.15],
      ],
    },
    GUARD.strikes[2],
    // one long step, point first
    {
      clip: 'Sword_Dash',
      aim: 0.66,
      hit: 0.95,
      end: 1.8,
      stays: true,
      lunge: [0.68, 0.97, 3.2],
      keys: [
        [0, 0],
        [0.32, 0.14],
        [0.7, 0.4],
        [0.95, 0.7],
        [1.12, 0.85],
        [1.8, 1.45],
      ],
      reach: 1.85,
      arc: 28,
      damage: 24,
      push: 5,
      warn: 0.22,
    },
    // he aims for as long as it takes to step aside
    {
      clip: 'Pistol_Shoot_L',
      aim: 0.72,
      hit: 0.95,
      end: 1.7,
      lunge: [0, 0.1, 0],
      keys: [
        [0, 0],
        [0.95, 0.001],
        [1.05, 0.12],
        [1.7, 0.6],
      ],
      reach: 13,
      arc: 4.5,
      damage: 30,
      push: 4,
      warn: 0.35,
    },
  ],
};
