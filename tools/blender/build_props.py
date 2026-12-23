"""Builds dagger + hood in Blender and exports public/assets/props.glb.
Run: flatpak run org.blender.Blender -b --factory-startup --python tools/blender/build_props.py
Hood is modelled in the mannequin's rest-pose space (Blender: Z up, character faces -Y)."""
import bpy, bmesh, math, os
from mathutils import Vector, noise
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
bpy.ops.wm.read_factory_settings(use_empty=True)

def mat(name, col, metal, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    return m
STEEL, GRIP, BRASS, CLOTH = mat('Steel', (.52, .55, .6), 1, .28), mat('Grip', (.03, .02, .018), 0, .8), mat('Brass', (.32, .2, .09), 1, .42), mat('Hood', (.035, .035, .042), 0, .85)

def obj(name, bm, mats, smooth=False):
    me = bpy.data.meshes.new(name); bm.normal_update(); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    for p in me.polygons: p.use_smooth = smooth
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o

def loft(bm, rings, mi, cap=True):
    rs = [[bm.verts.new(v) for v in r] for r in rings]; n = len(rs[0])
    for a, b in zip(rs, rs[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i+1) % n], b[(i+1) % n], b[i])).material_index = mi
    if cap: bm.faces.new(rs[0][::-1]).material_index = mi; bm.faces.new(rs[-1]).material_index = mi

# --- dagger: origin at grip centre, blade along +Z (glTF +Y), edges on X ---
bm = bmesh.new()
def blade(z, w, t, ox=0): return [(ox+w, 0, z), (ox+w*.35, t, z), (ox-w*.35, t, z), (ox-w, 0, z), (ox-w*.35, -t, z), (ox+w*.35, -t, z)]
loft(bm, [blade(.062, .013, .0045), blade(.08, .021, .005), blade(.12, .0185, .0048), blade(.2, .0195, .0042), blade(.27, .0155, .0034), blade(.315, .009, .0022), blade(.345, .0008, .0006)], 0)
def ring(z, rx, ry, n=10): return [(rx*math.cos(a), ry*math.sin(a), z) for a in (2*math.pi*i/n for i in range(n))]
loft(bm, [ring(-.055 + .11*i/12, .0125 + (.0016 if i % 2 else 0), .0095 + (.0014 if i % 2 else 0)) for i in range(13)], 1)
loft(bm, [ring(-.083, .004, .004), ring(-.078, .013, .012), ring(-.066, .016, .014), ring(-.055, .011, .009)], 2)
for s in (-1, 1):  # swept crossguard
    loft(bm, [[(s*x + 0*y, y*w, .058 + dz + z*w) for y, z in ((.009, 0), (0, .008), (-.009, 0), (0, -.008))][::s] for x, dz, w in ((0, 0, 1.1), (.022, .001, 1), (.042, .008, .8), (.056, .022, .3))], 2)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
obj('Dagger', bm, [STEEL, GRIP, BRASS])

# --- hood + cowl: grid of (azimuth from back, height) ---
bm = bmesh.new(); NA, NV = 36, 22; grid = []
def lerp(a, b, t): return a + (b-a)*t
def ss(t): t = max(0, min(1, t)); return t*t*(3-2*t)
for j in range(NV+1):
    v = j/NV; row = []
    for i in range(NA+1):
        u = i/NA*2-1
        if v < .36:  # cowl over the shoulders up to the neck
            k = v/.36; span = lerp(178, 140, ss(k)); a = math.radians(u*span)
            rx, ry, z = lerp(.2, .108, ss(k)), lerp(.135, .112, ss(k)), lerp(1.435, 1.555, k**.8)
            z -= .035*(1-k)*abs(math.sin(a))**2; cy = lerp(.02, .02, k)
        else:
            k = (v-.36)/.64; span = lerp(140, 118, ss(k*1.5)); a = math.radians(u*span); th = lerp(math.radians(-38), math.radians(90), k)
            rx, ry, z = .131*math.cos(th)**.8 if k < 1 else 0, .16*math.cos(th)**.8 if k < 1 else 0, 1.665 + .178*math.sin(th); cy = .018 + .05*ss(k)*k
        x = rx*math.sin(a); y = cy + ry*math.cos(a)
        edge = ss((abs(u)-.8)/.2)
        if v >= .3: y -= .03*edge*math.sin(math.pi*min(1, (v-.3)/.7)); x *= 1 + .06*edge
        p = Vector((x, y, z)); f = noise.noise(Vector((u*4.5, v*2.2, 3.1)))*.011*(1-ss((v-.75)/.25)); f += .006*math.sin(u*17 + 4*v)*max(0, 1-v/.5)
        if v >= .36:  # the crown falls back into a soft point, with a crease either side of it
            c = math.exp(-(u/.3)**2); y += .085*c*math.exp(-((k-.62)/.24)**2) + .03*c*(1-k); z += .022*c*math.exp(-((k-.8)/.2)**2); p.y = y; p.z = z
            f -= .012*math.exp(-((abs(u)-.42)/.12)**2)*math.sin(math.pi*min(1, k*1.1))
        row.append(bm.verts.new(p + Vector((math.sin(a), math.cos(a), 0))*f))
    grid.append(row)
for j in range(NV):
    for i in range(NA): bm.faces.new((grid[j][i], grid[j][i+1], grid[j+1][i+1], grid[j+1][i]))
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0008); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
h = obj('Hood', bm, [CLOTH], True)
m = h.modifiers.new('sub', 'SUBSURF'); m.levels = 1
m = h.modifiers.new('sol', 'SOLIDIFY'); m.thickness = .007; m.offset = 1
out = os.path.join(ROOT, 'public/assets/props.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_yup=True)
print('EXPORTED', out, os.path.getsize(out), {o.name: len(o.data.polygons) for o in bpy.data.objects})
