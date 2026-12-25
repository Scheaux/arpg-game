import {
  ACESFilmicToneMapping,
  Color,
  Frustum,
  Group,
  Matrix4,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Raycaster,
  RenderPipeline,
  Scene,
  SkeletonHelper,
  SpotLight,
  Vector2,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import {
  Fn,
  builtinAOContext,
  exp,
  float,
  fog,
  max,
  min,
  mix,
  mrt,
  normalView,
  pass,
  positionView,
  positionWorld,
  screenUV,
  smoothstep,
  time,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { denoise } from 'three/addons/tsl/display/DenoiseNode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { godrays } from 'three/addons/tsl/display/GodraysNode.js';
import { bilateralBlur } from 'three/addons/tsl/display/BilateralBlurNode.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { ClipBank } from './anim/pose';
import { assassinMaterials, loadCharTextures, maidMaterials, taceMaterials } from './fx/characters';
import { Hair, solidOf } from './fx/Hair';
import { Mantle, netOf } from './fx/Mantle';
import { HIP, MAID, Skirt, Worn } from './fx/Skirt';
import { kitchenKnife } from './fx/knife';
import { floorMaterial } from './fx/materials';
import { Assassin, RUN } from './game/Assassin';
import { Cast, type Role, filesOf, lives } from './game/cast';
import { type Enemy } from './game/Enemy';
import { HUNGER } from './game/hunger';
import { HURT } from './game/fall';
import { Target } from './game/Target';
import { Outline, RED, YELLOW } from './fx/Outline';
import { DT, World, bindMaterials } from './game/World';
import { IMPALE } from './game/impale';
import { CutMode } from './CutMode';
import { Caption } from './Caption';
import { Lab } from './Lab';
import { SkillBar } from './SkillBar';
import { Mixer } from './sound/Sound';
import { PLACES, Place } from './sound/place';
import { SOUNDS, heard, throat } from './sound/sounds';
import { Impale } from './game/skills/impale';
import type { Aim, Slot } from './game/skills/slot';
import { Pieces, plane, within } from './gore/Pieces';
import { Physics, loadPhysics } from './gore/physics';
import { Bleed } from './gore/Bleed';
import { Stains } from './gore/Stains';
import { cloud1, heroAt } from './looks/kit';
import { LOOKS, envScene } from './looks/looks';
import { Mood } from './looks/mood';
import { nightSky } from './looks/sky';
import { CHAPTERS, keep, kept, open } from './story/chapters';
import { type ChapterId, Stage } from './story/stage';
import { LINES, type Line } from './story/lines';
import { forget, load, save } from './story/tale';
import { Q, Scaler, choice, gpuName, tierName, useWebGL, weak } from './quality';

const params = new URLSearchParams(location.search),
  /** The story: ?chapter=noon. Without it everything is as free as ever */ chapterId = params.get('chapter') as ChapterId | null,
  chapter = chapterId ? CHAPTERS[chapterId] : undefined,
  tale = load();
if (params.has('hour')) tale.hour = params.get('hour') === 'day' ? 'day' : 'night';
const veil = document.getElementById('veil')!;
if (chapter) {
  // it is black until everything is there, and sometimes there is something to read
  document.body.dataset.story = chapterId!;
  veil.style.opacity = '1';
  for (const id of chapter.written?.(tale) ?? []) {
    const p = document.createElement('p');
    p.textContent = (LINES[id] as Line).text;
    veil.append(p);
  }
}
const lookId = chapter?.look(tale) ?? params.get('look') ?? (params.has('test') ? 'room' : 'castle'),
  look = LOOKS[lookId]; // 'room' is the plain test room, which the behaviour checks use
const blind = params.has('blind'); // everything runs but the picture is left out: how checks work on machines without a graphics card
const renderer = new WebGPURenderer({ antialias: false, powerPreference: 'high-performance', forceWebGL: useWebGL });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
document.body.prepend(renderer.domElement);
await renderer.init();

const scene = new Scene();
scene.background = new Color(0x07080b);
scene.fog = new FogExp2(0x07080b, 0.038);
scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.24;
const camera = new PerspectiveCamera(30, innerWidth / innerHeight, 0.5, 80);
let mood: Mood | undefined,
  sun: DirectionalLight | undefined,
  tick = (_t: number, _f: Vector3) => {};
/** What goes darker with world.dim, and by how much of itself at most */
const lamps: [light: { intensity: number }, most: number][] = [];
let dim = 0,
  full: number[] = [];
if (look) {
  const k = look.key,
    [sky, gnd, hi] = look.hemi,
    root = new Group();
  scene.background = new Color(look.bg);
  scene.fog = null;
  const pm = new PMREMGenerator(renderer),
    reflect = (sky: number, mid: number) => {
      scene.environment?.dispose();
      scene.environment = pm.fromScene(envScene({ key: k, env: { ...look.env, sky, mid } }), 0.03).texture;
    };
  reflect(look.env.sky, look.env.mid);
  scene.environmentIntensity = look.env.i;
  const d = positionView.length(),
    low = smoothstep(look.lowTop, 0, max(positionWorld.y, 0))
      .mul(cloud1(positionWorld.xz.mul(0.3).add(time.mul(0.05))).add(0.1))
      .mul(look.low); // thin everywhere, thicker near the ground. Counted from 9 m, so the fight itself stays clear
  const sunL = new DirectionalLight(k.color, k.i),
    rl = new DirectionalLight(look.rim.color, look.rim.i),
    hemi = new HemisphereLight(sky, gnd, hi);
  if (look.moonlit)
    mood = new Mood({
      scene,
      key: sunL,
      rim: rl,
      hemi,
      base: { key: k.i, rim: look.rim.i, hemi: hi, env: look.env.i, exposure: look.grade.exposure },
      expose: e => {
        renderer.toneMappingExposure = e;
      },
      env: reflect,
    });
  const air = mood ? mood.air : vec3(...new Color(look.bg).toArray());
  if (mood) scene.backgroundNode = nightSky(mood);
  scene.fogNode = fog(air as any, float(1).sub(exp(max(d.sub(9), 0).mul(low.add(look.fog)).negate())));
  sun = sunL;
  sun.castShadow = true;
  const c = sun.shadow.camera;
  c.left = c.bottom = -12;
  c.right = c.top = 12;
  c.near = 1;
  c.far = 46;
  sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = k.soft;
  sun.shadow.autoUpdate = false; // redrawn once per frame in draw(), not again for the reflection
  rl.position.set(...look.rim.from);
  scene.add(sun, sun.target, rl, hemi, root);
  if (!mood) renderer.toneMappingExposure = look.grade.exposure;
  const build = await look.build(root, mood?.haze),
    aura = new PointLight(look.aura.color, look.aura.i * 1.7, 11, 1.35);
  scene.add(aura);
  lamps.push([sunL, 0.8], [rl, 0.7], [hemi, 0.6], [aura, 0.55]);
  tick = (t, f) => {
    build(t, f);
    const at = cutter.active ? cutter.spot : hero.pos;
    (heroAt.value as Vector3).copy(at);
    aura.position.set(at.x + 0.5, 2.9, at.z + 1.5);
  };
} else {
  const floor = new Mesh(new PlaneGeometry(80, 80).rotateX(-Math.PI / 2), floorMaterial());
  floor.receiveShadow = true;
  scene.add(floor);
}
if (!look) scene.add(new HemisphereLight(0x6f86ad, 0x1a120c, 0.34));
const key = new SpotLight(0xffc595, 340, 26, 0.62, 0.75, 1.7);
key.position.set(-5.5, 8.5, 5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.02;
key.shadow.camera.near = 2;
key.shadow.radius = 4;
if (!look) scene.add(key, key.target);
const rim = new DirectionalLight(0x8fb0ff, 3.1);
rim.position.set(6, 6, -8);
if (!look) scene.add(rim);

/** Who is played: ?hero=tace, maid or assassin */
const HEROES = { tace: 'Tace', maid: 'Maid', assassin: 'Assassin' },
  who = (chapter ? 'tace' : (Object.keys(HEROES).find(h => h === params.get('hero')) ?? 'tace')) as keyof typeof HEROES;
/** Who is there: ?foes=guards. The thralls if nothing is said */
const FOES: Record<string, { name: string; cast: Role[]; /** Where she begins */ start?: [x: number, z: number] }> = {
    thralls: {
      name: 'Thralls',
      cast: ([[0, 0, 0], [3.4, -2.2, 0.5], [-3.6, -1.8, -0.4], ...(look?.level?.spawns ?? [])] as [number, number, number][]).map(at => ({
        who: 'thrall',
        at,
      })),
    },
    guards: {
      name: 'Guards',
      cast: [
        { who: 'guard', at: [0.6, 0.2, 0.5], band: 0 },
        { who: 'guard', at: [2.3, -1.3, -0.9], band: 0, torch: true },
        { who: 'guard', at: [-0.4, -2.2, 0.5], band: 0 },
        ...((look?.level?.spawns ?? []).map((at, i) => ({ who: 'guard', at, band: i < 2 ? 1 : 2, torch: i % 2 === 1 })) as Role[]),
      ],
    },
    beasts: {
      name: 'Beasts',
      cast: ([[1.5, -1.5, 0], [-3.2, -4, 0.4], ...(look?.level?.spawns.slice(0, 4) ?? [])] as [number, number, number][]).map(at => ({
        who: 'beast',
        at,
      })),
    },
    keeper: {
      name: 'Gravekeeper',
      ...(look?.level?.spawns.length
        ? {
            start: [31.5, 0.4],
            cast: [
              { who: 'keeper', at: [42.3, 2.2, Math.PI / 2] },
              ...look.level.spawns.slice(0, 4).map(at => ({ who: 'thrall', at }) as Role),
            ],
          }
        : {
            cast: [
              { who: 'keeper', at: [0, 0, 0] },
              { who: 'thrall', at: [7, -6, 0.5] },
              { who: 'thrall', at: [-7, -6, -0.4] },
            ],
          }),
    },
  },
  foes = params.get('foes') ?? 'thralls',
  begins = chapter?.start,
  { cast, start } = chapter ? { cast: chapter.cast(tale), start: begins!.slice(0, 2) } : (FOES[foes] ?? FOES.thralls);
// an empty house: the rest of the game always has somebody to look at, however far away
if (!cast.length) cast.push({ who: 'hanged', at: [0, -40, 0] });
const L = new GLTFLoader(),
  files = filesOf([...cast, { who: 'thrall', at: [0, 0, 0] }]),
  [[clipsG, heroG, props, ...folk], tex] = await Promise.all([
    Promise.all(
      ['enemy_and_clips', who, 'props', ...files, ...(lives(cast) ? ['people_clips'] : [])].map(n => L.loadAsync(`assets/${n}.glb`)),
    ),
    loadCharTextures(),
    loadPhysics(),
  ]),
  models = Object.fromEntries(files.map((f, i) => [f, folk[i].scene]));
const bank = new ClipBank(clipsG.scene, [...clipsG.animations, ...(folk[files.length]?.animations ?? [])]);

const steel = who === 'maid' ? kitchenKnife() : props.scene.getObjectByName('Dagger')!;
steel.traverse(o => {
  const m = o as Mesh;
  if (m.isMesh) {
    m.castShadow = true;
    if (who !== 'maid') (m.material as MeshStandardMaterial).envMapIntensity = 6;
  }
});
let hers: ((n: string) => any) | undefined, mantle: Mantle | undefined, hair: Hair | undefined;
const ghostSrc = clone(heroG.scene),
  hero = new Assassin(
    bank,
    heroG.scene,
    steel,
    who === 'maid'
      ? (rig, u) => new Skirt(rig, MAID, (hers = maidMaterials(u, tex))('Skirt'), hers('Apron'))
      : who === 'tace'
        ? (rig, u, glare) => {
            hers = taceMaterials(u, tex, glare);
            mantle = new Mantle(rig, netOf(heroG.scene), hers('Plume'));
            hair = new Hair(rig, hers('Loose'), solidOf(heroG.scene), mantle);
            return new Worn([hair, new Skirt(rig, HIP, hers('Rag')), mantle]);
          }
        : undefined,
  );
bindMaterials(heroG.scene, (hers ??= assassinMaterials(hero.u, tex)));
const casting = new Cast(bank, tex, models, scene),
  enemies = cast.map((r, i) => casting.make(r, i));
const world = new World(scene, hero, enemies, steel.clone(), ghostSrc, look?.level),
  START = start ? new Vector3(start[0], 0, start[1]) : new Vector3(-4.3, 0, 2.7),
  AXIS = start ? Math.atan2(START.x - enemies[0].home.x, START.z - enemies[0].home.z) : Math.atan2(START.x, START.z);
casting.wake(world);
const solid = new Physics(scene, DT),
  pieces = new Pieces(scene, models.thrall, enemies, solid),
  rooms = look?.level?.floor ?? [[-10, 10, -10, 10]],
  stains = new Stains(
    [0, 1, 2, 3].map(k => (k % 2 ? Math.max : Math.min)(...rooms.map(f => f[k])) + (k % 2 ? 1.2 : -1.2)) as [
      number,
      number,
      number,
      number,
    ],
  );
for (const e of enemies)
  if (e.kind.id !== 'thrall' && !pieces.knows(e.kind.id)) pieces.add(e.kind.id, models[filesOf([cast[enemies.indexOf(e)]])[0]]);
scene.add(stains.walls);
pieces.bleed = new Bleed(stains, world.blood, solid, (x, z) =>
  rooms.some(([a, b, c, d]) => x > a - 0.6 && x < b + 0.6 && z > c - 0.6 && z < d + 0.6),
);
world.parts = pieces;
pieces.bleed.pieces = pieces;
pieces.onDrop = (n, at, power) => world.onEvent(n, at, power);
pieces.onSplit = s => world.skills.forEach(k => k.split?.(s));
for (const e of enemies) {
  e.onReset = () => pieces.restore(e, true);
  e.onDie = h => pieces.collapse(e, h);
}
{
  const f = new Frustum(),
    m = new Matrix4();
  pieces.seen = p => f.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).containsPoint(p);
}
if (!chapter && foes === 'thralls') enemies[0].homeYaw = AXIS;
hero.after = dt => world.feed.pose(dt);
{
  const minds = world.fight.guards;
  for (const e of enemies) if (e.kind.id === 'guard') e.easy = () => minds.easy(e);
}
function resetAll() {
  hero.pos.copy(START);
  hero.yaw = begins?.[2] ?? AXIS + Math.PI;
  world.reset();
}
const stage =
  chapter &&
  new Stage(
    world,
    cast,
    tale,
    o => scene.add(o),
    on => dress(on),
  );
if (stage) {
  const play = chapter!.play(stage);
  stage.onLeave = (to, t) => {
    if (!live || params.has('test')) return;
    save(t);
    keep(to);
    open(to);
  };
  world.scenes.push({
    reset() {},
    late() {
      stage.reset();
      play.reset();
      world.beware();
      hero.settled();
    },
    step(w, dt) {
      stage.step(dt);
      play.step(w, dt);
    },
  });
}
let live = false; // the game is played, and not wound to some moment
resetAll();

// Post: ambient occlusion only darkens indirect light, then bloom, a cold/warm grade and a vignette.
const pre = pass(scene, camera);
pre.transparent = false;
pre.setMRT(mrt({ output: normalView }));
const depth = pre.getTextureNode('depth'),
  nrm = pre.getTextureNode(),
  aoP = ao(depth, nrm, camera);
aoP.resolutionScale = 0.5;
aoP.radius.value = 0.45; // the depth pre-pass only runs if occlusion or light shafts use it
const main = pass(scene, camera, { samples: Q.msaa });
const aoClean = (denoise(aoP.getTextureNode(), { depth, normal: nrm, camera }) as any).getTextureNode();
if (Q.ao) main.contextNode = builtinAOContext(aoClean.sample(screenUV).r);
const col = main.getTextureNode(),
  pulse = uniform(0);
const G = look?.grade ?? { sat: 0.9, shadow: [0.9, 0.97, 1.12], high: [1.06, 1, 0.93], bloom: 0.5, vignette: 0.8, contrast: 1 };
let lit: any = col.rgb;
if (look?.rays && sun && Q.rays) {
  const R = godrays(depth as any, camera, sun as any);
  R.raymarchSteps.value = 32;
  R.density.value = 7 * look.rays;
  R.maxDensity.value = 0.8;
  R.distanceAttenuation.value = 1.2;
  lit = lit.add(
    (bilateralBlur(R.getTextureNode() as any) as any).r
      .mul((mood ? mood.disc.mul(0.38) : vec3(...new Color(look.key.color).toArray())) as any)
      .mul(0.16 * look.rays),
  );
}
if (G.contrast !== 1) lit = lit.div(0.18).max(1e-5).pow(G.contrast).mul(0.18);
const gl = lit.dot(vec3(0.2126, 0.7152, 0.0722)),
  graded = mix(vec3(gl), lit, mood ? mood.sat : float(G.sat)).mul(
    mix(
      mood ? (mood.shadow as any) : vec3(...(G.shadow as [number, number, number])),
      mood ? (mood.high as any) : vec3(...(G.high as [number, number, number])),
      smoothstep(0, 0.5, gl),
    ),
  );
const vig = smoothstep(1.05, 0.3, screenUV.sub(0.5).length().mul(1.25))
  .mul(G.vignette)
  .add(1 - G.vignette);
/** What glows: the average around each place, and the brighter one point is the less it counts. Otherwise a glint on wet stone that is one pixel wide lights up half the screen in one frame and is gone in the next. */
const step = uniform(new Vector2(1 / 400, 1 / 300)),
  bright = Fn(() => {
    const sum = vec3(0).toVar(),
      all = float(0).toVar();
    for (const x of [-1, 0, 1])
      for (const y of [-1, 0, 1]) {
        const c: any = min(max((col as any).sample(uv().add(step.mul(vec2(x, y)))).rgb, 0), 3), // the moon in a puddle is hundreds of times brighter than white and would fog the whole screen
          w = float(1).div(
            c
              .dot(vec3(0.2126, 0.7152, 0.0722))
              .mul(2)
              .add(1),
          );
        sum.addAssign(c.mul(w));
        all.addAssign(w);
      }
    return vec4(sum.div(all), 1);
  }),
  glow = bloom(bright() as any, G.bloom * 1.25, 0.55, 0.7);
glow.smoothWidth.value = 0.5; // it fades in: nothing begins to glow from one frame to the next
const pipe = new RenderPipeline(renderer);
const outline = new Outline();
pipe.outputNode = outline.over(
  graded
    .add((glow as any).rgb)
    .mul(vig)
    .add(vec3(0.3, 0.01, 0.006).mul(pulse).mul(float(1).sub(vig))),
);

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
  aimed = new Vector3();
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
for (const k of ['close', 'side', 'back']) cams[k].off.applyAxisAngle(new Vector3(0, 1, 0), AXIS); // these three are framed relative to the attack line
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
    shot.at.copy(world.shot.at);
    shot.off.copy(world.shot.off);
    shot.fov = world.shot.fov * (wide < 1.2 ? 1.3 : 1);
    framed = 1;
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
  key.position.set(focus.x - 5.5, 8.5, focus.z + 5);
  key.target.position.set(focus.x, 0.5, focus.z);
  if (sun) {
    sun.target.position.set(Math.round(focus.x), 0, Math.round(focus.z));
    sun.position
      .set(...look.key.from)
      .normalize()
      .multiplyScalar(22)
      .add(sun.target.position);
  }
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
  news: { name: string; until: number; at: Vector3; power: number; who?: Enemy }[] = [],
  place = new Place(sound, spot, PLACES[look ? lookId : 'room']);
const caption = new Caption(document.getElementById('say')!);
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

for (const [id, name] of [
  ...Object.entries(LOOKS)
    .filter(([, l]) => !l.story)
    .map(([k, l]) => [k, l.name]),
  ['room', 'Test room'],
]) {
  const b = document.createElement('button');
  b.textContent = name;
  b.setAttribute('aria-pressed', String(id === (look ? lookId : 'room')));
  b.onclick = () => {
    const q = new URLSearchParams(location.search);
    q.set('look', id);
    location.search = q.toString();
  };
  document.getElementById('look')!.append(b);
}
{
  // the story: from the beginning, or where it was left
  const box = document.getElementById('story')!,
    button = (name: string, f: () => void) => {
      const b = document.createElement('button');
      b.textContent = name;
      b.onclick = f;
      box.append(b);
    },
    left = kept();
  button('From the beginning', () => {
    forget();
    keep('noon');
    open('noon');
  });
  if (left && !chapter) button('Go on', () => open(left));
  if (chapter) button('Free play', () => open());
}
for (const [id, name] of Object.entries(HEROES)) {
  const b = document.createElement('button');
  b.textContent = name;
  b.setAttribute('aria-pressed', String(id === who));
  b.onclick = () => {
    const q = new URLSearchParams(location.search);
    q.set('hero', id);
    location.search = q.toString();
  };
  document.getElementById('hero')!.append(b);
}
for (const [id, { name }] of Object.entries(FOES)) {
  const b = document.createElement('button');
  b.textContent = name;
  b.setAttribute('aria-pressed', String(id === foes));
  b.onclick = () => {
    const q = new URLSearchParams(location.search);
    q.set('foes', id);
    location.search = q.toString();
  };
  document.getElementById('foes')!.append(b);
}
for (const id of ['auto', 'low', 'medium', 'high']) {
  const b = document.createElement('button');
  b.textContent = id[0].toUpperCase() + id.slice(1);
  b.title = id === 'auto' ? `Now using ${tierName}` : '';
  b.setAttribute('aria-pressed', String(id === (['low', 'medium', 'high'].includes(choice) ? choice : 'auto')));
  b.onclick = () => {
    localStorage.setItem('quality', id);
    const q = new URLSearchParams(location.search);
    q.delete('q');
    location.search = q.toString();
  };
  document.getElementById('quality')!.append(b);
}
for (const [id, name, level] of [
  ['full', 'Full', 2],
  ['blood', 'Blood only', 1],
  ['off', 'Off', 0],
] as const) {
  const b = document.createElement('button'),
    box = document.getElementById('gore')!;
  b.textContent = name;
  b.dataset.v = id;
  const set = () => {
    world.gore = level;
    box.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  };
  b.onclick = () => {
    localStorage.setItem('gore', id);
    set();
    b.blur();
  };
  box.append(b);
  if ((localStorage.getItem('gore') ?? 'full') === id) set();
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
    fights = id === 'fight';
    world.fight.on = lab.mode === 'play' && fights;
    box.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  };
  b.onclick = () => {
    localStorage.setItem('thralls', id);
    set();
    b.blur();
  };
  box.append(b);
  if ((localStorage.getItem('thralls') ?? (params.has('test') ? 'still' : 'fight')) === id) set();
}
for (const [id, name] of [
  ['off', 'Off'],
  ['hungry', 'Hungry'],
  ['fed', 'Fed'],
]) {
  // for as long as there is no den that decides it
  const b = document.createElement('button'),
    box = document.getElementById('hunger')!;
  b.textContent = name;
  const set = () => {
    world.hunger.on = id !== 'off';
    world.hunger.left = world.hunger.start = id === 'fed' ? HUNGER.lasts : 0;
    box.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  };
  b.onclick = () => {
    localStorage.setItem('hunger', id);
    set();
    b.blur();
  };
  box.append(b);
  if ((params.get('hunger') ?? (params.has('test') ? null : localStorage.getItem('hunger')) ?? 'off') === id) set();
}
if (chapter) fights = true;
{
  // Volume, remembered. M turns it off and on
  const slider = document.getElementById('loud') as HTMLInputElement,
    button = document.getElementById('mute')!;
  let mute = localStorage.getItem('mute') === '1';
  slider.value = localStorage.getItem('volume') ?? '0.7';
  const set = () => {
    sound.volume = mute ? 0 : +slider.value;
    button.setAttribute('aria-pressed', String(!mute && +slider.value > 0));
  };
  slider.oninput = () => {
    mute = false;
    localStorage.setItem('volume', slider.value);
    localStorage.setItem('mute', '0');
    set();
  };
  slider.onchange = () => slider.blur();
  button.onclick = () => {
    mute = !mute;
    localStorage.setItem('mute', mute ? '1' : '0');
    set();
    button.blur();
  };
  addEventListener('keydown', e => {
    if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) button.click();
  });
  set();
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
if (mood) mood.panel(document.getElementById('mood')!);
if (weak) {
  const n = document.getElementById('slow')!;
  n.hidden = false;
  n.title = gpuName;
}
const skel = [hero, ...enemies].map(a => {
  const s = new SkeletonHelper(a.group as Object3D);
  s.visible = false;
  scene.add(s);
  return s;
});
const bar = new SkillBar(document.getElementById('skills')!, world);
let last = performance.now(),
  acc = 0,
  fps = 60;
/** Tace with her feather mantle or without it. */
function dress(on: boolean) {
  if (!mantle || !hair) return;
  mantle.mesh.visible = on;
  hero.group.traverse(o => {
    if (o.userData.part === 'Feather' || o.userData.part === 'Clasp') o.visible = on;
  });
  hair.lieOn(on ? mantle : null);
  if (on) mantle.reset();
}
if (mantle) document.getElementById('cloak')!.nextSibling!.textContent = 'Mantle';
function frame(now: number) {
  const dtReal = now - last,
    dt = Math.min(0.05, dtReal / 1000);
  last = now;
  fps += (1 / Math.max(dt, 0.001) - fps) * 0.05;
  skel.forEach(s => (s.visible = lab.skeleton));
  hero.cloak.mesh.visible = (lab.cloak || !!mantle) && !cutter.active;
  if (mantle && mantle.mesh.visible !== lab.cloak) dress(lab.cloak);
  if (stage) {
    veil.style.opacity = String(stage.dark);
    if (!stage.dark && veil.firstChild) veil.replaceChildren();
  }
  if (cutter.active) cutter.frame(dt * lab.speed, lab.playing);
  world.vfx = lab.vfx;
  if (lab.playing) {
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
    target.look(over ? ray.ray : null, enemies);
  } else target.clear();
  marking = dt;
  if (lab.playing) caption.step(dt * lab.speed);
  listen();
  draw();
  if (!params.has('test')) scaler!.frame(dtReal);
  if (lab.mode === 'play') bar.update();
  lab.update(fps, target.now ?? hero.target ?? enemies[0], `${renderer.domElement.width}×${renderer.domElement.height}`);
}
let marking = 0;
/** Hands what happened in this frame to the sound. Left and right are where it is on the screen, loudness is how far it is from her. */
function listen() {
  sound.speed = lab.speed;
  sound.gore = world.gore;
  if (!lab.playing || cutter.active) sound.hush();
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
    dull = far > 3 && !!look?.level && !look.level.clear(hero.pos, at.clone().lerp(hero.pos, 0.6 / far)), // not the wall he stands against
    s = at.clone().project(camera);
  return { side: Math.max(-0.7, Math.min(0.7, (s.z > 1 ? -s.x : s.x) * 0.7)), near: Math.max(0, 1 - Math.max(0, far - 3) / 15) ** 2, dull };
}
let scaler: Scaler | undefined;
/** The glow is as wide and as fine as ever, however many points the picture has got at the moment. */
function halo(px: number) {
  const k = (0.5 * (scaler?.top ?? px)) / px;
  glow.setResolutionScale(k);
  step.value.set(1 / (innerWidth * px * k), 1 / (innerHeight * px * k));
}
function draw() {
  aimCamera(0);
  pulse.value = world.shake + world.pain * 0.5 + 0.22 * Math.max(0, 1 - hero.hp / HURT.health / 0.35);
  tick(world.time, focus);
  if (world.dim !== dim) {
    if (!dim) full = lamps.map(([l]) => l.intensity);
    dim = world.dim < 0.004 ? 0 : world.dim;
    lamps.forEach(([l, most], i) => (l.intensity = full[i] * (1 - most * dim)));
  }
  if (sun) sun.shadow.needsUpdate = true;
  world.sync();
  casting.sync();
  pieces.sync(renderer);
  stains.sync(renderer);
  const who = target.now;
  outline.sync(
    renderer,
    camera,
    marking,
    who?.group ?? null,
    [hero.group, hero.cloak.mesh],
    who && world.fight.peaceful(who) ? YELLOW : RED,
  );
  scaler?.before();
  if (!blind) pipe.render();
}
scaler = new Scaler(
  px => {
    renderer.setPixelRatio(px);
    halo(px);
  },
  params.has('test') ? 1.5 : devicePixelRatio,
);
halo(scaler.px);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  renderer.setSize(innerWidth, innerHeight);
  halo(scaler!.px);
});
// The first cut would otherwise stall while its shaders are built and the browser still runs the slicer unoptimised: practise on one thrall and draw him once, unseen.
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
  if (!blind) await renderer.compileAsync(scene, camera);
  draw();
  for (const e of one) pieces.restore(e);
}
if (!chapter) record();
// The same for everything that is not on screen yet, or only during the skill: one unseen picture of the whole level with nothing left out.
const nextFrame = () => Promise.race([new Promise(requestAnimationFrame), new Promise(r => setTimeout(r, 120))]); // three draws the scene once per browser frame at most; a hidden tab has none
await nextFrame();
seek(0.3);
stains.splash(enemies[0].pos.clone().setY(1), new Vector3(0, 0, 1), 0.3, 1);
world.sync();
stains.sync(renderer);
outline.sync(renderer, camera, 1, enemies[0].group, [hero.group, hero.cloak.mesh]);
tick(world.time, focus);
{
  const hidden: Object3D[] = [],
    culled: Object3D[] = [],
    empty: InstancedMesh[] = [];
  scene.traverse(o => {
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
  });
  if (sun) sun.shadow.needsUpdate = true;
  for (const o of empty) o.count = 1;
  if (!blind) pipe.render();
  for (const o of empty) o.count = 0;
  for (const o of hidden) o.visible = false;
  for (const o of culled) o.frustumCulled = true;
}
await (renderer.backend as any).device?.queue.onSubmittedWorkDone();
await nextFrame();
outline.clear();
seek(0);
if (chapter) {
  lab.cloak = chapter.mantle;
  dress(chapter.mantle);
  lab.setMode('play');
}
if (!params.has('test')) {
  // long enough to read it
  if (veil.firstChild) await new Promise(r => setTimeout(r, Math.max(0, 5000 - performance.now())));
  renderer.setAnimationLoop(frame);
  void sound.load();
}
Object.assign(window, {
  lab: {
    cutter,
    pieces,
    casting,
    stains,
    target,
    outline,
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
    place,
    mood,
    level: look?.level,
    stage,
    camera,
    renderer,
    step: (n: number) => {
      for (let i = 0; i < n; i++) advance();
    },
  },
  ready: true,
});
