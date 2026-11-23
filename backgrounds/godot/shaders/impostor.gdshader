// Distant tree as a vertical card that turns to face the camera (Y axis only).
// It dithers in from fade_start, where the 3D tree fades out.
shader_type spatial;
render_mode cull_disabled, diffuse_burley;

uniform sampler2D tex : source_color, filter_linear_mipmap;
uniform float fade_start = 120.0;
uniform float fade_end = 145.0;

varying float cam_dist;

void vertex() {
	vec3 ip = MODEL_MATRIX[3].xyz;
	float sx = length(MODEL_MATRIX[0].xyz);
	float sy = length(MODEL_MATRIX[1].xyz);
	vec3 to_cam = CAMERA_POSITION_WORLD - ip;
	to_cam.y = 0.0;
	to_cam = normalize(to_cam);
	vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), to_cam));
	vec3 wp = ip + right * VERTEX.x * sx + vec3(0.0, VERTEX.y * sy, 0.0);
	cam_dist = length((CAMERA_POSITION_WORLD - ip).xz);
	POSITION = PROJECTION_MATRIX * VIEW_MATRIX * vec4(wp, 1.0);
	NORMAL = normalize((VIEW_MATRIX * vec4(normalize(to_cam + vec3(0.0, 0.8, 0.0)), 0.0)).xyz);
}

void fragment() {
	vec4 c = texture(tex, UV);
	float fade = smoothstep(fade_start, fade_end, cam_dist);
	float dither = fract(sin(dot(FRAGCOORD.xy, vec2(12.9898, 78.233))) * 43758.5453);
	if (c.a < 0.5 || dither > fade) {
		discard;
	}
	ALBEDO = c.rgb;
	ROUGHNESS = 0.9;
}
