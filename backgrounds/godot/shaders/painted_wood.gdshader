// Painted boards: the grain, gaps and nails of a planks photo in any colour, keeping how light or dark each point is.
shader_type spatial;
render_mode cull_disabled;

uniform sampler2D albedo_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D normal_tex : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec3 paint : source_color = vec3(0.5, 0.1, 0.09);
uniform float photo_light = 0.06;   // mean light of the photo, linear: a point as light as this gets the paint as it is
uniform float grain = 0.85;         // 0 = flat paint, 1 = all the contrast of the photo

void fragment() {
	float light = dot(texture(albedo_tex, UV).rgb, vec3(0.3, 0.6, 0.1)) / photo_light;
	ALBEDO = paint * mix(1.0, clamp(light, 0.0, 2.0), grain);
	NORMAL_MAP = texture(normal_tex, UV).rgb;
	ROUGHNESS = 0.8;
	SPECULAR = 0.3;
}
