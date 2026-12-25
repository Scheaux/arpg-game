import {
  Group,
  type Mesh,
  Object3D,
  type PerspectiveCamera,
  type Scene,
  type SkinnedMesh,
  Texture,
  type WebGPURenderer,
} from 'three/webgpu';
import type { Picture } from './fx/Picture';
import { type Cast, ROLES, type Role, THINGS } from './game/cast';
import type { Pieces } from './gore/Pieces';
import type { Scenery } from './looks/Scenery';
import { Q } from './quality';
import { PROPS } from './story/props';

/** The insides of three.js that say what may be thrown away, and what has been drawn in this frame already */
interface Inside {
  _nodes: { nodeBuilderCache: Map<unknown, Used>; nodeFrame: { update(): void } };
  _pipelines: { caches: Map<unknown, Used>; programs: Record<'vertex' | 'fragment', Map<unknown, Used>> };
}
interface Used {
  usedTimes: number;
}
interface Host {
  renderer: WebGPURenderer;
  scene: Scene;
  picture: Picture;
  scenery: Scenery;
  casting: Cast;
  pieces: Pieces;
  /** Nobody is playing, only the menu is there: less of a pause between two steps */ calm(): boolean;
  /** Fetches somebody's file */ fetch(who: Role['who']): Promise<void>;
}
/** ms of work between two pictures of the game when nobody waits for it, and when somebody does */
const HURRY = 60;

/**
 * Gets places ready while she is still somewhere else, so that going there takes no longer than the dark in between. Little by little: one picture for
 * the graphics card, one shader or one unseen drawing in each frame. When the player is faster than that, hurry() leaves out the pauses.
 */
export class Ahead {
  /** What is there already, or on its way. place:castle, who:guard, things; and what can follow a little later, cut:guard, shine */ private all =
    new Map<string, Promise<void>>();
  private ready = new Set<string>();
  private queue: string[] = [];
  private loop?: Promise<void>;
  /** Called after each of them */ private waits: (() => void)[] = [];
  /** What somebody is waiting for in the dark */ private awaited: string[] = [];
  private stops = false;
  private since = 0;
  /** What is drawn unseen before the next picture of the game */ private paint?: () => void;
  private kept = new WeakSet<Used>();
  /** Off: nothing is prepared unless somebody waits for it */ on = false;
  constructor(private h: Host) {}

  /** Puts these at the front, or at the end. */
  want(what: string[], first = false) {
    const more = what.filter(w => !this.ready.has(w));
    if (first) this.queue = [...more, ...this.queue.filter(w => !more.includes(w))];
    else this.queue.push(...more.filter(w => !this.queue.includes(w)));
    if (this.on) this.start();
  }
  has(what: string[]) {
    return what.every(w => this.ready.has(w));
  }
  /** Waits for these, without any pauses. Only while it is black: what it draws can be seen. */
  async hurry(what: string[]) {
    if (this.has(what)) return;
    this.awaited = what;
    this.want(what, true);
    this.start();
    this.paint?.();
    while (!this.has(what)) await new Promise<void>(r => this.waits.push(r));
  }
  /** It is there now, however that came about. */
  done(what: string[]) {
    for (const w of what) this.ready.add(w);
  }
  /** Before a picture of the game is drawn, in the same breath: whatever is drawn here is painted over at once. */
  turn() {
    this.paint?.();
  }
  /** Finishes what it is at and does nothing more until it is wanted again. While it is black, too. */
  async rest() {
    this.on = false;
    this.stops = true;
    this.paint?.();
    await this.loop;
    this.stops = false;
  }
  /** No pauses. It ends by itself with the last thing that is awaited: what comes after that is done beside the game again */
  private get rushed() {
    return this.stops || !this.has(this.awaited);
  }
  private start() {
    this.loop ??= this.run().finally(() => (this.loop = undefined));
  }
  private async run() {
    while (this.queue.length && !this.stops && (this.on || this.rushed)) {
      const next = this.queue.shift()!;
      if (this.ready.has(next)) continue;
      await this.make(next);
      this.ready.add(next);
      this.waits.splice(0).forEach(f => f());
    }
  }
  private make(what: string) {
    let p = this.all.get(what);
    if (!p) {
      const [kind, name] = what.split(':');
      p =
        kind === 'place'
          ? this.place(name)
          : kind === 'who' || kind === 'cut'
            ? this.who(name as Role['who'], kind === 'cut')
            : this.things(kind === 'shine');
      this.all.set(what, p);
    }
    return p;
  }
  private async place(id: string) {
    const { root } = await this.h.scenery.build(id),
      all = meshes(root);
    await this.pictures(all);
    await this.draw(
      all,
      all.some(m => (m.material as any).mirror),
    );
  }
  /** later: what he looks like once he has been cut, and in wet ground. Nobody has to wait for that before she arrives */
  private async who(who: Role['who'], later: boolean) {
    const { casting, pieces, fetch } = this.h,
      { kind, file } = ROLES[who];
    await fetch(who);
    await pieces.learn(kind.id, casting.models[file]);
    const root = casting.sample(who),
      as = meshes(root) as SkinnedMesh[];
    for (const m of as) m.castShadow = m.receiveShadow = true;
    const cut = pieces.sample(kind.id, casting.look({ who }), as[0].skeleton),
      box = new Group().add(root, cut);
    this.h.scene.add(box);
    box.visible = false;
    box.userData.apart = true;
    await this.pictures(as);
    await this.draw(later ? [...as, ...(cut.children as Mesh[])] : as, later);
    box.removeFromParent();
    forget(box, m => cut.children.includes(m));
  }
  private async things(later: boolean) {
    if (later && !Q.mirror) return;
    const box = new Group().add(...THINGS.map(t => t()), ...PROPS());
    this.h.scene.add(box);
    box.visible = false;
    box.userData.apart = true;
    await this.draw(meshes(box), later);
    box.removeFromParent();
    forget(box, () => true);
  }
  /** Hands textures to the graphics card, one at a time. */
  private async pictures(of: Mesh[]) {
    for (const t of new Set(of.flatMap(textures))) {
      this.h.renderer.initTexture(t);
      await this.breathe();
    }
  }
  /** Builds the shaders for these, and draws each of them once where nobody sees it: shadows and reflections have shaders of their own. */
  private async draw(all: Mesh[], reflected: boolean) {
    const { renderer, picture, scenery } = this.h;
    // one of each kind is enough
    const seen = new Set<string>(),
      some = all.filter(m => {
        const k =
          [m.material].flat().map(x => x.uuid) +
          m.type +
          (m as any).isInstancedMesh +
          m.receiveShadow +
          Object.entries(m.geometry.attributes).map(([n, a]) => [n, a.itemSize, a.normalized, a.array.constructor.name]) + // WebGPU wants to know
          !!m.geometry.index;
        return !seen.has(k) && !!seen.add(k);
      }),
      /** One at a time, a few in the menu, or all that are left if there is no time to lose */
      from = (i: number) => some.slice(i, this.rushed ? undefined : i + (this.h.calm() ? 3 : 1));
    for (let i = 0, now; i < some.length; i += now.length) {
      now = from(i);
      const list = Object.assign(new Object3D(), { children: now, matrixWorldAutoUpdate: false });
      now.forEach(m => m.updateWorldMatrix(true, false));
      const free = unculled(now);
      await picture.prepare(only(renderer, list), reflected);
      free();
    }
    for (let i = 0, now: Mesh[]; i < some.length; i += now.length) {
      now = from(i);
      await new Promise<void>(done => {
        this.paint = () => {
          this.paint = undefined;
          this.alone(reflected && scenery.mirror ? [...now, scenery.mirror] : now);
          done();
        };
        if (this.rushed) this.paint();
      });
      await this.breathe();
    }
    this.keep(true);
  }
  /** Draws nothing but these. Lights stay as they are: they are part of every shader. */
  private alone(these: Mesh[]) {
    const { scene, picture, scenery, renderer } = this.h,
      undo: (() => void)[] = [unculled(these)],
      mine = new Set<Object3D>(these);
    for (const m of these)
      for (let o: Object3D | null = m; o; o = o.parent)
        if (!o.visible) {
          const x = o;
          x.visible = true;
          undo.push(() => (x.visible = false));
        }
    scene.traverseVisible(o => {
      if (mine.has(o) || (o as any).isLight || !('geometry' in o)) return;
      const { mask } = o.layers;
      o.layers.mask = 0;
      undo.push(() => (o.layers.mask = mask));
    });
    scenery.sun.shadow.needsUpdate = true;
    const { nodeFrame } = (renderer as unknown as Inside)._nodes;
    nodeFrame.update();
    picture.render();
    nodeFrame.update(); // or three.js thinks that everything has been drawn already
    undo.forEach(f => f());
  }
  /** three.js throws a shader away with the last thing that is drawn with it. Here the next place needs it again. what: also what it knows about each material, for those that stay */
  keep(what = false) {
    const { _nodes: n, _pipelines: p } = this.h.renderer as unknown as Inside;
    for (const all of [p.caches, p.programs.vertex, p.programs.fragment, ...(what ? [n.nodeBuilderCache] : [])])
      for (const x of all.values()) {
        if (this.kept.has(x)) continue;
        this.kept.add(x);
        x.usedTimes++;
      }
  }
  private breathe() {
    const now = performance.now();
    if (this.rushed) {
      if (now - this.since < HURRY) return;
      this.since = now;
      return new Promise<void>(r => setTimeout(r));
    }
    const frame = (n: number, r: () => void) => requestAnimationFrame(() => (n > 1 ? frame(n - 1, r) : r()));
    return new Promise<void>(r => (document.hidden ? setTimeout(r, 100) : frame(this.h.calm() ? 1 : 2, r)));
  }
}
/** The renderer as a pass wants it, except that it builds the shaders for these and not for the whole scene. */
const only = (r: WebGPURenderer, these: Object3D) =>
  new Proxy(r, {
    get: (r, k) => {
      if (k === 'compileAsync') return (scene: Scene, camera: PerspectiveCamera) => r.compileAsync(these, camera, scene);
      const x = Reflect.get(r, k, r);
      return typeof x === 'function' ? x.bind(r) : x;
    },
    set: (r, k, x) => Reflect.set(r, k, x, r),
  });
const meshes = (o: Object3D) => {
  const all: Mesh[] = [];
  o.traverse(x => 'geometry' in x && all.push(x as Mesh));
  return all;
};
function unculled(these: Object3D[]) {
  const culled = these.filter(o => o.frustumCulled);
  for (const o of culled) o.frustumCulled = false;
  return () => culled.forEach(o => (o.frustumCulled = true));
}
/** Every texture a surface uses, wherever in its shader. */
function textures(m: Mesh) {
  const all: Texture[] = [],
    look = (n: any) => {
      const t = n.isTextureNode && n.value;
      if (t?.isTexture && t.image && !t.isRenderTargetTexture && !t.isDepthTexture) all.push(t);
    };
  for (const x of [m.material].flat())
    for (const v of Object.values(x) as any[]) {
      if (v instanceof Texture) all.push(v);
      else if (v?.isNode) v.traverse(look);
    }
  return all;
}
/** Frees what was there on the graphics card for these alone. */
export function forget(root: Object3D, own: (m: Mesh) => boolean) {
  root.traverse(o => {
    (o as any).dispatchEvent({ type: 'dispose' });
    const m = o as Mesh;
    if (!m.isMesh) return;
    (m as SkinnedMesh).skeleton?.dispose();
    if (own(m)) m.geometry.dispose();
    for (const x of [m.material].flat())
      if (x.userData.own) {
        (x as any).map?.dispose();
        x.dispose();
      }
  });
}
