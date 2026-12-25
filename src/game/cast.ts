import { type Material, Object3D, Matrix4, Sprite, Vector3 } from 'three/webgpu';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { ClipBank } from '../anim/pose';
import { cleaver, lantern, paper, pistol, spade, sword, torch } from '../fx/arms';
import { type CharTextures, GARBS, GUARDS, type Garb, livingMaterials, thrallMaterials } from '../fx/characters';
import { bodyUniforms, sharedUniforms } from '../fx/materials';
import { Fire, flame } from '../looks/kit';
import { Enemy } from './Enemy';
import { Folk } from './folk';
import { Held, fixed, socket } from './held';
import { Inquisitor } from './inquisitor';
import { Keeper, openGrave } from './keeper';
import { BEAST, GUARD, FOLK, INQUISITOR, KEEPER, type Kind, THRALL } from './kinds';
import { type World, bindMaterials } from './World';

/** Somebody who is there: what he is, where, and which way he looks. */
export interface Role {
  who: keyof typeof ROLES;
  at: [x: number, z: number, yaw: number];
  /** Those with the same number belong together */ band?: number;
  torch?: boolean;
  /** m above the ground */ up?: number;
  /** What he has in his hands */ has?: 'paper' | 'lantern' | 'cleaver';
}
/** Everybody there can be: his kind, his model in public/assets, and what he wears. */
export const ROLES = {
  thrall: { kind: THRALL, file: 'thrall' },
  guard: { kind: GUARD, file: 'guard', garb: GUARDS },
  beast: { kind: BEAST, file: 'beast', garb: GARBS.beast },
  keeper: { kind: KEEPER, file: 'keeper', garb: GARBS.keeper },
  inquisitor: { kind: INQUISITOR, file: 'inquisitor', garb: GARBS.inquisitor },
  hangman: { kind: FOLK.hangman, file: 'hangman', garb: GARBS.hangman },
  oldwoman: { kind: FOLK.oldwoman, file: 'oldwoman', garb: GARBS.oldwoman },
  clerk: { kind: FOLK.clerk, file: 'clerk', garb: GARBS.clerk },
  locksmith: { kind: FOLK.locksmith, file: 'locksmith', garb: GARBS.locksmith },
  lookout: { kind: FOLK.lookout, file: 'lookout', garb: GARBS.lookout },
  buried: { kind: FOLK.buried, file: 'keeper', garb: GARBS.keeper },
  reader: { kind: FOLK.reader, file: 'inquisitor', garb: GARBS.inquisitor },
  hanged: { kind: FOLK.hanged, file: 'farmer', garb: GARBS.farmer },
  hanged2: { kind: FOLK.hanged2, file: 'pilgrim', garb: GARBS.pilgrim },
  farmer: { kind: FOLK.farmer, file: 'farmer', garb: GARBS.farmer },
  pilgrim: { kind: FOLK.pilgrim, file: 'pilgrim', garb: GARBS.pilgrim },
  widow: { kind: FOLK.widow, file: 'widow', garb: GARBS.widow },
} satisfies Record<string, { kind: Kind; file: string; garb?: Garb }>;
const roleOf = (r: Pick<Role, 'who'>): { kind: Kind; file: string; garb?: Garb } => ROLES[r.who];
export const filesOf = (cast: Pick<Role, 'who'>[]) => [...new Set(cast.map(r => roleOf(r).file))];
export const lives = (cast: Role[]) => cast.some(r => roleOf(r).kind.mortal);

/** Something that burns and is carried around: its flame, and its place among the lights of the level. */
interface Lit {
  held: Held;
  who: Enemy;
  flame: Sprite;
  light?: { p: Vector3; i: number };
  full: number;
  y: number;
  size: number;
  /** Whether it burns at all right now */ on: () => boolean;
}
const v = new Vector3();

/** Everything anybody can hold, for getting its shaders ready */
export const THINGS = [sword, torch, pistol, spade, lantern, paper, cleaver];
/** Puts people into their clothes and things into their hands. */
export class Cast {
  private looks = new Map<Garb | undefined, (n: string) => Material>();
  lit: Lit[] = [];
  /** Where they are put, and what they drop: world.here */ private scene: Object3D = new Object3D();
  constructor(
    private bank: ClipBank,
    private tex: CharTextures,
    /** By the name of the file. More may come later */ readonly models: Record<string, Object3D>,
  ) {
    if (bank.clips.has('Sword_Regular_A_Rec')) {
      bank.join('Cut_A', 'Sword_Regular_A', 'Sword_Regular_A_Rec');
      bank.join('Cut_B', 'Sword_Regular_B', 'Sword_Regular_B_Rec');
      bank.mirror('OverhandThrow', 'OverhandThrow_L');
      bank.mirror('Pistol_Shoot', 'Pistol_Shoot_L');
      bank.join('Leap', 'NinjaJump_Start', 'NinjaJump_Land');
    }
  }
  /** Somewhere else, with other people. */
  enter(here: Object3D) {
    this.scene = here;
    this.lit = [];
    this.keeper = undefined;
  }
  /** Somebody in his clothes who is nobody: to get his shaders ready before he is needed. */
  sample(who: Role['who']) {
    const root = clone(this.models[ROLES[who].file]);
    bindMaterials(root, this.look({ who }), bodyUniforms());
    return root;
  }
  /** One set of materials for all who wear the same, for as long as the game runs. */
  look(r: Pick<Role, 'who'>) {
    const { garb } = roleOf(r);
    let l = this.looks.get(garb);
    if (!l) {
      l = garb ? livingMaterials(sharedUniforms(), this.tex, garb) : thrallMaterials(sharedUniforms(), this.tex);
      this.looks.set(garb, l);
    }
    return l;
  }
  make(r: Role, nth: number) {
    const { kind, file } = roleOf(r),
      root = clone(this.models[file]),
      e = new Enemy(this.bank, root, nth, kind);
    e.home.set(r.at[0], r.up ?? 0, r.at[1]);
    e.homeYaw = r.at[2];
    e.look = this.look(r);
    e.band = r.band ?? -1;
    bindMaterials(root, e.look, e.u);
    if (kind.id === 'guard' || kind.id === 'inquisitor') {
      e.hands = { r: socket(e.rig, 'r'), l: socket(e.rig, 'l', new Vector3(0.05, 0.25, 1)) };
      // the mouth of the scabbard, see man() in tools/build-characters.mjs
      const up = new Vector3(-0.1, 1, 0.42).normalize(),
        z = new Vector3(1, 0, 0).addScaledVector(up, -up.x).normalize(),
        x = new Vector3().crossVectors(up, z);
      e.belt = fixed(e.rig, 'pelvis', new Matrix4().makeBasis(x, up.clone().negate(), z.clone().negate()).setPosition(0.186, 1.1, 0.022));
      e.held.sword = new Held(this.scene, sword(), e.belt, 0.85);
      if (r.torch) this.burn(e, (e.held.torch = new Held(this.scene, torch(), e.hands.l, 0.5, 0.03)), 0.26, 13);
    }
    if (kind.id === 'inquisitor') {
      // his pistol is at the other hip
      const hip = fixed(e.rig, 'pelvis', new Matrix4().makeRotationZ(-Math.PI / 2 - 0.3).setPosition(-0.2, 1.06, 0.05));
      e.held.pistol = new Held(this.scene, pistol(), hip, 0.3);
    }
    if (r.has) {
      if (!e.hands.r) e.hands = { r: socket(e.rig, 'r'), l: socket(e.rig, 'l') };
      const thing = { paper, lantern, cleaver }[r.has]();
      const held = (e.held[r.has] = new Held(
        this.scene,
        thing,
        r.has === 'cleaver' ? e.hands.r : e.hands.l,
        { paper: 0.22, lantern: 0.27, cleaver: 1.05 }[r.has],
        r.has === 'lantern' ? 0.06 : 0.02,
      ));
      if (r.has === 'lantern') {
        held.hangs = true;
        this.burn(e, held, 0.12, 15);
      }
    }
    if (kind.id === 'keeper') {
      e.hands = { r: socket(e.rig, 'r'), l: socket(e.rig, 'l') };
      e.held.spade = new Held(this.scene, spade(), e.hands.r, 1.05);
      // it stands beside him while he digs
      const by = new Object3D();
      by.position.set(r.at[0] + Math.sin(r.at[2] + 1.25) * 0.75, 0.272, r.at[1] + Math.cos(r.at[2] + 1.25) * 0.75);
      this.scene.add(by, openGrave(r.at[0] + Math.sin(r.at[2]) * 0.95, r.at[1] + Math.cos(r.at[2]) * 0.95));
      e.held.lantern = new Held(this.scene, lantern(), by, 0.27, 0.06);
      e.held.lantern.hangs = true;
      this.burn(e, e.held.lantern, 0.12, 15, () => e.held.lantern.thing.visible);
      this.burn(e, e.held.spade, 0.42, 26, () => this.keeper?.burning ?? false);
    }
    return e;
  }
  private keeper?: Keeper;
  /** Once there is a world: those with a name get a mind of their own. */
  wake(w: World) {
    for (const e of w.enemies) {
      if (e.kind.id === 'keeper') w.fight.minds.push((this.keeper = new Keeper(w, e)));
      else if (e.kind.id === 'inquisitor') w.fight.minds.push(new Inquisitor(w, e));
      else if (e.kind.id in FOLK) w.fight.minds.push(new Folk(e));
    }
  }
  /** Sets something in somebody's hand on fire. size: of the flame, m. i: how bright */
  burn(who: Enemy, held: Held, size: number, i: number, on = () => true) {
    const f = flame(size, [1, 0.42, 0.1], this.lit.length * 2.3 + 1);
    this.scene.add(f);
    this.lit.push({
      held,
      who,
      flame: f,
      light: Fire.here?.light(0, 1, 0, 0xff9040, i, i > 20 ? 10 : 7.5),
      full: i,
      y: held.thing.userData.burns,
      size,
      on,
    });
  }
  /** Before drawing: flames are where their torches are, and go out on the ground. */
  sync() {
    for (const l of this.lit) {
      const o = l.held.thing,
        there = o.visible && !l.who.gone && l.on();
      const k = there ? Math.min(1, Math.max(0, 1 - (l.held.loose - 1) / 3)) : 0;
      l.flame.visible = k > 0;
      if (l.light) l.light.i = l.full * k;
      if (!k) continue;
      o.updateWorldMatrix(true, false);
      v.set(0, l.y, 0).applyMatrix4(o.matrixWorld);
      l.flame.scale.set(l.size * 0.8 * k, l.size * 1.35 * k, 1);
      l.flame.position.copy(v).y += l.size * 0.5 * k;
      l.light?.p.copy(v).setY(Math.max(0.5, v.y + 0.15));
    }
  }
}
