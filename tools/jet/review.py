# Renders an exported level from fixed cameras: python shots.py <glb> <outdir> [view ...]
import sys,math
sys.path.insert(0,'/home/user/portfolio-26/tools/jet')
import bpy
from mathutils import Vector
glb,out,*want=sys.argv[1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
S=bpy.context.scene
for o in bpy.data.objects:
    if o.get('visible_default')==False or o.name.startswith('CKPT_Hit'): 
        for c in [o,*o.children_recursive]: c.hide_render=True
for o in bpy.data.objects:
    if o.animation_data: o.animation_data_clear()
bpy.context.view_layer.update()
def mat(n,c,r):
    m=bpy.data.materials.new(n); m.use_nodes=True; p=m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value=(*c,1); p.inputs['Roughness'].default_value=r; return m
def plane(sz,loc,m):
    bpy.ops.mesh.primitive_plane_add(size=sz,location=loc); o=bpy.context.object; o.data.materials.append(m); return o
floor=plane(120,(0,0,-2.426),mat('floor',(.012,.012,.013),.16))
w=bpy.data.worlds.new('w'); w.use_nodes=True; S.world=w; bg=w.node_tree.nodes['Background']
dark=[];studio=[]
def area(loc,rot,sx,sy,e,grp):
    l=bpy.data.lights.new('a','AREA'); l.shape='RECTANGLE'; l.size=sx; l.size_y=sy; l.energy=e; o=bpy.data.objects.new('a',l); o.location=loc; o.rotation_euler=rot; S.collection.objects.link(o); grp.append(o)
for x in(-2.6,2.6):
    for i in range(6): area((x,8-i*3.6,5.2),(0,0,0),.18,3.0,24,dark)
area((5,9,9),(-.6,.45,0),6,6,1500,studio); area((-9,2,6),(0,-.95,0),5,5,700,studio); area((0,-14,6),(1.1,0,0),6,4,700,studio); area((0,0,-2.3),(math.pi,0,0),7,14,260,studio)
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c')); S.collection.objects.link(cam); S.camera=cam
S.render.engine='CYCLES'; S.cycles.samples=32; S.cycles.use_denoising=True; S.cycles.max_bounces=6; S.render.threads_mode="FIXED"; S.render.threads=2; S.render.resolution_x=1280; S.render.resolution_y=720; S.view_settings.view_transform='AgX'
V={ # eye,target,lens,mode
'hero':((-8.6,15.2,-.5),(-.6,3.4,-.45),34,'d'),'hero_studio':((-8.6,15.2,-.5),(-.6,3.4,-.45),34,'s'),
'nose':((-3.6,11.5,.7),(-.4,6,.1),50,'d'),'nose_studio':((-3.6,11.5,.7),(-.4,6,.1),50,'s'),
'intake':((-4.6,7.6,-.4),(-1.4,2.6,-.2),50,'s'),'gear':((-4.2,.2,-1.7),(-1.7,-2.6,-1.4),45,'s'),'nosegear':((-2.2,8.6,-1.8),(0,6.1,-1.3),45,'s'),
'rear':((-6.5,-14,2.2),(0,-5,0),45,'d'),'rear_studio':((-6.5,-14,2.2),(0,-5,0),45,'s'),'nozzle':((-2.6,-10,1),(-.6,-7,.05),50,'s'),
'above':((-9,6,8.5),(0,.5,0),38,'s'),'wing':((-9.5,-1,1.6),(-4.4,-4.6,0),50,'s'),'canopy':((-3.4,6.2,1.9),(0,3.8,.9),55,'s'),'cockpit':((0,3.66,1.0),(0,4.6,.72),20,'s'),'front':((0,24,.1),(0,0,-.5),50,'s'),'side':((-26,.9,.2),(0,.9,-.6),50,'s')}
for k,(e,t,l,m) in V.items():
    if want and k not in want: continue
    for o in dark: o.hide_render=m!='d'
    for o in studio: o.hide_render=m!='s'
    bg.inputs[0].default_value=(.5,.5,.52,1); bg.inputs[1].default_value=.004 if m=='d' else .5
    S.view_settings.exposure=1.0 if m=='d' else 0
    can=bpy.data.objects.get('CTRL_Canopy_C'); 
    if can: can.rotation_mode='XYZ'
    hide=k=='cockpit'
    for o in (can.children_recursive if can else []): o.hide_render=hide
    cam.location=e; cam.rotation_euler=(Vector(t)-Vector(e)).to_track_quat('-Z','Y').to_euler(); cam.data.lens=l; cam.data.clip_start=.02
    S.render.filepath=f'{out}/{k}.jpg'; S.render.image_settings.file_format='JPEG'; S.render.image_settings.quality=92; bpy.ops.render.render(write_still=True); print('done',k,flush=True)
