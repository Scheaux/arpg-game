import {
  Color,
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardNodeMaterial,
  type PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  type Scene,
  SpotLight,
  type Texture,
  Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import { exp, float, fog, max, pmremTexture, positionView, positionWorld, smoothstep, time, uniform } from 'three/tsl';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { floorMaterial } from '../fx/materials';
import { Q } from '../quality';
import { type Built, Fire, cloud1, heroAt } from './kit';
import { LOOKS, type Look, envScene } from './looks';
import { haze, nightSky } from './sky';

/** The plain test room, which is no look at all */
export const ROOM = 'room';

/**
 * Every place there is, and the light in it. Only one is shown at a time. They all share one set of lamps, one fog and one sky to reflect, and going
 * somewhere else only changes their numbers: with lamps of its own each place would need every shader built anew, and that is what loading screens
 * are made of. The test room is the exception, it is lit by a spotlight.
 */
export class Scenery {
  /** Which place it is */ id = ROOM;
  look?: Look;
  readonly sun = new DirectionalLight();
  private rim = new DirectionalLight();
  private hemi = new HemisphereLight();
  private aura = new PointLight(0xffffff, 1, 11, 1.35);
  private lamps = new Group();
  private room = new Group();
  private key = new SpotLight(0xffc595, 340, 26, 0.62, 0.75, 1.7);
  /** What is built, by who builds it: the same place at another hour is not built twice */
  private sets = new Map<Look['build'], Promise<{ root: Group; built: Built }>>();
  private skies = new Map<string, Texture>();
  private now?: { root: Group; built: Built };
  /** What goes darker, how bright it is here, and by how much of that at most */ private dims: [
    light: { intensity: number },
    full: number,
    most: number,
  ][] = [];
  private dimmed = 0;
  private air = uniform(new Vector3());
  private thin = uniform(0);
  private low = uniform(0);
  private top = uniform(1);
  private far = fog(
    this.air as any,
    // thin everywhere, thicker near the ground. Counted from 9 m, so the fight itself stays clear
    float(1).sub(
      exp(
        max(positionView.length().sub(9), 0)
          .mul(
            smoothstep(this.top, 0, max(positionWorld.y, 0))
              .mul(cloud1(positionWorld.xz.mul(0.3).add(time.mul(0.05))).add(0.1))
              .mul(this.low)
              .add(this.thin),
          )
          .negate(),
      ),
    ),
  );
  private dusk = new FogExp2(0x07080b, 0.038);
  private night = nightSky();
  /** The ground that shows a reflection, once it is built */ mirror?: Mesh;
  private mirrored?: ReturnType<typeof pmremTexture>;
  constructor(
    private renderer: WebGPURenderer,
    private scene: Scene,
  ) {
    const { sun, key, lamps, room } = this,
      c = sun.shadow.camera;
    sun.castShadow = true;
    c.left = c.bottom = -12;
    c.right = c.top = 12;
    c.near = 1;
    c.far = 46;
    sun.shadow.mapSize.set(Q.shadow, Q.shadow);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.025;
    sun.shadow.autoUpdate = false; // redrawn once per frame in main.ts, not again for the reflection
    lamps.name = 'lamps';
    lamps.add(sun, sun.target, this.rim, this.hemi, this.aura, ...Fire.pool);
    const floor = new Mesh(new PlaneGeometry(80, 80).rotateX(-Math.PI / 2), floorMaterial()),
      back = new DirectionalLight(0x8fb0ff, 3.1);
    floor.receiveShadow = true;
    key.position.set(-5.5, 8.5, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.camera.near = 2;
    key.shadow.radius = 4;
    back.position.set(6, 6, -8);
    room.name = 'test room';
    room.add(floor, new HemisphereLight(0x6f86ad, 0x1a120c, 0.34), key, key.target, back);
    lamps.visible = room.visible = false;
    lamps.userData.apart = room.userData.apart = true;
    scene.add(lamps, room);
  }
  get level() {
    return this.look?.level;
  }
  /** The stones of the place that is shown */
  get root() {
    return this.now?.root ?? this.room;
  }
  /** Builds a place, out of sight. Once: after that it is there. */
  async build(id: string) {
    const look = LOOKS[id];
    if (!this.skies.has(id)) {
      const G = new PMREMGenerator(this.renderer);
      this.skies.set(id, (look ? G.fromScene(envScene(look), 0.03) : G.fromScene(new RoomEnvironment(), 0.04)).texture);
    }
    if (!look) return { root: this.room };
    let set = this.sets.get(look.build);
    if (!set) {
      const root = new Group();
      root.name = id;
      root.visible = false;
      root.userData.apart = true; // from everything that goes from place to place with her
      root.updateMatrixWorld = force => root.visible && Group.prototype.updateMatrixWorld.call(root, force); // out of sight, it costs nothing
      set = look.build(root).then(built => {
        this.scene.add(root);
        root.traverse(o => {
          if (((o as Mesh).material as any)?.mirror) this.mirror = o as Mesh;
        });
        return { root, built };
      });
      this.sets.set(look.build, set);
    }
    return set;
  }
  /** The light shafts read the shadow of the sun, and that has to be there before the first picture, even if it is one without a sun. */
  async light(camera: PerspectiveCamera) {
    const was = [this.lamps.visible, this.room.visible],
      x = new Mesh(new PlaneGeometry(), new MeshStandardNodeMaterial());
    x.receiveShadow = true;
    x.frustumCulled = false;
    this.lamps.visible = true;
    this.room.visible = false;
    await this.renderer.compileAsync(x, camera, this.scene);
    [this.lamps.visible, this.room.visible] = was;
  }
  /** Shows it instead of the one before. */
  async enter(id: string) {
    const set = await this.build(id),
      { scene, renderer, sun, rim, hemi, aura } = this,
      look = (this.look = LOOKS[id]),
      sky = this.skies.get(id)!;
    this.id = id;
    if (this.now) this.now.root.visible = false;
    this.now = 'built' in set ? set : undefined;
    set.root.visible = true;
    this.lamps.visible = !!look;
    this.room.visible = !look;
    if (this.mirrored) this.mirrored.value = sky;
    else scene.environmentNode = (this.mirrored = pmremTexture(sky)) as any;
    Fire.here = this.now?.built.fire;
    Fire.here?.clear();
    this.dimmed = 0;
    if (!look) {
      scene.background = new Color(0x07080b);
      scene.backgroundNode = scene.fogNode = null;
      scene.fog = this.dusk;
      scene.environmentIntensity = 0.24;
      renderer.toneMappingExposure = 1.15;
      this.dims = [];
      return;
    }
    const bg = new Color(look.bg),
      { key, hemi: h } = look;
    scene.background = bg;
    scene.backgroundNode = look.moonlit ? this.night : null;
    scene.fog = null;
    scene.fogNode = this.far;
    this.air.value.set(bg.r, bg.g, bg.b);
    this.thin.value = look.fog;
    this.low.value = look.low;
    this.top.value = look.lowTop;
    if (look.haze) haze.value.set(...look.haze);
    scene.environmentIntensity = look.env.i;
    renderer.toneMappingExposure = look.grade.exposure;
    sun.color.set(key.color);
    sun.shadow.radius = key.soft;
    rim.color.set(look.rim.color);
    rim.position.set(...look.rim.from);
    hemi.color.set(h[0]);
    hemi.groundColor.set(h[1]);
    aura.color.set(look.aura.color);
    this.dims = [
      [sun, key.i, 0.8],
      [rim, look.rim.i, 0.7],
      [hemi, h[2], 0.6],
      [aura, look.aura.i * 1.7, 0.55],
    ];
    for (const [l, full] of this.dims) l.intensity = full;
    this.now!.built.day?.(!!look.day);
  }
  /** What moves in it. t: s, focus: what the camera looks at, at: where she is, dim: how much of the light is out, 0..1 */
  tick(t: number, focus: Vector3, at: Vector3, dim: number) {
    if (!this.now) return;
    this.now.built.tick(t, focus);
    (heroAt.value as Vector3).copy(at);
    this.aura.position.set(at.x + 0.5, 2.9, at.z + 1.5);
    if (dim < 0.004) dim = 0;
    if (dim !== this.dimmed) for (const [l, full, most] of this.dims) l.intensity = full * (1 - most * dim);
    this.dimmed = dim;
    this.sun.shadow.needsUpdate = true;
  }
  /** The main light goes with the camera. */
  aim(focus: Vector3) {
    const { sun, key, look } = this;
    key.position.set(focus.x - 5.5, 8.5, focus.z + 5);
    key.target.position.set(focus.x, 0.5, focus.z);
    if (!look) return;
    sun.target.position.set(Math.round(focus.x), 0, Math.round(focus.z));
    sun.position
      .set(...look.key.from)
      .normalize()
      .multiplyScalar(22)
      .add(sun.target.position);
  }
}
