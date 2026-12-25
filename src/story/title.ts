import { Vector3 } from 'three/webgpu';
import type { Chapter } from './stage';

/** Behind the main menu: she stands among the graves and has time, and the camera has too. m, and s for one turn */
const AT: [x: number, z: number, yaw: number] = [35.4, 0.2, 0.4],
  TURN = 46;

export const title: Chapter = {
  name: 'Tace',
  look: () => 'castle',
  start: AT,
  mantle: true,
  cast: () => [],
  people: ['hanged'],
  places: ['castle'],
  play(s) {
    const shot = { at: new Vector3(AT[0] - 1.35, 1.4, AT[1]), off: new Vector3(), fov: 36 };
    let t = 0;
    return {
      reset() {
        t = 0;
        this.step(s.world, 0);
      },
      step(w, dt) {
        t += dt;
        const a = Math.sin((t / TURN) * Math.PI * 2);
        shot.off.set(1.15 + 0.4 * a, -0.5 + 0.08 * Math.cos((t / TURN) * Math.PI * 2), 3.7);
        w.shot = shot;
        w.hunger.on = false;
      },
    };
  },
};
