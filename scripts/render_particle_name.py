"""Render the editable Pepijn Latour particle title for GitHub's social preview."""

import math
import random
from pathlib import Path

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "docs" / "images" / "github-social-preview.png"
SCENE = ROOT / "docs" / "images" / "pepijn-latour-particles.blend"
FONT = Path("/Users/latour/Library/Fonts/ClashDisplay-Regular.otf")
random.seed(26)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
for material in list(bpy.data.materials):
    bpy.data.materials.remove(material)

scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 1280
scene.render.resolution_y = 640
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.film_transparent = False
scene.render.filepath = str(OUTPUT)
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.color_depth = "8"
scene.render.film_transparent = False
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.world.color = (0.008, 0.012, 0.022)
scene.render.image_settings.compression = 18


def emissive(name, color, strength):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    emission = nodes.new("ShaderNodeEmission")
    emission.inputs["Color"].default_value = (*color, 1)
    emission.inputs["Strength"].default_value = strength
    mat.node_tree.links.new(emission.outputs[0], out.inputs["Surface"])
    return mat


warm = emissive("Copper orange · luminous", (1.0, 0.23, 0.035), 5)
hot = emissive("Amber highlights", (1.0, 0.48, 0.085), 6)
dim = emissive("Deep orange edges", (0.58, 0.095, 0.015), 3)


def particle_mesh(name, material, radius):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=radius)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(material)
    obj.hide_render = True
    obj.hide_set(True)
    return obj


bead = particle_mesh("Particle master · copper", warm, 0.012)
spark = particle_mesh("Particle master · amber", hot, 0.016)


def points_modifier(obj, density, particle, seed):
    group = bpy.data.node_groups.new(obj.name + " · particle field", "GeometryNodeTree")
    group.interface.new_socket(name="Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    group.interface.new_socket(name="Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    nodes = group.nodes
    links = group.links
    incoming = nodes.new("NodeGroupInput")
    incoming.location = (-500, 0)
    distribute = nodes.new("GeometryNodeDistributePointsOnFaces")
    distribute.location = (-280, 0)
    distribute.distribute_method = "RANDOM"
    distribute.inputs["Density"].default_value = density
    distribute.inputs["Seed"].default_value = seed
    instance = nodes.new("GeometryNodeInstanceOnPoints")
    instance.location = (140, 0)
    source = nodes.new("GeometryNodeObjectInfo")
    source.location = (-280, -220)
    source.transform_space = "ORIGINAL"
    source.inputs["Object"].default_value = particle
    source.inputs["As Instance"].default_value = True
    output = nodes.new("NodeGroupOutput")
    output.location = (360, 0)
    links.new(incoming.outputs["Geometry"], distribute.inputs["Mesh"])
    links.new(distribute.outputs["Points"], instance.inputs["Points"])
    links.new(source.outputs["Geometry"], instance.inputs["Instance"])
    links.new(instance.outputs["Instances"], output.inputs["Geometry"])
    mod = obj.modifiers.new("3D particle typography", "NODES")
    mod.node_group = group


font = bpy.data.fonts.load(str(FONT)) if FONT.exists() else bpy.data.fonts.get("Bfont")
for index, (word, z) in enumerate((("PEPIJN", 1.27), ("LATOUR", -1.27))):
    curve = bpy.data.curves.new(word + " typography", "FONT")
    curve.body = word
    curve.font = font
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.size = 2.45
    curve.space_character = 1.04
    curve.extrude = 0.26
    curve.bevel_depth = 0.016
    curve.bevel_resolution = 2
    obj = bpy.data.objects.new(word + " · editable text source", curve)
    scene.collection.objects.link(obj)
    obj.location = (0, 0, z)
    obj.rotation_euler = (math.radians(90), 0, 0)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj.select_set(False)
    points_modifier(obj, density=650, particle=bead, seed=18 + index)

# Loose particles give the right edges the feel of the site's dispersing title.
vertices = []
for i in range(1900):
    x = random.uniform(2.4, 6.1)
    z = random.uniform(-1.9, 2.0)
    y = random.gauss(0.1, 0.38)
    falloff = ((x - 2.4) / 3.7) ** 1.35
    if random.random() < (0.10 + 0.55 * falloff):
        continue
    vertices.append((x, y, z))
mesh = bpy.data.meshes.new("Dispersed point positions")
mesh.from_pydata(vertices, [], [])
mesh.update()
cloud = bpy.data.objects.new("Dispersing particles · editable points", mesh)
scene.collection.objects.link(cloud)

group = bpy.data.node_groups.new("Dispersing particles · instances", "GeometryNodeTree")
group.interface.new_socket(name="Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
group.interface.new_socket(name="Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
nodes = group.nodes
links = group.links
inp = nodes.new("NodeGroupInput")
mesh_points = nodes.new("GeometryNodeMeshToPoints")
mesh_points.mode = "VERTICES"
obj_info = nodes.new("GeometryNodeObjectInfo")
obj_info.inputs["Object"].default_value = spark
obj_info.inputs["As Instance"].default_value = True
instances = nodes.new("GeometryNodeInstanceOnPoints")
out = nodes.new("NodeGroupOutput")
links.new(inp.outputs["Geometry"], mesh_points.inputs["Mesh"])
links.new(mesh_points.outputs["Points"], instances.inputs["Points"])
links.new(obj_info.outputs["Geometry"], instances.inputs["Instance"])
links.new(instances.outputs["Instances"], out.inputs["Geometry"])
cloud.modifiers.new("Scattered 3D sparks", "NODES").node_group = group

camera_data = bpy.data.cameras.new("Angled title camera")
camera = bpy.data.objects.new("Angled title camera", camera_data)
scene.collection.objects.link(camera)
camera.location = (4.0, -12.0, 3.0)
target = Vector((0.6, 0, 0))
camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
camera_data.type = "ORTHO"
camera_data.ortho_scale = 13.8
scene.camera = camera

# A near-black, slightly blue background complements the site's orange title.
world = bpy.data.worlds.new("Midnight blue")
world.use_nodes = True
background = world.node_tree.nodes.get("Background")
background.inputs["Color"].default_value = (0.006, 0.009, 0.018, 1)
background.inputs["Strength"].default_value = 1
scene.world = world

OUTPUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(SCENE))
bpy.ops.render.render(write_still=True)
print(f"Saved {SCENE} and {OUTPUT}")
