// Packs the clips the game uses (from both CC0 libraries, same 65-bone rig) into two GLBs: what she and the thralls do, and what living people do, which is only loaded where there are any.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, mergeDocuments, prune, resample, unpartition } from '@gltf-transform/functions';

const KEEP1 = ['Idle_Loop', 'Sword_Idle', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Walk_Loop', 'Crouch_Idle_Loop', 'Hit_Chest', 'Hit_Head', 'Death01', 'Roll', 'Punch_Cross', 'Sword_Attack', 'Swim_Fwd_Loop'];
const KEEP2 = ['OverhandThrow', 'Melee_Hook', 'Melee_Hook_Rec', 'Sword_Regular_A', 'Sword_Regular_B', 'Sword_Regular_B_Rec', 'Sword_Regular_C', 'Sword_Dash', 'Hit_Knockback', 'LayToIdle', 'NinjaJump_Start', 'NinjaJump_Land', 'Zombie_Idle_Loop', 'Zombie_Walk_Fwd_Loop', 'Zombie_Scratch'];
/** What people do. Only the clips are read from this file. */
const LIVE1 = ['Walk_Formal_Loop', 'Idle_Torch_Loop', 'Idle_Talking_Loop', 'Interact', 'Fixing_Kneeling', 'Punch_Jab', 'PickUp_Table', 'Sitting_Idle_Loop', 'Sitting_Talking_Loop', 'Crouch_Fwd_Loop', 'Pistol_Aim_Neutral', 'Pistol_Shoot'];
const LIVE2 = ['Idle_FoldArms_Loop', 'Idle_Lantern_Loop', 'Idle_No_Loop', 'Sword_Block', 'Sword_Regular_A_Rec', 'Sword_Regular_Combo', 'Sword_Heavy_Combo', 'TreeChopping_Loop', 'Walk_Carry_Loop', 'Consume', 'Yes', 'Idle_Rail_Loop'];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const src = 'assets-src/quaternius/';
/** bare: nothing but how bones turn, and where the hips are */
async function pack(keep1, keep2, out, bare = false) {
  const a = await io.read(src + 'UAL1_Standard.glb'), b = await io.read(src + 'UAL2_Standard.glb');
  const drop = (d, keep) => { for (const n of keep) if (!d.getRoot().listAnimations().some(x => x.getName() === n)) throw new Error('missing clip ' + n); for (const x of d.getRoot().listAnimations()) if (!keep.includes(x.getName())) for (const y of [...x.listChannels(), ...x.listSamplers(), x]) y.dispose(); };
  drop(a, keep1); drop(b, keep2);
  const nodes = new Map(a.getRoot().listNodes().map(n => [n.getName(), n]));
  const mainScene = a.getRoot().getDefaultScene() ?? a.getRoot().listScenes()[0];
  const before = new Set(a.getRoot().listAnimations());
  mergeDocuments(a, b);
  for (const an of a.getRoot().listAnimations()) if (!before.has(an)) for (const c of an.listChannels()) { const t = nodes.get(c.getTargetNode().getName()); if (!t) throw new Error('no bone ' + c.getTargetNode().getName()); c.setTargetNode(t); }
  for (const s of a.getRoot().listScenes()) if (s !== mainScene) { s.listChildren().forEach(function kill(n) { n.listChildren().forEach(kill); n.dispose(); }); s.dispose(); }
  if (bare) {
    for (const m of [...a.getRoot().listMeshes(), ...a.getRoot().listSkins(), ...a.getRoot().listMaterials()]) m.dispose();
    for (const an of a.getRoot().listAnimations()) for (const c of an.listChannels()) if (c.getTargetPath() !== 'rotation' && !(c.getTargetPath() === 'translation' && c.getTargetNode().getName() === 'pelvis')) { c.getSampler().dispose(); c.dispose(); }
  }
  await a.transform(resample(), dedup(), prune(bare ? { keepLeaves: true } : {}), unpartition());
  // what the clips that were left out were made of stays behind otherwise: nine tenths of the file
  for (const x of a.getRoot().listAccessors()) if (x.listParents().every(p => p === a.getRoot())) x.dispose();
  await io.write(out, a);
  console.log(out, 'clips', a.getRoot().listAnimations().length, 'skins', a.getRoot().listSkins().length, 'meshes', a.getRoot().listMeshes().length);
}
await pack(KEEP1, KEEP2, 'public/assets/enemy_and_clips.glb');
await pack(LIVE1, LIVE2, 'public/assets/people_clips.glb', true);
