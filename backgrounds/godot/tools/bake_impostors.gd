extends SceneTree
## Photographs each tree (side view, flat ambient light, transparent background) to use it
## as a distant impostor. Usage (needs a GPU, opens a window):
##   Godot --path godot -s tools/bake_impostors.gd

const MODELS := ["fir_sapling_medium"]
const OUT := "res://assets/impostors/"


func _init() -> void:
	_run.call_deferred()


func _run() -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(512, 768)
	vp.transparent_bg = true
	vp.own_world_3d = true
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	root.add_child(vp)
	var env := Environment.new()
	env.background_mode = Environment.BG_CLEAR_COLOR
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(1, 1, 1)
	env.ambient_light_energy = 1.0
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	var we := WorldEnvironment.new()
	we.environment = env
	vp.add_child(we)
	var cam := Camera3D.new()
	cam.projection = Camera3D.PROJECTION_ORTHOGONAL
	cam.keep_aspect = Camera3D.KEEP_HEIGHT
	vp.add_child(cam)
	var mi := MeshInstance3D.new()
	vp.add_child(mi)
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	for m in MODELS:
		var scene: PackedScene = load("res://assets/models/%s/%s.gltf" % [m, m])
		if scene == null:   # not downloaded or not imported yet: fail instead of hanging
			push_error("Cannot load %s: run fetch_assets.py first" % m)
			quit(1)
			return
		var inst := scene.instantiate()
		var vars: Array = []
		_collect(inst, Transform3D(), vars)
		inst.free()
		for vi in vars.size():
			var v: Dictionary = vars[vi]
			mi.mesh = v.mesh
			mi.transform = v.xf
			var a: AABB = (v.xf as Transform3D) * (v.mesh as Mesh).get_aabb()
			var h := a.size.y
			cam.size = h * 1.04
			cam.position = Vector3(0, h * 0.5, 60)
			cam.look_at(Vector3(0, h * 0.5, 0))
			for f in 6:
				await process_frame
			await RenderingServer.frame_post_draw
			var img := vp.get_texture().get_image()
			var path := ProjectSettings.globalize_path(OUT + "%s_%d.png" % [m, vi])
			img.save_png(path)
			print("impostor ", path)
	quit()


# Same as main.gd: each MeshInstance3D is a variant, centered and resting on the ground.
func _collect(n: Node, xf: Transform3D, out: Array) -> void:
	var t := xf
	if n is Node3D:
		t = xf * (n as Node3D).transform
	if n is MeshInstance3D and (n as MeshInstance3D).mesh:
		var mesh: Mesh = (n as MeshInstance3D).mesh
		var a: AABB = t * mesh.get_aabb()
		var c := a.get_center()
		out.append({"mesh": mesh, "xf": Transform3D(Basis(), Vector3(-c.x, -a.position.y, -c.z)) * t})
	for ch in n.get_children():
		_collect(ch, t, out)
