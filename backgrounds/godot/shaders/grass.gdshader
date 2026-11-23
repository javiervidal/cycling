// Instanced grass tufts across the terrain, with a gentle wind.
shader_type spatial;
render_mode cull_disabled, diffuse_burley;

uniform vec3 base_color : source_color = vec3(0.12, 0.18, 0.05);
uniform vec3 tip_color : source_color = vec3(0.45, 0.5, 0.2);
uniform float wind = 1.0;

varying float h;
varying vec3 origin;

void vertex() {
	h = UV.y;
	origin = (MODEL_MATRIX * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
	float s = sin(TIME * 1.6 + origin.x * 0.35 + origin.z * 0.21) * 0.06
			+ sin(TIME * 3.1 + origin.z * 0.7) * 0.02;
	VERTEX.x += s * h * h * wind;
	VERTEX.z += s * 0.5 * h * h * wind;
	NORMAL = normalize(mix(NORMAL, vec3(0.0, 1.0, 0.0), 0.7));
}

void fragment() {
	float v = fract(sin(dot(origin.xz, vec2(12.9898, 78.233))) * 43758.5453);
	vec3 c = mix(base_color, tip_color, h) * (0.75 + 0.5 * v);
	ALBEDO = c;
	ROUGHNESS = 0.9;
	SPECULAR = 0.15;
	BACKLIGHT = c * 0.15;
	AO = mix(0.4, 1.0, h);
}
