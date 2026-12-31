// A gull: its colours come from the vertices (_gull_mesh), and its wings beat with the clock. Custom data: x = moment of its beat,
// y = beats per second, z = how much it beats (0 = it glides).
shader_type spatial;
render_mode cull_disabled, diffuse_burley;

uniform float clock = 0.0;   // s

void vertex() {
	float beat = sin((clock * INSTANCE_CUSTOM.y + INSTANCE_CUSTOM.x) * TAU);
	float glide = smoothstep(-0.2, 0.5, sin(clock * 0.9 + INSTANCE_CUSTOM.x * 30.0));   // some beats, and then it glides for a while
	float w = abs(VERTEX.x);
	VERTEX.y += INSTANCE_CUSTOM.z * mix(0.15, 1.0, glide) * beat * w * (0.35 + 0.5 * w) + 0.10 * w;
}

void fragment() {
	ALBEDO = COLOR.rgb;
	ROUGHNESS = 0.9;
}
