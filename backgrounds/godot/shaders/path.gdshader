// Narrow dirt path with irregular edges that blend into the terrain.
shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, diffuse_burley;

uniform sampler2D albedo_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D normal_tex : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D rough_tex : hint_default_white, filter_linear_mipmap_anisotropic, repeat_enable;
uniform float scale = 0.35;
uniform vec3 tint = vec3(1.0);

varying vec3 wpos;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
			mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 uv = wpos.xz * scale;
	ALBEDO = texture(albedo_tex, uv).rgb * tint;
	ROUGHNESS = texture(rough_tex, uv).r;
	vec2 xy = texture(normal_tex, uv).xy * 2.0 - 1.0;
	vec3 tn = vec3(xy, sqrt(max(0.0, 1.0 - dot(xy, xy))));
	vec3 n = normalize(vec3(tn.x, tn.z, tn.y));
	NORMAL = normalize((VIEW_MATRIX * vec4(n, 0.0)).xyz);
	float edge = min(UV.x, 1.0 - UV.x);
	float jitter = (vnoise(wpos.xz * 1.3) - 0.5) * 0.35 + (vnoise(wpos.xz * 6.0) - 0.5) * 0.15;
	ALPHA = clamp(smoothstep(0.0, 0.3, edge + jitter), 0.0, 1.0);
}
