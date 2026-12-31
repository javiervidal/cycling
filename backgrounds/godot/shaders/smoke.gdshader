// Smoke of a chimney: soft puffs that rise, grow, drift with the wind and fade. Where each one is depends only on the clock, so a clip
// always shows the same smoke. It is drawn with solid grains, not with transparency: the water reflects the picture of the frame before at the
// distance of the solid things in it, so it took a transparent smoke for part of the mountain behind and drew it upside down. One quad per puff (MultiMesh, custom data: x = its place in the cycle).
shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, depth_draw_opaque, skip_vertex_transform;

uniform float clock = 0.0;       // s
uniform float life = 16.0;       // s that a puff lasts
uniform vec3 wind = vec3(6.0, 0.0, 4.0);   // m that it drifts in its life
uniform float rise = 13.0;       // m
uniform vec3 color : source_color = vec3(0.86, 0.88, 0.91);

varying float fade;
varying float turn;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
			mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

void vertex() {
	float n = INSTANCE_CUSTOM.x;
	float age = fract(clock / life + n);
	vec3 c = vec3(0.0, rise * pow(age, 0.8), 0.0) + wind * age * age;
	c.x += sin(n * 40.0 + age * 7.0) * 0.5 * age;
	c.z += cos(n * 57.0 + age * 6.0) * 0.5 * age;
	vec3 at = (MODEL_MATRIX * vec4(c, 1.0)).xyz;
	VERTEX = (VIEW_MATRIX * vec4(at, 1.0)).xyz + VERTEX * mix(0.9, 4.6, age);
	NORMAL = vec3(0.0, 0.0, 1.0);
	fade = smoothstep(0.0, 0.02, age) * pow(1.0 - age, 1.1);
	turn = n * 60.0;
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float soft = smoothstep(1.0, 0.15, length(p) + 0.45 * (vnoise(p * 2.2 + turn) - 0.5));
	ALBEDO = color;
	// grains: a different pattern for each puff, so that they add up, and for each frame, so that TAA makes them smooth
	vec2 q = FRAGCOORD.xy + (turn + mod(floor(clock * 30.0 + 0.5), 64.0)) * vec2(5.588238, 7.31);
	float grain = fract(52.9829189 * fract(dot(floor(q), vec2(0.06711056, 0.00583715))));
	if (grain > 0.62 * fade * soft) {
		discard;
	}
}
