extends Node3D
## Deterministic generator of realistic backgrounds: a dirt path through a landscape with
## photographic PBR textures, HDRI sky, 3D trees/rocks and grass (CC0 assets from Poly Haven).
## Usage: Godot --path . --write-movie out.avi --fixed-fps 30 -- --config=track.json
## Same config => same video. Different seed => different landscape.

const CHUNK_LEN := 192.0
const DZ := 3.0
const HALF_W := 1500.0
const AHEAD := 8
const BEHIND := 1
const PATH_HALF := 1.0
const TEX := "res://assets/textures/"
const MOD := "res://assets/models/"
const IMPOSTOR_DIST := 130.0   # 3D trees up to here; impostors beyond (0: every tree is 3D)

const PRESETS := {
	# Fjord with a modern rally-game look: tight bends, layered depth (fence and power line near the
	# path, knolls and forest clumps in the middle, forested slopes and snowy ranges far away).
	"norway": {
		"hdri": "res://assets/hdri/sky_norway.hdr", "sky_energy": 1.0, "sun_az": 215.0, "ridge": 0.1,
		"layout": "fjord", "curvy": 1.0, "buttes": 0, "plateau_d": 0.0,
		"meander": 0.6, "slalom_a": 60.0, "slalom_l": 1000.0, "bends_a": 20.0, "bends_l": 260.0,
		"coast_var": 45.0, "hills": 18.0, "knolls_h": 45.0, "knolls_l": 300.0,
		"exposure": 1.05, "fog": Color(0.6, 0.72, 0.9), "fog_density": 0.00032, "fog_aerial": 1.0, "sun_energy": 2.7,
		"saturation": 1.16, "contrast": 1.08, "vignette": 0.32, "glow": 0.35,
		"ground": "grass", "rock": "rock", "path": "path", "ground_tint": Color(0.46, 0.7, 0.3),
		"rock_tint": Color(0.36, 0.38, 0.42), "path_tint": Color(0.72, 0.66, 0.58), "strata": 0.0, "rock_desat": 0.75,
		"ground_tex_scale": 0.12, "rock_tex_scale": 0.035,
		"mountain_h": 620.0, "far_mountain_h": 680.0, "terrace": 0.0, "green_line": 200.0,
		"water": true, "water_level": 0.0, "water_color": Color(0.03, 0.09, 0.11),
		"floor_drop": 30.0, "canyon_depth": 0.0,
		"shoulder": 3.0, "rise": 450.0, "rim": 6.0, "bank": 45.0, "lake_w": 450.0, "far_rise": 800.0,
		"trees": 620, "tree_models": ["fir_sapling_medium"], "tree_scale": [1.2, 3.2], "treeline": 330.0,
		"tree_right_bias": 0.8, "tree_max_step": 3.6, "forest_clump": -0.05, "tree_near": 0.55,
		"tree_min_off": 7.0, "tree_clearance": true, "seat_props": true, "foliage_scissor": true, "impostor_dist": 0.0, "supersample": 2.0,
		"rocks": 90, "rock_models": ["rock_moss_set_01", "rock_moss_set_02"], "rock_scale": [0.3, 4.0], "rock_max_slope": 20.0,
		"bushes": 140, "bush_models": ["shrub_02", "shrub_03", "fern_02", "tree_stump_01"], "bush_scale": [0.7, 1.7], "bush_shoots": {"shrub_02": 8}, "bush_lod_bias": 40.0,
		"grass_density": 7.0, "grass_base": Color(0.04, 0.08, 0.02), "grass_tip": Color(0.22, 0.36, 0.07),
		"grass_h": [0.15, 0.42], "grass_max_h": 260.0, "grass_far": 0.5,
		"snowline": 330.0, "road_y0": 8.0,
		"fence_drop": 4.5, "power_line": 1.0,
		"cam_h": 1.5, "lane": 0.0, "look_ahead": 15.0, "lean": 0.4, "sway": 0.02, "fov": 68.0, "speed_scale": 1.0,
	},
	"monument_valley": {
		"hdri": "res://assets/hdri/sky_monument_valley.hdr", "sky_energy": 1.0, "sun_az": 150.0, "ridge": 0.08,
		"layout": "desert", "curvy": 1.0, "slalom_a": 240.0, "slalom_l": 1500.0, "hills": 22.0, "buttes": 1, "butte_spacing": 520.0, "tower_h_scale": 1.0, "badlands": 9.0,
		"bends_a": 22.0, "bends_l": 300.0, "knolls_h": 16.0, "knolls_l": 220.0,
		"plateau_d": 3800.0, "plateau_h": 300.0,
		"exposure": 1.02, "fog": Color(0.86, 0.74, 0.66), "fog_density": 0.00014, "fog_aerial": 1.0, "sun_energy": 2.7,
		"vignette": 0.3, "glow": 0.35,
		"ground": "red_ground", "rock": "red_rock", "path": "red_path", "ground_tint": Color(1.2, 0.9, 0.7),
		"rock_tint": Color(1.38, 0.7, 0.45), "rock_props_terrain_mat": true, "saturation": 1.14, "contrast": 1.08, "path_tint": Color(1, 1, 1), "strata": 0.5, "rock_desat": 0.0,
		"ground_tex_scale": 0.12, "rock_tex_scale": 0.03,
		"mountain_h": 22.0, "far_mountain_h": 0.0, "terrace": 0.0,
		"water": false, "water_level": -9999.0, "water_color": Color(0.1, 0.3, 0.3),
		"floor_drop": 0.0, "canyon_depth": 320.0,
		"shoulder": 3.0, "rise": 300.0, "rim": 5.0, "bank": 55.0, "lake_w": 380.0, "far_rise": 140.0,
		"trees": 0, "tree_models": [], "tree_scale": [1.0, 1.0], "treeline": 99999.0,
		"tree_right_bias": 0.9, "tree_max_step": 2.0,
		"rocks": 180, "rock_models": ["boulder_01", "namaqualand_boulder_02"], "rock_scale": [0.25, 4.0], "seat_props": true,
		"bushes": 0, "bush_models": [], "bush_scale": [2.0, 4.0],
		"grass_density": 0.5, "grass_base": Color(0.28, 0.22, 0.12), "grass_tip": Color(0.52, 0.45, 0.3),
		"grass_h": [0.07, 0.22], "grass_blades": 9, "grass_spread": 0.2, "grass_bend": 1.6, "grass_far": 0.6, "grass_max_h": 99999.0,
		"snowline": 99999.0, "road_y0": 0.0, "meander": 0.8,
		"cam_h": 1.5, "lane": 0.0, "look_ahead": 15.0, "lean": 0.4, "sway": 0.02, "fov": 68.0, "speed_scale": 1.0,
	},
}

var P: Dictionary = {}
var fps: int = 30
var duration: float = 30.0
var total_frames: int = 900
var speed_keys: Array = []
var cadence_rpm: float = 85.0
var grade: float = 0.0
var grade_keys: Array = []         # [[t, %], ...] when the grade changes along the track
var grade_y := PackedFloat32Array()   # height gained since z_start, every GRADE_STEP m (with grade_keys)
const GRADE_STEP := 2.0
var clip_from: float = 0.0        # second of the track where the clip starts
var y0: float = 0.0
var est_len: float = 1000.0
var seed_val: int = 1
var phase := Vector3.ZERO
var noise_a := FastNoiseLite.new()
var noise_b := FastNoiseLite.new()
var noise_c := FastNoiseLite.new()
var noise_d := FastNoiseLite.new()
var chunks: Dictionary = {}
var cam: Camera3D
var water: MeshInstance3D
var water_mat: StandardMaterial3D
var terrain_mat: ShaderMaterial
var path_mat: ShaderMaterial
var grass_mesh: ArrayMesh
var tree_vars: Array = []
var rock_vars: Array = []
var bush_vars: Array = []
const ROOTED := ["shrub_02", "shrub_03", "fern_02"]   # plants whose origin is the base of the stem
var xs := PackedFloat32Array()   # terrain columns (denser near the path)
var formations: Array = []       # see _make_formations
var form_grid: Dictionary = {}
const FORM_CELL := 600.0
var env: Environment
var far_mesh: ArrayMesh
var map_out := ""                # map mode: output prefix for the PNG/JSON files
var map_ids: SubViewport
var map_sat: SubViewport
var map_segs: Array = []
var map_labels: Array = []
var z_start: float = 0.0           # route meter where this track starts
var map_aerial: SubViewport
const FAR_CUT := 1250.0          # radius beyond which the far terrain shows
var frame: int = 0
var z_pos: float = 0.0
var dist: float = 0.0


func _ready() -> void:
	_fix_frame_size()
	_load_config()
	_build_columns()
	_make_formations()
	_setup_world()
	_build_far_terrain()
	_build_formation_meshes()
	_update_chunks()
	if map_out != "":
		_setup_map()


## macOS sometimes shrinks the window in the middle of a render. The video keeps its size, so from then on the frames
## come out enlarged and blurred. Drawing at --size, whatever the window measures, avoids it.
func _fix_frame_size() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--size="):
			var wh := a.trim_prefix("--size=").split("x")
			var w := get_window()
			w.content_scale_size = Vector2i(int(wh[0]), int(wh[1]))
			w.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_IGNORE
			w.content_scale_mode = Window.CONTENT_SCALE_MODE_VIEWPORT


func _process(_delta: float) -> void:
	if map_out != "":
		_place_camera(0.0)
		frame += 1
		if frame % 24 != 0:
			return
		var k := frame / 24 - 1
		if k == 0:
			get_viewport().get_texture().get_image().save_png(map_out + "_view.png")
			map_sat.get_texture().get_image().save_png(map_out + "_satellite.png")
			_write_formations_json()
		var tag := "_km%02d" % int(round(float(map_segs[k]) / 1000.0))
		map_aerial.get_texture().get_image().save_png(map_out + "_aerial" + tag + ".png")
		map_ids.get_texture().get_image().save_png(map_out + "_aerial" + tag + "_ids.png")
		if k + 1 >= map_segs.size():
			get_tree().quit()
		else:
			_map_goto_seg(k + 1)
		return
	if frame >= total_frames:
		get_tree().quit()
		return
	var t := clip_from + frame / float(fps)
	_place_camera(t)
	if water_mat:
		water_mat.uv1_offset = Vector3(t * 0.004, 0.0, t * 0.006)
	var v := _speed_at(t) / 3.6 * float(P.speed_scale)
	var slope := road_x_d(z_pos)
	z_pos += v / fps / sqrt(1.0 + slope * slope)
	dist += v / fps
	_update_chunks()
	frame += 1


# ---------------------------------------------------------------- config

func _load_config() -> void:
	var cfg: Dictionary = {}
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--config="):
			var parsed = JSON.parse_string(FileAccess.get_file_as_string(a.substr(9)))
			if parsed is Dictionary:
				cfg = parsed
			else:
				push_error("Invalid config: " + a)
		elif a.begins_with("--map_out="):
			map_out = a.substr(10)
	var preset: String = cfg.get("preset", "norway")
	P = PRESETS[preset].duplicate(true)
	var ov: Dictionary = cfg.get("overrides", {})
	P.merge(ov, true)
	seed_val = int(cfg.get("seed", 1))
	fps = int(cfg.get("fps", 30))
	duration = float(cfg.get("duration_s", 30.0))
	total_frames = int(round(duration * fps))
	clip_from = float(cfg.get("clip_from_s", 0.0))
	var gr = cfg.get("grade_pct", 0.0)
	if gr is Array:
		grade_keys = gr
	else:
		grade = float(gr) / 100.0
	cadence_rpm = float(cfg.get("cadence_rpm", 85.0))
	var sp = cfg.get("speed_kmh", 28.0)
	if sp is Array:
		speed_keys = sp
	else:
		speed_keys = [[0.0, float(sp)]]
	var vmax := 0.0
	for k in speed_keys:
		vmax = maxf(vmax, float(k[1]))
	z_start = float(cfg.get("start_m", 0.0))
	z_pos = z_start
	est_len = z_start + vmax / 3.6 * (clip_from + duration) * float(P.speed_scale) + 300.0
	y0 = float(P.road_y0) + maxf(0.0, -grade) * est_len

	var rng := RandomNumberGenerator.new()
	rng.seed = seed_val
	phase = Vector3(rng.randf() * TAU, rng.randf() * TAU, rng.randf() * TAU)
	noise_a.seed = seed_val
	noise_a.frequency = 0.0016
	noise_a.fractal_octaves = 5
	noise_b.seed = seed_val + 1
	noise_b.frequency = 0.0022
	noise_b.fractal_octaves = 2
	noise_c.seed = seed_val + 2
	noise_c.frequency = 0.02
	noise_c.fractal_octaves = 3
	noise_d.seed = seed_val + 3
	noise_d.frequency = 0.007
	noise_d.fractal_octaves = 3
	_ride_to_clip()   # needs the bends of the path, which depend on the seed


func _speed_at(t: float) -> float:
	return _key_at(speed_keys, t)


## Rides the track without drawing it: up to the start of the clip, to know where it is on the route, and, when the grade
## changes, to its last keyframe, to turn grades over time into a height for every meter of the route.
func _ride_to_clip() -> void:
	var t_end := clip_from
	if not grade_keys.is_empty():
		t_end = maxf(t_end, float(grade_keys[-1][0]))
		grade_y.append(0.0)
	var n_from := int(round(clip_from * fps))
	var z := z_start
	for n in int(ceil(t_end * fps)):
		if n == n_from:
			z_pos = z
		var t := n / float(fps)
		var slope := road_x_d(z)
		z += _speed_at(t) / 3.6 * float(P.speed_scale) / fps / sqrt(1.0 + slope * slope)
		if not grade_keys.is_empty():
			while (grade_y.size() - 1) * GRADE_STEP < z - z_start:
				grade_y.append(grade_y[-1] + _key_at(grade_keys, t) / 100.0 * GRADE_STEP)
	if n_from >= int(ceil(t_end * fps)):
		z_pos = z
	var lowest := 0.0
	for h in grade_y:
		lowest = minf(lowest, h)
	y0 -= lowest   # a descent starts higher, so that the path never goes under the water


## Height gained from z_start to z. Flat before the track; past its last keyframe, the last grade goes on for 200 m.
func _grade_h(z: float) -> float:
	var u := (z - z_start) / GRADE_STEP
	var last := grade_y.size() - 1
	if u <= 0.0:
		return 0.0
	if u >= last:
		return grade_y[last] + float(grade_keys[-1][1]) / 100.0 * minf((u - last) * GRADE_STEP, 200.0)
	var i := int(u)
	return lerpf(grade_y[i], grade_y[i + 1], u - i)


## Value of [[t, value], ...] at a moment, in a straight line between keyframes.
func _key_at(keys: Array, t: float) -> float:
	var prev: Array = keys[0]
	if t <= float(prev[0]):
		return float(prev[1])
	for k in keys:
		var kk: Array = k
		if t <= float(kk[0]):
			var u := (t - float(prev[0])) / maxf(0.001, float(kk[0]) - float(prev[0]))
			return lerpf(float(prev[1]), float(kk[1]), u)
		prev = kk
	return float(prev[1])


func _build_columns() -> void:
	# 2 m near the path, 6 m at mid distance, 14 m in the distance.
	var x := -HALF_W
	while x < HALF_W:
		xs.append(x)
		var ax := absf(x)
		x += 2.0 if ax < 130.0 else (5.0 if ax < 300.0 else (10.0 if ax < 700.0 else 20.0))
	xs.append(HALF_W)


# ---------------------------------------------------------------- world

func _tex(name: String) -> Texture2D:
	return load(TEX + name) as Texture2D


func _setup_world() -> void:
	var sky_mat := PanoramaSkyMaterial.new()
	sky_mat.panorama = load(String(P.hdri))
	sky_mat.energy_multiplier = P.sky_energy
	var sky := Sky.new()
	sky.sky_material = sky_mat
	sky.process_mode = Sky.PROCESS_MODE_QUALITY
	sky.radiance_size = Sky.RADIANCE_SIZE_256

	env = Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	var sd0 := _sun_dir_from_hdri(String(P.hdri))
	var rot_y := deg_to_rad(float(P.sun_az)) - atan2(sd0.x, sd0.z)
	env.sky_rotation = Vector3(0, rot_y, 0)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_AGX
	env.tonemap_exposure = P.exposure
	env.fog_enabled = true
	env.fog_light_color = P.fog
	env.fog_density = P.fog_density
	env.fog_aerial_perspective = P.get("fog_aerial", 0.9)
	env.fog_sky_affect = 0.0
	env.ssr_enabled = true
	env.ssao_enabled = P.get("ssao", true)
	env.ssil_enabled = P.get("ssil", true)
	env.ssr_enabled = P.get("ssr", true) and P.water
	if P.has("saturation"):
		env.adjustment_enabled = true
		env.adjustment_saturation = P.saturation
		env.adjustment_contrast = P.get("contrast", 1.0)
	env.glow_enabled = true
	env.glow_intensity = P.get("glow", 0.25)
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	if float(P.get("vignette", 0.0)) > 0.0 and map_out == "":
		_add_vignette(float(P.vignette))

	var sun := DirectionalLight3D.new()
	add_child(sun)
	var sd := sd0.rotated(Vector3.UP, rot_y)
	sd.y = maxf(sd.y, 0.12)
	sd = sd.normalized()
	sun.look_at_from_position(sd * 100.0, Vector3.ZERO, Vector3.UP if absf(sd.y) < 0.99 else Vector3.FORWARD)
	sun.light_energy = P.sun_energy
	sun.shadow_enabled = P.get("shadows", true)
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS
	sun.directional_shadow_max_distance = 400.0
	sun.directional_shadow_blend_splits = true

	terrain_mat = ShaderMaterial.new()
	terrain_mat.shader = load("res://shaders/terrain.gdshader")
	for slot in [["ground", P.ground], ["rock", P.rock], ["snow", "snow"]]:
		terrain_mat.set_shader_parameter(slot[0] + "_albedo", _tex(slot[1] + "_albedo.jpg"))
		terrain_mat.set_shader_parameter(slot[0] + "_normal", _tex(slot[1] + "_normal.png"))
		terrain_mat.set_shader_parameter(slot[0] + "_rough", _tex(slot[1] + "_rough.jpg"))
	var gt: Color = P.ground_tint
	var rt: Color = P.rock_tint
	terrain_mat.set_shader_parameter("ground_tint", Vector3(gt.r, gt.g, gt.b))
	terrain_mat.set_shader_parameter("rock_tint", Vector3(rt.r, rt.g, rt.b))
	terrain_mat.set_shader_parameter("ground_scale", P.ground_tex_scale)
	terrain_mat.set_shader_parameter("rock_scale", P.rock_tex_scale)
	terrain_mat.set_shader_parameter("snowline", P.snowline)
	terrain_mat.set_shader_parameter("shore_level", float(P.water_level) if P.water else -99999.0)
	terrain_mat.set_shader_parameter("strata", P.strata)
	terrain_mat.set_shader_parameter("green_line", P.get("green_line", -99999.0))
	terrain_mat.set_shader_parameter("rock_desat", P.rock_desat)
	terrain_mat.set_shader_parameter("strata_a", Vector3(1.05, 0.78, 0.62))
	terrain_mat.set_shader_parameter("strata_b", Vector3(1.15, 0.95, 0.8))
	terrain_mat.set_shader_parameter("strata_c", Vector3(0.8, 0.55, 0.45))

	path_mat = ShaderMaterial.new()
	path_mat.shader = load("res://shaders/path.gdshader")
	path_mat.set_shader_parameter("albedo_tex", _tex(String(P.path) + "_albedo.jpg"))
	path_mat.set_shader_parameter("normal_tex", _tex(String(P.path) + "_normal.png"))
	path_mat.set_shader_parameter("rough_tex", _tex(String(P.path) + "_rough.jpg"))
	var pt: Color = P.path_tint
	path_mat.set_shader_parameter("tint", Vector3(pt.r, pt.g, pt.b))

	if P.water:
		_setup_water()

	tree_vars = _load_models(P.tree_models, true)
	rock_vars = _load_models(P.rock_models)
	if P.get("rock_props_terrain_mat", false):   # rocks use the same material as the towers
		for vd in rock_vars:
			vd.mat = terrain_mat
	bush_vars = _load_models(P.bush_models)
	grass_mesh = _make_grass_mesh()

	get_viewport().scaling_3d_scale = float(P.get("supersample", 1.0))

	cam = Camera3D.new()
	cam.fov = P.fov
	cam.near = 0.1
	cam.far = 14000.0
	add_child(cam)
	cam.make_current()


## Direction to the HDRI sun (brightest pixel), so light and shadows match the sky.
func _sun_dir_from_hdri(path: String) -> Vector3:
	var img := Image.load_from_file(ProjectSettings.globalize_path(path))
	img.resize(512, 256, Image.INTERPOLATE_BILINEAR)
	var best := -1.0
	var bu := 0.0
	var bv := 0.25
	for y in 128:
		for x in 512:
			var c := img.get_pixel(x, y)
			var l := c.r + c.g + c.b
			if l > best:
				best = l
				bu = (x + 0.5) / 512.0
				bv = (y + 0.5) / 256.0
	var a := bu * TAU
	var th := bv * PI
	return Vector3(sin(a) * sin(th), cos(th), -cos(a) * sin(th)).normalized()


func _setup_water() -> void:
	var nz := FastNoiseLite.new()
	nz.seed = seed_val + 5
	nz.frequency = 0.03
	nz.fractal_octaves = 4
	var img := nz.get_seamless_image(512, 512, false, false, 0.15, true)
	img.bump_map_to_normal_map(6.0)
	img.generate_mipmaps()
	water_mat = StandardMaterial3D.new()
	water_mat.albedo_color = P.water_color
	water_mat.roughness = 0.04
	water_mat.metallic = 0.0
	water_mat.metallic_specular = 0.7
	water_mat.normal_enabled = true
	water_mat.normal_texture = ImageTexture.create_from_image(img)
	water_mat.normal_scale = 0.35
	water_mat.uv1_triplanar = true
	water_mat.uv1_world_triplanar = true
	water_mat.uv1_scale = Vector3(0.02, 0.02, 0.02)
	var pm := PlaneMesh.new()
	pm.size = Vector2(16000, 16000)
	pm.material = water_mat
	water = MeshInstance3D.new()
	water.mesh = pm
	water.position.y = P.water_level
	water.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(water)


## Extracts each piece (MeshInstance3D) of a glTF as a variant, centered and resting on the ground.
## The plants in ROOTED stand on the base of their stem instead: resting on their lowest hanging leaf, they floated.
func _load_models(names: Array, impostors := false) -> Array:
	var out: Array = []
	for n in names:
		var scene: PackedScene = load(MOD + "%s/%s.gltf" % [n, n])
		var root := scene.instantiate()
		var part: Array = []
		_collect_meshes(root, Transform3D(), part)
		root.free()
		for vd in part:
			vd.model = n
			if n in ROOTED:
				vd.xf = Transform3D((vd.src as Transform3D).basis, Vector3.ZERO)   # the model's origin is the base of its stem
		if n == "shrub_02":
			for vd in part:
				vd.mat = _shrub_material(vd.mesh)
		if P.get("foliage_scissor", false):
			for vd in part:
				_foliage_to_scissor(vd.mesh)
		if impostors:
			for vi in part.size():
				_attach_impostor(part[vi], "res://assets/impostors/%s_%d.png" % [n, vi])
		out.append_array(part)
	return out


func _shrub_material(mesh: Mesh) -> ShaderMaterial:
	var src := mesh.surface_get_material(0) as BaseMaterial3D
	var mat := ShaderMaterial.new()
	mat.shader = load("res://shaders/shrub.gdshader")
	mat.set_shader_parameter("albedo_tex", src.albedo_texture)
	mat.set_shader_parameter("normal_tex", src.normal_texture)
	return mat


## Alpha-blended foliage (Poly Haven twigs) sorts badly in dense stands and shows streaks:
## switch it to an alpha cutout with alpha-to-coverage (smooth edges with MSAA).
func _foliage_to_scissor(mesh: Mesh) -> void:
	for si in mesh.get_surface_count():
		var m := mesh.surface_get_material(si) as BaseMaterial3D
		if m and m.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED:
			m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR
			m.alpha_scissor_threshold = 0.45
			m.alpha_antialiasing_mode = BaseMaterial3D.ALPHA_ANTIALIASING_ALPHA_TO_COVERAGE


## Impostor = photo of the tree (bake_impostors.gd) on a card that faces the camera.
func _attach_impostor(vdef: Dictionary, png: String) -> void:
	var gp := ProjectSettings.globalize_path(png)
	if not FileAccess.file_exists(gp):
		push_warning("No impostor: " + png + " (run tools/bake_impostors.gd)")
		return
	var img := Image.load_from_file(gp)
	img.generate_mipmaps()
	var mat := ShaderMaterial.new()
	mat.shader = load("res://shaders/impostor.gdshader")
	mat.set_shader_parameter("tex", ImageTexture.create_from_image(img))
	var idist: float = P.get("impostor_dist", IMPOSTOR_DIST)
	mat.set_shader_parameter("fade_start", idist - 10.0)
	mat.set_shader_parameter("fade_end", idist + 15.0)
	var quad := QuadMesh.new()
	quad.size = Vector2(1, 1)
	quad.center_offset = Vector3(0, 0.5, 0)
	quad.material = mat
	var a: AABB = (vdef.xf as Transform3D) * (vdef.mesh as Mesh).get_aabb()
	var h := a.size.y * 1.04
	vdef["imp_mesh"] = quad
	vdef["imp_size"] = Vector2(h * img.get_width() / float(img.get_height()), h)
	vdef["imp_y0"] = -0.02 * a.size.y


func _collect_meshes(n: Node, xf: Transform3D, out: Array) -> void:
	var t := xf
	if n is Node3D:
		t = xf * (n as Node3D).transform
	if n is MeshInstance3D:
		var mi := n as MeshInstance3D
		if mi.mesh:
			var a: AABB = t * mi.mesh.get_aabb()
			var c := a.get_center()
			var fix := Transform3D(Basis(), Vector3(-c.x, -a.position.y, -c.z))
			out.append({"mesh": mi.mesh, "xf": fix * t, "src": t})
	for ch in n.get_children():
		_collect_meshes(ch, t, out)


func _make_grass_mesh() -> ArrayMesh:
	var rng := RandomNumberGenerator.new()
	rng.seed = 4242
	var v := PackedVector3Array()
	var nrm := PackedVector3Array()
	var uv := PackedVector2Array()
	var idx := PackedInt32Array()
	var hr: Array = P.grass_h
	var spread: float = P.get("grass_spread", 0.12)
	for b in int(P.get("grass_blades", 14)):
		var ang := rng.randf() * TAU
		var dir := Vector3(cos(ang), 0, sin(ang))
		var side := Vector3(-dir.z, 0, dir.x)
		var root := Vector3(rng.randf_range(-spread, spread), 0, rng.randf_range(-spread, spread))
		var h := rng.randf_range(float(hr[0]), float(hr[1]))
		var bend := rng.randf_range(0.05, 0.25) * float(P.get("grass_bend", 1.0))
		var w := rng.randf_range(0.007, 0.014)
		var base := v.size()
		var segs := 4
		for s in segs + 1:
			var f := s / float(segs)
			var p := root + Vector3(0, f * h, 0) + dir * bend * f * f
			var ww := w * (1.0 - f * 0.9)
			v.append(p - side * ww)
			v.append(p + side * ww)
			nrm.append(dir)
			nrm.append(dir)
			uv.append(Vector2(0, f))
			uv.append(Vector2(1, f))
		for s in segs:
			var i := base + s * 2
			idx.append_array([i, i + 1, i + 2, i + 1, i + 3, i + 2])
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = v
	arr[Mesh.ARRAY_NORMAL] = nrm
	arr[Mesh.ARRAY_TEX_UV] = uv
	arr[Mesh.ARRAY_INDEX] = idx
	var m := ArrayMesh.new()
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	var mat := ShaderMaterial.new()
	mat.shader = load("res://shaders/grass.gdshader")
	var gb: Color = P.grass_base
	var gtp: Color = P.grass_tip
	mat.set_shader_parameter("base_color", Vector3(gb.r, gb.g, gb.b))
	mat.set_shader_parameter("tip_color", Vector3(gtp.r, gtp.g, gtp.b))
	m.surface_set_material(0, mat)
	return m


# ---------------------------------------------------------------- geometry

func road_x(z: float) -> float:
	var m: float = P.meander
	var c: float = P.curvy
	var sw := TAU / float(P.get("slalom_l", 1000.0))
	return m * (70.0 * sin(z * 0.0021 + phase.x) + 28.0 * sin(z * 0.0057 + phase.y) + 9.0 * sin(z * 0.013 + phase.z)) \
		+ c * (12.0 * sin(z * 0.025 + phase.y * 1.7) + 4.0 * sin(z * 0.061 + phase.z * 2.3)) \
		+ float(P.get("slalom_a", 0.0)) * sin(z * sw + phase.x * 3.0) \
		+ _bends(z, false)


func road_x_d(z: float) -> float:
	var m: float = P.meander
	var c: float = P.curvy
	return m * (70.0 * 0.0021 * cos(z * 0.0021 + phase.x) + 28.0 * 0.0057 * cos(z * 0.0057 + phase.y) + 9.0 * 0.013 * cos(z * 0.013 + phase.z)) \
		+ c * (12.0 * 0.025 * cos(z * 0.025 + phase.y * 1.7) + 4.0 * 0.061 * cos(z * 0.061 + phase.z * 2.3)) \
		+ float(P.get("slalom_a", 0.0)) * TAU / float(P.get("slalom_l", 1000.0)) \
		* cos(z * TAU / float(P.get("slalom_l", 1000.0)) + phase.x * 3.0) \
		+ _bends(z, true)


## Tight, frequent bends (rally stage): two incommensurate waves, so they never repeat evenly.
func _bends(z: float, deriv: bool) -> float:
	var a: float = P.get("bends_a", 0.0)
	if a == 0.0:
		return 0.0
	var k1 := TAU / float(P.get("bends_l", 260.0))
	var k2 := k1 / 0.46
	if deriv:
		return a * (0.75 * k1 * cos(z * k1 + phase.y * 2.1) + 0.25 * k2 * cos(z * k2 + phase.x * 1.3))
	return a * (0.75 * sin(z * k1 + phase.y * 2.1) + 0.25 * sin(z * k2 + phase.x * 1.3))


## Path height: track grade + rolling hills (ups and downs, at most ~10%).
func road_y(z: float) -> float:
	var a: float = P.get("hills", 0.0)
	return y0 + (grade * z if grade_y.is_empty() else _grade_h(z)) + a * (0.75 * (0.5 + 0.5 * sin(z * TAU / 1100.0 + phase.y))
		+ 0.25 * (0.5 + 0.5 * sin(z * TAU / 420.0 + phase.z)))


func _perp(z: float) -> Vector3:
	return Vector3(1.0, 0.0, -road_x_d(z)).normalized()


func _mountains(x: float, z: float, amp: float) -> float:
	var n := noise_a.get_noise_2d(x, z) * 0.5 + 0.5
	var r := 1.0 - absf(noise_b.get_noise_2d(x, z))
	var g := 1.0 - absf(noise_d.get_noise_2d(x, z))
	var rw: float = P.ridge
	return amp * ((0.93 - rw) * n + rw * r * r + 0.07 * g * g * g) + 6.0 * noise_c.get_noise_2d(x, z)


## Desert floor (without formations).
func _floor_h(x: float, z: float, rx: float, ry: float) -> float:
	var ad := absf(x - rx)
	var sh: float = P.shoulder
	var micro := 0.6 * noise_c.get_noise_2d(x * 3.0, z * 3.0)
	var rg := 1.0 - absf(noise_d.get_noise_2d(x * 1.3 + 40.0 * noise_c.get_noise_2d(x * 0.3, z * 0.3), z * 1.3))
	return ry - 0.03 + smoothstep(sh, sh + 150.0, ad) * float(P.mountain_h) * (noise_a.get_noise_2d(x, z) * 0.5 + 0.5) \
		+ smoothstep(sh, sh + 8.0, ad) * micro + smoothstep(30.0, 160.0, ad) * float(P.get("badlands", 0.0)) * (rg * rg - 0.4)


## Terrain height. One side: mountain slope. The other: fjord / canyon and mountains in the distance.
func height(x: float, z: float, rx: float, ry: float) -> float:
	var d := x - rx
	var base := ry - 0.03
	var sh: float = P.shoulder
	var h: float
	var micro := 0.6 * noise_c.get_noise_2d(x * 3.0, z * 3.0)
	if P.layout == "desert":
		h = _floor_h(x, z, rx, ry)
		var pd: float = P.plateau_d
		if pd > 0.0:
			# horizon mesas: talus + wall, with a very ragged edge
			var q := absf(d) + 1100.0 * noise_b.get_noise_2d(x * 0.3, z * 0.3) + 250.0 * noise_d.get_noise_2d(x, z)
			var e := 0.5 * smoothstep(pd, pd + 600.0, q) + 0.5 * smoothstep(pd + 560.0, pd + 620.0, q)
			h = maxf(h, base + e * float(P.plateau_h) * (1.0 + 0.05 * noise_c.get_noise_2d(x, z)))
		return h + _form_h(x, z) + _knolls(x, z, absf(d))
	if d >= 0.0:
		var k := smoothstep(sh, sh + float(P.rise), d)
		h = base + k * _mountains(x, z, P.mountain_h) + smoothstep(sh, sh + 8.0, d) * micro
	else:
		var ad := -d
		var fl: float = (float(P.water_level) - float(P.floor_drop)) if P.water else (ry - float(P.canyon_depth))
		var rim: float = P.rim
		var cv: float = P.get("coast_var", 0.0)
		if cv > 0.0:   # winding coast: coves and points along the path
			var cn := 0.5 + 0.5 * noise_b.get_noise_2d(z * 0.9, 300.0)
			rim = maxf(2.5, rim - 3.5 + cv * cn * cn + 6.0 * noise_c.get_noise_2d(z * 0.25, x * 0.1))
		var drop := smoothstep(rim, rim + float(P.bank), ad)
		h = lerpf(base + smoothstep(sh, sh + 8.0, ad) * micro, fl, drop)
		var far := smoothstep(float(P.lake_w), float(P.lake_w) + float(P.far_rise), ad)
		h = lerpf(h, fl + _mountains(x, z, P.far_mountain_h), far)
	h += _knolls(x, z, d)
	var tstep: float = P.terrace
	if tstep > 0.0 and absf(d) > sh + 3.0:
		var f := floorf(h / tstep)
		h = (f + smoothstep(0.25, 0.75, h / tstep - f)) * tstep
	return h


## Knolls: rounded hillocks a few dozen meters from the path, on the mountain side only (the
## fjord stays open; the desert gets them on both sides). They make a middle plane and hide the
## path behind bends.
func _knolls(x: float, z: float, ad: float) -> float:
	var kh: float = P.get("knolls_h", 0.0)
	if kh <= 0.0 or ad <= 0.0:
		return 0.0
	var f := 450.0 / float(P.get("knolls_l", 320.0))   # noise_b has a ~450 m feature size
	var n := noise_b.get_noise_2d(x * f + 7000.0, z * f)
	var k := smoothstep(0.02, 0.45, n)
	return kh * k * k * (3.0 - 2.0 * k) * smoothstep(float(P.shoulder) + 10.0, float(P.shoulder) + 80.0, ad)


# ---------------------------------------------------------------- formations (Monument Valley)

## Monument Valley-style formations, spread along the route (and far away, to watch them approach):
##   butte  - wide tower with vertical walls on a debris talus ("Mittens" style)
##   spire  - narrow spire ("Totem Pole" style), often next to a butte
##   mesa   - large plateau with a very lobed outline, always far away
##   plinth - wide base/talus without a wall, with several towers on top
## Walls are their own meshes (irregular outline, ledges, vertical grooves); the talus is part of
## the terrain. Each formation has a stable id shown on the map that can be edited from the
## JSON (formations_edit / formations_add).
func _make_formations() -> void:
	if int(P.buttes) == 0:
		return
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_val * 31 + 7
	var hs: float = P.get("tower_h_scale", 1.0)
	var step: float = P.butte_spacing
	var z := -700.0
	var side := 1.0 if rng.randf() < 0.5 else -1.0
	var sa: float = P.get("slalom_a", 0.0)
	if sa > 0.0:
		# slalom: a formation on the inside of each bend, the path goes around it
		var sl: float = P.get("slalom_l", 1000.0)
		var k := ceili(((-700.0) * TAU / sl + phase.x * 3.0 - PI * 0.5) / PI)
		while true:
			var za := (PI * 0.5 + k * PI - phase.x * 3.0) * sl / TAU
			if za > est_len + 7500.0:
				break
			var bulge := sin(za * TAU / sl + phase.x * 3.0)   # ±1: which way the bend goes
			_make_group(rng, za, -signf(bulge), 0.0, hs)
			if rng.randf() < 0.6:
				var fs := side if rng.randf() < 0.5 else -side
				_make_group(rng, za + rng.randf_range(-300.0, 300.0), fs, rng.randf_range(1100.0, 3500.0), hs)
			k += 1
		z = est_len + 99999.0
	while z < est_len + 7500.0:
		z += rng.randf_range(step * 0.7, step * 1.3)
		# the path goes between the towers: almost always alternating sides and very close
		if rng.randf() < 0.75:
			side = -side
		_make_group(rng, z, side, rng.randf_range(0.0, 150.0), hs)
		if rng.randf() < 0.5:
			var fs := side if rng.randf() < 0.5 else -side
			var far := rng.randf_range(1100.0, 3500.0)
			if rng.randf() < 0.3:
				var m := _new_form(rng, "mesa", rng.randf_range(300.0, 600.0), rng.randf_range(220.0, 320.0) * hs,
					rng.randf_range(1.3, 2.2), 0.4, rng.randf_range(1.6, 2.0))
				_place_form(m, z + rng.randf_range(-200.0, 200.0), fs, far + 600.0)
			else:
				_make_group(rng, z + rng.randf_range(-200.0, 200.0), fs, far, hs)
	# Manual edits (map ids)
	var edits: Dictionary = P.get("formations_edit", {})
	for f in formations:
		var e = edits.get(str(f.id))
		if e is Dictionary:
			for k in e:
				f[k] = e[k]
	for a in P.get("formations_add", []):
		var t: String = a.get("type", "butte")
		var f := _new_form(rng, t, 120.0 if t == "butte" else (25.0 if t == "spire" else 400.0),
			350.0 * hs if t != "plinth" else 80.0, 1.5, 0.35 if t == "butte" else 0.15, 2.2 if t == "butte" else 1.7)
		for k in a:
			if k != "type":
				f[k] = a[k]
	for f in formations:
		_finish_form(f)


## A group next to the path: butte (sometimes with a "thumb"), spires on its cone, or a plinth with towers.
func _make_group(rng: RandomNumberGenerator, z: float, side: float, far: float, hs: float) -> void:
	var u := rng.randf()
	if u < 0.55:
		var b := _new_form(rng, "butte", rng.randf_range(80.0, 170.0), rng.randf_range(300.0, 460.0) * hs,
			rng.randf_range(1.2, 2.2), rng.randf_range(0.45, 0.58), rng.randf_range(2.5, 3.1))
		_place_form(b, z, side, far)
		if rng.randf() < 0.5:
			var ang := rng.randf() * TAU
			var d: float = b.R * rng.randf_range(0.8, 1.15)
			var s := _new_form(rng, "spire", rng.randf_range(12.0, 26.0), b.H * rng.randf_range(0.78, 0.93),
				rng.randf_range(1.0, 1.6), 0.45, 2.0)
			s.x = b.x + cos(ang) * d
			s.z = b.z + sin(ang) * d
	elif u < 0.8:
		var Rc := rng.randf_range(16.0, 38.0)
		var s0 := _new_form(rng, "spire", Rc, rng.randf_range(230.0, 380.0) * hs, rng.randf_range(1.0, 1.7),
			rng.randf_range(0.35, 0.45), rng.randf_range(3.5, 5.0))
		_place_form(s0, z, side, far)
		for k in rng.randi_range(0, 2):
			var ang := rng.randf() * TAU
			var s := _new_form(rng, "spire", rng.randf_range(10.0, 30.0), s0.H * rng.randf_range(0.6, 0.95),
				rng.randf_range(1.0, 1.6), 0.3, 2.5)
			s.x = s0.x + cos(ang) * Rc * rng.randf_range(2.0, 4.0)
			s.z = s0.z + sin(ang) * Rc * rng.randf_range(2.0, 4.0)
	else:
		var Rp := rng.randf_range(160.0, 320.0)
		var p := _new_form(rng, "plinth", Rp, rng.randf_range(90.0, 150.0) * hs, rng.randf_range(1.0, 1.8), 1.0, 1.8)
		_place_form(p, z, side, far)
		for t in rng.randi_range(2, 4):
			var ang := rng.randf() * TAU
			var rr := rng.randf_range(0.0, 0.45) * Rp
			var spire := rng.randf() < 0.55
			var f := _new_form(rng, "spire" if spire else "butte",
				rng.randf_range(15.0, 36.0) if spire else rng.randf_range(40.0, 85.0),
				p.H + (rng.randf_range(170.0, 280.0) if spire else rng.randf_range(190.0, 300.0)) * hs,
				rng.randf_range(1.0, 1.5) if spire else rng.randf_range(1.1, 2.0), 0.15, 1.6)
			f.x = p.x + cos(ang) * rr
			f.z = p.z + sin(ang) * rr


func _new_form(rng: RandomNumberGenerator, type: String, R: float, H: float, asp: float, talus: float,
		ext: float) -> Dictionary:
	var ledges := []
	var nl := rng.randi_range(1, 3) if type == "butte" else (rng.randi_range(0, 2) if type == "spire" else 1)
	for q in nl:
		ledges.append([rng.randf_range(0.55, 0.92), rng.randf_range(0.08, 0.28), rng.randf() * 1000.0])
	var f := {
		"id": formations.size() + 1, "type": type, "x": 0.0, "z": 0.0, "R": R, "H": H, "asp": asp,
		"rot": rng.randf() * TAU, "talus": talus, "ext": ext, "ledges": ledges,
		"lobe": {"mesa": 0.6, "spire": 0.4, "plinth": 0.45}.get(type, 0.42),
		"taper": rng.randf_range(0.15, 0.35) if type == "spire" else rng.randf_range(0.0, 0.08),
		"nseed": rng.randf() * 5000.0, "remove": false,
	}
	formations.append(f)
	return f


func _place_form(f: Dictionary, z: float, side: float, far: float) -> void:
	f.z = z
	f.x = road_x(z) + side * (f.R * f.ext * 1.3 + 35.0 + far)
	# with the path winding, push it away until the talus touches no point of the path
	var need: float = f.R * f.ext * 1.3 + 30.0
	for it in 30:
		var dmin := 1e9
		var zz: float = z - need
		while zz <= z + need:
			dmin = minf(dmin, Vector2(f.x - road_x(zz), z - zz).length())
			zz += 20.0
		if dmin >= need:
			break
		f.x += side * (need - dmin + 10.0)


func _finish_form(f: Dictionary) -> void:
	f.x = float(f.x)
	f.z = float(f.z)
	f.R = float(f.R)
	f.H = float(f.H)
	f.c = cos(float(f.rot))
	f.s = sin(float(f.rot))
	f.ext = maxf(float(f.ext), 1.05)
	f.g = _floor_h(f.x, f.z, road_x(f.z), road_y(f.z))
	f.reach = f.R * f.ext * 1.4
	if f.remove:
		return
	var fi := formations.find(f)
	var reach: float = f.reach
	for gx in range(floori((f.x - reach) / FORM_CELL), floori((f.x + reach) / FORM_CELL) + 1):
		for gz in range(floori((f.z - reach) / FORM_CELL), floori((f.z + reach) / FORM_CELL) + 1):
			var key := Vector2i(gx, gz)
			if not form_grid.has(key):
				form_grid[key] = []
			form_grid[key].append(fi)


## Plan outline (1 = nominal radius): soft lobes, no symmetry.
func _lobe(f: Dictionary, th: float) -> float:
	return 1.0 + float(f.lobe) * noise_d.get_noise_3d(cos(th) * 90.0, float(f.nseed), sin(th) * 90.0)


## Wall radius at height h above the ground: outline + partial ledges + taper
## + vertical grooves (joints) + rounded top on spires.
func _wall_r(f: Dictionary, th: float, h: float) -> float:
	var R: float = f.R
	var hf := clampf(h / float(f.H), 0.0, 1.0)
	var r := R * _lobe(f, th)
	var ct := cos(th)
	var st := sin(th)
	for L in f.ledges:
		var part := clampf(0.5 + 1.4 * noise_c.get_noise_3d(ct * 40.0, float(L[2]), st * 40.0), 0.0, 1.0)
		r *= 1.0 - float(L[1]) * part * smoothstep(float(L[0]) - 0.012, float(L[0]) + 0.012, hf)
	r *= 1.0 - float(f.taper) * pow(hf, 1.5)
	var lg := 50.0 * R / maxf(12.0, 0.12 * R)
	r += R * 0.1 * noise_c.get_noise_3d(ct * lg, h * 0.8 + float(f.nseed), st * lg)
	r -= R * 0.1 * _fissure(f, th, h)
	if f.type == "spire":
		r *= 0.55 + 0.45 * sqrt(clampf((1.0 - hf) / 0.07, 0.0, 1.0))
	return maxf(r, 0.6)


## Deep vertical fissures (0..1), like those on the walls of the Mittens.
func _fissure(f: Dictionary, th: float, h: float) -> float:
	var lg := 80.0 * float(f.R) / maxf(10.0, 0.1 * float(f.R))
	var n := absf(noise_c.get_noise_3d(cos(th) * lg, h * 0.3 + float(f.nseed) + 300.0, sin(th) * lg))
	return 1.0 - smoothstep(0.0, 0.1, n)


## Talus/plinth height above the local ground (the wall is a separate mesh).
func _form_h(x: float, z: float) -> float:
	var key := Vector2i(floori(x / FORM_CELL), floori(z / FORM_CELL))
	if not form_grid.has(key):
		return 0.0
	var best := 0.0
	for fi in form_grid[key]:
		var f: Dictionary = formations[fi]
		var dx0: float = x - float(f.x)
		var dz0: float = z - float(f.z)
		if absf(dx0) > float(f.reach) or absf(dz0) > float(f.reach):
			continue
		var lx: float = dx0 * float(f.c) + dz0 * float(f.s)
		var lz: float = (-dx0 * float(f.s) + dz0 * float(f.c)) * float(f.asp)
		var dd := sqrt(lx * lx + lz * lz)
		var rr := dd / (float(f.R) * _lobe(f, atan2(lz, lx)))
		var ext: float = f.ext
		if rr >= ext:
			continue
		var ht: float = float(f.talus) * float(f.H)
		var h: float
		if f.type == "plinth":
			# soft top and concave slopes with a couple of ledges
			h = ht * pow(1.0 - smoothstep(0.35, ext, rr), 1.4)
			var stp := ht / 3.0
			var fl := floorf(h / stp)
			h = lerpf(h, (fl + smoothstep(0.3, 0.9, h / stp - fl)) * stp, 0.6)
		else:
			h = ht if rr <= 1.0 else ht * pow(1.0 - (rr - 1.0) / (ext - 1.0), 1.5)
		if rr > 0.9:
			# erosion gullies in the talus
			var gn := absf(noise_c.get_noise_2d(x * 0.45, z * 0.45))
			h *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.2, gn))
		best = maxf(best, h)
	return best


## Tower walls: deformed cylinder (rings x segments) + flat cap.
func _build_formation_meshes() -> void:
	for f in formations:
		if f.remove or f.type == "plinth":
			continue
		var mesh := _formation_mesh(f)
		var mi := MeshInstance3D.new()
		mi.mesh = mesh
		mi.layers = 1
		add_child(mi)


func _formation_mesh(f: Dictionary) -> ArrayMesh:
	var R: float = f.R
	var H: float = f.H
	var asp: float = f.asp
	var M := clampi(int(TAU * R * (1.0 + 1.0 / asp) * 0.5 / 3.0), 64, 320)
	var N := clampi(int(H / 3.5), 40, 130)
	var g: float = f.g
	var ybot := g - 25.0
	var c: float = f.c
	var s: float = f.s
	var verts := PackedVector3Array()
	verts.resize((N + 1) * M)
	var tops := PackedFloat32Array()
	tops.resize(M)
	for j in M:
		var th := TAU * j / M
		tops[j] = g + H * (1.0 + 0.025 * noise_d.get_noise_3d(cos(th) * 30.0, float(f.nseed) + 50.0, sin(th) * 30.0)) \
			- H * 0.06 * _fissure(f, th, H)
	for k in N + 1:
		var t := k / float(N)
		t = 1.0 - pow(1.0 - t, 1.15)   # slightly denser near the top
		for j in M:
			var th := TAU * j / M
			var y := lerpf(ybot, tops[j], t)
			var r := _wall_r(f, th, maxf(y - g, 0.0))
			var lx := r * cos(th)
			var lz := r * sin(th) / asp
			verts[k * M + j] = Vector3(float(f.x) + lx * c - lz * s, y, float(f.z) + lx * s + lz * c)
	var norms := PackedVector3Array()
	norms.resize(verts.size())
	for k in N + 1:
		var ka := maxi(k - 1, 0)
		var kb := mini(k + 1, N)
		for j in M:
			var tt := verts[kb * M + j] - verts[ka * M + j]
			var ta := verts[k * M + (j + 1) % M] - verts[k * M + (j - 1 + M) % M]
			norms[k * M + j] = tt.cross(ta).normalized()
	var idx := PackedInt32Array()
	for k in N:
		for j in M:
			var a := k * M + j
			var b := k * M + (j + 1) % M
			var cc := a + M
			var d := b + M
			idx.append_array([a, b, cc, b, d, cc])
	# cap
	var base := verts.size()
	var ctr := Vector3.ZERO
	for j in M:
		var v := verts[N * M + j]
		ctr += v
		verts.append(v)
		norms.append(Vector3.UP)
	ctr /= M
	verts.append(ctr)
	norms.append(Vector3.UP)
	for j in M:
		idx.append_array([base + M, base + j, base + (j + 1) % M])
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = verts
	arr[Mesh.ARRAY_NORMAL] = norms
	arr[Mesh.ARRAY_INDEX] = idx
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	mesh.surface_set_material(0, terrain_mat)
	return mesh


## Low-resolution far terrain up to the horizon. Hidden inside FAR_CUT,
## where the detailed chunk terrain takes over.
func _build_far_terrain() -> void:
	var sp := 30.0
	var x0 := -8000.0
	var z0 := -1500.0
	var nx := int(16000.0 / sp) + 1
	var nz := int((est_len + 15500.0) / sp) + 1
	var hs := PackedFloat32Array()
	hs.resize(nx * nz)
	for j in nz:
		var z := z0 + j * sp
		var rx := road_x(z)
		var ry := road_y(z)
		for k in nx:
			hs[j * nx + k] = height(x0 + k * sp, z, rx, ry)
	var verts := PackedVector3Array()
	var norms := PackedVector3Array()
	verts.resize(nx * nz)
	norms.resize(nx * nz)
	for j in nz:
		for k in nx:
			var kl := maxi(k - 1, 0)
			var kr := mini(k + 1, nx - 1)
			var jl := maxi(j - 1, 0)
			var jr := mini(j + 1, nz - 1)
			var dhdx := (hs[j * nx + kr] - hs[j * nx + kl]) / ((kr - kl) * sp)
			var dhdz := (hs[jr * nx + k] - hs[jl * nx + k]) / ((jr - jl) * sp)
			verts[j * nx + k] = Vector3(x0 + k * sp, hs[j * nx + k] - 1.5, z0 + j * sp)
			norms[j * nx + k] = Vector3(-dhdx, 1.0, -dhdz).normalized()
	var idx := PackedInt32Array()
	idx.resize((nz - 1) * (nx - 1) * 6)
	var q := 0
	for j in nz - 1:
		for k in nx - 1:
			var a := j * nx + k
			idx[q] = a
			idx[q + 1] = a + 1
			idx[q + 2] = a + nx
			idx[q + 3] = a + 1
			idx[q + 4] = a + nx + 1
			idx[q + 5] = a + nx
			q += 6
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = verts
	arr[Mesh.ARRAY_NORMAL] = norms
	arr[Mesh.ARRAY_INDEX] = idx
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	var far_mat: ShaderMaterial = terrain_mat.duplicate()
	far_mat.set_shader_parameter("near_cut", FAR_CUT)
	mesh.surface_set_material(0, far_mat)
	far_mesh = mesh
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)


# ---------------------------------------------------------------- chunks

func _update_chunks() -> void:
	var ci := int(floor(z_pos / CHUNK_LEN))
	for i in range(ci - BEHIND, ci + AHEAD + 1):
		if not chunks.has(i):
			var node := _build_chunk(i)
			add_child(node)
			chunks[i] = node
	for k in chunks.keys():
		if k < ci - BEHIND or k > ci + AHEAD:
			chunks[k].queue_free()
			chunks.erase(k)


func _build_chunk(i: int) -> Node3D:
	var root := Node3D.new()
	var z0 := i * CHUNK_LEN
	var nz := int(CHUNK_LEN / DZ)
	var w := xs.size()
	var rows := nz + 3   # one extra row on each side for the normals
	var hs := PackedFloat32Array()
	hs.resize(w * rows)
	for j in rows:
		var z := z0 + (j - 1) * DZ
		var rx := road_x(z)
		var ry := road_y(z)
		for k in w:
			hs[j * w + k] = height(rx + xs[k], z, rx, ry)

	var verts := PackedVector3Array()
	var norms := PackedVector3Array()
	verts.resize(w * (nz + 1))
	norms.resize(w * (nz + 1))
	for j in nz + 1:
		var z := z0 + j * DZ
		var r := j + 1
		for k in w:
			var kl := maxi(k - 1, 0)
			var kr := mini(k + 1, w - 1)
			var dhdx := (hs[r * w + kr] - hs[r * w + kl]) / (xs[kr] - xs[kl])
			# rows follow the path: correct the z derivative for the lateral offset
			var dhdz := (hs[(r + 1) * w + k] - hs[(r - 1) * w + k]) / (2.0 * DZ) - road_x_d(z) * dhdx
			verts[j * w + k] = Vector3(road_x(z) + xs[k], hs[r * w + k], z)
			norms[j * w + k] = Vector3(-dhdx, 1.0, -dhdz).normalized()
	var idx := PackedInt32Array()
	idx.resize(nz * (w - 1) * 6)
	var q := 0
	for j in nz:
		for k in w - 1:
			var a := j * w + k
			var b := a + 1
			var c := a + w
			var d := c + 1
			idx[q] = a
			idx[q + 1] = b
			idx[q + 2] = c
			idx[q + 3] = b
			idx[q + 4] = d
			idx[q + 5] = c
			q += 6
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = verts
	arr[Mesh.ARRAY_NORMAL] = norms
	arr[Mesh.ARRAY_INDEX] = idx
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	mesh.surface_set_material(0, terrain_mat)
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	root.add_child(mi)

	root.add_child(_build_path(z0, z0 + CHUNK_LEN))
	_add_props(root, i, z0, verts, norms, w)
	return root


func _build_path(za: float, zb: float) -> MeshInstance3D:
	var v := PackedVector3Array()
	var n := PackedVector3Array()
	var uv := PackedVector2Array()
	var idx := PackedInt32Array()
	var across := 4
	var z := za
	var row := 0
	while z <= zb + 0.001:
		var c := Vector3(road_x(z), road_y(z) + 0.02, z)
		var p := _perp(z)
		for s in across + 1:
			var f := s / float(across)
			var q := c + p * lerpf(-PATH_HALF - 0.6, PATH_HALF + 0.6, f)
			if not grade_keys.is_empty():   # in a bend on a slope, one edge is higher: without this it sinks under the grass
				q.y = road_y(q.z) + 0.02
			v.append(q)
			n.append(Vector3.UP)
			uv.append(Vector2(f, 0))
		if row > 0:
			var b0 := (row - 1) * (across + 1)
			var b1 := row * (across + 1)
			for s in across:
				idx.append_array([b0 + s, b0 + s + 1, b1 + s, b0 + s + 1, b1 + s + 1, b1 + s])
		z += 1.0
		row += 1
	var arr := []
	arr.resize(Mesh.ARRAY_MAX)
	arr[Mesh.ARRAY_VERTEX] = v
	arr[Mesh.ARRAY_NORMAL] = n
	arr[Mesh.ARRAY_TEX_UV] = uv
	arr[Mesh.ARRAY_INDEX] = idx
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
	mesh.surface_set_material(0, path_mat)
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return mi


## Interpolated height and normal from the chunk mesh (fast, for the grass).
func _grid_sample(x: float, z: float, z0: float, verts: PackedVector3Array, norms: PackedVector3Array, w: int) -> Array:
	var xr := x - road_x(z)
	var k := clampi(xs.bsearch(xr) - 1, 0, w - 2)
	var j := clampi(int((z - z0) / DZ), 0, int(CHUNK_LEN / DZ) - 1)
	var fx := clampf((xr - xs[k]) / (xs[k + 1] - xs[k]), 0.0, 1.0)
	var fz := clampf((z - z0 - j * DZ) / DZ, 0.0, 1.0)
	var a := j * w + k
	var h := lerpf(lerpf(verts[a].y, verts[a + 1].y, fx), lerpf(verts[a + w].y, verts[a + w + 1].y, fx), fz)
	var ny := lerpf(lerpf(norms[a].y, norms[a + 1].y, fx), lerpf(norms[a + w].y, norms[a + w + 1].y, fx), fz)
	return [h, ny]


func _scatter(rng: RandomNumberGenerator, z0: float, count: int, near_max: float, right_bias: float,
		max_h: float, max_step: float, spread := false, near_frac := 0.45, clump := -1.0,
		min_off := 3.0) -> Array[Vector3]:
	var out: Array[Vector3] = []
	for q in count:
		var z := z0 + rng.randf() * CHUNK_LEN
		var rx := road_x(z)
		var ry := road_y(z)
		var side := 1.0 if rng.randf() < right_bias else -1.0
		var off := rng.randf_range(PATH_HALF + min_off, near_max) if rng.randf() < near_frac else rng.randf_range(near_max, 900.0)
		if spread:   # spread across the whole landscape, a bit denser nearby
			off = PATH_HALF + 2.5 + 800.0 * pow(rng.randf(), 1.6)
		var x := rx + side * off
		if clump > -1.0 and noise_d.get_noise_2d(x * 2.5 + 3000.0, z * 2.5) < clump:
			continue   # forest clumps with clearings between them
		var h := height(x, z, rx, ry)
		if P.water and h < float(P.water_level) + 1.5:
			continue
		if h > max_h:
			continue
		var hx := height(x + 3.0, z, rx, ry) - h
		var hz := height(x, z + 3.0, road_x(z + 3.0), road_y(z + 3.0)) - h
		if absf(hx) > max_step or absf(hz) > max_step:
			continue
		out.append(Vector3(x, h, z))
	return out


func _place_models(root: Node3D, rng: RandomNumberGenerator, vars: Array, pts: Array[Vector3],
		scale_range: Array, sink: float, vis_end: float, skew := 1.0, max_slope := 90.0) -> void:
	var clear_path: bool = P.get("tree_clearance", false)
	var seat: bool = P.get("seat_props", false)
	if vars.is_empty():
		return
	var imp: Dictionary = {}   # variant -> impostor transforms
	for p in pts:
		var vi := rng.randi() % vars.size()
		var vdef: Dictionary = vars[vi]
		var s := lerpf(float(scale_range[0]), float(scale_range[1]), pow(rng.randf(), skew))
		if clear_path and vdef.has("imp_mesh") and _path_dist(p, 25.0) < 0.4 * float(vdef.imp_size.x) * s + 2.5:
			continue   # no crown hanging over the path, also inside bends
		if skew > 1.0:   # only small stones next to the path
			s *= lerpf(0.3, 1.0, smoothstep(3.0, 35.0, absf(p.x - road_x(p.z))))
		if clear_path and vdef.has("imp_mesh"):
			# big saplings look streaky up close: full size only in the distance
			s = minf(s, lerpf(1.9, float(scale_range[1]), smoothstep(25.0, 90.0, _path_dist(p, 10.0))))
		var sy := s * rng.randf_range(0.9, 1.15)
		var b := Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(s, sy, s))
		if vdef.has("imp_mesh") and _under_wires(p, float(vdef.imp_size.y) * sy):
			continue   # after the random draws, so the rest of the landscape stays the same
		var base := p - Vector3(0, sink * s, 0)
		if max_slope < 90.0 and _slope_around(p, maxf(2.0, 0.5 * s * _footprint(vdef))) > max_slope:
			continue   # a boulder on a steep slope looks about to roll down
		if seat and not vdef.has("imp_mesh"):
			# on a slope, sink to the lowest point under the footprint so nothing floats downhill
			var r := 0.08 * s if vdef.model in ROOTED else 0.5 * _footprint(vdef) * s
			var rx := road_x(p.z)
			var ry := road_y(p.z)
			var lo := p.y
			for o in [Vector2(r, 0), Vector2(-r, 0), Vector2(0, r), Vector2(0, -r)]:
				lo = minf(lo, height(p.x + o.x, p.z + o.y, rx, ry))
			base.y -= p.y - lo
		var mi := MeshInstance3D.new()
		mi.mesh = vdef.mesh
		mi.transform = Transform3D(b, base) * (vdef.xf as Transform3D)
		if vdef.has("mat"):
			mi.material_override = vdef.mat
		if vdef.has("imp_mesh"):
			vis_end = 0.0
		if vdef.has("imp_mesh") and float(P.get("impostor_dist", IMPOSTOR_DIST)) > 0.0:
			vis_end = float(P.get("impostor_dist", IMPOSTOR_DIST)) + 10.0
			var sz: Vector2 = vdef.imp_size
			if not imp.has(vi):
				imp[vi] = []
			imp[vi].append(Transform3D(Basis.from_scale(Vector3(sz.x * s, sz.y * sy, 1.0)),
				base + Vector3(0, float(vdef.imp_y0) * sy, 0)))
		if vis_end > 0.0:
			mi.visibility_range_end = vis_end
			mi.visibility_range_end_margin = 20.0
			mi.visibility_range_fade_mode = GeometryInstance3D.VISIBILITY_RANGE_FADE_SELF
		root.add_child(mi)
		if vdef.model in ROOTED:
			mi.lod_bias = float(P.get("bush_lod_bias", 1.0))
			_add_shoots(root, mi, vars, vdef, base, s)
	for vi in imp:
		var xf: Array[Transform3D] = []
		xf.assign(imp[vi])
		root.add_child(_multimesh(vars[vi].imp_mesh, xf))


## More shoots from the same root, turned around it, for plants that are too bare with one (`bush_shoots`: total per model).
## They have their own random numbers, so the rest of the landscape stays the same.
func _add_shoots(root: Node3D, first: MeshInstance3D, vars: Array, vdef: Dictionary, base: Vector3, s: float) -> void:
	var total := int(P.get("bush_shoots", {}).get(vdef.model, 1))
	if total < 2:
		return
	var rng := RandomNumberGenerator.new()
	rng.seed = hash([seed_val, roundi(base.x * 100.0), roundi(base.z * 100.0)])
	var same := vars.filter(func(v: Dictionary) -> bool: return v.model == vdef.model)
	var turn := first.transform.basis.get_euler().y
	for q in range(1, total):
		var v: Dictionary = same[rng.randi() % same.size()]
		var a := turn + TAU * (q + rng.randf_range(-0.25, 0.25)) / total
		var k := s * rng.randf_range(0.6, 0.95)
		var mi := first.duplicate() as MeshInstance3D
		mi.mesh = v.mesh
		var off := Vector3(cos(a), 0, sin(a)) * 0.06 * s
		mi.transform = Transform3D(Basis(Vector3.UP, a).scaled(Vector3(k, 0.8 * k, k)), base + off) * (v.xf as Transform3D)
		root.add_child(mi)


## Width of a model on the ground at scale 1, m.
func _footprint(vdef: Dictionary) -> float:
	var a: AABB = (vdef.xf as Transform3D) * (vdef.mesh as Mesh).get_aabb()
	return maxf(a.size.x, a.size.z)


## Steepest slope of the terrain from p to the eight points around it at d meters, degrees.
func _slope_around(p: Vector3, d: float) -> float:
	var g := 0.0
	for q in 8:
		var x := p.x + d * cos(q * TAU / 8.0)
		var z := p.z + d * sin(q * TAU / 8.0)
		g = maxf(g, absf(height(x, z, road_x(z), road_y(z)) - p.y) / d)
	return rad_to_deg(atan(g))


## Horizontal distance from p to the path centerline (sampled within ±span meters along z).
func _path_dist(p: Vector3, span: float) -> float:
	var dmin := 1e9
	var z := p.z - span
	while z <= p.z + span:
		dmin = minf(dmin, Vector2(p.x - road_x(z), p.z - z).length())
		z += 2.0
	return dmin


func _multimesh(mesh: Mesh, xforms: Array[Transform3D]) -> MultiMeshInstance3D:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = mesh
	mm.instance_count = xforms.size()
	for q in xforms.size():
		mm.set_instance_transform(q, xforms[q])
	var mmi := MultiMeshInstance3D.new()
	mmi.multimesh = mm
	return mmi


func _add_props(root: Node3D, i: int, z0: float, verts: PackedVector3Array, norms: PackedVector3Array, w: int) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = hash([seed_val, i])
	_place_models(root, rng, tree_vars,
		_scatter(rng, z0, int(P.trees), 70.0, float(P.tree_right_bias), float(P.treeline), float(P.tree_max_step),
			false, float(P.get("tree_near", 0.45)), float(P.get("forest_clump", -1.0)), float(P.get("tree_min_off", 3.0))),
		P.tree_scale, 0.15, 0.0)
	_place_models(root, rng, rock_vars, _scatter(rng, z0, int(P.rocks), 30.0, 0.5, 99999.0, 4.0, true),
		P.rock_scale, 0.25, 500.0, 2.6, float(P.get("rock_max_slope", 90.0)))
	_place_models(root, rng, bush_vars, _scatter(rng, z0, int(P.bushes), 40.0, 0.6, 99999.0, 2.5),
		P.bush_scale, 0.05, 600.0)
	_add_built_props(root, rng, z0)

	# Grass on both sides of the path.
	var dens: float = P.grass_density
	if dens <= 0.0:
		return
	# dense near band + sparser patches farther away (by noise), never on rock slopes
	root.add_child(_grass_band(rng, z0, verts, norms, w, PATH_HALF - 0.1, 14.0, dens, 320.0))
	var far: float = P.get("grass_far", 0.15)
	if far > 0.0:
		root.add_child(_grass_band(rng, z0, verts, norms, w, 9.0, 160.0, dens * far, 260.0))


func _grass_band(rng: RandomNumberGenerator, z0: float, verts: PackedVector3Array, norms: PackedVector3Array,
		w: int, o0: float, o1: float, dens: float, vis: float) -> MultiMeshInstance3D:
	var n := int(CHUNK_LEN * (o1 - o0) * 2.0 * dens)
	var xforms: Array[Transform3D] = []
	var max_h: float = P.grass_max_h
	for q in n:
		var z := z0 + rng.randf() * CHUNK_LEN
		var off := rng.randf_range(o0, o1)
		var x := road_x(z) + (off if rng.randf() < 0.5 else -off)
		if off > 14.0 and noise_b.get_noise_2d(x * 5.0, z * 5.0) < -0.05:
			continue   # grass-free clearings
		var gs := _grid_sample(x, z, z0, verts, norms, w)
		var h: float = gs[0]
		var ny: float = gs[1]
		if ny < 0.78 or h > max_h or (P.water and h < float(P.water_level) + 1.0):
			continue
		var s := rng.randf_range(0.7, 1.4)
		var b := Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(s, s, s))
		xforms.append(Transform3D(b, Vector3(x, h - 0.02, z)))
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = grass_mesh
	mm.instance_count = xforms.size()
	for q in xforms.size():
		mm.set_instance_transform(q, xforms[q])
	var mmi := MultiMeshInstance3D.new()
	mmi.multimesh = mm
	mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	mmi.visibility_range_end = vis
	return mmi


# ---------------------------------------------------------------- built props (fences, power line)

var _built_mats: Dictionary = {}


func _built_mat(tex: String, tint: Color, scale: float) -> StandardMaterial3D:
	var key := "%s/%s" % [tex, tint]
	if _built_mats.has(key):
		return _built_mats[key]
	var m := StandardMaterial3D.new()
	m.albedo_texture = _tex(tex + "_albedo.jpg")
	m.normal_enabled = true
	m.normal_texture = _tex(tex + "_normal.png")
	m.roughness_texture = _tex(tex + "_rough.jpg")
	m.albedo_color = tint
	m.uv1_triplanar = true
	m.uv1_world_triplanar = true
	m.uv1_scale = Vector3.ONE * scale
	_built_mats[key] = m
	return m


func _box_mm(size: Vector3, mat: Material, xforms: Array[Transform3D], vis: float) -> MultiMeshInstance3D:
	var bm := BoxMesh.new()
	bm.size = size
	bm.material = mat
	var mmi := _multimesh(bm, xforms)
	mmi.visibility_range_end = vis
	return mmi


## Man-made props along the route, both optional per preset:
##   fence_drop - wooden rail fence on the water side wherever the bank drops more than this (m)
##   power_line - share of the route with a wooden power line next to it (poles every 45 m, sagging wires); 1: all of it
func _add_built_props(root: Node3D, rng: RandomNumberGenerator, z0: float) -> void:
	if float(P.get("fence_drop", 0.0)) > 0.0:
		_add_fence(root, z0)
	if float(P.get("power_line", 0.0)) > 0.0:
		_add_power_line(root, z0)


## Wooden rail fence on the water (fjord) side, only where the bank drops steeply next to the path.
## Posts lie on a global 2.5 m grid, so a fence continues seamlessly across chunks.
func _add_fence(root: Node3D, z0: float) -> void:
	const STEP := 2.5
	var posts: Array[Transform3D] = []
	var rails: Array[Transform3D] = []
	var k := int(ceil(z0 / STEP))
	var prev_on := _fence_on(k - 1)
	var prev := _fence_post(k - 1)
	while k * STEP < z0 + CHUNK_LEN:
		var on := _fence_on(k)
		var p := _fence_post(k)
		if on:
			var tilt := Basis(Vector3(1, 0, 0), 0.04 * noise_c.get_noise_1d(k * 7.0)) \
				* Basis(Vector3.UP, float(hash([seed_val, k]) % 628) * 0.01)
			posts.append(Transform3D(tilt, p + Vector3(0, 0.5, 0)))
			if prev_on:
				var seg := p - prev
				var bx := Basis.looking_at(seg.normalized(), Vector3.UP) * Basis.from_scale(Vector3(1, 1, seg.length()))
				for ry in [0.45, 0.88]:
					rails.append(Transform3D(bx, (p + prev) * 0.5 + Vector3(0, ry, 0)))
		prev_on = on
		prev = p
		k += 1
	if posts.is_empty():
		return
	var wood := _built_mat("wood", Color(0.85, 0.8, 0.72), 0.5)
	root.add_child(_box_mm(Vector3(0.11, 1.15, 0.11), wood, posts, 400.0))
	if not rails.is_empty():
		root.add_child(_box_mm(Vector3(0.05, 0.09, 1.0), wood, rails, 300.0))


## Ground point of fence post k: on the water side of the path, 1.6 m from its edge.
func _fence_post(k: int) -> Vector3:
	var z := k * 2.5
	var rx := road_x(z)
	var x := rx - (PATH_HALF + 1.6 + 0.25 * noise_c.get_noise_1d(z * 0.3))
	return Vector3(x, height(x, z, rx, road_y(z)), z)


## Whether post k stands: the bank drops more than fence_drop meters within 15 m beyond the fence
## (averaged over ±5 m along the path, so the fence does not flicker on and off), and it is dry.
func _fence_on(k: int) -> bool:
	var drop := 0.0
	for dz in [-5.0, 0.0, 5.0]:
		var z: float = k * 2.5 + dz
		var rx := road_x(z)
		var ry := road_y(z)
		var x := rx - (PATH_HALF + 1.6)
		drop += height(x, z, rx, ry) - height(x - 15.0, z, rx, ry)
	var p := _fence_post(k)
	return drop / 3.0 > float(P.fence_drop) and not (P.water and p.y < float(P.water_level) + 0.5)


func _add_power_line(root: Node3D, z0: float) -> void:
	const SPAN := 45.0
	var share: float = P.power_line
	var poles: Array[Transform3D] = []
	var arms: Array[Transform3D] = []
	var wires: Array[Transform3D] = []
	var k := int(ceil(z0 / SPAN))
	while k * SPAN < z0 + CHUNK_LEN:
		var on0 := _line_on(k, share)
		var on1 := _line_on(k + 1, share)
		var a := _pole_top(k)
		if on0:
			poles.append(Transform3D(Basis(), a - Vector3(0, 4.5, 0)))
			var dir := (_pole_top(k + 1) - _pole_top(k - 1)).normalized()
			arms.append(Transform3D(Basis.looking_at(dir, Vector3.UP), a - Vector3(0, 0.3, 0)))
		if on0 and on1:
			var b := _pole_top(k + 1)
			var ax := Basis.looking_at((b - a).normalized(), Vector3.UP)
			var right := ax.x
			for wo: float in [-0.7, 0.0, 0.7]:
				var pa: Vector3 = a + right * wo - Vector3(0, 0.25 if wo == 0.0 else 0.3, 0)
				var pb: Vector3 = b + right * wo - Vector3(0, 0.25 if wo == 0.0 else 0.3, 0)
				var n := 10
				for s in n:
					var f0 := s / float(n)
					var f1 := (s + 1) / float(n)
					var q0: Vector3 = pa.lerp(pb, f0) - Vector3(0, 1.1 * 4.0 * f0 * (1.0 - f0), 0)
					var q1: Vector3 = pa.lerp(pb, f1) - Vector3(0, 1.1 * 4.0 * f1 * (1.0 - f1), 0)
					var sg: Vector3 = q1 - q0
					wires.append(Transform3D(Basis.looking_at(sg.normalized(), Vector3.UP) * Basis.from_scale(Vector3(1, 1, sg.length())),
						(q0 + q1) * 0.5))
		k += 1
	if poles.is_empty():
		return
	var wood := _built_mat("wood", Color(0.98, 0.91, 0.8), 0.4)
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.11
	cyl.bottom_radius = 0.14
	cyl.height = 9.0
	cyl.radial_segments = 8
	cyl.material = wood
	var pm := _multimesh(cyl, poles)
	pm.visibility_range_end = 900.0
	root.add_child(pm)
	root.add_child(_box_mm(Vector3(2.0, 0.12, 0.12), wood, arms, 600.0))
	var wm := StandardMaterial3D.new()
	wm.albedo_color = Color(0.08, 0.08, 0.08)
	wm.roughness = 0.6
	var wmi := _box_mm(Vector3(0.025, 0.025, 1.0), wm, wires, 400.0)
	wmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(wmi)


## Whether pole k exists: with a share under 1 the line runs on and off along the route (deterministic per seed).
func _line_on(k: int, share: float) -> bool:
	return share >= 1.0 or noise_b.get_noise_2d(k * 45.0 * 0.25, 9100.0) > 0.6 - 1.2 * share


## Top of pole k: always on the mountain side, 7-10 m from the path, following the terrain.
func _pole_top(k: int) -> Vector3:
	var z := k * 45.0
	var rx := road_x(z)
	var x := rx + 7.5 + 2.5 * noise_c.get_noise_2d(z * 0.1, 50.0)
	return Vector3(x, height(x, z, rx, road_y(z)) - 0.6 + 9.0, z)


## Whether a tree of this height at p would stand in the wires. Branches may still reach them from the side.
func _under_wires(p: Vector3, tree_h: float) -> bool:
	var share: float = P.get("power_line", 0.0)
	var k := int(floor(p.z / 45.0))
	if share <= 0.0 or not (_line_on(k, share) and _line_on(k + 1, share)):
		return false
	var f := p.z / 45.0 - k
	var w := _pole_top(k).lerp(_pole_top(k + 1), f) - Vector3(0, 0.3 + 4.4 * f * (1.0 - f), 0)
	return absf(p.x - w.x) < 1.5 and p.y + tree_h > w.y


## Soft darkening of the frame corners (full-screen overlay, captured by Movie Maker).
func _add_vignette(strength: float) -> void:
	var layer := CanvasLayer.new()
	var rect := ColorRect.new()
	rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sh := Shader.new()
	sh.code = """
shader_type canvas_item;
uniform float strength = 0.3;
void fragment() {
	vec2 p = UV - 0.5;
	p.x *= 1.35;
	float v = smoothstep(0.35, 0.95, length(p));
	COLOR = vec4(0.0, 0.0, 0.0, v * strength);
}
"""
	var mat := ShaderMaterial.new()
	mat.shader = sh
	mat.set_shader_parameter("strength", strength)
	rect.material = mat
	layer.add_child(rect)
	add_child(layer)


# ---------------------------------------------------------------- map mode

## Views for iterating: _satellite.png (realistic top-down view of the whole route),
## _aerial_kmNN.png (high oblique drone view per 3 km segment, like an aerial photo of Monument Valley),
## _aerial_kmNN_ids.png (the same with the path marked and formation ids), _view.png
## (what the rider sees at t=0) and _formations.json with the editable data.
func _setup_map() -> void:
	cam.cull_mask = 1
	var sun: DirectionalLight3D = find_children("*", "DirectionalLight3D", false, false)[0]
	sun.directional_shadow_max_distance = 7000.0
	var z_end := maxf(est_len - 300.0, 50.0)
	# 3 km segments, each with its drone view
	var z := z_start
	while z < z_end or map_segs.is_empty():
		map_segs.append(z)
		z += 3000.0
	map_aerial = _map_viewport(Vector2i(1920, 1080), 1)
	map_ids = _map_viewport(Vector2i(1920, 1080), 1 | 8)
	_map_ribbon(z_start - 300.0, z_end + 3000.0, 10.0, Color(1.0, 0.95, 0.8, 0.8), 8)
	for f in formations:
		if f.remove:
			continue
		var top: float = float(f.g) + (float(f.talus) * float(f.H) if f.type == "plinth" else float(f.H))
		var col := Color(1, 0.95, 0.3) if f.type != "plinth" else Color(0.85, 0.85, 0.85)
		map_labels.append([_map_label(str(f.id), Vector3(f.x, top + 25.0, f.z), col, 8, true), float(f.z)])
		if absf(float(f.x) - road_x(float(f.z))) < 3000.0:
			_map_label(str(f.id), Vector3(f.x, top + 40.0, f.z), col, 4, false)
	var km := ceili(z_start / 1000.0)
	while km * 1000.0 <= z_end:
		var zk := km * 1000.0
		map_labels.append([_map_label("%d km" % km, Vector3(road_x(zk), road_y(zk) + 15.0, zk), Color(0.1, 0.9, 1.0), 8, true), zk])
		_map_label("%d km" % km, Vector3(road_x(zk) + 330.0, road_y(zk) + 80.0, zk), Color(0.1, 0.9, 1.0), 4, false)
		km += 1

	# "satellite": realistic top-down view of the whole route (forward is up)
	var fm := MeshInstance3D.new()
	fm.mesh = far_mesh
	var sat_mat: ShaderMaterial = terrain_mat.duplicate()
	fm.material_override = sat_mat
	fm.layers = 2
	fm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(fm)
	if P.water:
		var wm := MeshInstance3D.new()
		var pm := PlaneMesh.new()
		pm.size = Vector2(20000, est_len + 20000)
		wm.mesh = pm
		wm.material_override = water_mat
		wm.position = Vector3(road_x(z_start), float(P.water_level), est_len * 0.5)
		wm.layers = 2
		add_child(wm)
	_map_ribbon(z_start - 300.0, z_end, 22.0, Color(1.0, 0.97, 0.85, 0.9), 2)
	var z0 := z_start - 600.0
	var z1 := z_end + 900.0
	var halfw := 3000.0
	var px := 5.0   # meters per pixel
	map_sat = SubViewport.new()
	map_sat.size = Vector2i(int(2.0 * halfw / px), mini(int((z1 - z0) / px), 16000))
	map_sat.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	map_sat.msaa_3d = Viewport.MSAA_4X
	add_child(map_sat)
	var tc := Camera3D.new()
	tc.projection = Camera3D.PROJECTION_ORTHOGONAL
	tc.keep_aspect = Camera3D.KEEP_HEIGHT
	tc.size = z1 - z0
	tc.near = 10.0
	tc.far = 9000.0
	tc.cull_mask = 2 | 4
	var menv: Environment = env.duplicate()
	menv.fog_enabled = false
	menv.tonemap_exposure = float(P.exposure) * 1.5   # from above, the low sun darkens a lot
	tc.environment = menv
	map_sat.add_child(tc)
	var cx := road_x((z0 + z1) * 0.5)
	tc.look_at_from_position(Vector3(cx, 4500.0, (z0 + z1) * 0.5), Vector3(cx, 0.0, (z0 + z1) * 0.5), Vector3(0, 0, 1))
	tc.current = true
	_map_goto_seg(0)


## Sets up segment k: detailed terrain around it, drone camera and segment labels.
func _map_goto_seg(k: int) -> void:
	var zs: float = map_segs[k]
	for c in chunks.keys():
		chunks[c].queue_free()
	chunks.clear()
	for i in range(floori((zs - 1300.0) / CHUNK_LEN), floori((zs + 3300.0) / CHUNK_LEN) + 1):
		var node := _build_chunk(i)
		add_child(node)
		chunks[i] = node
	var ov: Array = P.get("aerial", [])   # optional [x_rel, height, z_rel, look_z_rel]
	var xr: float = ov[0] if ov.size() > 0 else 350.0
	var alt: float = ov[1] if ov.size() > 1 else 650.0
	var zc: float = zs + (ov[2] if ov.size() > 2 else -1100.0)
	var zt: float = zs + (ov[3] if ov.size() > 3 else 1800.0)
	var pos := Vector3(road_x(zc) + xr, road_y(zc) + alt, zc)
	var xf := Transform3D.IDENTITY.looking_at(Vector3(road_x(zt), road_y(zt), zt) - pos, Vector3.UP).translated(pos)
	for vp in [map_aerial, map_ids]:
		(vp.get_child(0) as Camera3D).global_transform = xf
	if water:   # in clips the water plane follows the camera; here it must follow the segment
		water.position = Vector3(snappedf(pos.x, 50.0), float(P.water_level), snappedf(zs + 1000.0, 50.0))
	for l in map_labels:
		(l[0] as Label3D).visible = float(l[1]) >= zs - 200.0 and float(l[1]) < zs + 3500.0


func _map_viewport(size: Vector2i, mask: int) -> SubViewport:
	var vp := SubViewport.new()
	vp.size = size
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.msaa_3d = Viewport.MSAA_4X
	vp.use_taa = true
	add_child(vp)
	var c := Camera3D.new()
	c.fov = 50.0
	c.near = 1.0
	c.far = 16000.0
	c.cull_mask = mask
	vp.add_child(c)
	c.current = true
	return vp


func _map_ribbon(za: float, zb: float, w: float, col: Color, layer: int) -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var z := za
	var prev := []
	while z <= zb:
		var c := Vector3(road_x(z), road_y(z) + 1.5, z)
		var p := _perp(z) * w * 0.5
		var cur := [c - p, c + p]
		if prev.size() > 0:
			for v in [prev[0], cur[0], prev[1], prev[1], cur[0], cur[1]]:
				st.add_vertex(v)
		prev = cur
		z += 10.0
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.albedo_color = col
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	var mi := MeshInstance3D.new()
	mi.mesh = st.commit()
	mi.material_override = mat
	mi.layers = layer
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)


func _map_label(txt: String, pos: Vector3, col: Color, layer: int, fixed: bool) -> Label3D:
	var l := Label3D.new()
	l.text = txt
	l.font_size = 56 if fixed else 64
	l.outline_size = 16 if fixed else 18
	l.modulate = col
	l.outline_modulate = Color(0, 0, 0)
	l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	l.no_depth_test = true
	l.fixed_size = fixed
	l.pixel_size = 0.0006 if fixed else 2.4
	l.layers = layer
	l.position = pos
	add_child(l)
	return l


func _write_formations_json() -> void:
	var out := []
	for f in formations:
		var rx := road_x(float(f.z))
		out.append({"id": f.id, "type": f.type, "x": roundf(f.x), "z": roundf(f.z), "R": roundf(f.R),
			"H": roundf(f.H), "asp": snappedf(float(f.asp), 0.01), "km": snappedf(float(f.z) / 1000.0, 0.1),
			"side": "left" if float(f.x) > rx else "right",
			"path_dist_m": roundf(absf(float(f.x) - rx)), "removed": f.remove})
	var fa := FileAccess.open(map_out + "_formations.json", FileAccess.WRITE)
	fa.store_string(JSON.stringify(out, "  "))


# ---------------------------------------------------------------- camera

func _place_camera(t: float) -> void:
	var ry := road_y(z_pos)
	var sway := sin(t * TAU * cadence_rpm / 60.0) * float(P.sway)
	var lane: float = P.lane
	var cam_h: float = P.cam_h
	var pos := Vector3(road_x(z_pos), ry + cam_h, z_pos) + _perp(z_pos) * (lane + sway)
	var zt := z_pos + float(P.look_ahead)
	# cam_level: 0 = the camera tilts with the path, which hides its grade; 1 = it stays level, and climbs rise ahead
	var ty := lerpf(road_y(zt), ry, float(P.get("cam_level", 0.0)))
	var tgt := Vector3(road_x(zt), ty + cam_h - 0.5, zt) + _perp(zt) * lane
	cam.look_at_from_position(pos, tgt, Vector3.UP)
	var lean: float = P.get("lean", 0.0)
	if lean > 0.0:   # the rider leans into bends: roll = share of the real bike lean atan(v^2 k / g)
		var v := _speed_at(t) / 3.6 * float(P.speed_scale)
		var k := (road_x_d(z_pos + 6.0) - road_x_d(z_pos - 6.0)) / 12.0
		cam.rotate_object_local(Vector3(0, 0, 1), clampf(lean * atan(v * v * k / 9.81), -0.09, 0.09))
	if P.get("debug_look_sun", false):
		var sun: DirectionalLight3D = find_children("*", "DirectionalLight3D", false, false)[0]
		cam.look_at_from_position(pos, pos + sun.global_transform.basis.z * 100.0, Vector3.UP)
	if water and map_out == "":   # in map mode _map_goto_seg places it per segment
		water.position = Vector3(snappedf(pos.x, 50.0), float(P.water_level), snappedf(pos.z, 50.0))
