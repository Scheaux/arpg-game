import {
  ACESFilmicToneMapping,
  Color,
  Frustum,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  Raycaster,
  Scene,
  SkeletonHelper,
  Vector2,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Ahead, forget as free } from './Ahead';
import { ClipBank } from './anim/pose';
import { loadCharTextures, taceMaterials } from './fx/characters';
import { Hair, solidOf } from './fx/Hair';
import { Mantle, netOf } from './fx/Mantle';
import { RED, YELLOW } from './fx/Outline';
import { Picture } from './fx/Picture';
import { HIP, Skirt, Worn } from './fx/Skirt';
import { Assassin, RUN } from './game/Assassin';
import { Cast, type Role, filesOf } from './game/cast';
import { type Enemy } from './game/Enemy';
import { HUNGER } from './game/hunger';
import { HURT } from './game/fall';
import { Target } from './game/Target';
import { DT, World, bindMaterials } from './game/World';
import { IMPALE } from './game/impale';
import { CutMode } from './CutMode';
import { Caption } from './Caption';
import { Lab } from './Lab';
import { type Entry, Menu, exit } from './Menu';
import { Settings } from './settings';
import { SkillBar } from './SkillBar';
import { Talk } from './Talk';
import { Mixer } from './sound/Sound';
import { PLACES, Place } from './sound/place';
import { SOUNDS, heard, throat } from './sound/sounds';
import { Impale } from './game/skills/impale';
import type { Aim, Slot } from './game/skills/slot';
import { Pieces, plane, within } from './gore/Pieces';
import { Physics, loadPhysics } from './gore/physics';
import { Bleed } from './gore/Bleed';
import { Stains } from './gore/Stains';
import type { Level } from './game/Level';
import { LOOKS } from './looks/looks';
import { ROOM, Scenery } from './looks/Scenery';
import { CHAPTERS, type Goal, address, keep, kept } from './story/chapters';
import { type Chapter, type ChapterId, Stage } from './story/stage';
import { LINES, type Line } from './story/lines';
import { type Tale, forget, load, save } from './story/tale';
import { title } from './story/title';
import { Scaler, canvas, gl as context, useWebGL } from './quality';

const params = new URLSearchParams(location.search),
  test = params.has('test'),
  blind = params.has('blind'); // everything runs but the picture is left out: how checks work on machines without a graphics card
/** Where the page begins: the plain address and ?menu are the main menu, ?chapter=noon is the story, the rest is the test room */
const begins: Goal =
  params.has('menu') || !['test', 'chapter', 'look', 'foes', 'skill'].some(k => params.has(k))
    ? undefined
    : ((params.get('chapter') as ChapterId | null) ?? { look: params.get('look') ?? ROOM, foes: params.get('foes') ?? undefined });
const settings = new Settings(document.getElementById('settings')!),
  menu = new Menu(),
  veil = document.getElementById('veil')!,
  loading = document.createElement('span');
loading.id = 'wait';
loading.textContent = 'Loading';

// The place she is in. travel() goes to another one, and nothing below asks for a new page
let destination: Goal,
  /** The story, or what is behind the main menu. Without it, it is the test room */ chapter: Chapter | undefined,
  tale: Tale,
  foes = 'thralls',
  stage: Stage | undefined,
  atMenu = false,
  /** Where she begins, and the line from there to the first of them */ START = new Vector3(),
  AXIS = 0,
  faces: number | undefined,
  rooms: Level['floor'] = [],
  place: Place;

/** What can be chosen, and what is written on black, before anything is there. */
function announce(to: Goal, t: Tale) {
  destination = to;
  atMenu = to === undefined;
  chapter = atMenu ? title : typeof to === 'string' ? CHAPTERS[to] : undefined;
  tale = t;
  foes = (typeof to === 'object' && to.foes) || 'thralls';
  const left = kept(),
    entries: Entry[] = atMenu
      ? [
          ...(left ? [{ name: 'Continue', go: () => go(left) }] : []),
          left ? { name: 'New story', go: begin, sure: 'Forget the old one and begin again?' } : { name: 'Start the story', go: begin },
          { name: 'Test room', go: () => go({ look: ROOM }) },
          { name: 'Settings', go: () => menu.toggle() },
          { name: 'Exit', go: () => leaveGame() },
        ]
      : [
          { name: 'Go on', go: () => menu.hide() },
          { name: 'Settings', go: () => menu.toggle() },
          { name: 'Main menu', go: () => go(undefined) },
          { name: 'Exit', go: () => leaveGame() },
        ];
  menu.fill(atMenu ? 'Tace' : chapter ? 'The story' : 'Test room', entries, atMenu);
  veil.style.opacity = chapter ? '1' : '0';
  veil.replaceChildren();
  if (chapter) document.body.dataset.story = atMenu ? 'title' : (to as string);
  else delete document.body.dataset.story;
  // it is black until everything is there, and sometimes there is something to read
  for (const id of chapter?.written?.(t) ?? []) {
    const p = document.createElement('p');
    p.textContent = (LINES[id] as Line).text;
    veil.append(p);
  }
  if (atMenu) menu.show();
}
/** Where to, if somebody was faster than the game */ let asked: { to: Goal } | undefined,
  /** She is somewhere. undefined: there is no game yet */ here: boolean | undefined,
  /** Whatever is written on black has been read */ enough = () => {};
const go = (to: Goal) => {
    if (here) return void travel(to);
    // the menu is there before the game is, and also while something is to be read
    asked = { to };
    menu.hide(true);
    menu.shut = true;
    veil.style.opacity = '1';
    if (here === undefined) document.body.append(loading);
    enough();
  },
  begin = () => {
    forget();
    keep('noon');
    go('noon');
  };
/** Out of the game: a window that stays open must not go on drawing it */
const leaveGame = () => {
  halt();
  exit(() => location.replace(address(undefined)));
};
let halt = () => {};
{
  const t = load();
  if (params.has('hour')) t.hour = params.get('hour') === 'day' ? 'day' : 'night';
  announce(begins, t);
  if (!atMenu && !test) document.body.append(loading);
}

const renderer = new WebGPURenderer({
  canvas,
  context: context ?? undefined,
  antialias: false,
  powerPreference: 'high-performance',
  forceWebGL: useWebGL,
} as any);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
renderer.toneMapping = ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
await renderer.init();

const scene = new Scene();
scene.background = new Color(0x07080b);
const camera = new PerspectiveCamera(30, innerWidth / innerHeight, 0.5, 80),
  scenery = new Scenery(renderer, scene);

/** Who can be in the test room: ?foes=guards. The thralls if nothing is said */
type Company = {
  name: string;
  cast(level?: Level): Role[];
  /** Where she begins */ start?(level?: Level): [x: number, z: number] | undefined;
};
const FOES: Record<string, Company> = {
  thralls: {
    name: 'Thralls',
    cast: level =>
      ([[0, 0, 0], [3.4, -2.2, 0.5], [-3.6, -1.8, -0.4], ...(level?.spawns ?? [])] as [number, number, number][]).map(at => ({
        who: 'thrall',
        at,
      })),
  },
  guards: {
    name: 'Guards',
    cast: level => [
      { who: 'guard', at: [0.6, 0.2, 0.5], band: 0 },
      { who: 'guard', at: [2.3, -1.3, -0.9], band: 0, torch: true },
      { who: 'guard', at: [-0.4, -2.2, 0.5], band: 0 },
      ...((level?.spawns ?? []).map((at, i) => ({ who: 'guard', at, band: i < 2 ? 1 : 2, torch: i % 2 === 1 })) as Role[]),
    ],
  },
  beasts: {
    name: 'Beasts',
    cast: level =>
      ([[1.5, -1.5, 0], [-3.2, -4, 0.4], ...(level?.spawns.slice(0, 4) ?? [])] as [number, number, number][]).map(at => ({
        who: 'beast',
        at,
      })),
  },
  keeper: {
    name: 'Gravekeeper',
    start: level => (level?.spawns.length ? [31.5, 0.4] : undefined),
    cast: level =>
      level?.spawns.length
        ? [{ who: 'keeper', at: [42.3, 2.2, Math.PI / 2] }, ...level.spawns.slice(0, 4).map(at => ({ who: 'thrall', at }) as Role)]
        : [
            { who: 'keeper', at: [0, 0, 0] },
            { who: 'thrall', at: [7, -6, 0.5] },
            { who: 'thrall', at: [-7, -6, -0.4] },
          ],
  },
};
/** Whom she meets there. An empty house: the rest of the game always has somebody to look at, however far away */
function castOf(level?: Level): Role[] {
  const all = chapter ? chapter.cast(tale) : (FOES[foes] ?? FOES.thralls).cast(level);
  return all.length ? all : [{ who: 'hanged', at: [0, -40, 0] }];
}
const L = new GLTFLoader(),
  files = new Map<string, Promise<GLTF>>(),
  file = (n: string) => {
    let f = files.get(n);
    if (!f) files.set(n, (f = L.loadAsync(`assets/${n}.glb`)));
    return f;
  },
  models: Record<string, Object3D> = {},
  /** Fetches whoever is meant */ people = (all: Pick<Role, 'who'>[]) =>
    Promise.all(filesOf(all).map(async f => (models[f] = (await file(f)).scene)));
const [tex, clipsG, peopleG, heroG, props] = await Promise.all([
  loadCharTextures(),
  file('enemy_and_clips'),
  file('people_clips'),
  file('tace'),
  file('props'),
  people([{ who: 'thrall' }]),
  loadPhysics(),
]);
const bank = new ClipBank(clipsG.scene, [...clipsG.animations, ...peopleG.animations]);

const steel = props.scene.getObjectByName('Dagger')!;
steel.traverse(o => {
  const m = o as Mesh;
  if (m.isMesh) {
    m.castShadow = true;
    (m.material as MeshStandardMaterial).envMapIntensity = 6;
  }
});
let hers!: (n: string) => any, mantle!: Mantle, hair!: Hair;
const ghostSrc = clone(heroG.scene),
  hero = new Assassin(bank, heroG.scene, steel, (rig, u, glare) => {
    hers = taceMaterials(u, tex, glare);
    mantle = new Mantle(rig, netOf(heroG.scene), hers('Plume'));
    hair = new Hair(rig, hers('Loose'), solidOf(heroG.scene), mantle);
    return new Worn([hair, new Skirt(rig, HIP, hers('Rag')), mantle]);
  });
bindMaterials(heroG.scene, hers);
const casting = new Cast(bank, tex, models),
  world = new World(scene, hero, steel.clone(), ghostSrc),
  { enemies } = world;
const solid = new Physics(DT),
  pieces = new Pieces(scene, models.thrall, enemies, solid),
  stains = new Stains();
scene.add(stains.walls);
pieces.bleed = new Bleed(stains, world.blood, solid, (x, z) =>
  rooms.some(([a, b, c, d]) => x > a - 0.6 && x < b + 0.6 && z > c - 0.6 && z < d + 0.6),
);
world.parts = pieces;
pieces.bleed.pieces = pieces;
pieces.onDrop = (n, at, power) => world.onEvent(n, at, power);
pieces.onSplit = s => world.skills.forEach(k => k.split?.(s));
{
  const f = new Frustum(),
    m = new Matrix4();
  pieces.seen = p => f.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).containsPoint(p);
}
function resetAll() {
  hero.pos.copy(START);
  hero.yaw = faces ?? AXIS + Math.PI;
  world.reset();
}
let live = false; // the game is played, and not wound to some moment
const picture = new Picture(renderer, scene, camera, scenery);

// Camera
const impale = world.skills.find(s => s instanceof Impale)!;
let shown: Slot = world.skills.find(s => s.id === params.get('skill')) ?? impale; // on the Timeline
document.body.dataset.skill = shown.id;
const focus = new Vector3(0, 0, 2.4),
  cams: Record<string, { off: Vector3; fov: number; y: number; on?: 'hero' | 'enemy' }> = {
    game: { off: new Vector3(0, 9.4, 7.6), fov: 27, y: 0.8 },
    close: { off: new Vector3(4.6, 2.5, 3.4), fov: 30, y: 1 },
    side: { off: new Vector3(7.2, 1.5, 0.3), fov: 34, y: 0.9 },
    back: { off: new Vector3(-2.7, 2, -3.7), fov: 30, y: 1.05, on: 'enemy' },
  };
let fights = false; // whether the thralls fight in Free play
const lab = new Lab({
    seek,
    setView: () => {
      if (lab.mode === 'cut') cutter.view(cams[lab.view].off);
      else snap();
    },
    reset: resetAll,
    mode: m => {
      sound.hush();
      caption.clear();
      const on = m === 'cut';
      world.fight.on = m === 'play' && fights;
      hero.group.visible = !on;
      if (on) cutter.enter(cams[lab.view].off);
      else {
        cutter.leave();
        snap();
      }
    },
    combo: () => {
      impale.combo = lab.combo;
      record();
      seek(0);
    },
    skill: id => {
      shown = world.skills.find(s => s.id === id) ?? shown;
      document.body.dataset.skill = shown.id;
      record();
      seek(0);
    },
    world,
  }),
  cutter = new CutMode(renderer.domElement, camera, enemies, pieces, dt => {
    pieces.step(dt);
    world.blood.step(dt);
  }),
  want = new Vector3();
/** How much of the picture is the place's own: world.shot */ let framed = 0;
const shot = { at: new Vector3(), off: new Vector3(), fov: 30 },
  /** and how fast that changes, 1/s */ glide = { at: new Vector3(), off: new Vector3() },
  aimed = new Vector3();
const SWING = 4.4; // 1/s, how quickly it goes from one face to the next
let far = 1; // how much further away the camera is than usual
function goal() {
  const c = cams[lab.view],
    f = hero.target ?? enemies[0];
  if (world.view) return want.copy(world.view.at).setY(0);
  if (lab.mode === 'play' && !c.on) return want.copy(hero.pos).setY(0);
  return c.on === 'enemy'
    ? want.copy(f.pos).setY(0)
    : lab.view === 'close'
      ? want
          .lerpVectors(hero.pos, f.pos, hero.casting ? (hero.t > 0.24 ? 0.85 : 0.12) : hero.swing || world.time > 0.5 ? 0.5 : 0.12)
          .setY(0)
      : want.lerpVectors(hero.pos, f.pos, 0.5).setY(0);
}
/** Three of them are framed relative to the attack line */
const straight = ['close', 'side', 'back'].map(k => [cams[k].off, cams[k].off.clone()] as const),
  line = () => straight.forEach(([off, from]) => off.copy(from).applyAxisAngle(new Vector3(0, 1, 0), AXIS));
function snap() {
  focus.copy(goal());
  far = 1;
  framed = 0;
}
function aimCamera(dt: number) {
  if (cutter.active) focus.copy(cutter.spot);
  else focus.lerp(goal(), 1 - Math.exp(-(hero.casting ? 7 : 6) * dt));
  const c = cams[lab.view],
    s = world.shake * (lab.view === 'game' ? 0.55 : 0.22),
    t = world.time;
  const wide = innerWidth / innerHeight;
  camera.fov = c.fov * (wide < 1.2 ? 1.3 : 1);
  const half = c.off.length() * Math.tan((camera.fov * Math.PI) / 360) * Math.min(1.15, wide), // m from the middle to the edge of the picture
    all = world.view && !cutter.active ? Math.min(2.2, Math.max(1, (world.view.wide + 1) / half)) : 1;
  far += (all - far) * (1 - Math.exp(-(all > far ? 7 : 3) * dt));
  if (cutter.active) far = 1;
  camera.position.copy(focus).addScaledVector(c.off, far).add(world.kick);
  camera.position.x += Math.sin(t * 97) * s;
  camera.position.y += Math.sin(t * 113 + 1) * s;
  if (world.shot && lab.mode === 'play' && lab.view === 'game') {
    const { at, off, fov, soft } = world.shot,
      wider = fov * (wide < 1.2 ? 1.3 : 1);
    if (soft && framed) {
      // from one face to the next it sets off gently and arrives gently
      for (const [now, v, to] of [
        [shot.at, glide.at, at],
        [shot.off, glide.off, off],
      ] as const) {
        v.multiplyScalar(1 - 2 * SWING * dt)
          .addScaledVector(to, SWING * SWING * dt)
          .addScaledVector(now, -SWING * SWING * dt);
        now.addScaledVector(v, dt);
      }
      shot.fov += (wider - shot.fov) * (1 - Math.exp(-3 * dt));
    } else {
      shot.at.copy(at);
      shot.off.copy(off);
      shot.fov = wider;
      glide.at.set(0, 0, 0);
      glide.off.set(0, 0, 0);
    }
    framed = soft ? Math.min(1, framed + (1.02 - framed) * (1 - Math.exp(-4 * dt))) : 1;
  } else framed = framed < 0.002 ? 0 : framed * Math.exp(-2.6 * dt);
  aimed.set(focus.x + world.kick.x, c.y, focus.z + world.kick.z);
  if (framed) {
    const k = framed * framed * (3 - 2 * framed);
    camera.position.lerp(want.copy(shot.at).add(shot.off).add(world.kick), k);
    aimed.lerp(shot.at, k);
    camera.fov += (shot.fov - camera.fov) * k;
  }
  camera.lookAt(aimed);
  camera.updateProjectionMatrix();
  if (cutter.active) cutter.aim();
  scenery.aim(focus);
}
/** Replays the skill from zero to t, so scrubbing backwards is exact. */
function seek(t: number) {
  resetAll();
  snap();
  for (let i = 0; i < 40; i++) hero.cloak.step(DT, hero.yaw);
  const n = Math.round(t / DT);
  for (let i = 0; i < n; i++) advance();
  acc = 0;
}
/** One step of the world. On the Timeline the skill that is shown plays its demo. */
function advance() {
  if (lab.mode === 'lab') shown.demo.play(world, Math.round(world.time / DT));
  world.step();
  aimCamera(DT);
}
// What can be heard. The game only says what happens; nothing of this reaches back into it
const sound = new Mixer(),
  news: { name: string; until: number; at: Vector3; power: number; who?: Enemy }[] = [];
const caption = new Caption(document.getElementById('say')!),
  talk = new Talk(() => stage?.more());
world.onSay = id => {
  if (live) caption.show(id);
};
world.onEvent = (n, at, power, who) => {
  if (!live || !sound.running) return;
  const [name, until] = heard(n, world, who, place.ground(at));
  news.push({ name, until, at: at.clone(), power, who });
};
/** Plays the timeline once, unseen, to find out when things happen. */
function record() {
  const marks: [string, number][] = [],
    was = world.onEvent;
  world.onEvent = n => {
    const s = n === 'slash' ? hero.swing!.name : shown.marks?.[n];
    if (s) marks.push([s, world.time]);
  };
  seek(shown.demo.length || 3);
  world.onEvent = was;
  lab.marks(marks, shown.demo.length || marks.at(-1)![1] + (lab.combo ? 1.6 : 0.9));
}

// Input
const keys = new Set<string>(),
  mouse = new Vector2(),
  ray = new Raycaster(),
  ground = new Plane(new Vector3(0, 1, 0), 0),
  cursor = new Vector3();
const target = new Target();
let over = false; // the cursor is over the game, not over the panel or outside
addEventListener('pointermove', e => {
  mouse.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  over = e.target === renderer.domElement;
});
document.documentElement.addEventListener('pointerleave', () => {
  over = false;
});
addEventListener('blur', () => keys.clear());
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('keydown', e => {
  if (e.repeat) return;
  keys.add(e.code);
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyX') stage?.skip?.();
  if (stage?.open) {
    if (['KeyE', 'Enter', 'NumpadEnter', 'Space'].includes(e.code)) stage.more();
    return;
  }
  const slot = /^Key/.test(e.code) && world.skills.some(s => s.key === e.code);
  if (/^Key[WASDQ]$/.test(e.code) || (slot && lab.mode === 'lab')) if (lab.mode !== 'play') lab.setMode('play'); // in Cut mode the other keys have a meaning of their own
  press(e.code);
});
let held = false,
  click: Aim | null = null, // what was clicked, even if the cursor is somewhere else by the time she gets to it
  ran = false; // she was running to somebody
const aim = () => {
  ray.setFromCamera(mouse, camera);
  return !!ray.ray.intersectPlane(ground, cursor);
};
// Mouse events and not pointer events: those say nothing about a second button while the first is down
renderer.domElement.addEventListener('mousedown', e => {
  if (lab.mode !== 'play') return;
  if (stage?.open) return void (e.button === 0 && stage.more());
  if (e.button === 0) {
    held = true;
    aim();
    click = { at: cursor.clone(), who: target.now };
  } else {
    keys.add('Mouse' + e.button);
    press('Mouse' + e.button);
  }
});
renderer.domElement.addEventListener('contextmenu', e => {
  if (lab.mode === 'play') e.preventDefault();
});
const letGo = () => {
  held = false;
  world.release();
  if (!world.chase) target.release();
};
addEventListener('mouseup', e => {
  keys.delete('Mouse' + e.button);
  if (e.button === 0) letGo();
});
addEventListener('blur', letGo);
world.onTake = e => target.take(e, true);
/** The skill on a key, aimed at the cursor. */
function press(key: string, again = false) {
  if (key === 'KeyE' && !again && lab.mode === 'play') return world.offer()?.go();
  const s = world.skills.find(s => s.key === key);
  if (!s || lab.mode !== 'play') return;
  aim();
  world.press(s.id, { at: cursor, who: target.now }, again);
}
function input() {
  if (stage?.open) {
    // somebody is talking to her: she stands still and hears it out
    if (held || world.chase) letGo();
    if (world.chase) world.release();
    click = null;
    hero.wish.set(0, 0, 0);
    return;
  }
  if (!held && ran && !world.chase) target.release();
  ran = !!world.chase;
  target.step(hero, world.chase?.who);
  for (const s of world.skills) if (s.repeat && keys.has(s.key)) press(s.key, true);
  if (held || click) {
    const c = click ?? { at: cursor, who: target.now };
    if (click || aim() || target.now) {
      const e = world.attack(c.at, c.who);
      if (e && (held || world.chase)) target.take(e);
    }
    click = null;
  }
  hero.wish.set((keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0), 0, (keys.has('KeyS') ? 1 : 0) - (keys.has('KeyW') ? 1 : 0));
  if (hero.wish.lengthSq()) hero.wish.normalize().multiplyScalar(RUN);
  for (const e of enemies)
    if (!world.fight.on && e.alive && !world.still && e.debuff < 4.6 && !hero.casting && e.pos.distanceTo(hero.pos) < 11)
      e.turn(Math.atan2(hero.pos.x - e.pos.x, hero.pos.z - e.pos.z), 1.6, DT);
}

/** Which place, and who is in it */
const spots = [...Object.entries(LOOKS).flatMap(([k, l]) => (l.story ? [] : [[k, l.name]])), [ROOM, 'Test room']],
  picks: [button: HTMLButtonElement, on: () => boolean][] = [];
for (const [box, all, is, to] of [
  ['look', spots, () => scenery.id, (look: string) => ({ look, foes })],
  ['foes', Object.entries(FOES).map(([id, f]) => [id, f.name]), () => foes, (foes: string) => ({ look: scenery.id, foes })],
] as const)
  for (const [id, name] of all) {
    const b = document.createElement('button');
    b.textContent = name;
    b.onclick = () => {
      b.blur();
      go(to(id));
    };
    document.getElementById(box)!.append(b);
    picks.push([b, () => is() === id]);
  }
/** What was chosen in the test room. The story has its own ideas */ let brave = false,
  bloodlust = 'off';
/** Whether they fight, and whether she is hungry, here and now */
function rules() {
  fights = !!chapter || brave;
  world.fight.on = lab.mode === 'play' && fights;
  if (chapter) return;
  world.hunger.on = bloodlust !== 'off';
  world.hunger.left = world.hunger.start = bloodlust === 'fed' ? HUNGER.lasts : 0;
}
for (const [id, name] of [
  ['fight', 'Fight back'],
  ['still', 'Stand still'],
]) {
  const b = document.createElement('button'),
    box = document.getElementById('thralls')!;
  b.textContent = name;
  b.dataset.v = id;
  const set = () => {
    brave = id === 'fight';
    rules();
    box.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  };
  b.onclick = () => {
    localStorage.setItem('thralls', id);
    set();
    b.blur();
  };
  box.append(b);
  if ((localStorage.getItem('thralls') ?? (test ? 'still' : 'fight')) === id) set();
}
for (const [id, name] of [
  ['off', 'Off'],
  ['hungry', 'Hungry'],
  ['fed', 'Fed'],
]) {
  const b = document.createElement('button'),
    box = document.getElementById('hunger')!;
  b.textContent = name;
  const set = () => {
    bloodlust = id;
    rules();
    box.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  };
  b.onclick = () => {
    localStorage.setItem('hunger', id);
    set();
    b.blur();
  };
  box.append(b);
  if ((params.get('hunger') ?? (test ? null : localStorage.getItem('hunger')) ?? 'off') === id) set();
}
settings.onChange = () => {
  world.gore = settings.gore;
  sound.volume = settings.volume;
  if (stage) stage.waits = settings.waits && !test;
};
settings.onChange();
/** Graphics can only change with a new page. The story goes on where it is, and is drawn like that from the next place on */
let redraw = false;
settings.onQuality = () => {
  const q = new URLSearchParams(location.search);
  q.delete('q');
  history.replaceState(null, '', location.pathname + (q.size ? '?' + q : ''));
  redraw = true;
  if (!chapter) location.reload();
};
document.getElementById('esc')!.onclick = () => menu.show();
document.getElementById('skip')!.onclick = () => stage?.skip?.();
menu.onOpen = on => {
  keys.clear();
  letGo();
  if (on) sound.hush();
};
{
  // Browsers allow sound only from a click or a key on
  const wake = () => {
    sound.start();
    if (sound.running) for (const k of ['pointerdown', 'pointerup', 'keydown']) removeEventListener(k, wake, true);
  };
  for (const k of ['pointerdown', 'pointerup', 'keydown']) addEventListener(k, wake, true);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) sound.hush();
  });
}
/** Their bones, once somebody wants to see them */ let skel: SkeletonHelper[] = [];
function bones(on: boolean) {
  if (on && !skel.length) {
    skel = [hero, ...enemies].map(a => new SkeletonHelper(a.group as Object3D));
    scene.add(...skel);
  } else if (!on) for (const s of skel.splice(0)) (s.removeFromParent(), s.dispose());
}
const bar = new SkillBar(document.getElementById('skills')!, world);
let last = performance.now(),
  acc = 0,
  fps = 60;
/** Tace with her feather mantle or without it. */
function dress(on: boolean) {
  mantle.mesh.visible = on;
  hero.group.traverse(o => {
    if (o.userData.part === 'Feather' || o.userData.part === 'Clasp') o.visible = on;
  });
  hair.lieOn(on ? mantle : null);
  if (on) mantle.reset();
}
const skip = document.getElementById('skip')!;
function frame(now: number) {
  if (!here) return ahead.turn(); // she is on her way, and it is black
  const dtReal = Math.max(0, now - last), // a frame that had to wait still says when it was meant to be
    dt = Math.min(0.05, dtReal / 1000);
  last = now;
  fps += (1 / Math.max(dt, 0.001) - fps) * 0.05;
  if (!!skel.length !== lab.skeleton) bones(lab.skeleton);
  hero.cloak.mesh.visible = !cutter.active;
  if (mantle.mesh.visible !== lab.mantle) dress(lab.mantle);
  /** Behind the main menu it goes on, behind the other one it does not */
  const playing = lab.playing && (atMenu || !menu.open);
  if (stage) {
    veil.style.opacity = String(stage.dark);
    if (!stage.dark && veil.firstChild) veil.replaceChildren();
    talk.show(stage.open?.id);
    skip.hidden = !stage.skip;
  }
  if (cutter.active) cutter.frame(dt * lab.speed, playing);
  world.vfx = lab.vfx;
  if (playing) {
    acc += dt * lab.speed;
    live = true;
    while (acc >= DT) {
      if (lab.mode === 'play') input();
      advance();
      acc -= DT;
    }
    live = false;
    if (lab.mode === 'lab' && world.time > lab.length) {
      if (lab.loop) seek(0);
      else lab.pause();
    }
  }
  if (lab.mode === 'play') {
    if (over) aim();
    target.look(over && !menu.open && !stage?.open ? ray.ray : null, enemies);
  } else target.clear();
  marking = dt;
  ahead.turn();
  if (playing) caption.step(dt * lab.speed);
  listen(playing);
  draw();
  if (!test) scaler!.frame(dtReal);
  if (lab.mode === 'play') bar.update();
  lab.update(fps, target.now ?? hero.target ?? enemies[0], `${renderer.domElement.width}×${renderer.domElement.height}`);
  if (leaving) void travel(...leaving);
}
/** The story goes on somewhere else, as soon as this frame is done */ let leaving: [to: ChapterId, t: Tale] | undefined;
let marking = 0;
/** Hands what happened in this frame to the sound. Left and right are where it is on the screen, loudness is how far it is from her. */
function listen(playing: boolean) {
  sound.speed = lab.speed;
  sound.gore = world.gore;
  if (!playing || cutter.active) sound.hush();
  else if (sound.running) place.step(marking * lab.speed, world);
  for (const { name, until, at, power, who } of news) {
    sound.play(name, { ...spot(at), power, until, who, pitch: who && SOUNDS[name]?.voice ? throat(enemies.indexOf(who)) : 1 });
    if (name === 'sever' && who && pieces.headless(who)) sound.mute(who);
  }
  news.length = 0;
}
/** How something at that place reaches her. */
function spot(at: Vector3) {
  const far = at.distanceTo(hero.pos),
    { level } = scenery,
    dull = far > 3 && !!level && !level.clear(hero.pos, at.clone().lerp(hero.pos, 0.6 / far)), // not the wall he stands against
    s = at.clone().project(camera);
  return { side: Math.max(-0.7, Math.min(0.7, (s.z > 1 ? -s.x : s.x) * 0.7)), near: Math.max(0, 1 - Math.max(0, far - 3) / 15) ** 2, dull };
}
let scaler: Scaler | undefined;
const halo = (px: number) => picture.halo(px, scaler?.top ?? px);
function draw() {
  aimCamera(0);
  picture.pulse.value = world.shake + world.pain * 0.5 + 0.22 * Math.max(0, 1 - hero.hp / HURT.health / 0.35);
  scenery.tick(world.time, focus, cutter.active ? cutter.spot : hero.pos, world.dim);
  world.sync();
  casting.sync();
  pieces.sync(renderer);
  stains.sync(renderer);
  const who = target.now;
  picture.outline.sync(
    renderer,
    camera,
    marking,
    who?.group ?? null,
    [hero.group, hero.cloak.mesh],
    who && world.fight.peaceful(who) ? YELLOW : RED,
  );
  scaler?.before();
  if (!blind) picture.render();
}
/** Everything that is there, one time, though nobody sees it: what is not on the screen yet, or only during a skill. */
function rehearse() {
  world.sync();
  casting.sync();
  pieces.sync(renderer);
  stains.sync(renderer);
  picture.outline.sync(renderer, camera, 1, hero.group, []); // for what is held in a hand: not everybody has something
  picture.outline.sync(renderer, camera, 1, enemies[0].group, [hero.group, hero.cloak.mesh]);
  scenery.tick(world.time, focus, hero.pos, 0);
  const hidden: Object3D[] = [],
    culled: Object3D[] = [],
    empty: InstancedMesh[] = [],
    look = (o: Object3D) => {
      if ((o as any).isLight || (o as any).isLine) return;
      const many = o as InstancedMesh;
      if (many.isInstancedMesh && !many.count) empty.push(many);
      if (!o.visible) {
        o.visible = true;
        hidden.push(o);
      }
      if (o.frustumCulled) {
        o.frustumCulled = false;
        culled.push(o);
      }
      for (const c of o.children) look(c);
    };
  // the other places are there as well, and they are not in this picture
  for (const o of scene.children) if (o.visible || !o.userData.apart) look(o);
  for (const o of empty) o.count = 1;
  if (!blind) picture.render();
  for (const o of empty) o.count = 0;
  for (const o of hidden) o.visible = false;
  for (const o of culled) o.frustumCulled = true;
  picture.outline.clear();
}

/** She comes to a place: its stones and its light, then its people, then what happens there. */
async function arrive() {
  const to = chapter?.look(tale) ?? (destination as { look: string }).look;
  await scenery.enter(to in LOOKS ? to : ROOM);
  if (story && chapter && here !== undefined) await ahead.hurry(needs(destination));
  const { level } = scenery,
    cast = castOf(level);
  await people(cast);
  picture.enter(scenery.look);
  rooms = level?.floor ?? [[-10, 10, -10, 10]];
  world.here = new Group();
  world.here.name = 'here';
  scene.add(world.here);
  casting.enter(world.here);
  world.enter(
    cast.map((r, i) => casting.make(r, i)),
    level,
  );
  casting.wake(world);
  const start = chapter ? chapter.start : (FOES[foes] ?? FOES.thralls).start?.(level),
    first = enemies[0];
  if (start) START.set(start[0], 0, start[1]);
  else START.set(-4.3, 0, 2.7);
  AXIS = start ? Math.atan2(START.x - first.home.x, START.z - first.home.z) : Math.atan2(START.x, START.z);
  faces = chapter?.start[2];
  line();
  solid.enter([scenery.root, world.here]);
  const edge = (k: number) => (k % 2 ? Math.max : Math.min)(...rooms.map(f => f[k])) + (k % 2 ? 1.2 : -1.2);
  stains.enter([edge(0), edge(1), edge(2), edge(3)]);
  cast.forEach((r, i) => {
    const e = enemies[i];
    pieces.add(e.kind.id, models[filesOf([r])[0]]);
    e.onReset = () => pieces.restore(e, true);
    e.onDie = h => pieces.collapse(e, h);
    if (e.kind.id === 'guard') e.easy = () => world.fight.guards.easy(e);
  });
  if (!chapter && foes === 'thralls') first.homeYaw = AXIS;
  place = new Place(sound, spot, PLACES[scenery.id]);
  stage = chapter && new Stage(world, cast, tale, o => world.here.add(o), dress);
  if (stage) perform(chapter!, stage);
  settings.onChange();
  for (const [b, on] of picks) b.setAttribute('aria-pressed', String(on()));
  rules();
  resetAll();
  snap();
}
/** What happens in a chapter goes along with the world. */
function perform(c: Chapter, s: Stage) {
  const play = c.play(s);
  s.onLeave = (to, t) => {
    if (!live || test) return;
    save(t);
    keep(to);
    leaving = [to, t];
  };
  world.scenes.push({
    reset() {},
    late() {
      s.reset();
      play.reset();
      world.beware();
      hero.settled();
    },
    step(w, dt) {
      s.step(dt);
      play.step(w, dt);
      s.look();
    },
  });
}
/** Everybody there has taken his place: from here on it is the player's. */
function open() {
  if (chapter) lab.mantle = chapter.mantle;
  else record();
  seek(0);
  dress(lab.mantle);
  if (chapter || !(test || params.has('skill'))) lab.setMode('play', true);
  menu.shut = false;
}
/** Nothing of where she was is left. */
function leave() {
  cutter.leave();
  hero.group.visible = true;
  lab.fresh();
  bones(false);
  const was = world.here;
  world.leave();
  pieces.enter();
  was.removeFromParent();
  free(was, m => !borrowed.has(m.geometry));
  sound.hush();
  caption.clear();
  talk.show(undefined);
  target.clear();
  picture.outline.clear();
  document.getElementById('skip')!.hidden = true;
  keys.clear();
  held = ran = false;
  click = null;
  stage = leaving = undefined;
}
/** Shapes that come out of a file belong to everybody who looks like that */
const borrowed = { has: (g: unknown) => Object.values(models).some(m => shapes(m).has(g)) },
  known = new WeakMap<Object3D, Set<unknown>>(),
  shapes = (m: Object3D) => {
    let s = known.get(m);
    if (!s) {
      known.set(m, (s = new Set()));
      m.traverse(o => s!.add((o as Mesh).geometry));
    }
    return s;
  };

/** What has to be there before she can go: the place, everybody she may meet, and what they hold. */
function needs(to: Goal) {
  const c = to === undefined ? title : typeof to === 'string' ? CHAPTERS[to] : undefined;
  if (c) return [...c.places.map(p => 'place:' + p), 'things', ...c.people.map(w => 'who:' + w)];
  return [];
}
const blink = () => new Promise<void>(r => (document.hidden ? setTimeout(r) : requestAnimationFrame(() => setTimeout(r))));
/** She goes somewhere else. It is dark for as long as it takes, and that is not long: everything has been got ready while she was here. */
async function travel(to: Goal, t = load()) {
  if (!here) return;
  if (redraw) return location.replace(address(to));
  const from = scenery.id,
    began = performance.now(),
    /** The test room has lamps of its own: another set of shaders, and none of the others may be under way */
    lamps = (typeof to === 'object' && !(to.look in LOOKS)) !== !scenery.look;
  here = false;
  Object.assign(window, { ready: false });
  history.replaceState(null, '', address(to));
  menu.hide(true);
  sound.hush();
  announce(to, t);
  menu.shut = true;
  veil.style.opacity = '1';
  await blink();
  const late = setTimeout(() => atMenu || document.body.append(loading), lamps ? 0 : 400);
  leave();
  if (lamps) await ahead.rest();
  await arrive();
  if (lamps && !blind) await picture.prepare(renderer);
  seek(0.3);
  rehearse();
  ahead.keep(lamps);
  open();
  draw();
  clearTimeout(late);
  loading.remove();
  trips.push({ from, to: scenery.id, ms: performance.now() - began });
  await proceed(began);
}
/** It goes on from here, once she has read what is written there. In the meantime the next places are got ready. */
async function proceed(began: number) {
  Object.assign(window, { ready: true });
  prepare();
  await read(began);
  last = performance.now();
  acc = 0;
  if (!chapter) veil.style.opacity = '0';
  here = true;
  const next = asked;
  asked = undefined;
  if (next) await travel(next.to);
}
/** For the checks: how long it was dark each time */ const trips: { from: string; to: string; ms: number }[] = [];
/** What is written there wants to be read before it goes on. */
async function read(began: number) {
  if (test || !veil.firstChild) return;
  await (settings.waits
    ? more()
    : new Promise<void>(r => {
        enough = r;
        setTimeout(r, Math.max(0, 5000 - (performance.now() - began)));
      }));
}
/** Off: this page only wants to see one place, or nothing at all */ const story = !test && !blind;
const ahead = new Ahead({
  renderer,
  scene,
  picture,
  scenery,
  casting,
  pieces,
  calm: () => atMenu,
  fetch: async who => void (await people([{ who }])),
});
/** Everything the story may still need, the next chapter first. */
function prepare() {
  if (!story || !chapter) return;
  const all = Object.keys(CHAPTERS) as ChapterId[],
    i = all.indexOf(typeof destination === 'string' ? destination : (kept() ?? 'noon'));
  ahead.on = true;
  ahead.want([...all.slice(i), ...all.slice(0, i)].flatMap(id => [...needs(id), 'shine', ...CHAPTERS[id].people.map(w => 'cut:' + w)]));
}
scaler = new Scaler(
  px => {
    renderer.setPixelRatio(px);
    halo(px);
  },
  test ? 1.5 : devicePixelRatio,
);
halo(scaler.px);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  renderer.setSize(innerWidth, innerHeight);
  halo(scaler!.px);
});

/** Somebody who has chosen already begins there, and what is behind the menu is not got ready first. */
function chosen() {
  if (!asked) return false;
  const { to } = asked;
  asked = undefined;
  history.replaceState(null, '', address(to));
  announce(to, load());
  return true;
}
chosen();
// The first place. From the main menu on everything else is fetched and built beside it, so that only small things are left to do later
const later =
  story && chapter
    ? Promise.all([
        ...Object.values(CHAPTERS).flatMap(c => c.places.map(p => scenery.build(p))),
        people(Object.values(CHAPTERS).flatMap(c => c.people.map(who => ({ who })))),
      ])
    : undefined;
await arrive();
while (chosen()) {
  leave();
  await arrive();
}
if (!blind) await scenery.light(camera);
// The first cut would otherwise stall while its shaders are built and the browser still runs the slicer unoptimised: practise on one of each kind and draw him once, unseen.
seek(0);
{
  const p = new Vector3(),
    n = new Vector3(),
    one = [
      enemies[1] ?? enemies[0],
      ...enemies.filter((e, i) => e.kind !== enemies[1]?.kind && enemies.findIndex(x => x.kind === e.kind) === i),
    ];
  for (const e of one) {
    for (let i = 0; i < (e === one[0] ? 16 : 4); i++) {
      pieces.restore(e);
      e.rig.pos(['spine_02', 'neck_01', 'calf_l', 'lowerarm_r', 'spine_03'][i % 5], p);
      n.set(Math.sin(i * 2.4) * 0.8, i % 3 ? 1 : 0.2, Math.cos(i * 1.7) * 0.6);
      const c = plane(p, n);
      pieces.cut(e, i % 2 ? c : within(c, p, new Vector3(1, 0.1, 0.3), 0.4, 0.3));
      for (let k = 0; k < 6; k++) pieces.step(DT);
    }
    pieces.restore(e);
    e.rig.pos('spine_02', p);
    pieces.cut(e, plane(p, n.set(0.2, 1, 0.1)));
    focus.copy(e.pos).setY(0);
  }
  if (!blind) await picture.prepare(renderer);
  draw();
  for (const e of one) pieces.restore(e);
}
const nextFrame = () => Promise.race([new Promise(requestAnimationFrame), new Promise(r => setTimeout(r, 120))]); // three draws the scene once per browser frame at most; a hidden tab has none
await nextFrame();
seek(0.3);
stains.splash(hero.pos.clone().setY(1), new Vector3(0, 0, 1), 0.3, 1);
stains.spot([hero.pos.x, hero.pos.z, 0.1, 0.1, 0, 1, 1]);
rehearse();
await (renderer.backend as any).device?.queue.onSubmittedWorkDone();
await later;
await nextFrame();
ahead.keep(true);
if (chapter) ahead.done(['place:' + scenery.id]);
open();
loading.remove();
/** Puts Continue under what is written on black, and waits for it. */
function more() {
  const b = document.createElement('button');
  b.className = 'more';
  b.innerHTML = 'Continue<kbd>E</kbd>';
  veil.append(b);
  return new Promise<void>(done => {
    const on = (e: Event) => {
      if (menu.open || (e instanceof KeyboardEvent && !['KeyE', 'Enter', 'NumpadEnter', 'Space'].includes(e.code))) return;
      removeEventListener('keydown', on);
      removeEventListener('pointerdown', on);
      b.remove();
      done();
    };
    addEventListener('keydown', on);
    addEventListener('pointerdown', on);
    enough = () => {
      menu.hide(true);
      on(new Event('enough'));
    };
  });
}
here = false;
Object.assign(window, {
  lab: {
    cutter,
    pieces,
    casting,
    stains,
    target,
    outline: picture.outline,
    plane,
    within,
    cams,
    focus,
    IMPALE,
    dress,
    seek,
    draw,
    world,
    hero,
    enemies,
    ui: lab,
    sound,
    menu,
    settings,
    scenery,
    ahead,
    trips,
    get place() {
      return place;
    },
    get level() {
      return scenery.level;
    },
    get stage() {
      return stage;
    },
    camera,
    renderer,
    /** Goes to a chapter, to { look, foes }, or without anything to the main menu */ go: travel,
    step: (n: number) => {
      for (let i = 0; i < n; i++) advance();
    },
  },
});
if (!test) {
  renderer.setAnimationLoop(frame);
  halt = () => {
    renderer.setAnimationLoop(null);
    sound.hush();
    sound.volume = 0;
  };
  void sound.load();
}
await proceed(0);
