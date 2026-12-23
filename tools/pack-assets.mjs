// Packs the clips the game uses (from both CC0 libraries, same 65-bone rig) into one small GLB.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, mergeDocuments, prune, resample, unpartition } from '@gltf-transform/functions';

const KEEP1 = ['Idle_Loop', 'Sword_Idle', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Walk_Loop', 'Crouch_Idle_Loop', 'Hit_Chest', 'Hit_Head', 'Death01', 'Roll', 'Punch_Cross', 'Sword_Attack', 'Swim_Fwd_Loop'];
const KEEP2 = ['OverhandThrow', 'Melee_Hook', 'Melee_Hook_Rec', 'Sword_Regular_A', 'Sword_Regular_B', 'Sword_Regular_B_Rec', 'Sword_Regular_C', 'Sword_Dash', 'Hit_Knockback', 'LayToIdle', 'NinjaJump_Start', 'NinjaJump_Land', 'Zombie_Idle_Loop', 'Zombie_Walk_Fwd_Loop', 'Zombie_Scratch'];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const src = 'assets-src/quaternius/';
const a = await io.read(src + 'UAL1_Standard.glb'), b = await io.read(src + 'UAL2_Standard.glb');
const drop = (d, keep) => { for (const n of keep) if (!d.getRoot().listAnimations().some(x => x.getName() === n)) throw new Error('missing clip ' + n); d.getRoot().listAnimations().forEach(x => keep.includes(x.getName()) || x.dispose()); };
drop(a, KEEP1); drop(b, KEEP2);
const nodes = new Map(a.getRoot().listNodes().map(n => [n.getName(), n]));
const mainScene = a.getRoot().getDefaultScene() ?? a.getRoot().listScenes()[0];
const before = new Set(a.getRoot().listAnimations());
mergeDocuments(a, b);
for (const an of a.getRoot().listAnimations()) if (!before.has(an)) for (const c of an.listChannels()) { const t = nodes.get(c.getTargetNode().getName()); if (!t) throw new Error('no bone ' + c.getTargetNode().getName()); c.setTargetNode(t); }
for (const s of a.getRoot().listScenes()) if (s !== mainScene) { s.listChildren().forEach(function kill(n) { n.listChildren().forEach(kill); n.dispose(); }); s.dispose(); }
await a.transform(resample(), dedup(), prune(), unpartition());
await io.write('public/assets/enemy_and_clips.glb', a);
console.log('clips', a.getRoot().listAnimations().length, 'skins', a.getRoot().listSkins().length, 'meshes', a.getRoot().listMeshes().length);
